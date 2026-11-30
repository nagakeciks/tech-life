import type Phaser from 'phaser';
import type { CharacterId } from '../characters/CharacterTypes';

export interface OfficePoint { x: number; y: number }
export interface OfficeGridPoint extends OfficePoint {}
export type OfficeFacing = 'se' | 'sw' | 'ne' | 'nw';
export type OfficeInteractionType =
  | 'sit' | 'work' | 'print' | 'coffee' | 'server'
  | 'water' | 'microwave' | 'fridge' | 'storage' | 'meeting' | 'waiting' | 'reception';
export type OfficeMapInteraction =
  | 'printer' | 'coffee' | 'server' | 'water' | 'microwave'
  | 'fridge' | 'storage' | 'meeting' | 'waiting' | 'reception';

export interface OfficeInteractionPoint {
  type: OfficeInteractionType;
  offsetX: number;
  offsetY: number;
  facing: OfficeFacing;
  approachX: number;
  approachY: number;
  slotId?: string;
  mode?: 'standing' | 'seated';
  capacity?: number;
}

export interface ResolvedOfficeInteraction {
  objectId: string;
  assetId: string;
  furniture: OfficePoint;
  approach: OfficePoint;
  approachCell: OfficeGridPoint;
  interaction: OfficePoint;
  seatAnchor?: OfficePoint;
  facing: OfficeInteractionPoint['facing'];
  metadata: OfficeInteractionPoint;
  workstationCalibration?: OfficeWorkstationCalibration;
}

export interface OfficeCollision {
  type: 'rectangle'; width: number; height: number; offsetX: number; offsetY: number;
}

export interface OfficeWorkstationCalibration {
  characterOffsetX:number;
  characterOffsetY:number;
  chairOffsetX:number;
  chairOffsetY:number;
  characterDepthOffset:number;
  chairBackDepthOffset:number;
  chairSeatDepthOffset:number;
  chairFrontDepthOffset:number;
  characterScale:number;
  chairLayers:{back:string;seat:string;front:string};
  measuredSeatSurface:OfficePoint;
  estimatedHipFrameOffset:OfficePoint;
  limitation?:string;
}

export interface OfficeAssetDefinition {
  assetId: string;
  category: string;
  texture: 'office_objects' | 'office_workstations_directional';
  frame: number;
  width: number;
  height: number;
  origin: OfficePoint;
  orientation: string;
  renderDepthOffset: number;
  collision: OfficeCollision | null;
  interactionPoints: OfficeInteractionPoint[];
  animationStates?: Record<string, string>;
  interactionDurationMs?: number;
  workstationCalibration?: OfficeWorkstationCalibration;
  compatibleSeatedDirections?: OfficeFacing[];
  workstationSurface?: {
    seatAnchor:OfficePoint;
    approachPoint:OfficePoint;
    monitor:OfficePoint;
    keyboard:OfficePoint;
    mouse?:OfficePoint;
    workTarget:OfficePoint;
    tabletopBounds:{x:number;y:number;width:number;height:number};
    deskFrontOcclusionLine:{from:OfficePoint;to:OfficePoint};
  };
}

export interface OfficeAssetManifest {
  version: number;
  tileSize: number;
  objectFrame: { width: number; height: number; columns: number };
  textures: { floors: string; objects: string; directionalWorkstations?: string };
  floors: Array<{ assetId: string; frame: number; width: number; height: number }>;
  assets: OfficeAssetDefinition[];
  workstationLayouts: OfficeWorkstationComposition[];
}

export interface OfficeWorkstationComposition {
  orientation: OfficeFacing;
  deskOffset: OfficePoint;
  monitorOffset: OfficePoint;
  keyboardOffset: OfficePoint;
  workTargetOffset: OfficePoint;
  tabletopAnchors: {
    seatAnchor:OfficePoint;
    approachPoint:OfficePoint;
    monitor:OfficePoint;
    keyboard:OfficePoint;
    mouse?:OfficePoint;
    workTarget:OfficePoint;
    tabletopBounds:{x:number;y:number;width:number;height:number};
    deskFrontOcclusionLine:{from:OfficePoint;to:OfficePoint};
  };
  depthOffsets: { monitor:number; desk:number; keyboard:number };
  components: {
    deskSingle:string;
    deskLarge:string;
    chair:string;
    monitorOn:string;
    monitorOff:string;
    keyboard:string;
  };
  monitorView:'back'|'back-side'|'screen-side'|'screen';
  seatedAnimationSupported:boolean;
  limitation: string;
}

export interface OfficeRoom {
  id: string; name: string; x: number; y: number; width: number; height: number; floor: number; color: string;
}

export interface OfficeMapObject {
  id: string;
  assetId: string;
  x: number;
  y: number;
  roomId: string;
  orientation: string;
  workstationId?: string;
  seat?: boolean;
  interaction?: OfficeMapInteraction;
}

export interface OfficeMapData {
  version: number;
  name: string;
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  worldWidth: number;
  worldHeight: number;
  layers: { floor: number[] };
  rooms: OfficeRoom[];
  structural: {
    wallRects: Array<{ x: number; y: number; width: number; height: number }>;
    doors: Array<{ id: string; x: number; y: number; open: boolean; type: string }>;
  };
  objects: OfficeMapObject[];
  spawn: { x: number; y: number; characterId: CharacterId };
  camera: { viewportWidth: number; viewportHeight: number; zoom: number };
}

export type OfficeObjectSprite = Phaser.GameObjects.Sprite & {
  officeObject: OfficeMapObject;
  assetDefinition: OfficeAssetDefinition;
  chairLayers?: {
    back: Phaser.GameObjects.Sprite;
    seat: Phaser.GameObjects.Sprite;
    front: Phaser.GameObjects.Sprite;
  };
};

export interface OfficeDebugFlags {
  grid: boolean; collisions: boolean; navigation: boolean; interactions: boolean; anchors: boolean; ids: boolean; rooms: boolean;
}

export type OfficeInteractionState =
  | 'Moving to workstation' | 'Preparing to sit' | 'Sitting down' | 'Typing'
  | 'Leaving workstation' | 'Moving to equipment' | 'Operating equipment' | 'Drinking coffee'
  | 'Interaction cancelled' | 'Navigation failed' | 'Idle';

