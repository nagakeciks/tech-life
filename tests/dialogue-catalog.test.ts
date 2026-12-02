import { describe, expect, it } from 'vitest';
import { DIALOGUE_CATALOG } from '../src/gameplay/dialogue/DialogueCatalog';
import { validateDialogueCatalog } from '../src/gameplay/dialogue/DialogueCatalogValidator';

describe('workplace dialogue catalog', () => {
  it('contains exactly four validated conversations for every NPC role', () => {
    const validation = validateDialogueCatalog(DIALOGUE_CATALOG);
    expect(validation.errors).toEqual([]);
    expect(validation.valid).toBe(true);
    expect(DIALOGUE_CATALOG).toHaveLength(12);
    expect(Object.fromEntries(['manager', 'mentor', 'colleague'].map((role) => [
      role,
      DIALOGUE_CATALOG.filter((dialogue) => dialogue.role === role).length,
    ]))).toEqual({ manager: 4, mentor: 4, colleague: 4 });
    expect(DIALOGUE_CATALOG.map((dialogue) => dialogue.id)).toEqual([
      'MGR-001', 'MGR-002', 'MGR-003', 'MGR-004',
      'MENTOR-001', 'MENTOR-002', 'MENTOR-003', 'MENTOR-004',
      'COL-001', 'COL-002', 'COL-003', 'COL-004',
    ]);
  });

  it('rejects missing response references, loops, and incomplete speaker text', () => {
    const invalid = [{
      id: 'BAD-001', role: 'manager' as const, topic: '', startNodeId: 'start', priority: 1,
      nodes: [{
        id: 'start', speaker: 'npc' as const, text: '', end: false,
        choices: [{ id: 'again', text: 'Again', nextNodeId: 'start' }, { id: 'missing', text: 'Missing', nextNodeId: 'nowhere' }],
      }],
    }];
    const validation = validateDialogueCatalog(invalid);
    expect(validation.valid).toBe(false);
    expect(validation.errors.join('\n')).toMatch(/no topic|no dialogue text|missing node|loop|no reachable ending/i);
  });
});
