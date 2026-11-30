import Phaser from 'phaser';
import { CHARACTER_IDS } from './CharacterTypes';
import type { CharacterAssetDefinition, CharacterId, CharacterManifest } from './CharacterTypes';

const queuedByScene = new WeakMap<Phaser.Scene, Set<CharacterId>>();
const developmentAssetVersion = import.meta.env.DEV ? `?qa=${Date.now()}` : '';

export const CHARACTER_REGISTRY: Record<CharacterId, CharacterAssetDefinition> = Object.fromEntries(
  CHARACTER_IDS.map((id) => [id, {
    id,
    textureKey: `character_${id}`,
    manifestKey: `character_manifest_${id}`,
    spritesheetPath: `/assets/characters/${id}/spritesheet.png${developmentAssetVersion}`,
    manifestPath: `/assets/characters/${id}/manifest.json${developmentAssetVersion}`
  } satisfies CharacterAssetDefinition])
) as Record<CharacterId, CharacterAssetDefinition>;

export function loadCharacter(scene: Phaser.Scene, characterId: CharacterId): void {
  const definition = CHARACTER_REGISTRY[characterId];
  const queued = queuedByScene.get(scene) ?? new Set<CharacterId>();
  if (queued.has(characterId)) return;
  queued.add(characterId);
  queuedByScene.set(scene, queued);

  if (!scene.textures.exists(definition.textureKey)) {
    scene.load.spritesheet(definition.textureKey, definition.spritesheetPath, {
      frameWidth: 64,
      frameHeight: 64
    });
  }
  if (!scene.cache.json.exists(definition.manifestKey)) {
    scene.load.json(definition.manifestKey, definition.manifestPath);
  }
}

export function loadAllCharacters(scene: Phaser.Scene): void {
  CHARACTER_IDS.forEach((characterId) => loadCharacter(scene, characterId));
}

export function getCharacterManifest(scene: Phaser.Scene, characterId: CharacterId): CharacterManifest {
  const definition = CHARACTER_REGISTRY[characterId];
  const manifest = scene.cache.json.get(definition.manifestKey) as CharacterManifest | undefined;
  if (!manifest) {
    throw new Error(`Manifest for ${characterId} is not loaded. Call loadCharacter() during preload.`);
  }
  return manifest;
}

export function characterAnimationKey(characterId: CharacterId, animation: string): string {
  return `${characterId}_${animation}`;
}

export function createCharacterAnimations(scene: Phaser.Scene, characterId: CharacterId): void {
  const definition = CHARACTER_REGISTRY[characterId];
  const manifest = getCharacterManifest(scene, characterId);
  for (const animation of manifest.animations) {
    const key = characterAnimationKey(characterId, animation.key);
    if (scene.anims.exists(key)) continue;
    scene.anims.create({
      key,
      frames: scene.anims.generateFrameNumbers(definition.textureKey, {
        start: animation.startFrame,
        end: animation.endFrame
      }),
      frameRate: animation.frameRate,
      repeat: animation.repeat
    });
  }
}

export function createAllCharacterAnimations(scene: Phaser.Scene): void {
  CHARACTER_IDS.forEach((characterId) => createCharacterAnimations(scene, characterId));
}
