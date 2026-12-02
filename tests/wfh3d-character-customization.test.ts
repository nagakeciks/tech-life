import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CHARACTER_APPEARANCE_STORAGE_KEY,
  CharacterAppearance3DRepository,
  CharacterAppearance3DSession,
  DEFAULT_CHARACTER_APPEARANCE_3D,
  appearanceOptionHex,
  validateCharacterAppearance3D,
} from '../src/wfh3d/CharacterAppearance3D';

class MemoryStorage {
  readonly values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
  removeItem(key: string): void { this.values.delete(key); }
}

describe('3D character customization', () => {
  it('validates only the versioned approved appearance catalog', () => {
    expect(validateCharacterAppearance3D(DEFAULT_CHARACTER_APPEARANCE_3D)).toEqual(DEFAULT_CHARACTER_APPEARANCE_3D);
    expect(validateCharacterAppearance3D({ ...DEFAULT_CHARACTER_APPEARANCE_3D, version: 2 })).toBeUndefined();
    expect(validateCharacterAppearance3D({ ...DEFAULT_CHARACTER_APPEARANCE_3D, skinTone: '#ffffff' })).toBeUndefined();
    expect(validateCharacterAppearance3D({ ...DEFAULT_CHARACTER_APPEARANCE_3D, hairStyle: 'remote-model.glb' })).toBeUndefined();
  });

  it('persists an allow-listed appearance and restores it on a new repository instance', () => {
    const storage = new MemoryStorage();
    const first = new CharacterAppearance3DRepository(storage);
    const saved = first.save({
      version: 1,
      skinTone: 'deep',
      hairColor: 'auburn',
      hairStyle: 'bob',
      topColor: 'teal',
      bottomColor: 'olive',
    });
    expect(new CharacterAppearance3DRepository(storage).load()).toEqual(saved);
    expect(JSON.parse(storage.values.get(CHARACTER_APPEARANCE_STORAGE_KEY)!)).toEqual(saved);
  });

  it('falls back safely for malformed or unsupported local data', () => {
    const storage = new MemoryStorage();
    storage.values.set(CHARACTER_APPEARANCE_STORAGE_KEY, '{bad json');
    expect(new CharacterAppearance3DRepository(storage).load()).toEqual(DEFAULT_CHARACTER_APPEARANCE_3D);
    storage.values.set(CHARACTER_APPEARANCE_STORAGE_KEY, JSON.stringify({ ...DEFAULT_CHARACTER_APPEARANCE_3D, topColor: 'script:red' }));
    expect(new CharacterAppearance3DRepository(storage).load()).toEqual(DEFAULT_CHARACTER_APPEARANCE_3D);
  });

  it('keeps preview, cancel, reset, and apply semantics explicit', () => {
    const storage = new MemoryStorage();
    const repository = new CharacterAppearance3DRepository(storage);
    const session = new CharacterAppearance3DSession(repository.load());
    expect(session.update('hairStyle', 'bob')).toMatchObject({ hairStyle: 'bob' });
    expect(session.cancel()).toEqual(DEFAULT_CHARACTER_APPEARANCE_3D);
    session.update('topColor', 'coral');
    expect(session.apply(repository)).toMatchObject({ topColor: 'coral' });
    expect(session.resetDraft()).toEqual(DEFAULT_CHARACTER_APPEARANCE_3D);
    expect(session.cancel()).toMatchObject({ topColor: 'coral' });
  });

  it('maps approved colors to fixed material values', () => {
    expect(appearanceOptionHex('skinTone', 'deep')).toBe('#7f4f38');
    expect(appearanceOptionHex('topColor', 'teal')).toBe('#2c9b91');
    expect(() => appearanceOptionHex('bottomColor', 'url(javascript:bad)')).toThrow(/Unknown bottomColor/);
  });

  it('keeps customization local to character-owned materials and outside gameplay commands', () => {
    const runtime = readFileSync('src/wfh3d/WorkFromHome3DRuntime.ts', 'utf8');
    const customizer = readFileSync('src/wfh3d/CharacterCustomizer3D.ts', 'utf8');
    expect(runtime).toContain("material(scene, 'character-skin'");
    expect(runtime).toContain('this.rig.materials.skin.diffuseColor');
    expect(runtime).toContain("this.rig.shortHair.setEnabled(appearance.hairStyle === 'short')");
    expect(runtime).not.toContain('CAREER_REWARD');
    expect(customizer).not.toContain('/api/');
  });
});
