import type { OfficeAssetManifest, OfficeMapData, OfficeObjectSprite } from './OfficeTypes';
import { collisionRectForObject, gridCellsForRect } from './OfficeCoordinates';

export class OfficeCollisionManager {
  readonly blocked: boolean[][];
  private readonly reservations = new Map<string,string>();
  constructor(readonly map: OfficeMapData, manifest: OfficeAssetManifest) {
    this.blocked=Array.from({length:map.height},()=>Array(map.width).fill(false));
    for(const r of map.structural.wallRects) for(let y=r.y;y<r.y+r.height;y++) for(let x=r.x;x<r.x+r.width;x++) this.setBlocked(x,y,true);
    for(const door of map.structural.doors) if(door.open) this.setBlocked(door.x,door.y,false);
    for(const object of map.objects) {
      const asset=manifest.assets.find((a)=>a.assetId===object.assetId);
      if(!asset?.collision) continue;
      const rect=collisionRectForObject(object,asset.collision);
      for(const cell of gridCellsForRect(map,rect))this.setBlocked(cell.x,cell.y,true);
    }
  }
  isBlocked(x:number,y:number,agentId?:string):boolean {
    if(x<0||y<0||x>=this.map.width||y>=this.map.height) return true;
    const owner=this.reservations.get(`${x},${y}`);
    return this.blocked[y]![x]! || (!!owner && owner!==agentId);
  }
  isStaticBlocked(x:number,y:number):boolean {
    return x<0||y<0||x>=this.map.width||y>=this.map.height||this.blocked[y]![x]!;
  }
  reserve(x:number,y:number,agentId:string):boolean { if(this.isBlocked(x,y,agentId)) return false; this.reservations.set(`${x},${y}`,agentId); return true; }
  release(agentId:string):void { for(const [key,value] of this.reservations) if(value===agentId) this.reservations.delete(key); }
  reservationCells():Array<{x:number;y:number;agentId:string}>{
    return [...this.reservations].map(([key,agentId])=>{const [x,y]=key.split(',').map(Number);return{x:x??0,y:y??0,agentId};});
  }
  collisionRect(sprite:OfficeObjectSprite): {x:number;y:number;width:number;height:number}|null {
    const c=sprite.assetDefinition.collision; if(!c) return null;
    const rect=collisionRectForObject(sprite.officeObject,c);
    return {x:rect.x,y:rect.y,width:rect.width,height:rect.height};
  }
  collisionCells(sprite:OfficeObjectSprite): Array<{x:number;y:number}> {
    const rect=this.collisionRect(sprite);return rect?gridCellsForRect(this.map,rect):[];
  }
  private setBlocked(x:number,y:number,value:boolean):void { if(y>=0&&x>=0&&y<this.map.height&&x<this.map.width) this.blocked[y]![x]=value; }
}

