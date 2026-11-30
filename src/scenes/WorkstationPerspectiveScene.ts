import Phaser from 'phaser';
import { createCharacter, type CharacterSprite } from '../characters/CharacterFactory';
import { loadCharacter } from '../characters/CharacterRegistry';
import { getOfficeManifest, loadOfficeAssets, officeTextureKey } from '../office/OfficeAssetRegistry';
import type { OfficeAssetDefinition, OfficeFacing, OfficeWorkstationComposition } from '../office/OfficeTypes';

const DIRECTIONS:OfficeFacing[]=['se','sw','ne','nw'];
const DIRECTION_LABELS:Record<OfficeFacing,string>={
  se:'SE · +X +Y',sw:'SW · −X +Y',ne:'NE · +X −Y',nw:'NW · −X −Y'
};

export class WorkstationPerspectiveScene extends Phaser.Scene {
  private controls?:HTMLDivElement;
  private rendered:Phaser.GameObjects.GameObject[]=[];
  private selected:'all'|OfficeFacing='all';
  private deskSize:'single'|'large'='single';
  private monitorState:'on'|'off'='on';

  constructor(){super('WorkstationPerspectiveScene');}

  preload():void{
    loadCharacter(this,'male_01');
    loadOfficeAssets(this);
  }

  create():void{
    this.cameras.main.setBackgroundColor('#101827');
    this.drawBackground();
    this.createControls();
    this.renderWorkstations();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>this.controls?.remove());
  }

  private drawBackground():void{
    const graphics=this.add.graphics().setDepth(-1000);
    graphics.fillStyle(0x101827,1).fillRect(0,0,1180,760);
    for(let y=80;y<760;y+=32)for(let x=0;x<1180;x+=32){
      graphics.fillStyle(((x/32+y/32)%2===0)?0x1b293b:0x172435,1).fillRect(x,y,32,32);
    }
    this.add.text(18,18,'TECH LIFE · WORKSTATION PERSPECTIVE QA',{fontFamily:'Consolas, monospace',fontSize:'20px',color:'#7dd3fc'}).setDepth(9000);
    this.add.text(18,48,'Direction = seated user facing in screen space. Component anchors are asset origins; monitor Y includes desktop mounting height.',{fontFamily:'Consolas, monospace',fontSize:'12px',color:'#cbd5e1'}).setDepth(9000);
  }

  private renderWorkstations():void{
    this.rendered.forEach((object)=>object.destroy());
    this.rendered=[];
    const layouts=getOfficeManifest(this).workstationLayouts;
    const shown=this.selected==='all'?DIRECTIONS:[this.selected];
    const cardWidth=this.selected==='all'?285:560;
    const scale=this.selected==='all'?1.55:2.65;
    shown.forEach((direction,index)=>{
      const layout=layouts.find((candidate)=>candidate.orientation===direction);
      if(!layout)return;
      const centerX=this.selected==='all'?145+index*cardWidth:390;
      const anchorY=this.selected==='all'?510:550;
      this.renderCard(layout,centerX,anchorY,scale,this.selected==='all'?265:540);
    });
  }

  private renderCard(layout:OfficeWorkstationComposition,anchorX:number,anchorY:number,scale:number,width:number):void{
    const base=1000+DIRECTIONS.indexOf(layout.orientation)*100;
    const left=anchorX-width/2;
    const panel=this.add.rectangle(anchorX,400,width,600,0x0f172a,.74).setStrokeStyle(2,layout.seatedAnimationSupported?0x38bdf8:0xf59e0b,.8).setDepth(-20);
    this.rendered.push(panel);
    this.pushText(left+10,104,DIRECTION_LABELS[layout.orientation],16,layout.seatedAnimationSupported?'#7dd3fc':'#fbbf24');
    this.pushText(left+10,130,`monitor camera view: ${layout.monitorView}`,12,'#d8b4fe');
    this.pushText(left+10,150,layout.seatedAnimationSupported?'SUPPORTED SEATED/TYPING':'UNSUPPORTED CHARACTER DIRECTION',11,layout.seatedAnimationSupported?'#86efac':'#fca5a5');

    const deskId=this.deskSize==='large'?layout.components.deskLarge:layout.components.deskSingle;
    const monitorId=this.monitorState==='on'?layout.components.monitorOn:layout.components.monitorOff;
    const deskX=anchorX+layout.deskOffset.x*scale,deskY=anchorY+layout.deskOffset.y*scale;
    if(layout.orientation==='se')this.addLayeredChair(anchorX,anchorY,scale,base);
    else this.addAsset(layout.components.chair,anchorX,anchorY,scale,base-1);
    this.addAsset(monitorId,deskX+layout.tabletopAnchors.monitor.x*scale,deskY+layout.tabletopAnchors.monitor.y*scale,scale,base+layout.depthOffsets.monitor);
    this.addAsset(deskId,deskX,deskY,scale,base+layout.depthOffsets.desk);
    this.addAsset(layout.components.keyboard,deskX+layout.tabletopAnchors.keyboard.x*scale,deskY+layout.tabletopAnchors.keyboard.y*scale,scale,base+layout.depthOffsets.keyboard);

    if(layout.seatedAnimationSupported){
      const character=createCharacter(this,'male_01',anchorX,anchorY) as CharacterSprite;
      character.anims.stop();character.setFrame(56).setScale(.92*scale).setDepth(base-1);
      this.rendered.push(character);
    }
    const marker=this.add.graphics().setDepth(8000);
    const targetX=deskX+layout.tabletopAnchors.workTarget.x*scale,targetY=deskY+layout.tabletopAnchors.workTarget.y*scale;
    marker.lineStyle(2,0xfb923c,1).strokeCircle(targetX,targetY,7).lineBetween(anchorX,anchorY,targetX,targetY);
    const vector={se:{x:1,y:1},sw:{x:-1,y:1},ne:{x:1,y:-1},nw:{x:-1,y:-1}}[layout.orientation];
    marker.lineStyle(3,0x22d3ee,1).lineBetween(anchorX,anchorY,anchorX+vector.x*22,anchorY+vector.y*22);
    this.rendered.push(marker);
    this.pushText(left+10,658,`desk ${deskId}\nmonitor ${monitorId}\nkeyboard ${layout.components.keyboard}\nchair ${layout.orientation==='se'?'chair_office · calibrated layers':layout.components.chair}`,10,'#cbd5e1');
  }

  private addLayeredChair(x:number,y:number,scale:number,base:number):void{
    const calibration=this.asset('chair_office').workstationCalibration;
    if(!calibration){this.addAsset('chair_office',x,y,scale,base-1);return;}
    this.addAsset(calibration.chairLayers.back,x,y,scale,base+calibration.chairBackDepthOffset);
    this.addAsset(calibration.chairLayers.seat,x,y,scale,base+calibration.chairSeatDepthOffset);
    this.addAsset(calibration.chairLayers.front,x,y,scale,base+calibration.chairFrontDepthOffset);
  }

  private addAsset(assetId:string,x:number,y:number,scale:number,depth:number):void{
    const asset=this.asset(assetId);
    const sprite=this.add.sprite(x,y,officeTextureKey(asset),asset.frame)
      .setOrigin(asset.origin.x,asset.origin.y)
      .setScale(asset.width/108*scale,asset.height/108*scale)
      .setDepth(depth);
    this.rendered.push(sprite);
  }

  private asset(assetId:string):OfficeAssetDefinition{
    const asset=getOfficeManifest(this).assets.find((candidate)=>candidate.assetId===assetId);
    if(!asset)throw new Error(`Missing workstation perspective asset ${assetId}.`);
    return asset;
  }

  private pushText(x:number,y:number,text:string,size:number,color:string):void{
    const label=this.add.text(x,y,text,{fontFamily:'Consolas, monospace',fontSize:`${size}px`,color,wordWrap:{width:260}}).setDepth(9000);
    this.rendered.push(label);
  }

  private createControls():void{
    const controls=document.createElement('div');
    controls.id='perspective-controls';
    controls.innerHTML=`<strong>WORKSTATION QA</strong>
      <label>View <select data-role="direction"><option value="all">All directions</option><option value="se">SE</option><option value="sw">SW</option><option value="ne">NE</option><option value="nw">NW</option></select></label>
      <label>Desk <select data-role="desk"><option value="single">Single</option><option value="large">Large</option></select></label>
      <label>Monitor <select data-role="monitor"><option value="on">On</option><option value="off">Off</option></select></label>
      <button type="button" data-role="capture">Capture PNG</button>
      <a href="?scene=office">Office</a><a href="?scene=seating">Seating calibration</a>`;
    document.body.appendChild(controls);this.controls=controls;
    controls.querySelector<HTMLSelectElement>('[data-role="direction"]')?.addEventListener('change',(event)=>{this.selected=(event.currentTarget as HTMLSelectElement).value as 'all'|OfficeFacing;this.renderWorkstations();});
    controls.querySelector<HTMLSelectElement>('[data-role="desk"]')?.addEventListener('change',(event)=>{this.deskSize=(event.currentTarget as HTMLSelectElement).value as 'single'|'large';this.renderWorkstations();});
    controls.querySelector<HTMLSelectElement>('[data-role="monitor"]')?.addEventListener('change',(event)=>{this.monitorState=(event.currentTarget as HTMLSelectElement).value as 'on'|'off';this.renderWorkstations();});
    controls.querySelector<HTMLButtonElement>('[data-role="capture"]')?.addEventListener('click',()=>this.capture());
  }

  private capture():void{
    this.game.renderer.snapshot((image)=>{
      if(!(image instanceof HTMLImageElement))return;
      void fetch(image.src).then((response)=>response.blob()).then((blob)=>{
        const url=URL.createObjectURL(blob),link=document.createElement('a');
        link.href=url;link.download=`tech-life-workstation-perspective-${Date.now()}.png`;link.click();
        window.setTimeout(()=>URL.revokeObjectURL(url),0);
      });
    });
  }
}
