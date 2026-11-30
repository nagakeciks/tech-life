import Phaser from 'phaser';
import { characterAnimationKey, getCharacterManifest } from './CharacterRegistry';
import type {
  CharacterAnimationDefinition,
  CharacterAnimationName,
  CharacterDirection,
  CharacterId
} from './CharacterTypes';

const WALK_ANIMATIONS = new Set<CharacterAnimationName>(['walk_se', 'walk_sw', 'walk_ne', 'walk_nw']);

export class CharacterAnimationManager {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly characterId: CharacterId;
  facing: CharacterDirection = 'se';
  seated = false;
  currentAnimation: CharacterAnimationName = 'idle_se';
  private definitionByName: Map<CharacterAnimationName, CharacterAnimationDefinition>;
  private nonLoopingInProgress = false;

  constructor(scene: Phaser.Scene, sprite: Phaser.GameObjects.Sprite, characterId: CharacterId) {
    this.sprite = sprite;
    this.characterId = characterId;
    const manifest = getCharacterManifest(scene, characterId);
    this.definitionByName = new Map(manifest.animations.map((definition) => [definition.key, definition]));
  }

  get movementLocked(): boolean {
    return this.definitionByName.get(this.currentAnimation)?.movementLocked ?? false;
  }

  play(animationName: CharacterAnimationName, force = false): boolean {
    const definition = this.definitionByName.get(animationName);
    if (!definition) throw new Error(`Unknown animation ${animationName} for ${this.characterId}`);
    if (!force && this.nonLoopingInProgress) return false;
    if (!force && this.seated && animationName !== 'typing' && animationName !== 'sit_down') return false;
    if (!force && !this.seated && animationName === 'typing') return false;

    this.facing = definition.direction;
    this.currentAnimation = animationName;
    this.nonLoopingInProgress = definition.repeat === 0;
    const key = characterAnimationKey(this.characterId, animationName);
    this.sprite.play(key, true);

    if (definition.repeat === 0) {
      this.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, (completed: Phaser.Animations.Animation) => {
        if (completed.key !== key) return;
        this.nonLoopingInProgress = false;
        if (animationName === 'sit_down') {
          this.seated = true;
          this.play('typing', true);
        } else {
          this.play(this.facing === 'sw' ? 'idle_sw' : 'idle_se', true);
        }
      });
    }
    return true;
  }

  playWalk(direction: CharacterDirection): boolean {
    const animation = `walk_${direction}` as CharacterAnimationName;
    if (!WALK_ANIMATIONS.has(animation)) return false;
    return this.play(animation);
  }

  playIdle(): boolean {
    return this.play(this.facing === 'sw' || this.facing === 'nw' ? 'idle_sw' : 'idle_se', true);
  }

  async standUp(): Promise<void> {
    if (!this.seated || this.nonLoopingInProgress) return;
    this.nonLoopingInProgress = true;
    const key = characterAnimationKey(this.characterId, 'sit_down');
    await new Promise<void>((resolve) => {
      const onComplete = (completed: Phaser.Animations.Animation): void => {
        if (completed.key !== key) return;
        this.sprite.off(Phaser.Animations.Events.ANIMATION_COMPLETE, onComplete);
        resolve();
      };
      this.sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, onComplete);
      this.sprite.anims.playReverse(key, true);
    });
    this.seated = false;
    this.nonLoopingInProgress = false;
    this.playIdle();
  }

  setPlaybackSpeed(multiplier: number): void {
    this.sprite.anims.timeScale = Phaser.Math.Clamp(multiplier, 0.25, 3);
  }

  setPaused(paused: boolean): void {
    if (paused) this.sprite.anims.pause();
    else this.sprite.anims.resume();
  }
}
