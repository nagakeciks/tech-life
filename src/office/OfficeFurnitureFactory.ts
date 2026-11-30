import Phaser from 'phaser';
import { getOfficeManifest, officeAsset, officeTextureKey } from './OfficeAssetRegistry';
import type { OfficeMapData, OfficeMapObject, OfficeObjectSprite } from './OfficeTypes';

export function createOfficeObject(scene: Phaser.Scene, object: OfficeMapObject): OfficeObjectSprite {
  const asset=officeAsset(scene,object.assetId);
  const sprite=scene.add.sprite(object.x,object.y,officeTextureKey(asset),asset.frame) as OfficeObjectSprite;
  sprite.officeObject=object; sprite.assetDefinition=asset;
  sprite.setOrigin(asset.origin.x,asset.origin.y);
  // The compiler normalizes each silhouette into a 108px art box within its
  // 128px frame. Scale per axis so metadata describes the visible object,
  // while the transparent atlas gutter remains available for clean filtering.
  sprite.setScale(asset.width/108,asset.height/108);
  sprite.setDepth(object.y+asset.renderDepthOffset);
  sprite.setInteractive({ useHandCursor:true });
  const calibration=asset.workstationCalibration;
  if(calibration){
    const makeLayer=(assetId:string,depthOffset:number):Phaser.GameObjects.Sprite=>{
      const layerAsset=officeAsset(scene,assetId);
      const layer=scene.add.sprite(
        object.x+calibration.chairOffsetX,
        object.y+calibration.chairOffsetY,
        officeTextureKey(layerAsset),
        layerAsset.frame
      );
      layer.setOrigin(layerAsset.origin.x,layerAsset.origin.y);
      layer.setScale(layerAsset.width/108,layerAsset.height/108);
      layer.setDepth(object.y+depthOffset);
      layer.setInteractive({useHandCursor:true});
      layer.on(Phaser.Input.Events.POINTER_DOWN,()=>sprite.emit(Phaser.Input.Events.POINTER_DOWN));
      return layer;
    };
    sprite.chairLayers={
      back:makeLayer(calibration.chairLayers.back,calibration.chairBackDepthOffset),
      seat:makeLayer(calibration.chairLayers.seat,calibration.chairSeatDepthOffset),
      front:makeLayer(calibration.chairLayers.front,calibration.chairFrontDepthOffset)
    };
    sprite.setVisible(false).disableInteractive();
  }
  return sprite;
}

export function createOfficeObjects(scene: Phaser.Scene,map: OfficeMapData): OfficeObjectSprite[] {
  const sprites=map.objects.map((object)=>createOfficeObject(scene,object));
  const manifest=getOfficeManifest(scene);
  const workstationIds=new Set(map.objects.flatMap((object)=>object.workstationId?[object.workstationId]:[]));
  for(const workstationId of workstationIds){
    const members=sprites.filter((sprite)=>sprite.officeObject.workstationId===workstationId);
    const chair=members.find((sprite)=>sprite.officeObject.seat);
    if(!chair)continue;
    const composition=manifest.workstationLayouts.find((layout)=>layout.orientation===chair.officeObject.orientation);
    if(!composition)continue;
    for(const member of members){
      const assetId=member.officeObject.assetId;
      const offset=assetId.startsWith('monitor_on')||assetId.startsWith('monitor_off')
        ? composition.depthOffsets.monitor
        : assetId.startsWith('desk_single')||assetId.startsWith('desk_large')||assetId==='desk_workstation_se'
          ? composition.depthOffsets.desk
          : assetId.startsWith('keyboard')
            ? composition.depthOffsets.keyboard
            : undefined;
      if(offset!==undefined)member.setDepth(chair.officeObject.y+offset);
    }
  }
  return sprites;
}

export function swapOfficeObjectState(scene: Phaser.Scene, sprite: OfficeObjectSprite, state: string): void {
  const stateId=sprite.assetDefinition.animationStates?.[state];
  if (!stateId) return;
  const next=officeAsset(scene,stateId);
  sprite.setFrame(next.frame);
}

