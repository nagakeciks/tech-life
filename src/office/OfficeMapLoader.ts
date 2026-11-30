import Phaser from 'phaser';
import { OFFICE_KEYS } from './OfficeAssetRegistry';
import type { OfficeMapData } from './OfficeTypes';

export function getOfficeMap(scene: Phaser.Scene): OfficeMapData {
  const map = scene.cache.json.get(OFFICE_KEYS.map) as OfficeMapData | undefined;
  if (!map) throw new Error('Office map was not loaded.');
  return map;
}

export function createOfficeFloor(scene: Phaser.Scene, mapData: OfficeMapData): Phaser.Tilemaps.TilemapLayer {
  const data: number[][] = [];
  for (let y=0; y<mapData.height; y++) data.push(mapData.layers.floor.slice(y*mapData.width,(y+1)*mapData.width));
  const tilemap=scene.make.tilemap({ data, tileWidth: mapData.tileWidth, tileHeight: mapData.tileHeight });
  const tileset=tilemap.addTilesetImage(OFFICE_KEYS.floors, OFFICE_KEYS.floors, 32, 32, 0, 0, 0);
  if (!tileset) throw new Error('Failed to attach office floor tileset.');
  const layer=tilemap.createLayer(0, tileset, 0, 0);
  if (!layer) throw new Error('Failed to create office floor layer.');
  layer.setDepth(-1000);
  return layer;
}

