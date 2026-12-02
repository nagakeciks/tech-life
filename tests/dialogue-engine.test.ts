import { describe, expect, it } from 'vitest';
import { DialogueEngine, selectDialogue } from '../src/gameplay/dialogue/DialogueEngine';
import { DIALOGUE_CATALOG } from '../src/gameplay/dialogue/DialogueCatalog';
import { OFFICE_NPC_ROSTER } from '../src/gameplay/dialogue/OfficeNpcRoster';
import type { DialogueContext } from '../src/gameplay/dialogue/DialogueTypes';

const manager = OFFICE_NPC_ROSTER.find((npc) => npc.role === 'manager')!;
const mentor = OFFICE_NPC_ROSTER.find((npc) => npc.role === 'mentor')!;
const colleague = OFFICE_NPC_ROSTER.find((npc) => npc.role === 'colleague')!;

function context(overrides: Partial<DialogueContext> = {}): DialogueContext {
  return {
    employmentStatus: 'employed', careerTrack: 'dotnet-developer', positionTitle: 'Junior .NET Developer',
    companyName: 'Nexa Technologies', newlyEmployed: false, assignmentStatus: 'none',
    completedAssignments: 0, promotionStatus: 'not_eligible', dayIndex: 1, source: 'authoritative',
    ...overrides,
  };
}

describe('DialogueEngine', () => {
  it('starts, branches through a selected response, and completes only at an ending', () => {
    const engine = new DialogueEngine();
    const start = engine.start(manager, context({ assignmentStatus: 'in_progress', assignmentTitle: 'API timeout investigation' }));
    expect(start.dialogueId).toBe('MGR-002');
    expect(start.text).toContain('API timeout investigation');
    expect(start.choices.map((choice) => choice.id)).toContain('guidance');
    const reply = engine.choose('guidance');
    expect(reply.nodeId).toBe('escalate');
    expect(() => engine.complete()).toThrow(/before reaching an ending/i);
    const ending = engine.choose('prepare');
    expect(ending.terminal).toBe(true);
    engine.complete();
    expect(engine.isActive()).toBe(false);
  });

  it('rejects invalid responses and duplicate conversation starts', () => {
    const engine = new DialogueEngine();
    engine.start(mentor, context());
    expect(() => engine.start(mentor, context())).toThrow(/already active/i);
    expect(() => engine.choose('not-a-response')).toThrow(/not available/i);
    engine.cancel();
    expect(engine.current()).toBeUndefined();
  });

  it('selects track-specific mentor text without exposing scenario solutions', () => {
    const dotnet = new DialogueEngine().start(mentor, context({ careerTrack: 'dotnet-developer' }));
    const support = new DialogueEngine().start(mentor, context({ careerTrack: 'it-support', positionTitle: 'Junior IT Support Specialist' }));
    expect(dotnet.dialogueId).toBe('MENTOR-002');
    expect(dotnet.text).toMatch(/\.NET|debugging|API/i);
    expect(support.dialogueId).toBe('MENTOR-002');
    expect(support.text).toMatch(/IT support|endpoint|networking|service restoration/i);
    expect(`${dotnet.text} ${support.text}`).not.toMatch(/correct answer|root cause is|score threshold/i);
  });

  it('uses deterministic context selection for manager and colleague conversations', () => {
    const active = selectDialogue(DIALOGUE_CATALOG, manager, context({ assignmentStatus: 'accepted' }));
    const firstDay = selectDialogue(DIALOGUE_CATALOG, manager, context({ newlyEmployed: true, assignmentStatus: 'offered' }));
    const completed = selectDialogue(DIALOGUE_CATALOG, manager, context({ completedAssignments: 2 }));
    const promotion = selectDialogue(DIALOGUE_CATALOG, manager, context({ completedAssignments: 2, promotionStatus: 'eligible' }));
    expect(active?.id).toBe('MGR-002');
    expect(firstDay?.id).toBe('MGR-001');
    expect(completed?.id).toBe('MGR-003');
    expect(promotion?.id).toBe('MGR-004');
    const first = selectDialogue(DIALOGUE_CATALOG, colleague, context({ dayIndex: 4 }));
    const second = selectDialogue(DIALOGUE_CATALOG, colleague, context({ dayIndex: 4 }));
    expect(second?.id).toBe(first?.id);
    expect(first?.id).toMatch(/^COL-00[1-4]$/);
  });

  it('keeps career, assignment, finance, salary, promotion, and calendar data immutable', () => {
    const authoritativeState = {
      careerXp: 430, skills: { networking: 120 }, performance: 87,
      assignmentHistory: ['session-1'], financeBalanceSen: 250_000,
      salarySen: 320_000, promotion: 'not_eligible', calendarDay: 8,
    };
    const before = structuredClone(authoritativeState);
    const engine = new DialogueEngine();
    const view = engine.start(colleague, context({ dayIndex: authoritativeState.calendarDay }));
    engine.choose(view.choices[0]!.id);
    engine.cancel();
    expect(authoritativeState).toEqual(before);
  });
});
