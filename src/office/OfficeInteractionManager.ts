import Phaser from 'phaser';
import { characterAnimationKey } from '../characters/CharacterRegistry';
import type { CharacterSprite } from '../characters/CharacterFactory';
import { getCharacterController } from '../characters/CharacterFactory';
import type { CharacterAnimationName, CharacterDirection } from '../characters/CharacterTypes';
import type {
  OfficeAssetManifest,
  OfficeInteractionState,
  OfficeMapData,
  OfficeObjectSprite,
  ResolvedOfficeInteraction
} from './OfficeTypes';
import { gridToWorld, resolveOfficeInteractionPoint, resolveReachableOfficeInteraction, worldToGrid } from './OfficeCoordinates';
import { OfficeCollisionManager } from './OfficeCollisionManager';
import { OfficeInteractionSlotRegistry } from './OfficeInteractionSlotRegistry';
import { OfficePathfinder } from './OfficePathfinding';
import { swapOfficeObjectState } from './OfficeFurnitureFactory';
import {
  collectWorkstations,
  leaveWorkstation,
  resolveWorkstationInteraction,
  resolveWorkstationLayout,
  sitAtWorkstation,
  startTyping,
  type OfficeWorkstation,
  type WorkstationLayout
} from './OfficeWorkstation';

type StatusReporter = (state:OfficeInteractionState,detail?:string)=>void;

export interface OfficeInteractionSlotDebug {
  slotId:string;
  approach:ResolvedOfficeInteraction['approach'];
  interaction:ResolvedOfficeInteraction['interaction'];
  facing:ResolvedOfficeInteraction['facing'];
  mode:'standing'|'seated';
  occupied:boolean;
}

export class OfficeInteractionManager {
  private readonly pathfinder: OfficePathfinder;
  private readonly workstations: OfficeWorkstation[];
  private readonly workstationOccupants=new Map<string,CharacterSprite>();
  private readonly activeWorkstationByCharacter=new WeakMap<CharacterSprite,string>();
  private readonly interactionSlots=new OfficeInteractionSlotRegistry<CharacterSprite>();
  private readonly agentIds=new WeakMap<CharacterSprite,string>();
  private nextAgentId=1;
  private busy=false;

  constructor(
    private scene:Phaser.Scene,
    private map:OfficeMapData,
    private manifest:OfficeAssetManifest,
    private readonly collisions:OfficeCollisionManager,
    private readonly onStatus:StatusReporter=()=>undefined
  ){
    this.pathfinder=new OfficePathfinder(collisions);
    this.workstations=collectWorkstations(map.objects);
  }

  resolveTarget(target:OfficeObjectSprite):ResolvedOfficeInteraction|undefined {
    return this.resolveTargets(target)[0];
  }

  resolveTargets(target:OfficeObjectSprite):ResolvedOfficeInteraction[] {
    const workstationId=target.officeObject.workstationId;
    if(workstationId){
      const workstation=this.workstations.find((candidate)=>candidate.id===workstationId);
      return workstation?[this.makeReachable(resolveWorkstationInteraction(this.map,this.manifest,workstation))]:[];
    }
    return target.assetDefinition.interactionPoints.map((metadata)=>
      this.makeReachable(resolveOfficeInteractionPoint(this.map,target.officeObject,target.assetDefinition,metadata))
    );
  }

  interactionSlotDebug(target:OfficeObjectSprite):OfficeInteractionSlotDebug[]{
    return this.resolveTargets(target).map((resolved,index)=>{
      const slotId=this.slotKey(target,resolved,index);
      return {slotId,approach:resolved.approach,interaction:resolved.interaction,facing:resolved.facing,mode:resolved.metadata.mode??'standing',occupied:this.interactionSlots.occupied(slotId)};
    });
  }

  workstationLayouts():WorkstationLayout[]{
    return this.workstations.map((workstation)=>{
      const layout=resolveWorkstationLayout(this.map,this.manifest,workstation);
      const reachable=this.makeReachable(resolveWorkstationInteraction(this.map,this.manifest,workstation));
      return {...layout,approachPoint:reachable.approach,seatAnchor:reachable.seatAnchor??layout.seatAnchor};
    });
  }

  reservationAgentId(character:CharacterSprite):string{return this.agentId(character);}

  async moveTo(character:CharacterSprite,x:number,y:number,facing?:CharacterDirection,signal?:AbortSignal):Promise<boolean>{
    if(signal?.aborted)return false;
    const leftSeat=await this.leaveBeforeMovement(character);
    if(!leftSeat||signal?.aborted)return false;
    return this.moveUnseatedTo(character,x,y,facing,signal);
  }

  private async moveUnseatedTo(character:CharacterSprite,x:number,y:number,facing?:CharacterDirection,signal?:AbortSignal):Promise<boolean>{
    if(signal?.aborted)return false;
    const start=worldToGrid(this.map,{x:character.x,y:character.y});
    const goal=worldToGrid(this.map,{x,y});
    const path=this.pathfinder.findPath(start,goal,this.agentId(character));
    if(!path.length)return false;
    for(const node of path.slice(1)){
      if(signal?.aborted)return false;
      const next=gridToWorld(this.map,node);
      const controller=getCharacterController(character);
      controller.playWalk(this.directionForDelta(next.x-character.x,next.y-character.y));
      const completed=await this.tweenCharacter(character,next.x,next.y,110,signal);
      if(!completed)return false;
    }
    this.faceCharacter(character,facing??getCharacterController(character).facing);
    return true;
  }

  async interact(character:CharacterSprite,target:OfficeObjectSprite):Promise<string>{
    if(this.busy)return 'Interaction already in progress';
    this.busy=true;
    try{
      const workstationId=target.officeObject.workstationId;
      if(workstationId){
        const workstation=this.workstations.find((candidate)=>candidate.id===workstationId);
        if(!workstation)return this.fail('Navigation failed',`Workstation ${workstationId} is incomplete.`);
        return await this.interactWithWorkstation(character,workstation);
      }
      const resolved=this.resolveTargets(target);
      if(!resolved.length)return this.fail('Navigation failed',`${target.officeObject.assetId} has no interaction point.`);
      return await this.interactWithEquipment(character,target,resolved);
    } catch(error){
      const message=error instanceof Error?error.message:String(error);
      return this.fail('Interaction cancelled',message);
    } finally {this.busy=false;}
  }

  private async interactWithWorkstation(character:CharacterSprite,workstation:OfficeWorkstation):Promise<string>{
    const controller=getCharacterController(character);
    if(controller.seated){
      const activeId=this.activeWorkstationByCharacter.get(character);
      const left=await this.leaveBeforeMovement(character);
      if(!left)return this.fail('Navigation failed',`Could not leave ${activeId??'the current workstation'}.`);
      if(activeId===workstation.id){
        this.report('Idle',`Left ${workstation.id}`);
        return `Idle · Left ${workstation.id}`;
      }
    }

    const occupant=this.workstationOccupants.get(workstation.id);
    if(occupant&&occupant!==character)return this.fail('Navigation failed',`${workstation.id} is occupied.`);
    const resolved=this.makeReachable(resolveWorkstationInteraction(this.map,this.manifest,workstation));
    const agentId=this.agentId(character);
    if(!this.collisions.reserve(resolved.approachCell.x,resolved.approachCell.y,agentId))return this.fail('Navigation failed',`${workstation.id} approach is reserved.`);
    this.report('Moving to workstation',workstation.id);
    try{
      const reached=await this.moveTo(character,resolved.approach.x,resolved.approach.y,resolved.facing);
      if(!reached)return this.fail('Navigation failed',`No route to ${workstation.id}.`);
      this.report('Preparing to sit',workstation.id);
      const sat=await sitAtWorkstation(this.scene,character,resolved,{
        onAligning:()=>this.report('Preparing to sit',workstation.id),
        onSitting:()=>this.report('Sitting down',workstation.id)
      });
      if(!sat)return this.fail('Interaction cancelled',`Sitting at ${workstation.id} was interrupted.`);
      this.workstationOccupants.set(workstation.id,character);
      this.activeWorkstationByCharacter.set(character,workstation.id);
      startTyping(character);
      this.report('Typing',workstation.id);
      return `Typing · ${workstation.id}`;
    } finally {this.collisions.release(agentId);}
  }

  private async interactWithEquipment(character:CharacterSprite,target:OfficeObjectSprite,candidates:ResolvedOfficeInteraction[]):Promise<string>{
    const agentId=this.agentId(character);
    const ordered=[...candidates].sort((a,b)=>Math.hypot(character.x-a.approach.x,character.y-a.approach.y)-Math.hypot(character.x-b.approach.x,character.y-b.approach.y));
    let selected:ResolvedOfficeInteraction|undefined;
    let selectedSlot='';
    for(const candidate of ordered){
      const index=candidates.indexOf(candidate);
      const slotId=this.slotKey(target,candidate,index);
      if(!this.interactionSlots.claim(slotId,character))continue;
      if(!this.collisions.reserve(candidate.approachCell.x,candidate.approachCell.y,agentId)){
        this.interactionSlots.releaseSlot(slotId,character);
        continue;
      }
      selected=candidate;selectedSlot=slotId;break;
    }
    if(!selected)return this.fail('Navigation failed',`No available interaction slot for ${target.officeObject.assetId}.`);
    const resolved=selected;
    const onDestroyed=():void=>{this.interactionSlots.release(character);this.collisions.release(agentId);};
    character.once(Phaser.GameObjects.Events.DESTROY,onDestroyed);
    target.once(Phaser.GameObjects.Events.DESTROY,onDestroyed);
    try{
      const leftSeat=await this.leaveBeforeMovement(character);
      if(!leftSeat)return this.fail('Navigation failed','Could not leave the current workstation.');
      this.report('Moving to equipment',`${target.officeObject.assetId} · ${resolved.metadata.slotId??'primary'}`);
      const reached=await this.moveUnseatedTo(character,resolved.approach.x,resolved.approach.y,resolved.facing);
      if(!reached)return this.fail('Navigation failed',`No route to ${target.officeObject.assetId}.`);
      this.faceCharacter(character,resolved.facing);
      this.report('Operating equipment',`${target.officeObject.assetId} · ${resolved.metadata.slotId??'primary'}`);
      swapOfficeObjectState(this.scene,target,'active');
      const duration=target.assetDefinition.interactionDurationMs??750;
      if(target.officeObject.interaction==='server'&&resolved.facing==='se')getCharacterController(character).play('talking',true);
      const completed=await this.waitForSceneDelay(duration);
      if(target.active)target.setFrame(target.assetDefinition.frame);
      if(!completed)return this.fail('Interaction cancelled',`${target.officeObject.assetId} was interrupted.`);

      if(target.officeObject.interaction==='coffee'){
        this.report('Drinking coffee',character.characterId);
        const drank=await this.playAnimationToCompletion(character,'drink_coffee');
        if(!drank)return this.fail('Interaction cancelled','Coffee animation was interrupted.');
        this.faceCharacter(character,resolved.facing);
        this.report('Idle','Coffee brewed and enjoyed');
        return 'Idle · Coffee brewed and enjoyed';
      }

      this.faceCharacter(character,resolved.facing);
      const detail=this.equipmentCompletionDetail(target);
      this.report('Idle',detail);
      return `Idle · ${detail}`;
    } finally {
      if(target.active)target.setFrame(target.assetDefinition.frame);
      this.interactionSlots.releaseSlot(selectedSlot,character);
      this.collisions.release(agentId);
      character.off(Phaser.GameObjects.Events.DESTROY,onDestroyed);
      target.off(Phaser.GameObjects.Events.DESTROY,onDestroyed);
    }
  }

  private faceCharacter(character:CharacterSprite,facing:CharacterDirection):void {
    const controller=getCharacterController(character);
    controller.play(facing==='sw'||facing==='nw'?'idle_sw':'idle_se',true);
    controller.facing=facing;
  }

  private directionForDelta(deltaX:number,deltaY:number):CharacterDirection {
    if(deltaY<=0)return deltaX>=0?'ne':'nw';
    return deltaX>=0?'se':'sw';
  }

  private tweenCharacter(character:CharacterSprite,x:number,y:number,duration:number,signal?:AbortSignal):Promise<boolean>{
    return new Promise((resolve)=>{
      if(signal?.aborted){resolve(false);return;}
      let settled=false;
      const finish=(value:boolean):void=>{if(settled)return;settled=true;this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN,onShutdown);signal?.removeEventListener('abort',onAbort);resolve(value);};
      const onShutdown=():void=>{tween.stop();finish(false);};
      const onAbort=():void=>{tween.stop();finish(false);};
      const tween=this.scene.tweens.add({targets:character,x,y,duration,ease:'Linear',onUpdate:()=>character.setDepth(character.y+1),onComplete:()=>finish(true)});
      this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN,onShutdown);
      signal?.addEventListener('abort',onAbort,{once:true});
    });
  }

  private waitForSceneDelay(duration:number):Promise<boolean>{
    return new Promise((resolve)=>{
      let settled=false;
      const finish=(value:boolean):void=>{if(settled)return;settled=true;this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN,onShutdown);resolve(value);};
      const onShutdown=():void=>{timer.remove(false);finish(false);};
      const timer=this.scene.time.delayedCall(duration,()=>finish(true));
      this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN,onShutdown);
    });
  }

  private playAnimationToCompletion(character:CharacterSprite,animation:CharacterAnimationName):Promise<boolean>{
    return new Promise((resolve)=>{
      const expected=characterAnimationKey(character.characterId,animation);let settled=false;
      const finish=(value:boolean):void=>{if(settled)return;settled=true;character.off(Phaser.Animations.Events.ANIMATION_COMPLETE,onComplete);this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN,onShutdown);resolve(value);};
      const onComplete=(completed:Phaser.Animations.Animation):void=>{if(completed.key===expected)finish(true);};
      const onShutdown=():void=>finish(false);
      character.on(Phaser.Animations.Events.ANIMATION_COMPLETE,onComplete);
      this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN,onShutdown);
      getCharacterController(character).play(animation,true);
    });
  }

  private fail(state:'Interaction cancelled'|'Navigation failed',detail:string):string {this.report(state,detail);return `${state} · ${detail}`;}
  private report(state:OfficeInteractionState,detail?:string):void {this.onStatus(state,detail);}
  private async leaveBeforeMovement(character:CharacterSprite):Promise<boolean> {
    const controller=getCharacterController(character);
    if(!controller.seated)return true;
    const activeId=this.activeWorkstationByCharacter.get(character);
    const activeWorkstation=this.workstations.find((candidate)=>candidate.id===activeId);
    this.report('Leaving workstation',activeId??character.characterId);
    await leaveWorkstation(character);
    this.activeWorkstationByCharacter.delete(character);
    if(activeId&&this.workstationOccupants.get(activeId)===character)this.workstationOccupants.delete(activeId);
    if(!activeWorkstation)return true;
    const resolved=this.makeReachable(resolveWorkstationInteraction(this.map,this.manifest,activeWorkstation));
    return this.moveUnseatedTo(character,resolved.approach.x,resolved.approach.y,resolved.facing);
  }
  private makeReachable(resolved:ResolvedOfficeInteraction):ResolvedOfficeInteraction {
    return resolveReachableOfficeInteraction(this.map,resolved,(cell)=>this.collisions.isStaticBlocked(cell.x,cell.y));
  }
  private slotKey(target:OfficeObjectSprite,resolved:ResolvedOfficeInteraction,index:number):string {
    return `${target.officeObject.id}:${resolved.metadata.slotId??`${resolved.metadata.type}_${index}`}`;
  }
  private equipmentCompletionDetail(target:OfficeObjectSprite):string {
    switch(target.officeObject.interaction){
      case 'printer':return 'Print job completed';
      case 'server':return 'Server diagnostics: all systems nominal';
      case 'meeting':return 'Meeting position joined';
      case 'waiting':return 'Waiting position checked';
      case 'reception':return 'Reception service completed';
      case 'water':return 'Water dispensed';
      case 'microwave':return 'Microwave cycle checked';
      case 'fridge':return 'Refrigerator inspected';
      case 'storage':return 'Storage accessed';
      default:return `${target.officeObject.assetId} inspected`;
    }
  }
  private agentId(character:CharacterSprite):string {
    const existing=this.agentIds.get(character);if(existing)return existing;
    const id=`${character.characterId}_${this.nextAgentId++}`;this.agentIds.set(character,id);return id;
  }
}
