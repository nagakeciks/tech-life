export const CHARACTER_APPEARANCE_STORAGE_KEY = 'techlife:wfh3d-character-appearance:v1';

export const CHARACTER_APPEARANCE_OPTIONS = {
  skinTone: [
    { id: 'warm-light', label: 'Warm Light', hex: '#dca17d' },
    { id: 'golden', label: 'Golden', hex: '#c88763' },
    { id: 'deep', label: 'Deep', hex: '#7f4f38' },
    { id: 'rose', label: 'Rose', hex: '#b96f62' },
  ],
  hairColor: [
    { id: 'espresso', label: 'Espresso', hex: '#34261f' },
    { id: 'black', label: 'Black', hex: '#17191f' },
    { id: 'chestnut', label: 'Chestnut', hex: '#6d3f2b' },
    { id: 'auburn', label: 'Auburn', hex: '#8f4939' },
  ],
  hairStyle: [
    { id: 'short', label: 'Short Crop' },
    { id: 'bob', label: 'Layered Bob' },
  ],
  topColor: [
    { id: 'sky', label: 'Sky Blue', hex: '#4f92d1' },
    { id: 'teal', label: 'Teal', hex: '#2c9b91' },
    { id: 'plum', label: 'Plum', hex: '#805a9c' },
    { id: 'coral', label: 'Coral', hex: '#cf665f' },
    { id: 'mustard', label: 'Mustard', hex: '#c9953f' },
    { id: 'slate', label: 'Slate', hex: '#52677e' },
  ],
  bottomColor: [
    { id: 'navy', label: 'Navy', hex: '#293b55' },
    { id: 'charcoal', label: 'Charcoal', hex: '#30343d' },
    { id: 'olive', label: 'Olive', hex: '#4f5b3f' },
    { id: 'denim', label: 'Denim', hex: '#395f7e' },
  ],
} as const;

export type SkinTone3D = typeof CHARACTER_APPEARANCE_OPTIONS.skinTone[number]['id'];
export type HairColor3D = typeof CHARACTER_APPEARANCE_OPTIONS.hairColor[number]['id'];
export type HairStyle3D = typeof CHARACTER_APPEARANCE_OPTIONS.hairStyle[number]['id'];
export type TopColor3D = typeof CHARACTER_APPEARANCE_OPTIONS.topColor[number]['id'];
export type BottomColor3D = typeof CHARACTER_APPEARANCE_OPTIONS.bottomColor[number]['id'];

export interface CharacterAppearance3D {
  version: 1;
  skinTone: SkinTone3D;
  hairColor: HairColor3D;
  hairStyle: HairStyle3D;
  topColor: TopColor3D;
  bottomColor: BottomColor3D;
}

export type CharacterAppearanceField3D = Exclude<keyof CharacterAppearance3D, 'version'>;

export const DEFAULT_CHARACTER_APPEARANCE_3D: CharacterAppearance3D = Object.freeze({
  version: 1,
  skinTone: 'golden',
  hairColor: 'espresso',
  hairStyle: 'short',
  topColor: 'sky',
  bottomColor: 'navy',
});

interface AppearanceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const optionIds = {
  skinTone: new Set<string>(CHARACTER_APPEARANCE_OPTIONS.skinTone.map((item) => item.id)),
  hairColor: new Set<string>(CHARACTER_APPEARANCE_OPTIONS.hairColor.map((item) => item.id)),
  hairStyle: new Set<string>(CHARACTER_APPEARANCE_OPTIONS.hairStyle.map((item) => item.id)),
  topColor: new Set<string>(CHARACTER_APPEARANCE_OPTIONS.topColor.map((item) => item.id)),
  bottomColor: new Set<string>(CHARACTER_APPEARANCE_OPTIONS.bottomColor.map((item) => item.id)),
};

export function validateCharacterAppearance3D(value: unknown): CharacterAppearance3D | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const candidate = value as Record<string, unknown>;
  if (candidate.version !== 1
    || typeof candidate.skinTone !== 'string' || !optionIds.skinTone.has(candidate.skinTone)
    || typeof candidate.hairColor !== 'string' || !optionIds.hairColor.has(candidate.hairColor)
    || typeof candidate.hairStyle !== 'string' || !optionIds.hairStyle.has(candidate.hairStyle)
    || typeof candidate.topColor !== 'string' || !optionIds.topColor.has(candidate.topColor)
    || typeof candidate.bottomColor !== 'string' || !optionIds.bottomColor.has(candidate.bottomColor)) return undefined;
  return {
    version: 1,
    skinTone: candidate.skinTone as SkinTone3D,
    hairColor: candidate.hairColor as HairColor3D,
    hairStyle: candidate.hairStyle as HairStyle3D,
    topColor: candidate.topColor as TopColor3D,
    bottomColor: candidate.bottomColor as BottomColor3D,
  };
}

export function appearanceOptionHex(
  field: 'skinTone' | 'hairColor' | 'topColor' | 'bottomColor',
  id: string,
): string {
  const option = (CHARACTER_APPEARANCE_OPTIONS[field] as readonly { id: string; hex: string }[])
    .find((item) => item.id === id);
  if (!option) throw new Error(`Unknown ${field} appearance option: ${id}`);
  return option.hex;
}

export class CharacterAppearance3DRepository {
  constructor(
    private readonly storage: AppearanceStorage,
    private readonly storageKey = CHARACTER_APPEARANCE_STORAGE_KEY,
  ) {}

  load(): CharacterAppearance3D {
    try {
      const serialized = this.storage.getItem(this.storageKey);
      if (!serialized) return { ...DEFAULT_CHARACTER_APPEARANCE_3D };
      return validateCharacterAppearance3D(JSON.parse(serialized)) ?? { ...DEFAULT_CHARACTER_APPEARANCE_3D };
    } catch {
      return { ...DEFAULT_CHARACTER_APPEARANCE_3D };
    }
  }

  save(value: unknown): CharacterAppearance3D {
    const validated = validateCharacterAppearance3D(value);
    if (!validated) throw new Error('Character appearance contains an unsupported option.');
    this.storage.setItem(this.storageKey, JSON.stringify(validated));
    return { ...validated };
  }

  reset(): CharacterAppearance3D {
    this.storage.removeItem(this.storageKey);
    return { ...DEFAULT_CHARACTER_APPEARANCE_3D };
  }
}

export class CharacterAppearance3DSession {
  private appliedValue: CharacterAppearance3D;
  private draftValue: CharacterAppearance3D;

  constructor(initial: CharacterAppearance3D) {
    const validated = validateCharacterAppearance3D(initial);
    if (!validated) throw new Error('Cannot start a customization session with invalid appearance data.');
    this.appliedValue = { ...validated };
    this.draftValue = { ...validated };
  }

  applied(): CharacterAppearance3D { return { ...this.appliedValue }; }
  draft(): CharacterAppearance3D { return { ...this.draftValue }; }

  update(field: CharacterAppearanceField3D, value: string): CharacterAppearance3D {
    const updated = validateCharacterAppearance3D({ ...this.draftValue, [field]: value });
    if (!updated) throw new Error(`Unsupported ${field} appearance option: ${value}`);
    this.draftValue = updated;
    return this.draft();
  }

  resetDraft(): CharacterAppearance3D {
    this.draftValue = { ...DEFAULT_CHARACTER_APPEARANCE_3D };
    return this.draft();
  }

  cancel(): CharacterAppearance3D {
    this.draftValue = { ...this.appliedValue };
    return this.applied();
  }

  apply(repository: CharacterAppearance3DRepository): CharacterAppearance3D {
    this.appliedValue = repository.save(this.draftValue);
    this.draftValue = { ...this.appliedValue };
    return this.applied();
  }
}
