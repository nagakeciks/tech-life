import Phaser from 'phaser';
import { getCharacterController, type CharacterSprite } from '../characters/CharacterFactory';
import { getCharacterManifest } from '../characters/CharacterRegistry';
import { leaveWorkstation as leave, runWorkstationInteraction, startTyping as type, stopTyping as stop } from '../characters/WorkstationInteraction';
import type { OfficeAssetManifest, OfficeFacing, OfficeMapData, OfficeMapObject, OfficeWorkstationComposition, ResolvedOfficeInteraction } from './OfficeTypes';
import { resolveOfficeInteraction } from './OfficeCoordinates';

export interface OfficeWorkstation {
  id: string;
  desk: OfficeMapObject;
  chair: OfficeMapObject;
  monitor?: OfficeMapObject;
  keyboard?: OfficeMapObject;
  facing: OfficeFacing;
}

export interface WorkstationLayout {
  id:string;
  deskId:string;
  chairId:string;
  monitorId?:string;
  keyboardId?:string;
  facing:OfficeFacing;
  approachPoint:{x:number;y:number};
  seatAnchor:{x:number;y:number};
  workTarget:{x:number;y:number};
  composition:OfficeWorkstationComposition;
}

export function workstationComposition(manifest:OfficeAssetManifest,orientation:string):OfficeWorkstationComposition{
  const composition=manifest.workstationLayouts.find((candidate)=>candidate.orientation===orientation);
  if(!composition)throw new Error(`Unsupported workstation orientation ${orientation}; no compatible furniture composition is registered.`);
  return composition;
}

export function collectWorkstations(objects: OfficeMapObject[]): OfficeWorkstation[] {
  const ids=new Set(objects.flatMap((o)=>o.workstationId?[o.workstationId]:[]));
  return [...ids].flatMap((id)=>{
    const members=objects.filter((o)=>o.workstationId===id);
    const chair=members.find((o)=>o.seat);
    const desk=members.find((o)=>o.assetId.startsWith('desk_single')||o.assetId.startsWith('desk_large')||o.assetId==='desk_workstation_se');
    const monitor=members.find((o)=>o.assetId.startsWith('monitor_on')||o.assetId.startsWith('monitor_off'));
    const keyboard=members.find((o)=>o.assetId.startsWith('keyboard'));
    const facing=(chair?.orientation??desk?.orientation) as OfficeFacing|undefined;
    return chair&&desk&&facing?[{id,chair,desk,monitor,keyboard,facing}]:[];
  });
}

export function resolveWorkstationInteraction(map:OfficeMapData,manifest:OfficeAssetManifest,workstation:OfficeWorkstation):ResolvedOfficeInteraction {
  const chairAsset=manifest.assets.find((asset)=>asset.assetId===workstation.chair.assetId);
  if(!chairAsset)throw new Error(`Missing chair asset ${workstation.chair.assetId} for ${workstation.id}.`);
  return resolveOfficeInteraction(map,workstation.chair,chairAsset,'sit');
}

export function resolveWorkstationLayout(map:OfficeMapData,manifest:OfficeAssetManifest,workstation:OfficeWorkstation):WorkstationLayout {
  const composition=workstationComposition(manifest,workstation.facing);
  const seat=resolveWorkstationInteraction(map,manifest,workstation);
  if(!seat.seatAnchor)throw new Error(`${workstation.id} is missing a seat anchor.`);
  const deskAsset=manifest.assets.find((asset)=>asset.assetId===workstation.desk.assetId);
  const deskTarget=deskAsset?.interactionPoints.length
    ? resolveOfficeInteraction(map,workstation.desk,deskAsset,'work').interaction
    : {x:workstation.desk.x,y:workstation.desk.y};
  const workTarget=workstation.keyboard
    ? {x:workstation.desk.x+composition.tabletopAnchors.workTarget.x,y:workstation.desk.y+composition.tabletopAnchors.workTarget.y}
    : deskTarget;
  return {
    id:workstation.id,deskId:workstation.desk.id,chairId:workstation.chair.id,
    monitorId:workstation.monitor?.id,keyboardId:workstation.keyboard?.id,
    facing:workstation.facing,approachPoint:seat.approach,seatAnchor:seat.seatAnchor,workTarget,composition
  };
}

export async function sitAtWorkstation(
  scene:Phaser.Scene,
  character:CharacterSprite,
  resolved:ResolvedOfficeInteraction,
  hooks:{onAligning?:()=>void;onSitting?:()=>void}={}
):Promise<boolean>{
  if(!resolved.seatAnchor)throw new Error(`${resolved.assetId} does not provide a seating anchor.`);
  if(resolved.facing!=='se')throw new Error(`Unsupported seated direction ${resolved.facing}; Tech Life seated art supports southeast only.`);
  const calibration=resolved.workstationCalibration;
  const targetX=calibration?resolved.furniture.x+calibration.characterOffsetX:resolved.seatAnchor.x;
  const targetY=calibration?resolved.furniture.y+calibration.characterOffsetY:resolved.seatAnchor.y;
  const sat=await runWorkstationInteraction(scene,character,{x:targetX,y:targetY,facing:'se',seatOffsetX:0,seatOffsetY:0},undefined,350,hooks);
  if(!sat)return false;
  const alignment=getCharacterManifest(scene,character.characterId).seatAlignment;
  character.setPosition(targetX+alignment.typingOffsetX,targetY+alignment.typingOffsetY);
  if(calibration)character.setScale(calibration.characterScale).setDepth(resolved.furniture.y+calibration.characterDepthOffset);
  else character.setDepth(resolved.furniture.y-1);
  getCharacterController(character).facing='se';
  return true;
}
export const startTyping=type;
export const stopTyping=stop;
export const leaveWorkstation=leave;

