export const CHARACTER_IDS = [
  'male_01', 'male_02', 'male_03', 'male_04', 'male_05',
  'female_01', 'female_02', 'female_03', 'female_04', 'female_05'
] as const;

export type CharacterId = typeof CHARACTER_IDS[number];

export const CHARACTER_ANIMATION_NAMES = [
  'walk_se', 'walk_sw', 'walk_ne', 'walk_nw', 'idle_se', 'idle_sw',
  'sit_down', 'typing', 'talking', 'drink_coffee'
] as const;

export type CharacterAnimationName = typeof CHARACTER_ANIMATION_NAMES[number];
export type CharacterDirection = 'se' | 'sw' | 'ne' | 'nw';

export interface CharacterAnimationDefinition {
  key: CharacterAnimationName;
  startFrame: number;
  endFrame: number;
  frameRate: number;
  repeat: number;
  direction: CharacterDirection;
  movementLocked: boolean;
}

export interface CharacterAppearance {
  presentation: string;
  hairstyle: string;
  top: string;
  bottom: string;
  skinTone: string;
  accessories: string[];
  shoes: string;
}

export interface CharacterSeatAlignment {
  characterId: CharacterId;
  sitOffsetX: number;
  sitOffsetY: number;
  typingOffsetX: number;
  typingOffsetY: number;
  validation?: string;
}

export interface ChairInteractionPoint {
  x: number;
  y: number;
  facing: 'se';
  seatOffsetX: number;
  seatOffsetY: number;
}

export interface CharacterManifest {
  characterId: CharacterId;
  assetFile: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  totalFrames: number;
  origin: { x: number; y: number };
  appearance: CharacterAppearance;
  seatAlignment: CharacterSeatAlignment;
  animations: CharacterAnimationDefinition[];
  qa: {
    status: 'needs_visual_review' | 'approved';
    reviewedAt?: string;
    reviewMethod?: string;
    reviewRequired: string[];
  };
}

export interface CharacterAssetDefinition {
  id: CharacterId;
  textureKey: `character_${CharacterId}`;
  manifestKey: `character_manifest_${CharacterId}`;
  spritesheetPath: string;
  manifestPath: string;
}
