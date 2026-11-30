import Phaser from 'phaser';
import { createCharacter, getCharacterController, type CharacterSprite } from '../characters/CharacterFactory';
import { characterAnimationKey, loadCharacter } from '../characters/CharacterRegistry';
import { getOfficeManifest, loadOfficeAssets, officeTextureKey } from '../office/OfficeAssetRegistry';
import type { OfficeAssetDefinition, OfficeWorkstationCalibration } from '../office/OfficeTypes';

interface CalibrationState {
  characterOffsetX:number;
  characterOffsetY:number;
  chairOffsetX:number;
  chairOffsetY:number;
  characterDepth:number;
  chairBackDepth:number;
  chairSeatDepth:number;
  chairFrontDepth:number;
  seatedFrame:number;
  characterScale:number;
  deskOffsetX:number;
  deskOffsetY:number;
  monitorOffsetX:number;
  monitorOffsetY:number;
  keyboardOffsetX:number;
  keyboardOffsetY:number;
  workTargetX:number;
  workTargetY:number;
}

type ChairLayerKey='back'|'seat'|'front';

const CHARACTER_ID='male_01' as const;
const DISPLAY_ZOOM=5;
const ANCHOR={x:500,y:570};
const DEPTH_BASE=1000;

export class SeatingCalibrationScene extends Phaser.Scene {
  private character!:CharacterSprite;
  private desk!:Phaser.GameObjects.Sprite;
  private monitor!:Phaser.GameObjects.Sprite;
  private keyboard!:Phaser.GameObjects.Sprite;
  private combinedChair!:Phaser.GameObjects.Sprite;
  private chairLayers!:Record<ChairLayerKey,Phaser.GameObjects.Sprite>;
  private markers!:Phaser.GameObjects.Graphics;
  private markerLabels:Phaser.GameObjects.Text[]=[];
  private summary!:Phaser.GameObjects.Text;
  private controls?:HTMLDivElement;
  private status?:HTMLElement;
  private transitionPlaying=false;
  private visibleLayers:Record<ChairLayerKey,boolean>={back:false,seat:false,front:false};
  private showCombined=true;
  private showMarkers=true;
  private calibration?:OfficeWorkstationCalibration;
  private state:CalibrationState={
    characterOffsetX:0,characterOffsetY:-4,chairOffsetX:0,chairOffsetY:0,
    characterDepth:-3,chairBackDepth:-3,chairSeatDepth:-2,chairFrontDepth:0,
    seatedFrame:56,characterScale:.92,
    deskOffsetX:0,deskOffsetY:-32,monitorOffsetX:0,monitorOffsetY:-64,
    keyboardOffsetX:0,keyboardOffsetY:-24,workTargetX:0,workTargetY:-24
  };

  constructor(){super('SeatingCalibrationScene');}

  preload():void{
    loadCharacter(this,CHARACTER_ID);
    loadOfficeAssets(this);
  }

  create():void{
    this.cameras.main.setBackgroundColor('#111827');
    this.drawBackdrop();
    this.calibration=this.asset('chair_office').workstationCalibration;
    this.monitor=this.createAssetSprite('monitor_on_se');
    this.keyboard=this.createAssetSprite('keyboard_se');
    this.desk=this.createAssetSprite('desk_single_se');
    this.combinedChair=this.createAssetSprite('chair_office');
    this.chairLayers={
      back:this.createAssetSprite(this.calibration?.chairLayers.back??'chair_back'),
      seat:this.createAssetSprite(this.calibration?.chairLayers.seat??'chair_seat'),
      front:this.createAssetSprite(this.calibration?.chairLayers.front??'chair_front')
    };
    this.character=createCharacter(this,CHARACTER_ID,ANCHOR.x,ANCHOR.y);
    this.character.anims.stop();
    this.character.setFrame(this.state.seatedFrame);
    this.markers=this.add.graphics().setDepth(5000);
    this.summary=this.add.text(22,92,'',{fontFamily:'Consolas, monospace',fontSize:'15px',color:'#e2e8f0',backgroundColor:'#0f172acc',padding:{x:10,y:8}}).setDepth(6000);
    this.createControls();
    this.applyLayout();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>this.controls?.remove());
  }

  update():void{
    if(this.transitionPlaying){
      const current=this.character.anims.currentFrame?.textureFrame;
      if(typeof current==='number')this.state.seatedFrame=current;
      this.updateStatus();
    }
    this.drawMarkers();
  }

  private drawBackdrop():void{
    const g=this.add.graphics().setDepth(-100);
    g.fillStyle(0x202c3e,1).fillRect(0,0,1180,760);
    const tile=40;
    for(let y=80;y<760;y+=tile)for(let x=0;x<1180;x+=tile){
      g.fillStyle(((x/tile+y/tile)%2===0)?0x29384d:0x243247,1).fillRect(x,y,tile,tile);
    }
    g.lineStyle(2,0x475569,.7).strokeRect(36,82,928,642);
    this.add.text(22,20,'TECH LIFE · SEATING CALIBRATION · 5× PIXEL-PERFECT VIEW',{fontFamily:'Consolas, monospace',fontSize:'20px',color:'#7dd3fc'}).setDepth(6000);
    this.add.text(22,53,'Solid markers = measured anchors · dashed ring = estimated anatomy',{fontFamily:'Consolas, monospace',fontSize:'14px',color:'#cbd5e1'}).setDepth(6000);
  }

  private createAssetSprite(assetId:string):Phaser.GameObjects.Sprite{
    const asset=this.asset(assetId);
    return this.add.sprite(ANCHOR.x,ANCHOR.y,officeTextureKey(asset),asset.frame)
      .setOrigin(asset.origin.x,asset.origin.y)
      .setScale(asset.width/108*DISPLAY_ZOOM,asset.height/108*DISPLAY_ZOOM);
  }

  private asset(assetId:string):OfficeAssetDefinition{
    const asset=getOfficeManifest(this).assets.find((candidate)=>candidate.assetId===assetId);
    if(!asset)throw new Error(`Missing calibration asset ${assetId}.`);
    return asset;
  }

  private applyLayout():void{
    const chairX=ANCHOR.x+this.state.chairOffsetX*DISPLAY_ZOOM;
    const chairY=ANCHOR.y+this.state.chairOffsetY*DISPLAY_ZOOM;
    const characterX=ANCHOR.x+this.state.characterOffsetX*DISPLAY_ZOOM;
    const characterY=ANCHOR.y+this.state.characterOffsetY*DISPLAY_ZOOM;
    this.monitor.setPosition(ANCHOR.x+this.state.monitorOffsetX*DISPLAY_ZOOM,ANCHOR.y+this.state.monitorOffsetY*DISPLAY_ZOOM).setDepth(DEPTH_BASE-40);
    this.desk.setPosition(ANCHOR.x+this.state.deskOffsetX*DISPLAY_ZOOM,ANCHOR.y+this.state.deskOffsetY*DISPLAY_ZOOM).setDepth(DEPTH_BASE-30);
    this.keyboard.setPosition(ANCHOR.x+this.state.keyboardOffsetX*DISPLAY_ZOOM,ANCHOR.y+this.state.keyboardOffsetY*DISPLAY_ZOOM).setDepth(DEPTH_BASE-20);
    this.combinedChair.setPosition(chairX,chairY).setDepth(DEPTH_BASE).setVisible(this.showCombined);
    this.chairLayers.back.setPosition(chairX,chairY).setDepth(DEPTH_BASE+this.state.chairBackDepth).setVisible(this.visibleLayers.back);
    this.chairLayers.seat.setPosition(chairX,chairY).setDepth(DEPTH_BASE+this.state.chairSeatDepth).setVisible(this.visibleLayers.seat);
    this.chairLayers.front.setPosition(chairX,chairY).setDepth(DEPTH_BASE+this.state.chairFrontDepth).setVisible(this.visibleLayers.front);
    this.character.setPosition(characterX,characterY).setScale(this.state.characterScale*DISPLAY_ZOOM).setDepth(DEPTH_BASE+this.state.characterDepth);
    if(!this.transitionPlaying){this.character.anims.stop();this.character.setFrame(this.state.seatedFrame);}
    this.summary.setText([
      `character offset (${this.state.characterOffsetX}, ${this.state.characterOffsetY})  scale ${this.state.characterScale.toFixed(2)}  frame ${this.state.seatedFrame}`,
      `chair offset (${this.state.chairOffsetX}, ${this.state.chairOffsetY})`,
      `desk (${this.state.deskOffsetX}, ${this.state.deskOffsetY}) · monitor (${this.state.monitorOffsetX}, ${this.state.monitorOffsetY}) · keyboard (${this.state.keyboardOffsetX}, ${this.state.keyboardOffsetY})`,
      `work target (${this.state.workTargetX}, ${this.state.workTargetY}) · facing southeast`,
      `depths back ${this.state.chairBackDepth} · seat ${this.state.chairSeatDepth} · character ${this.state.characterDepth} · front ${this.state.chairFrontDepth}`,
      `render ${this.showCombined?'combined chair':'layered chair'}${this.showCombined&&Object.values(this.visibleLayers).some(Boolean)?' + selected layers':''}`
    ]);
    this.updateStatus();
    this.drawMarkers();
  }

  private drawMarkers():void{
    this.markers.clear();
    this.markerLabels.forEach((label)=>label.destroy());
    this.markerLabels=[];
    if(!this.showMarkers)return;
    const characterOrigin={x:this.character.x,y:this.character.y};
    const hipOffset=this.calibration?.estimatedHipFrameOffset??{x:-1,y:-19};
    const seatOffset=this.calibration?.measuredSeatSurface??{x:0,y:-18};
    const hip={
      x:this.character.x+hipOffset.x*this.state.characterScale*DISPLAY_ZOOM,
      y:this.character.y+hipOffset.y*this.state.characterScale*DISPLAY_ZOOM
    };
    const chairAnchor={x:this.combinedChair.x,y:this.combinedChair.y};
    const seatCenter={
      x:chairAnchor.x+seatOffset.x*DISPLAY_ZOOM,
      y:chairAnchor.y+seatOffset.y*DISPLAY_ZOOM
    };
    const workTarget={x:ANCHOR.x+this.state.workTargetX*DISPLAY_ZOOM,y:ANCHOR.y+this.state.workTargetY*DISPLAY_ZOOM};
    this.cross(characterOrigin.x,characterOrigin.y,0xfbbf24,12);
    this.cross(chairAnchor.x,chairAnchor.y,0xe879f9,12);
    this.diamond(seatCenter.x,seatCenter.y,0x22c55e,10);
    this.dashedCircle(hip.x,hip.y,12,0xfb923c);
    this.cross(workTarget.x,workTarget.y,0x38bdf8,10);
    this.markerLabel(characterOrigin.x+15,characterOrigin.y+5,'CHAR ORIGIN · MEASURED','#fde68a');
    this.markerLabel(chairAnchor.x+15,chairAnchor.y+24,'GROUND ANCHOR · MEASURED','#f5d0fe');
    this.markerLabel(seatCenter.x+15,seatCenter.y-25,'SEAT SURFACE CENTER · MEASURED','#86efac');
    this.markerLabel(hip.x+15,hip.y-24,'HIP ~ ESTIMATED','#fdba74');
    this.markerLabel(workTarget.x+15,workTarget.y+8,'WORK TARGET · LAYOUT','#7dd3fc');
  }

  private cross(x:number,y:number,color:number,radius:number):void{
    this.markers.lineStyle(3,color,1).lineBetween(x-radius,y,x+radius,y).lineBetween(x,y-radius,x,y+radius);
  }

  private diamond(x:number,y:number,color:number,radius:number):void{
    this.markers.lineStyle(3,color,1).strokePoints([{x,y:y-radius},{x:x+radius,y},{x,y:y+radius},{x:x-radius,y}],true);
  }

  private dashedCircle(x:number,y:number,radius:number,color:number):void{
    this.markers.lineStyle(3,color,1);
    for(let i=0;i<12;i+=2){
      const a1=i/12*Math.PI*2,a2=(i+1)/12*Math.PI*2;
      this.markers.lineBetween(x+Math.cos(a1)*radius,y+Math.sin(a1)*radius,x+Math.cos(a2)*radius,y+Math.sin(a2)*radius);
    }
  }

  private markerLabel(x:number,y:number,text:string,color:string):void{
    this.markerLabels.push(this.add.text(x,y,text,{fontFamily:'Consolas, monospace',fontSize:'12px',color,backgroundColor:'#0f172add',padding:{x:4,y:2}}).setDepth(6000));
  }

  private createControls():void{
    const el=document.createElement('div');
    el.id='seating-controls';
    el.innerHTML=`
      <strong>SEATING CALIBRATION</strong>
      ${this.numberControl('Character X','characterOffsetX',-12,12,1,this.state.characterOffsetX)}
      ${this.numberControl('Character Y','characterOffsetY',-12,12,1,this.state.characterOffsetY)}
      ${this.numberControl('Chair X','chairOffsetX',-12,12,1,this.state.chairOffsetX)}
      ${this.numberControl('Chair Y','chairOffsetY',-12,12,1,this.state.chairOffsetY)}
      ${this.numberControl('Character depth','characterDepth',-10,10,1,this.state.characterDepth)}
      ${this.numberControl('Chair-back depth','chairBackDepth',-10,10,1,this.state.chairBackDepth)}
      ${this.numberControl('Chair-seat depth','chairSeatDepth',-10,10,1,this.state.chairSeatDepth)}
      ${this.numberControl('Chair-front depth','chairFrontDepth',-10,10,1,this.state.chairFrontDepth)}
      ${this.numberControl('Seated frame','seatedFrame',48,63,1,this.state.seatedFrame)}
      ${this.numberControl('Character scale','characterScale',.75,1.2,.01,this.state.characterScale)}
      ${this.numberControl('Desk X','deskOffsetX',-64,64,4,this.state.deskOffsetX)}
      ${this.numberControl('Desk Y','deskOffsetY',-64,32,4,this.state.deskOffsetY)}
      ${this.numberControl('Monitor X','monitorOffsetX',-64,96,4,this.state.monitorOffsetX)}
      ${this.numberControl('Monitor Y','monitorOffsetY',-96,32,4,this.state.monitorOffsetY)}
      ${this.numberControl('Keyboard X','keyboardOffsetX',-32,64,2,this.state.keyboardOffsetX)}
      ${this.numberControl('Keyboard Y','keyboardOffsetY',-48,16,2,this.state.keyboardOffsetY)}
      ${this.numberControl('Work target X','workTargetX',-32,64,2,this.state.workTargetX)}
      ${this.numberControl('Work target Y','workTargetY',-48,16,2,this.state.workTargetY)}
      <fieldset><legend>Chair artwork</legend>
        <label><input data-visible="combined" type="checkbox" checked> Combined chair (legacy)</label>
        <label><input data-visible="back" type="checkbox"> chair_back</label>
        <label><input data-visible="seat" type="checkbox"> chair_seat</label>
        <label><input data-visible="front" type="checkbox"> chair_front</label>
      </fieldset>
      <label><input data-role="markers" type="checkbox" checked> Anchor markers</label>
      <div class="seating-actions">
        <button type="button" data-role="legacy">Legacy preset</button>
        <button type="button" data-role="layered">Layered starter</button>
        <button type="button" data-role="workstation">SE workstation</button>
        <button type="button" data-role="transition">Test sit_down → typing</button>
        <button type="button" data-role="pause">Pause on frame</button>
        <button type="button" data-role="capture">Capture PNG</button>
      </div>
      <output data-role="status"></output>
      <a href="?scene=office">Office preview</a>
      <a href="?scene=workstations">Perspective QA</a>
    `;
    document.body.appendChild(el);
    this.controls=el;
    this.status=el.querySelector('[data-role="status"]')??undefined;
    el.querySelectorAll<HTMLInputElement>('input[data-state]').forEach((input)=>input.addEventListener('input',()=>{
      const key=input.dataset.state as keyof CalibrationState;
      this.state={...this.state,[key]:Number(input.value)};
      this.transitionPlaying=false;
      this.applyLayout();
    }));
    el.querySelectorAll<HTMLInputElement>('input[data-visible]').forEach((input)=>input.addEventListener('change',()=>{
      const key=input.dataset.visible;
      if(key==='combined')this.showCombined=input.checked;
      else if(key==='back'||key==='seat'||key==='front')this.visibleLayers[key]=input.checked;
      this.applyLayout();
    }));
    el.querySelector<HTMLInputElement>('[data-role="markers"]')?.addEventListener('change',(event)=>{this.showMarkers=(event.currentTarget as HTMLInputElement).checked;this.drawMarkers();});
    el.querySelector<HTMLButtonElement>('[data-role="legacy"]')?.addEventListener('click',()=>this.applyPreset('legacy'));
    el.querySelector<HTMLButtonElement>('[data-role="layered"]')?.addEventListener('click',()=>this.applyPreset('layered'));
    el.querySelector<HTMLButtonElement>('[data-role="workstation"]')?.addEventListener('click',()=>this.applyWorkstationPreset());
    el.querySelector<HTMLButtonElement>('[data-role="transition"]')?.addEventListener('click',()=>this.playTransition());
    el.querySelector<HTMLButtonElement>('[data-role="pause"]')?.addEventListener('click',()=>this.pauseOnFrame());
    el.querySelector<HTMLButtonElement>('[data-role="capture"]')?.addEventListener('click',()=>this.capturePreview());
  }

  private numberControl(label:string,key:keyof CalibrationState,min:number,max:number,step:number,value:number):string{
    return `<label>${label}<input data-state="${key}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
  }

  private applyPreset(name:'legacy'|'layered'):void{
    this.transitionPlaying=false;
    if(name==='legacy'){
      this.state={...this.state,characterOffsetX:0,characterOffsetY:-4,chairOffsetX:0,chairOffsetY:0,characterDepth:-3,chairBackDepth:-3,chairSeatDepth:-2,chairFrontDepth:0,seatedFrame:56,characterScale:.92};
      this.showCombined=true;this.visibleLayers={back:false,seat:false,front:false};
    }else{
      const c=this.calibration;
      this.state={
        ...this.state,
        characterOffsetX:c?.characterOffsetX??0,characterOffsetY:c?.characterOffsetY??0,
        chairOffsetX:c?.chairOffsetX??0,chairOffsetY:c?.chairOffsetY??0,
        characterDepth:c?.characterDepthOffset??-1,chairBackDepth:c?.chairBackDepthOffset??-3,
        chairSeatDepth:c?.chairSeatDepthOffset??-2,chairFrontDepth:c?.chairFrontDepthOffset??-2,
        seatedFrame:56,characterScale:c?.characterScale??.92
      };
      this.showCombined=false;this.visibleLayers={back:true,seat:true,front:true};
    }
    this.syncControls();
    this.applyLayout();
  }

  private applyWorkstationPreset():void{
    this.applyPreset('layered');
    const layout=getOfficeManifest(this).workstationLayouts.find((candidate)=>candidate.orientation==='se');
    if(!layout)throw new Error('Missing southeast directional workstation layout.');
    this.state={
      ...this.state,
      deskOffsetX:layout.deskOffset.x,deskOffsetY:layout.deskOffset.y,
      monitorOffsetX:layout.monitorOffset.x,monitorOffsetY:layout.monitorOffset.y,
      keyboardOffsetX:layout.keyboardOffset.x,keyboardOffsetY:layout.keyboardOffset.y,
      workTargetX:layout.workTargetOffset.x,workTargetY:layout.workTargetOffset.y
    };
    this.syncControls();
    this.applyLayout();
  }

  private syncControls():void{
    if(!this.controls)return;
    this.controls.querySelectorAll<HTMLInputElement>('input[data-state]').forEach((input)=>{const key=input.dataset.state as keyof CalibrationState;input.value=String(this.state[key]);});
    this.controls.querySelectorAll<HTMLInputElement>('input[data-visible]').forEach((input)=>{
      const key=input.dataset.visible;
      input.checked=key==='combined'?this.showCombined:(key==='back'||key==='seat'||key==='front'?this.visibleLayers[key]:false);
    });
  }

  private playTransition():void{
    const controller=getCharacterController(this.character);
    controller.seated=false;
    this.transitionPlaying=true;
    controller.play('sit_down',true);
    const typingKey=characterAnimationKey(CHARACTER_ID,'typing');
    this.character.once(Phaser.Animations.Events.ANIMATION_START,(animation:Phaser.Animations.Animation)=>{
      if(animation.key===typingKey)this.state.seatedFrame=56;
    });
    this.updateStatus();
  }

  private pauseOnFrame():void{
    this.transitionPlaying=false;
    this.character.anims.stop();
    this.character.setFrame(this.state.seatedFrame);
    this.updateStatus();
  }

  private updateStatus():void{
    if(!this.status)return;
    const animation=this.character.anims.currentAnim?.key??'manual frame';
    this.status.textContent=`${this.transitionPlaying?animation:'manual'} · frame ${this.state.seatedFrame}`;
  }

  private capturePreview():void{
    this.game.renderer.snapshot((image)=>{
      if(!(image instanceof HTMLImageElement))return;
      void fetch(image.src).then((response)=>response.blob()).then((blob)=>{
        const url=URL.createObjectURL(blob);
        const link=document.createElement('a');
        link.href=url;
        link.download=`tech-life-seating-calibration-${Date.now()}.png`;
        link.click();
        window.setTimeout(()=>URL.revokeObjectURL(url),0);
      });
    });
  }
}
