import Phaser from 'phaser';
import type { OfficeAssetDefinition, OfficeAssetManifest } from './OfficeTypes';

export const OFFICE_KEYS = {
  floors: 'office_floors', objects: 'office_objects', directionalWorkstations:'office_workstations_directional',
  manifest: 'office_assets_manifest', map: 'office_floor_01'
} as const;

const version = import.meta.env.DEV ? `?office=${Date.now()}` : '';

export function loadOfficeAssets(scene: Phaser.Scene): void {
  scene.load.spritesheet(OFFICE_KEYS.floors, `/assets/office/tiles/office_floors.png${version}`, { frameWidth: 32, frameHeight: 32 });
  scene.load.spritesheet(OFFICE_KEYS.objects, `/assets/office/furniture/office_objects.png${version}`, { frameWidth: 128, frameHeight: 128 });
  scene.load.spritesheet(OFFICE_KEYS.directionalWorkstations, `/assets/office/furniture/office_workstations_directional.png${version}`, { frameWidth: 128, frameHeight: 128 });
  scene.load.json(OFFICE_KEYS.manifest, `/assets/office/manifests/office_assets.json${version}`);
  scene.load.json(OFFICE_KEYS.map, `/assets/office/maps/office_floor_01.json${version}`);
}

export function officeTextureKey(asset:OfficeAssetDefinition):string{
  return asset.texture==='office_workstations_directional'?OFFICE_KEYS.directionalWorkstations:OFFICE_KEYS.objects;
}

export function getOfficeManifest(scene: Phaser.Scene): OfficeAssetManifest {
  const manifest = scene.cache.json.get(OFFICE_KEYS.manifest) as OfficeAssetManifest | undefined;
  if (!manifest) throw new Error('Office manifest was not loaded.');
  return manifest;
}

export function officeAsset(scene: Phaser.Scene, assetId: string): OfficeAssetDefinition {
  const asset = getOfficeManifest(scene).assets.find((candidate) => candidate.assetId === assetId);
  if (!asset) throw new Error(`Unknown office asset: ${assetId}`);
  return asset;
}

