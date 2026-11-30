import Phaser from 'phaser';
import { CharacterAnimationManager } from './CharacterAnimationManager';
import { CHARACTER_REGISTRY, createCharacterAnimations, getCharacterManifest } from './CharacterRegistry';
import type { CharacterAnimationName, CharacterId } from './CharacterTypes';

const CONTROLLER_DATA_KEY = 'techLifeCharacterController';

export type CharacterSprite = Phaser.GameObjects.Sprite & {
  characterId: CharacterId;
};

export function createCharacter(
  scene: Phaser.Scene,
  characterId: CharacterId,
  x: number,
  y: number
): CharacterSprite {
  createCharacterAnimations(scene, characterId);
  const definition = CHARACTER_REGISTRY[characterId];
  const manifest = getCharacterManifest(scene, characterId);
  const sprite = scene.add.sprite(x, y, definition.textureKey, 32) as CharacterSprite;
  sprite.characterId = characterId;
  sprite.setOrigin(manifest.origin.x, manifest.origin.y);
  sprite.setDepth(y);
  const controller = new CharacterAnimationManager(scene, sprite, characterId);
  sprite.setData(CONTROLLER_DATA_KEY, controller);
  controller.play('idle_se', true);
  return sprite;
}

export function getCharacterController(sprite: CharacterSprite): CharacterAnimationManager {
  const controller = sprite.getData(CONTROLLER_DATA_KEY) as CharacterAnimationManager | undefined;
  if (!controller) throw new Error(`Sprite ${sprite.characterId} was not created by createCharacter().`);
  return controller;
}

export function playCharacterAnimation(
  sprite: CharacterSprite,
  animationName: CharacterAnimationName
): boolean {
  return getCharacterController(sprite).play(animationName);
}
