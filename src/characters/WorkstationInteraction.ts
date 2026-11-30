import Phaser from 'phaser';
import { characterAnimationKey, getCharacterManifest } from './CharacterRegistry';
import { getCharacterController } from './CharacterFactory';
import type { ChairInteractionPoint, CharacterDirection } from './CharacterTypes';
import type { CharacterSprite } from './CharacterFactory';

export interface WorkstationInteractionHooks {
  onAligning?: () => void;
  onSitting?: () => void;
}

function directionForDelta(deltaX: number, deltaY: number): CharacterDirection {
  if (deltaY <= 0) return deltaX >= 0 ? 'ne' : 'nw';
  return deltaX >= 0 ? 'se' : 'sw';
}

export async function runWorkstationInteraction(
  scene: Phaser.Scene,
  sprite: CharacterSprite,
  chairOrX: ChairInteractionPoint | number,
  chairY?: number,
  walkDuration = 900,
  hooks: WorkstationInteractionHooks = {}
): Promise<boolean> {
  const controller = getCharacterController(sprite);
  if (controller.seated) return false;
  const chair: ChairInteractionPoint = typeof chairOrX === 'number'
    ? { x: chairOrX, y: chairY ?? sprite.y, facing: 'se', seatOffsetX: 0, seatOffsetY: 0 }
    : chairOrX;
  const manifest = getCharacterManifest(scene, sprite.characterId);
  const targetX = chair.x + chair.seatOffsetX + manifest.seatAlignment.sitOffsetX;
  const targetY = chair.y + chair.seatOffsetY + manifest.seatAlignment.sitOffsetY;
  const direction = directionForDelta(targetX - sprite.x, targetY - sprite.y);
  controller.playWalk(direction);
  hooks.onAligning?.();
  const aligned = await new Promise<boolean>((resolve) => {
    let settled=false;
    const finish=(value:boolean):void=>{if(settled)return;settled=true;scene.events.off(Phaser.Scenes.Events.SHUTDOWN,onShutdown);resolve(value);};
    const onShutdown=():void=>{tween.stop();finish(false);};
    const tween=scene.tweens.add({
      targets: sprite,
      x: targetX,
      y: targetY,
      duration: walkDuration,
      ease: 'Linear',
      onUpdate: () => sprite.setDepth(sprite.y+1),
      onComplete: () => finish(true)
    });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN,onShutdown);
  });
  if(!aligned)return false;
  controller.facing = chair.facing;
  const sitKey = characterAnimationKey(sprite.characterId, 'sit_down');
  hooks.onSitting?.();
  const sat = await new Promise<boolean>((resolve) => {
    let settled=false;
    const finish=(value:boolean):void=>{if(settled)return;settled=true;sprite.off(Phaser.Animations.Events.ANIMATION_COMPLETE,onComplete);scene.events.off(Phaser.Scenes.Events.SHUTDOWN,onShutdown);resolve(value);};
    const onComplete = (completed: Phaser.Animations.Animation): void => {
      if (completed.key !== sitKey) return;
      finish(true);
    };
    const onShutdown=():void=>finish(false);
    sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, onComplete);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN,onShutdown);
    controller.play('sit_down', true);
  });
  if(sat)sprite.setDepth(targetY+1);
  return sat;
}

export function startTyping(sprite: CharacterSprite): boolean {
  return getCharacterController(sprite).play('typing', true);
}

export function stopTyping(sprite: CharacterSprite): void {
  const controller = getCharacterController(sprite);
  if (controller.seated) sprite.anims.stop();
}

export async function leaveWorkstation(sprite: CharacterSprite): Promise<void> {
  stopTyping(sprite);
  await getCharacterController(sprite).standUp();
}
