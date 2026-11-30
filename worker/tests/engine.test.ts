import { describe, expect, it } from 'vitest';
import { getScenario, trustedScenarioId } from '../src/catalog';
import { applyDecision, createSession, InvalidDecisionError, toSafeView } from '../src/engine';

const scenario = getScenario(trustedScenarioId())!;
const startedAt = new Date('2026-11-18T00:00:00.000Z');

function decide(
  session: ReturnType<typeof createSession>,
  actionId: string,
  requestId: string,
) {
  return applyDecision(scenario, session, actionId, requestId, startedAt);
}

describe('trusted daily work scenario engine', () => {
  it('starts at the declared node with only the current evidence and actions visible', () => {
    const session = createSession(scenario, 'owner-1', 'session-1', startedAt);
    const view = toSafeView(scenario, session);

    expect(view.session.status).toBe('active');
    expect(view.currentObjective?.nodeId).toBe('ticket');
    expect(view.currentObjective?.actions).toHaveLength(3);
    expect(view.revealedEvidence).toEqual([{ nodeId: 'ticket', items: scenario.nodes[0]!.evidence }]);
    expect(JSON.stringify(view)).not.toContain('nextNodeId');
    expect(JSON.stringify(view)).not.toContain('stateChanges');
    expect(JSON.stringify(view)).not.toContain('rootCause');
  });

  it('validates actions against the current node', () => {
    const session = createSession(scenario, 'owner-1', 'session-1', startedAt);
    expect(() => decide(session, 'NOT-AN-ACTION', 'request-1')).toThrow(InvalidDecisionError);
  });

  it('reveals selected feedback and next-node evidence without leaking hidden state', () => {
    const session = createSession(scenario, 'owner-1', 'session-1', startedAt);
    const afterTraceChoice = decide(session, 'B', 'request-1');
    const view = toSafeView(scenario, afterTraceChoice);

    expect(afterTraceChoice.state.investigated).toBe(true);
    expect(view.currentObjective?.nodeId).toBe('trace');
    expect(view.currentObjective?.evidence).toContain('Exception: NullReferenceException in ProfileService.Normalize.');
    expect(view.history[0]?.feedback).toContain('locate the failing service call');
    expect(view.revealedEvidence.map((item) => item.nodeId)).toEqual(['ticket', 'trace']);
    expect(JSON.stringify(view)).not.toContain('rootCauseIdentified');
    expect(JSON.stringify(view)).not.toContain('totalScore');
  });

  it('supports a mistake, investigation recovery, complete branch, and excellent evaluation', () => {
    let session = createSession(scenario, 'owner-1', 'session-1', startedAt);
    for (const [index, action] of ['C', 'B', 'A', 'B', 'B', 'A'].entries()) {
      session = decide(session, action, `recovery-${index}`);
    }
    const view = toSafeView(scenario, session);

    expect(view.session.status).toBe('completed');
    expect(view.currentObjective).toBeNull();
    expect(view.completion?.outcomeId).toBe('success');
    expect(view.completion?.tierId).toBe('excellent');
    expect(view.completion?.performance).toEqual({
      totalScore: 42,
      totalTimeMinutes: 37,
      stressChange: 2,
      reputationChange: 6,
    });
    expect(view.completion?.achievedMilestones).toContain('Engineering handoff completed');
    expect(view.completion?.rootCause).toContain('DisplayName');
  });

  it('evaluates the efficient tier from actual accumulated score and time', () => {
    let session = createSession(scenario, 'owner-1', 'session-1', startedAt);
    for (const [index, action] of ['B', 'A', 'B', 'A'].entries()) {
      session = decide(session, action, `efficient-${index}`);
    }

    expect(session.status).toBe('completed');
    expect(session.completion?.outcomeId).toBe('success');
    expect(session.completion?.tierId).toBe('efficient');
    expect(session.totalScore).toBe(41);
    expect(session.totalTimeMinutes).toBe(18);
  });
});
