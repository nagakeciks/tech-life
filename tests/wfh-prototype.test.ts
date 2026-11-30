import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import characterManifest from '../public/assets/characters/female_01/manifest.json';
import characterValidation from '../public/assets/characters/validation-summary.json';
import officeManifest from '../public/assets/office/manifests/office_assets.json';
import { CHARACTER_ANIMATION_NAMES, CHARACTER_IDS, type CharacterManifest } from '../src/characters/CharacterTypes';
import { completedScenarioSessionId } from '../src/gameplay/scenarios/ScenarioApiClient';
import { canApplyWfhKeyboardMovement, initialWfhTransientState, wfhHudTop, wfhQaEnabled } from '../src/scenes/WfhGameplayPolicy';
import { WORK_FROM_HOME_MAP } from '../src/scenes/WorkFromHomeMap';

describe('Work From Home prototype layout', () => {
  it('defines a compact walkable home with a valid entrance and bounded floor data', () => {
    expect(WORK_FROM_HOME_MAP.layers.floor).toHaveLength(WORK_FROM_HOME_MAP.width * WORK_FROM_HOME_MAP.height);
    expect(WORK_FROM_HOME_MAP.worldWidth).toBe(896);
    expect(WORK_FROM_HOME_MAP.worldHeight).toBe(640);
    expect(WORK_FROM_HOME_MAP.structural.doors).toContainEqual(expect.objectContaining({ id: 'home_entrance', open: true }));
    expect(WORK_FROM_HOME_MAP.spawn).toMatchObject({ x: 464, y: 608, characterId: 'female_01' });
  });

  it('reuses one complete southeast workstation with calibrated chair and separate equipment layers', () => {
    const workstation = WORK_FROM_HOME_MAP.objects.filter((item) => item.workstationId === 'wfh_ws_1');
    expect(workstation.map((item) => item.assetId)).toEqual([
      'desk_workstation_se', 'chair_office', 'monitor_on_se', 'keyboard_se',
    ]);
    expect(workstation.filter((item) => item.seat)).toHaveLength(1);
    const layout = officeManifest.workstationLayouts.find((item) => item.orientation === 'se');
    expect(layout).toMatchObject({ seatedAnimationSupported: true, monitorView: 'back' });
    const chair = officeManifest.assets.find((item) => item.assetId === 'chair_office');
    expect(chair?.workstationCalibration).toMatchObject({ characterScale: 0.92, characterDepthOffset: -1 });
  });

  it('uses real coffee and relaxation assets with collision footprints smaller than their rendered artwork', () => {
    const coffeeObject = WORK_FROM_HOME_MAP.objects.find((item) => item.id === 'wfh_coffee');
    const coffeeAsset = officeManifest.assets.find((item) => item.assetId === coffeeObject?.assetId);
    expect(coffeeObject).toMatchObject({ assetId: 'coffee_idle', interaction: 'coffee' });
    expect(coffeeAsset?.interactionPoints[0]).toMatchObject({ type: 'coffee', facing: 'ne' });
    expect(coffeeAsset?.collision!.width).toBeLessThan(coffeeAsset!.width);
    expect(WORK_FROM_HOME_MAP.objects.some((item) => item.assetId === 'waiting_sofa')).toBe(true);
    expect(WORK_FROM_HOME_MAP.objects.some((item) => item.assetId === 'coffee_table')).toBe(true);
    expect(WORK_FROM_HOME_MAP.objects.some((item) => item.assetId === 'plant_tall')).toBe(true);
  });

  it('uses existing 64x64 seated, typing, and coffee animation rows without synthesizing a rear pose', () => {
    expect(characterManifest).toMatchObject({ frameWidth: 64, frameHeight: 64 });
    expect(characterManifest.animations.find((item) => item.key === 'sit_down')).toMatchObject({ direction: 'se', repeat: 0 });
    expect(characterManifest.animations.find((item) => item.key === 'typing')).toMatchObject({ direction: 'se', repeat: -1 });
    expect(characterManifest.animations.find((item) => item.key === 'drink_coffee')).toMatchObject({ direction: 'se', repeat: 0 });
    expect(characterValidation.totals).toMatchObject({ characters: 10, failed: 0, needsVisualReview: 0 });
    expect(characterValidation.characters.every((item) => item.needsVisualReview === false)).toBe(true);
  });

  it('registers all ten complete 512x640 character sheets with shared seat anchors and approved animation metadata', () => {
    const expectedFrames = CHARACTER_ANIMATION_NAMES.map((key, index) => ({ key, startFrame: index * 8, endFrame: index * 8 + 7 }));
    for (const characterId of CHARACTER_IDS) {
      const manifest = JSON.parse(readFileSync(resolve(`public/assets/characters/${characterId}/manifest.json`), 'utf8')) as CharacterManifest & {
        animationAudit?: { status?: string; animations?: Record<string, string> };
      };
      expect(manifest).toMatchObject({ characterId, frameWidth: 64, frameHeight: 64, columns: 8, rows: 10, totalFrames: 80 });
      expect(manifest.animations.map(({ key, startFrame, endFrame }) => ({ key, startFrame, endFrame }))).toEqual(expectedFrames);
      expect(manifest.seatAlignment).toMatchObject({ characterId, sitOffsetX: 0, sitOffsetY: 0, typingOffsetX: 0, typingOffsetY: 0 });
      expect(manifest.animationAudit?.status).toBe('PASS');
      expect(manifest.animationAudit?.animations?.sit_down).toBe('PASS');
      expect(manifest.animationAudit?.animations?.typing).toBe('PASS');
      expect(manifest.animationAudit?.animations?.drink_coffee).toBe('PASS');
    }
  });

  it('locks direct keyboard motion while seated and never exposes WFH QA controls in production', () => {
    expect(canApplyWfhKeyboardMovement(true, false, false, true)).toBe(true);
    expect(canApplyWfhKeyboardMovement(true, false, true, true)).toBe(false);
    expect(canApplyWfhKeyboardMovement(false, false, false, true)).toBe(false);
    expect(canApplyWfhKeyboardMovement(true, true, false, true)).toBe(false);
    expect(wfhQaEnabled(false, true, '1')).toBe(false);
    expect(wfhQaEnabled(true, false, '1')).toBe(true);
  });

  it('resets transient input and movement locks whenever the WFH scene is launched again', () => {
    const firstLaunch = initialWfhTransientState();
    const secondLaunch = initialWfhTransientState();
    expect(firstLaunch).toEqual({ moving: false, worldInputEnabled: true });
    expect(secondLaunch).toEqual(firstLaunch);
    expect(secondLaunch).not.toBe(firstLaunch);
  });

  it('reopens a completed assignment by its persisted session instead of starting it again', () => {
    const sessions = [
      { assignment: { id: 'NET-WORK-B-039' }, session: { id: 'session-other', status: 'completed' } },
      { assignment: { id: 'NET-WORK-B-040' }, session: { id: 'session-active', status: 'active' } },
      { assignment: { id: 'NET-WORK-B-040' }, session: { id: 'session-complete', status: 'completed' } },
    ];
    expect(completedScenarioSessionId(sessions, 'NET-WORK-B-040')).toBe('session-complete');
    expect(completedScenarioSessionId(sessions, 'NET-WORK-B-999')).toBeUndefined();
  });

  it('keeps the HUD below wrapped WFH controls without moving the normal desktop layout', () => {
    expect(wfhHudTop(64)).toBe(86);
    expect(wfhHudTop(139)).toBe(147);
  });
});
