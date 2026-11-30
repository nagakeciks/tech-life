import type { OfficeMapData } from '../office/OfficeTypes';

const WIDTH = 28;
const HEIGHT = 20;

function floorTiles(): number[] {
  return Array.from({ length: WIDTH * HEIGHT }, (_, index) => {
    const x = index % WIDTH;
    const y = Math.floor(index / WIDTH);
    if (x >= 2 && x <= 11 && y >= 2 && y <= 9) return 1;
    if (x >= 18 && x <= 25 && y >= 2 && y <= 8) return 6;
    if (x >= 16 && x <= 25 && y >= 11 && y <= 17) return 2;
    return 0;
  });
}

export const WORK_FROM_HOME_MAP: OfficeMapData = {
  version: 1,
  name: 'Work From Home — Compact Home Office',
  width: WIDTH,
  height: HEIGHT,
  tileWidth: 32,
  tileHeight: 32,
  worldWidth: WIDTH * 32,
  worldHeight: HEIGHT * 32,
  layers: { floor: floorTiles() },
  rooms: [
    { id: 'home_office', name: 'Home Workstation', x: 1, y: 1, width: 12, height: 10, floor: 1, color: '#4f8db8' },
    { id: 'coffee_corner', name: 'Coffee Corner', x: 17, y: 1, width: 10, height: 9, floor: 6, color: '#b6825a' },
    { id: 'relaxation', name: 'Relaxation Area', x: 15, y: 10, width: 12, height: 9, floor: 2, color: '#6c7fa4' },
    { id: 'entry', name: 'Home Entrance', x: 1, y: 11, width: 13, height: 8, floor: 0, color: '#5d6f82' },
  ],
  structural: {
    wallRects: [
      { x: 0, y: 0, width: WIDTH, height: 1 },
      { x: 0, y: HEIGHT - 1, width: WIDTH, height: 1 },
      { x: 0, y: 0, width: 1, height: HEIGHT },
      { x: WIDTH - 1, y: 0, width: 1, height: HEIGHT },
    ],
    doors: [{ id: 'home_entrance', x: 14, y: HEIGHT - 1, open: true, type: 'main' }],
  },
  objects: [
    { id: 'wfh_desk', assetId: 'desk_workstation_se', x: 248, y: 244, roomId: 'home_office', orientation: 'se', workstationId: 'wfh_ws_1' },
    { id: 'wfh_chair', assetId: 'chair_office', x: 224, y: 224, roomId: 'home_office', orientation: 'se', workstationId: 'wfh_ws_1', seat: true },
    { id: 'wfh_monitor', assetId: 'monitor_on_se', x: 256, y: 221, roomId: 'home_office', orientation: 'se', workstationId: 'wfh_ws_1' },
    { id: 'wfh_keyboard', assetId: 'keyboard_se', x: 240, y: 213, roomId: 'home_office', orientation: 'se', workstationId: 'wfh_ws_1' },
    { id: 'wfh_lamp', assetId: 'desk_lamp', x: 272, y: 218, roomId: 'home_office', orientation: 'se' },
    { id: 'wfh_small_plant', assetId: 'plant_small', x: 304, y: 220, roomId: 'home_office', orientation: 'se' },
    { id: 'wfh_storage', assetId: 'storage_cupboard', x: 112, y: 256, roomId: 'home_office', orientation: 'se', interaction: 'storage' },

    { id: 'wfh_coffee', assetId: 'coffee_idle', x: 688, y: 224, roomId: 'coffee_corner', orientation: 'se', interaction: 'coffee' },
    { id: 'wfh_fridge', assetId: 'mini_fridge', x: 752, y: 224, roomId: 'coffee_corner', orientation: 'se', interaction: 'fridge' },
    { id: 'wfh_coffee_storage', assetId: 'storage_cupboard', x: 816, y: 224, roomId: 'coffee_corner', orientation: 'se', interaction: 'storage' },
    { id: 'wfh_coffee_plant', assetId: 'plant_small', x: 640, y: 220, roomId: 'coffee_corner', orientation: 'se' },

    { id: 'wfh_sofa', assetId: 'waiting_sofa', x: 640, y: 480, roomId: 'relaxation', orientation: 'se', interaction: 'waiting' },
    { id: 'wfh_coffee_table', assetId: 'coffee_table', x: 640, y: 544, roomId: 'relaxation', orientation: 'se' },
    { id: 'wfh_tall_plant', assetId: 'plant_tall', x: 752, y: 480, roomId: 'relaxation', orientation: 'se' },
  ],
  spawn: { x: 464, y: 608, characterId: 'female_01' },
  camera: { viewportWidth: 1180, viewportHeight: 760, zoom: 1 },
};

export function getWorkFromHomeMap(): OfficeMapData {
  return structuredClone(WORK_FROM_HOME_MAP);
}
