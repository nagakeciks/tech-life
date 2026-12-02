import Phaser from 'phaser';
import { loadAllCharacters } from '../characters/CharacterRegistry';
import { createCharacter, getCharacterController, type CharacterSprite } from '../characters/CharacterFactory';
import { CHARACTER_IDS, type CharacterId } from '../characters/CharacterTypes';
import { loadOfficeAssets, getOfficeManifest } from '../office/OfficeAssetRegistry';
import { createOfficeFloor, getOfficeMap } from '../office/OfficeMapLoader';
import { createOfficeObjects } from '../office/OfficeFurnitureFactory';
import { OfficeCollisionManager } from '../office/OfficeCollisionManager';
import { OfficeInteractionManager } from '../office/OfficeInteractionManager';
import { OfficeConversationManager } from '../office/OfficeConversationManager';
import type { OfficeDebugFlags, OfficeMapData, OfficeObjectSprite } from '../office/OfficeTypes';
import { worldToGrid } from '../office/OfficeCoordinates';
import type { TechLifeUiCoordinator } from '../gameplay/coordinator/TechLifeUiCoordinator';
import type { InterviewSummary } from '../gameplay/repositories/RepositoryContracts';
import type { InterviewPresentationPhase } from '../gameplay/techos/TechOSContract';
import type { OfficeUiBridge } from '../gameplay/techos/TechOSContract';
import { ExternalInterviewScene } from './ExternalInterviewScene';
import { OFFICE_NPC_ROSTER, officeNpcById } from '../gameplay/dialogue/OfficeNpcRoster';

export class OfficeDemoScene extends Phaser.Scene {
  private map!:OfficeMapData; private objects:OfficeObjectSprite[]=[]; private player!:CharacterSprite;
  private collisions!:OfficeCollisionManager; private interactions!:OfficeInteractionManager; private debug!:Phaser.GameObjects.Graphics;
  private conversations!:OfficeConversationManager;
  private characters:CharacterSprite[]=[];
  private selectedObject?:OfficeObjectSprite;
  private labels:Phaser.GameObjects.Text[]=[]; private controls?:HTMLDivElement; private status?:HTMLElement; private selection?:HTMLOutputElement;
  private flags:OfficeDebugFlags={grid:false,collisions:false,navigation:false,interactions:true,anchors:false,ids:false,rooms:true};
  private cursors?:Phaser.Types.Input.Keyboard.CursorKeys; private moving=false;
  private officeInputEnabled=true; private unregisterUiBridge?:()=>void;
  private activeConversation?:Promise<void>;
  constructor(private readonly uiCoordinator?:TechLifeUiCoordinator){super('OfficeDemoScene');}
  preload():void{loadOfficeAssets(this);loadAllCharacters(this);}
  create():void{
    this.map=getOfficeMap(this); const manifest=getOfficeManifest(this); createOfficeFloor(this,this.map);
    this.drawArchitecture(); this.objects=createOfficeObjects(this,this.map); this.collisions=new OfficeCollisionManager(this.map,manifest); this.interactions=new OfficeInteractionManager(this,this.map,manifest,this.collisions,(state,detail)=>{this.setStatus(detail?`${state} · ${detail}`:state);if(state==='Typing'&&detail)void this.uiCoordinator?.dispatch({type:'WORKSTATION_READY',workstationId:detail});if(state==='Leaving workstation')void this.uiCoordinator?.dispatch({type:'WORKSTATION_LEFT',workstationId:detail});if(this.debug)this.drawDebug();if(this.selectedObject)this.showSelection(this.selectedObject);});
    const requestedCharacter=new URLSearchParams(window.location.search).get('character') as CharacterId|null;
    const playerId=requestedCharacter&&CHARACTER_IDS.includes(requestedCharacter)?requestedCharacter:this.map.spawn.characterId;
    this.player=createCharacter(this,playerId,this.map.spawn.x,this.map.spawn.y); this.player.setScale(.92); this.player.setDepth(this.player.y+1);this.characters=[this.player];
    OFFICE_NPC_ROSTER.filter((definition)=>definition.characterId!==playerId).forEach((definition)=>{
      const npc=createCharacter(this,definition.characterId,definition.gridX*32+16,definition.gridY*32+32);
      npc.setData('officeNpcId',definition.id);
      npc.setData('officeRole',definition.role);
      npc.setData('officeDisplayName',definition.displayName);
      npc.setScale(.92).setInteractive({pixelPerfect:true,alphaTolerance:1,useHandCursor:true});
      const cue=this.add.text(npc.x,npc.y-48,`${definition.displayName}\n◆ ${definition.roleLabel}`,{
        fontFamily:'monospace',fontSize:'10px',align:'center',color:'#f8fafc',backgroundColor:'#111827d9',
        padding:{x:5,y:3},stroke:'#0f172a',strokeThickness:2
      }).setOrigin(.5,1).setDepth(18000).setAlpha(.76);
      const interactionZone=this.add.rectangle(npc.x,npc.y-24,42,54,0x000000,.001).setDepth(19001).setInteractive({useHandCursor:true});
      const showCue=():void=>{npc.setTint(0xdff7ff);cue.setAlpha(1);};
      const hideCue=():void=>{npc.clearTint();cue.setAlpha(.76);};
      const beginConversation=(_pointer:Phaser.Input.Pointer,_localX:number,_localY:number,event:Phaser.Types.Input.EventData):void=>{
        event.stopPropagation();
        void this.selectCharacter(npc);
      };
      npc.on(Phaser.Input.Events.POINTER_OVER,showCue).on(Phaser.Input.Events.POINTER_OUT,hideCue).on(Phaser.Input.Events.POINTER_DOWN,beginConversation);
      interactionZone.on(Phaser.Input.Events.POINTER_OVER,showCue).on(Phaser.Input.Events.POINTER_OUT,hideCue).on(Phaser.Input.Events.POINTER_DOWN,beginConversation);
      this.characters.push(npc);
    });
    this.conversations=new OfficeConversationManager(this,this.map,this.collisions,this.interactions,()=>this.characters,{
      open:(target)=>{
        const npc=officeNpcById(String(target.getData('officeNpcId')??''));
        return npc&&this.uiCoordinator?this.uiCoordinator.beginNpcDialogue(npc):Promise.resolve('unavailable');
      },
      cancel:()=>this.uiCoordinator?.cancelActiveDialogue(),
    },(state,detail)=>{
      this.setStatus(detail?`${state} · ${detail}`:state);
      if(this.debug)this.drawDebug();
    });
    this.objects.forEach((sprite)=>sprite.on('pointerdown',()=>void this.selectObject(sprite)));
    this.input.on('pointerdown',(pointer:Phaser.Input.Pointer,over:Phaser.GameObjects.GameObject[])=>{if(!this.officeInputEnabled||over.length||pointer.y<74)return;const world=pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;void this.walkTo(world.x,world.y);});
    this.cursors=this.input.keyboard?.createCursorKeys(); this.debug=this.add.graphics().setDepth(20000); this.createControls(); this.drawDebug();
    const cancelConversation=(event:KeyboardEvent):void=>{if(event.key==='Escape')this.conversations.cancelActive('Conversation cancelled before dialogue opened.');};
    this.input.keyboard?.on('keydown',cancelConversation);
    const camera=this.cameras.main;camera.setBounds(0,0,this.map.worldWidth,this.map.worldHeight).startFollow(this.player,true,.12,.12).setRoundPixels(true).setZoom(1);
    this.add.text(18,86,'Click floor to pathfind · click furniture to interact · arrow keys nudge',{fontFamily:'monospace',fontSize:'14px',color:'#e2e8f0',backgroundColor:'#0f172add',padding:{x:8,y:5}}).setScrollFactor(0).setDepth(30000);
    this.game.canvas.tabIndex=0;
    this.activateUiBridge();
    this.events.on(Phaser.Scenes.Events.RESUME,this.onResume,this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{this.conversations.cancelActive('Conversation ended because the office scene changed.');this.controls?.remove();this.unregisterUiBridge?.();this.input.keyboard?.off('keydown',cancelConversation);this.events.off(Phaser.Scenes.Events.RESUME,this.onResume,this);});
  }
  update():void{
    if(!this.officeInputEnabled||this.moving||!this.cursors)return; const speed=2.2;let dx=0,dy=0;if(this.cursors.left.isDown)dx=-speed;if(this.cursors.right.isDown)dx=speed;if(this.cursors.up.isDown)dy=-speed;if(this.cursors.down.isDown)dy=speed;
    if(!dx&&!dy)return;const nx=this.player.x+dx,ny=this.player.y+dy;const cell=worldToGrid(this.map,{x:nx,y:ny});if(!this.collisions.isBlocked(cell.x,cell.y,this.player.characterId)){this.player.x=nx;this.player.y=ny;this.player.setDepth(ny+1);getCharacterController(this.player).playWalk(dy<0?(dx>=0?'ne':'nw'):(dx>=0?'se':'sw'));}
  }
  private async walkTo(x:number,y:number):Promise<void>{if(!this.officeInputEnabled||this.moving)return;this.moving=true;this.setStatus('Finding route…');const ok=await this.interactions.moveTo(this.player,x,y);this.setStatus(ok?'Destination reached':'No walkable route');this.moving=false;}
  private async selectObject(sprite:OfficeObjectSprite):Promise<void>{if(!this.officeInputEnabled||this.moving)return;this.selectedObject=sprite;this.showSelection(sprite);this.moving=true;const result=await this.interactions.interact(this.player,sprite);if(result==='Interaction already in progress')this.setStatus(result);this.moving=false;this.showSelection(sprite);this.drawDebug();}
  private async selectCharacter(character:CharacterSprite):Promise<void>{
    if(!this.officeInputEnabled||this.moving||character===this.player)return;
    this.moving=true;
    const task=(async()=>{
      try{await this.conversations.interact(this.player,character);}
      finally{this.moving=false;this.drawDebug();}
    })();
    this.activeConversation=task;
    await task;
    if(this.activeConversation===task)this.activeConversation=undefined;
  }
  private enterExternalInterview(interview:InterviewSummary):void{
    if(this.game.scene.isActive('ExternalInterviewScene'))this.game.scene.stop('ExternalInterviewScene');
    if(this.controls)this.controls.style.display='none';
    this.game.scene.start('ExternalInterviewScene',{interview,playerCharacterId:this.player.characterId});
    this.game.scene.pause('OfficeDemoScene');
  }
  private leaveExternalInterview():void{
    this.game.scene.stop('ExternalInterviewScene');
    this.game.scene.resume('OfficeDemoScene');
    if(this.controls)this.controls.style.display='';
  }
  private setExternalInterviewPhase(phase:InterviewPresentationPhase):void{
    const scene=this.game.scene.getScene('ExternalInterviewScene');
    if(scene instanceof ExternalInterviewScene&&this.game.scene.isActive('ExternalInterviewScene'))scene.setPresentationPhase(phase);
  }
  private activateUiBridge():void{
    if(!this.uiCoordinator)return;
    this.unregisterUiBridge?.();
    const bridge:OfficeUiBridge={setInputEnabled:(enabled)=>this.setOfficeInputEnabled(enabled),focusGame:()=>this.game.canvas.focus(),cancelConversation:()=>{this.conversations.cancelActive('Conversation cancelled because another interface opened.');},enterExternalInterview:(interview)=>this.enterExternalInterview(interview),leaveExternalInterview:()=>this.leaveExternalInterview(),setExternalInterviewPhase:(phase)=>this.setExternalInterviewPhase(phase)};
    this.unregisterUiBridge=this.uiCoordinator.registerOfficeBridge(bridge);
  }
  private onResume():void{if(this.controls)this.controls.style.display='';this.activateUiBridge();}
  resumeFromWorkFromHome():void{
    this.moving=false;
    this.setOfficeInputEnabled(true);
    if(this.controls)this.controls.style.display='';
    this.activateUiBridge();
    this.game.canvas.focus();
  }
  private async enterWorkFromHome():Promise<void>{
    if(this.conversations.isActive()){
      this.conversations.cancelActive('Conversation cancelled before switching to Work From Home.');
      await this.activeConversation;
    }
    if(!this.officeInputEnabled||this.moving)return;
    this.moving=true;
    await this.interactions.moveTo(this.player,this.player.x,this.player.y);
    await this.uiCoordinator?.dispatch({type:'WORKSTATION_LEFT'});
    if(this.controls)this.controls.style.display='none';
    this.setOfficeInputEnabled(false);
    this.scene.launch('WorkFromHomeScene');
    this.moving=false;
  }
  private setOfficeInputEnabled(enabled:boolean):void{
    if(this.officeInputEnabled===enabled)return;
    this.officeInputEnabled=enabled;
    this.input.enabled=enabled;
    if(this.input.keyboard)this.input.keyboard.enabled=enabled;
    if(enabled){this.tweens.resumeAll();for(const key of [this.cursors?.left,this.cursors?.right,this.cursors?.up,this.cursors?.down])key?.reset();}
    else this.tweens.pauseAll();
  }
  private drawArchitecture():void{
    const g=this.add.graphics().setDepth(9000);g.fillStyle(0x253247,1);
    for(const r of this.map.structural.wallRects)g.fillRect(r.x*32,r.y*32,r.width*32,r.height*32);
    g.lineStyle(3,0x6f8197,1);for(const r of this.map.structural.wallRects)g.strokeRect(r.x*32,r.y*32,r.width*32,r.height*32);
    for(const d of this.map.structural.doors){g.fillStyle(d.type==='main'?0x78c5cf:0xd7b46a,1);g.fillRect(d.x*32,d.y*32,32,32);g.lineStyle(2,0x152034,1).strokeRect(d.x*32+2,d.y*32+2,28,28);}
    // glass partitions make the meeting and manager rooms visibly distinct
    g.fillStyle(0x83c8d5,.55).fillRect(14*32,9*32,11*32,7).fillRect(26*32,9*32,13*32,7);
  }
  private createControls():void{
    const el=document.createElement('div');el.id='office-controls';el.innerHTML=`<strong>TECH LIFE · OFFICE FLOOR 01</strong><label>Player <select data-role="player"></select></label><label><input data-f="grid" type="checkbox"> Grid</label><label><input data-f="collisions" type="checkbox"> Collisions</label><label><input data-f="navigation" type="checkbox"> Nav</label><label><input data-f="interactions" type="checkbox" checked> Interactions</label><label><input data-f="anchors" type="checkbox"> Origins</label><label><input data-f="ids" type="checkbox"> IDs + depth</label><label><input data-f="rooms" type="checkbox" checked> Rooms</label><button type="button" data-role="wfh">Work From Home</button><button type="button" data-role="capture">Capture PNG</button><a href="?scene=characters">Character QA</a><a href="?scene=seating">Seating QA</a><a href="?scene=workstations">Perspective QA</a><span data-role="status">Ready</span><output data-role="selection">Select furniture to inspect runtime slots.</output>`;document.body.appendChild(el);this.controls=el;this.status=el.querySelector('[data-role="status"]')??undefined;this.selection=el.querySelector<HTMLOutputElement>('[data-role="selection"]')??undefined;
    el.querySelectorAll<HTMLInputElement>('input[data-f]').forEach((input)=>input.addEventListener('change',()=>{const key=input.dataset.f as keyof OfficeDebugFlags;this.flags[key]=input.checked;this.drawDebug();}));
    const select=el.querySelector<HTMLSelectElement>('[data-role="player"]');if(select){CHARACTER_IDS.forEach((id)=>select.add(new Option(id,id)));select.value=this.player.characterId;select.addEventListener('change',()=>{const url=new URL(window.location.href);url.searchParams.set('character',select.value);window.location.href=url.toString();});}
    el.querySelector<HTMLButtonElement>('[data-role="capture"]')?.addEventListener('click',()=>this.capturePreview());
    el.querySelector<HTMLButtonElement>('[data-role="wfh"]')?.addEventListener('click',()=>void this.enterWorkFromHome());
  }
  private capturePreview():void{
    this.game.renderer.snapshot((image)=>{
      if(!(image instanceof HTMLImageElement))return;
      void fetch(image.src).then((response)=>response.blob()).then((blob)=>{
        const url=URL.createObjectURL(blob);
        const link=document.createElement('a');
        link.href=url;
        link.download=`tech-life-office-${Date.now()}.png`;
        link.click();
        window.setTimeout(()=>URL.revokeObjectURL(url),0);
      });
    });
  }
  private setStatus(text:string):void{if(this.status)this.status.textContent=text;}
  private drawDebug():void{
    this.debug.clear();this.labels.forEach((l)=>l.destroy());this.labels=[];
    if(this.flags.rooms){for(const r of this.map.rooms){this.debug.lineStyle(2,Phaser.Display.Color.HexStringToColor(r.color).color,.65).strokeRect(r.x*32,r.y*32,r.width*32,r.height*32);this.labels.push(this.add.text(r.x*32+6,r.y*32+6,r.name.toUpperCase(),{fontFamily:'monospace',fontSize:'11px',color:'#ffffff',backgroundColor:'#0f1729aa',padding:{x:4,y:2}}).setDepth(19000));}}
    if(this.flags.grid){this.debug.lineStyle(1,0xffffff,.12);for(let x=0;x<=this.map.width;x++)this.debug.lineBetween(x*32,0,x*32,this.map.worldHeight);for(let y=0;y<=this.map.height;y++)this.debug.lineBetween(0,y*32,this.map.worldWidth,y*32);}
    if(this.flags.navigation){for(let y=0;y<this.map.height;y++)for(let x=0;x<this.map.width;x++){this.debug.fillStyle(this.collisions.isBlocked(x,y)?0xef4444:0x22c55e,.13).fillRect(x*32+2,y*32+2,28,28);}}
    if(this.flags.collisions){for(const o of this.objects){const r=this.collisions.collisionRect(o);if(r)this.debug.lineStyle(2,0xff3b52,.9).strokeRect(r.x,r.y,r.width,r.height);}}
    for(const o of this.objects){
      const slots=this.interactions.interactionSlotDebug(o);
      if(this.flags.interactions&&!o.officeObject.workstationId){
        for(const slot of slots){
          this.debug.fillStyle(0x38bdf8,.95).fillCircle(slot.approach.x,slot.approach.y-3,5);
          this.debug.fillStyle(slot.occupied?0xfacc15:0x22c55e,.95).fillCircle(slot.interaction.x,slot.interaction.y-3,5);
          this.drawFacingArrow(slot.interaction.x,slot.interaction.y-12,slot.facing,slot.occupied?0xfacc15:0x22c55e);
        }
      }
      if(this.flags.ids)this.labels.push(this.add.text(o.x,o.y-38,`${o.officeObject.id} · d${Math.round(o.depth)}`,{fontFamily:'monospace',fontSize:'9px',color:'#f8fafc',backgroundColor:'#0f1729cc'}).setOrigin(.5,1).setDepth(19000));
    }
    if(this.flags.interactions){
      for(const layout of this.interactions.workstationLayouts()){
        this.debug.fillStyle(0x38bdf8,.95).fillCircle(layout.approachPoint.x,layout.approachPoint.y-3,5);
        this.debug.fillStyle(0x22c55e,.95).fillCircle(layout.seatAnchor.x,layout.seatAnchor.y-3,5);
        this.debug.fillStyle(0xf97316,.95).fillCircle(layout.workTarget.x,layout.workTarget.y-3,5);
        const desk=this.objects.find((object)=>object.officeObject.id===layout.deskId);
        if(desk){
          const surface=layout.composition.tabletopAnchors;
          const monitor={x:desk.x+surface.monitor.x,y:desk.y+surface.monitor.y};
          const keyboard={x:desk.x+surface.keyboard.x,y:desk.y+surface.keyboard.y};
          this.debug.fillStyle(0x06b6d4,.95).fillCircle(monitor.x,monitor.y,4);
          this.debug.fillStyle(0x84cc16,.95).fillCircle(keyboard.x,keyboard.y,4);
          if(surface.mouse)this.debug.fillStyle(0xeab308,.95).fillCircle(desk.x+surface.mouse.x,desk.y+surface.mouse.y,3);
          const bounds=surface.tabletopBounds;
          this.debug.lineStyle(2,0xa855f7,.8).strokeRect(desk.x+bounds.x,desk.y+bounds.y,bounds.width,bounds.height);
          const front=surface.deskFrontOcclusionLine;
          this.debug.lineStyle(3,0xf43f5e,.9).lineBetween(desk.x+front.from.x,desk.y+front.from.y,desk.x+front.to.x,desk.y+front.to.y);
        }
        this.drawFacingArrow(layout.seatAnchor.x,layout.seatAnchor.y-12,layout.facing,0xf97316);
      }
      const conversation=this.conversations.debugState();
      if(conversation){
        this.debug.lineStyle(3,0xa855f7,.9).strokeCircle(conversation.destination.x,conversation.destination.y-3,13);
        this.debug.lineStyle(2,0xa855f7,.65).lineBetween(conversation.destination.x,conversation.destination.y-3,conversation.target.x,conversation.target.y-3);
        this.drawFacingArrow(conversation.destination.x,conversation.destination.y-14,conversation.playerFacing,0xc084fc);
        this.drawFacingArrow(conversation.target.x,conversation.target.y-14,conversation.targetFacing,0xf0abfc);
      }
      for(const reservation of this.collisions.reservationCells()){
        this.debug.lineStyle(3,0xfacc15,.9).strokeRect(reservation.x*32+3,reservation.y*32+3,26,26);
      }
      for(const character of this.characters){
        this.debug.lineStyle(2,character===this.player?0x60a5fa:0xec4899,.75).strokeCircle(character.x,character.y-3,11);
      }
    }
    if(this.flags.anchors){
      for(const character of this.characters)this.debug.lineStyle(2,0xfbbf24,1).lineBetween(character.x-6,character.y,character.x+6,character.y).lineBetween(character.x,character.y-6,character.x,character.y+6);
      for(const object of this.objects)this.debug.lineStyle(2,0xfbbf24,.8).lineBetween(object.x-5,object.y,object.x+5,object.y).lineBetween(object.x,object.y-5,object.x,object.y+5);
    }
  }
  private showSelection(sprite:OfficeObjectSprite):void{
    if(!this.selection)return;
    const slots=this.interactions.interactionSlotDebug(sprite);
    const summary=slots.length
      ? slots.map((slot)=>`${slot.slotId.split(':').at(-1)} ${slot.mode} ${slot.facing} A(${Math.round(slot.approach.x)},${Math.round(slot.approach.y)}) I(${Math.round(slot.interaction.x)},${Math.round(slot.interaction.y)}) ${slot.occupied?'OCCUPIED':'available'}`).join(' | ')
      : 'no interaction slots';
    const workstation=sprite.officeObject.workstationId
      ? this.interactions.workstationLayouts().find((layout)=>layout.id===sprite.officeObject.workstationId)
      : undefined;
    const calibration=workstation
      ? ` · desk ${workstation.composition.components.deskSingle} · monitor local(${workstation.composition.tabletopAnchors.monitor.x},${workstation.composition.tabletopAnchors.monitor.y}) · keyboard local(${workstation.composition.tabletopAnchors.keyboard.x},${workstation.composition.tabletopAnchors.keyboard.y})`
      : '';
    this.selection.textContent=`${sprite.officeObject.id} · ${sprite.officeObject.assetId} · ${sprite.officeObject.interaction??(sprite.officeObject.workstationId?'workstation':'decor')} · ${summary}${calibration}`;
  }
  private drawFacingArrow(x:number,y:number,direction:'se'|'sw'|'ne'|'nw',color:number):void{
    const dx=direction.endsWith('e')?14:-14;const dy=direction.startsWith('s')?14:-14;
    const endX=x+dx,endY=y+dy;
    this.debug.lineStyle(3,color,.95).lineBetween(x,y,endX,endY);
    this.debug.fillStyle(color,.95).fillTriangle(endX,endY,endX-Math.sign(dx)*8,endY,endX,endY-Math.sign(dy)*8);
  }
}

