import { describe, expect, it } from 'vitest';
import { INTERVIEW_ROOM_THEMES, INTERVIEW_SCENE_LAYOUT } from '../src/gameplay/interview/InterviewRoomThemes';

describe('external interview room themes', () => {
  it('defines one reusable, furnished scene composition per supported company theme', () => {
    expect(Object.keys(INTERVIEW_ROOM_THEMES)).toEqual(['corporate', 'startup', 'it-services']);
    for (const [id, theme] of Object.entries(INTERVIEW_ROOM_THEMES)) {
      expect(theme.id).toBe(id);
      expect(theme.decor.length).toBeGreaterThanOrEqual(5);
      expect(new Set(theme.decor.map((item) => item.assetId)).size).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps each theme visually distinct while sharing one scene engine', () => {
    const themes = Object.values(INTERVIEW_ROOM_THEMES);
    expect(new Set(themes.map((theme) => theme.wallColor)).size).toBe(3);
    expect(new Set(themes.map((theme) => theme.accentColor)).size).toBe(3);
  });

  it('uses one calibrated opposing-seat composition with explicit scene depths', () => {
    expect(INTERVIEW_SCENE_LAYOUT.table.assetId).toBe('conference_table');
    expect(INTERVIEW_SCENE_LAYOUT.table.integratedChairs).toBe(true);
    expect(INTERVIEW_SCENE_LAYOUT.table.x).toBe(304);
    expect(INTERVIEW_SCENE_LAYOUT.table.y).toBe(354);
    expect(INTERVIEW_SCENE_LAYOUT.player.character.facing).toBe('sw');
    expect(INTERVIEW_SCENE_LAYOUT.interviewer.character.facing).toBe('se');
    expect(INTERVIEW_SCENE_LAYOUT.player.character.flipX).toBe(true);
    expect(INTERVIEW_SCENE_LAYOUT.interviewer.character.flipX).toBe(false);
    expect(INTERVIEW_SCENE_LAYOUT.player.character.depth).toBeGreaterThan(INTERVIEW_SCENE_LAYOUT.table.depth);
    expect(INTERVIEW_SCENE_LAYOUT.interviewer.character.depth).toBeGreaterThan(INTERVIEW_SCENE_LAYOUT.table.depth);
    expect(INTERVIEW_SCENE_LAYOUT.player.character.x).toBeGreaterThan(INTERVIEW_SCENE_LAYOUT.table.x);
    expect(INTERVIEW_SCENE_LAYOUT.interviewer.character.x).toBeLessThan(INTERVIEW_SCENE_LAYOUT.table.x);
    expect(INTERVIEW_SCENE_LAYOUT.player.character.seatedBodyAnchor).toEqual(INTERVIEW_SCENE_LAYOUT.player.chair.seatSurface);
    expect(INTERVIEW_SCENE_LAYOUT.interviewer.character.seatedBodyAnchor).toEqual(INTERVIEW_SCENE_LAYOUT.interviewer.chair.seatSurface);

    expect(INTERVIEW_SCENE_LAYOUT.table.tabletop.sourcePolygon).toHaveLength(4);
    for (const point of INTERVIEW_SCENE_LAYOUT.table.tabletop.sourcePolygon) {
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.y)).toBe(true);
    }

    const bodyMidpoint = {
      x: (INTERVIEW_SCENE_LAYOUT.player.character.seatedBodyAnchor.x
        + INTERVIEW_SCENE_LAYOUT.interviewer.character.seatedBodyAnchor.x) / 2,
      y: (INTERVIEW_SCENE_LAYOUT.player.character.seatedBodyAnchor.y
        + INTERVIEW_SCENE_LAYOUT.interviewer.character.seatedBodyAnchor.y) / 2,
    };
    expect(INTERVIEW_SCENE_LAYOUT.table.tabletop.center.x).toBeCloseTo(bodyMidpoint.x, -1);
    expect(INTERVIEW_SCENE_LAYOUT.table.tabletop.center.y).toBeGreaterThan(INTERVIEW_SCENE_LAYOUT.interviewer.character.seatedBodyAnchor.y);
    expect(INTERVIEW_SCENE_LAYOUT.table.tabletop.center.y).toBeLessThan(INTERVIEW_SCENE_LAYOUT.player.character.seatedBodyAnchor.y);
  });
});
