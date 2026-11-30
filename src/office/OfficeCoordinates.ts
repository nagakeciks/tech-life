import Phaser from 'phaser';
import type {
  OfficeAssetDefinition,
  OfficeCollision,
  OfficeGridPoint,
  OfficeInteractionType,
  OfficeMapData,
  OfficeMapObject,
  OfficePoint,
  ResolvedOfficeInteraction
} from './OfficeTypes';

const CELL_EDGE_EPSILON = 0.001;

export function gridToWorld(map: Pick<OfficeMapData,'tileWidth'|'tileHeight'>, cell: OfficeGridPoint): OfficePoint {
  return { x: cell.x*map.tileWidth+map.tileWidth/2, y: (cell.y+1)*map.tileHeight };
}

export function worldToGrid(map: Pick<OfficeMapData,'tileWidth'|'tileHeight'>, point: OfficePoint): OfficeGridPoint {
  return { x: Math.floor(point.x/map.tileWidth), y: Math.floor((point.y-CELL_EDGE_EPSILON)/map.tileHeight) };
}

export function collisionRectForObject(object: Pick<OfficeMapObject,'x'|'y'>, collision: OfficeCollision): Phaser.Geom.Rectangle {
  return new Phaser.Geom.Rectangle(
    object.x-collision.width/2+collision.offsetX,
    object.y-collision.height+collision.offsetY,
    collision.width,
    collision.height
  );
}

export function gridCellsForRect(map: Pick<OfficeMapData,'tileWidth'|'tileHeight'|'width'|'height'>, rect: Pick<Phaser.Geom.Rectangle,'x'|'y'|'width'|'height'>): OfficeGridPoint[] {
  const minX=Math.max(0,Math.floor(rect.x/map.tileWidth));
  const maxX=Math.min(map.width-1,Math.floor((rect.x+rect.width-CELL_EDGE_EPSILON)/map.tileWidth));
  const minY=Math.max(0,Math.floor(rect.y/map.tileHeight));
  const maxY=Math.min(map.height-1,Math.floor((rect.y+rect.height-CELL_EDGE_EPSILON)/map.tileHeight));
  const cells:OfficeGridPoint[]=[];
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)cells.push({x,y});
  return cells;
}

export function resolveOfficeInteraction(
  map: Pick<OfficeMapData,'tileWidth'|'tileHeight'>,
  object: OfficeMapObject,
  asset: OfficeAssetDefinition,
  preferredType?: OfficeInteractionType
): ResolvedOfficeInteraction {
  const metadata=(preferredType?asset.interactionPoints.find((point)=>point.type===preferredType):undefined)??asset.interactionPoints[0];
  if(!metadata)throw new Error(`${asset.assetId} has no interaction metadata.`);
  return resolveOfficeInteractionPoint(map,object,asset,metadata);
}

export function resolveOfficeInteractionPoint(
  map: Pick<OfficeMapData,'tileWidth'|'tileHeight'>,
  object: OfficeMapObject,
  asset: OfficeAssetDefinition,
  metadata: OfficeAssetDefinition['interactionPoints'][number]
): ResolvedOfficeInteraction {
  const approachRaw={x:object.x+metadata.approachX*map.tileWidth,y:object.y+metadata.approachY*map.tileHeight};
  const approachCell=worldToGrid(map,approachRaw);
  const interaction={x:object.x+metadata.offsetX,y:object.y+metadata.offsetY};
  return {
    objectId:object.id,assetId:object.assetId,furniture:{x:object.x,y:object.y},
    approach:gridToWorld(map,approachCell),approachCell,interaction,
    seatAnchor:metadata.type==='sit'?interaction:undefined,facing:metadata.facing,metadata,
    workstationCalibration:asset.workstationCalibration
  };
}

export function resolveReachableOfficeInteraction(
  map: Pick<OfficeMapData,'tileWidth'|'tileHeight'>,
  resolved: ResolvedOfficeInteraction,
  isBlocked: (cell:OfficeGridPoint)=>boolean
): ResolvedOfficeInteraction {
  if(!isBlocked(resolved.approachCell))return resolved;
  const furnitureCell=worldToGrid(map,resolved.furniture);
  const candidates=[
    {x:furnitureCell.x-1,y:furnitureCell.y},{x:furnitureCell.x+1,y:furnitureCell.y},
    {x:furnitureCell.x,y:furnitureCell.y+1},{x:furnitureCell.x,y:furnitureCell.y-1},
    {x:furnitureCell.x-1,y:furnitureCell.y+1},{x:furnitureCell.x+1,y:furnitureCell.y+1},
    {x:furnitureCell.x-1,y:furnitureCell.y-1},{x:furnitureCell.x+1,y:furnitureCell.y-1}
  ].sort((a,b)=>Math.abs(a.x-resolved.approachCell.x)+Math.abs(a.y-resolved.approachCell.y)-Math.abs(b.x-resolved.approachCell.x)-Math.abs(b.y-resolved.approachCell.y));
  const approachCell=candidates.find((cell)=>!isBlocked(cell));
  if(!approachCell)return resolved;
  return {...resolved,approachCell,approach:gridToWorld(map,approachCell)};
}
