import Phaser from 'phaser';
import { getCharacterController, type CharacterSprite } from '../characters/CharacterFactory';
import type { CharacterDirection } from '../characters/CharacterTypes';
import { gridToWorld, worldToGrid } from './OfficeCoordinates';
import { OfficeCollisionManager } from './OfficeCollisionManager';
import { OfficeInteractionManager } from './OfficeInteractionManager';
import type { OfficeGridPoint, OfficeMapData, OfficePoint } from './OfficeTypes';
import { conversationCandidates, conversationDirection } from './OfficeConversationGeometry';
import type { DialogueCompletion } from '../gameplay/dialogue/DialogueTypes';

export type ConversationState='Moving to conversation'|'Talking'|'Conversation cancelled'|'Idle';
type StatusReporter=(state:ConversationState,detail?:string)=>void;

export interface OfficeConversationLifecycle {
  open(target: CharacterSprite): Promise<DialogueCompletion>;
  cancel(): void;
}

export interface ConversationDebugState {
  active:boolean;
  player:OfficePoint;
  target:OfficePoint;
  destination:OfficePoint;
  playerFacing:CharacterDirection;
  targetFacing:CharacterDirection;
  reservedCells:Array<OfficeGridPoint>;
  detail:string;
}

export class OfficeConversationManager {
  private busy=false;
  private sequence=1;
  private debug?:ConversationDebugState;
  private abortController?:AbortController;
  private cancellationDetail='Conversation was cancelled.';

  constructor(
    private readonly scene:Phaser.Scene,
    private readonly map:OfficeMapData,
    private readonly collisions:OfficeCollisionManager,
    private readonly interactions:OfficeInteractionManager,
    private readonly characters:()=>CharacterSprite[],
    private readonly lifecycle:OfficeConversationLifecycle,
    private readonly onStatus:StatusReporter=()=>undefined
  ){
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>this.cancelActive('Conversation ended because the office scene changed.'));
  }

  debugState():ConversationDebugState|undefined{return this.debug;}
  isActive():boolean{return this.busy;}

  cancelActive(detail='Conversation was cancelled.'):boolean{
    if(!this.busy)return false;
    this.cancellationDetail=detail;
    this.abortController?.abort();
    this.lifecycle.cancel();
    return true;
  }

  async interact(player:CharacterSprite,target:CharacterSprite):Promise<string>{
    if(this.busy)return 'Conversation already in progress';
    if(player===target||!player.active||!target.active)return this.cancel('Invalid conversation target.');
    this.busy=true;
    this.cancellationDetail='Conversation was cancelled.';
    const abortController=new AbortController();
    this.abortController=abortController;
    const playerAgent=this.interactions.reservationAgentId(player);
    const targetAgent=`conversation_target_${target.characterId}_${this.sequence++}`;
    const targetCell=worldToGrid(this.map,target);
    let destinationReserved=false;
    let destroyed=false;
    const onDestroyed=():void=>{destroyed=true;this.cancelActive('Conversation character was removed.');};
    player.once(Phaser.GameObjects.Events.DESTROY,onDestroyed);
    target.once(Phaser.GameObjects.Events.DESTROY,onDestroyed);
    if(!this.collisions.reserve(targetCell.x,targetCell.y,targetAgent)){
      this.busy=false;
      if(this.abortController===abortController)this.abortController=undefined;
      player.off(Phaser.GameObjects.Events.DESTROY,onDestroyed);
      target.off(Phaser.GameObjects.Events.DESTROY,onDestroyed);
      return this.cancel(`${target.characterId} is not at a reservable conversation position.`);
    }
    try{
      const occupied=this.occupiedCells(player);
      const start=worldToGrid(this.map,player);
      const candidates=conversationCandidates(targetCell,start);

      for(const candidate of candidates){
        if(destroyed||occupied.has(this.key(candidate))||this.collisions.isBlocked(candidate.x,candidate.y,playerAgent))continue;
        if(!this.collisions.reserve(candidate.x,candidate.y,playerAgent))continue;
        destinationReserved=true;
        const destination=gridToWorld(this.map,candidate);
        const playerFacing=conversationDirection(candidate,targetCell);
        const targetFacing=conversationDirection(targetCell,candidate);
        this.debug={
          active:true,player:{x:player.x,y:player.y},target:{x:target.x,y:target.y},destination,
          playerFacing,targetFacing,reservedCells:[targetCell,candidate],detail:`${target.characterId} conversation`
        };
        this.onStatus('Moving to conversation',target.characterId);
        const reached=await this.interactions.moveTo(player,destination.x,destination.y,playerFacing,abortController.signal);
        if(!reached){
          if(abortController.signal.aborted)return this.cancel(this.cancellationDetail);
          this.collisions.release(playerAgent);destinationReserved=false;continue;
        }
        if(destroyed||abortController.signal.aborted)return this.cancel(this.cancellationDetail);
        this.debug={...this.debug,player:{x:player.x,y:player.y}};
        const playerTalks=playerFacing==='se';
        const targetTalks=targetFacing==='se';
        this.playFacing(player,playerFacing,playerTalks);
        this.playFacing(target,targetFacing,targetTalks);
        const supported=playerTalks||targetTalks;
        this.onStatus('Talking',supported?target.characterId:`${target.characterId} · idle-only direction`);
        const completed=await this.lifecycle.open(target);
        if(completed!=='completed'||destroyed||abortController.signal.aborted){
          const detail=completed==='unavailable'?'No safe dialogue is available right now.':this.cancellationDetail;
          return this.cancel(detail);
        }
        this.playFacing(player,playerFacing,false);
        this.playFacing(target,targetFacing,false);
        this.debug={...this.debug,active:false,reservedCells:[]};
        this.onStatus('Idle','Conversation complete');
        return 'Idle · Conversation complete';
      }
      return this.cancel(`No reachable conversation position near ${target.characterId}.`);
    } catch(error) {
      const detail=error instanceof Error?error.message:'Conversation was interrupted.';
      return this.cancel(detail);
    } finally {
      if(destinationReserved)this.collisions.release(playerAgent);
      this.collisions.release(targetAgent);
      player.off(Phaser.GameObjects.Events.DESTROY,onDestroyed);
      target.off(Phaser.GameObjects.Events.DESTROY,onDestroyed);
      if(player.active)this.playFacing(player,getCharacterController(player).facing,false);
      if(target.active)this.playFacing(target,getCharacterController(target).facing,false);
      if(this.debug)this.debug={...this.debug,active:false,reservedCells:[]};
      if(this.abortController===abortController)this.abortController=undefined;
      this.busy=false;
    }
  }

  private occupiedCells(player:CharacterSprite):Set<string>{
    return new Set(this.characters().filter((character)=>character!==player&&character.active).map((character)=>this.key(worldToGrid(this.map,character))));
  }

  private playFacing(character:CharacterSprite,direction:CharacterDirection,talking:boolean):void{
    const controller=getCharacterController(character);
    if(talking&&direction==='se')controller.play('talking',true);
    else{
      controller.play(direction==='sw'||direction==='nw'?'idle_sw':'idle_se',true);
      controller.facing=direction;
    }
    character.setDepth(character.y+1);
  }

  private cancel(detail:string):string{this.onStatus('Conversation cancelled',detail);return `Conversation cancelled · ${detail}`;}
  private key(point:OfficeGridPoint):string{return `${point.x},${point.y}`;}
}
