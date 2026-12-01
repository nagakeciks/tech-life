import { describe, expect, it } from 'vitest';
import { ScenarioApiService } from '../src/api';
import { getScenario, listScenarioMetadata, scenarioRegistry } from '../src/catalog';
import { applyDecision, createSession, toSafeView } from '../src/engine';
import { InMemoryScenarioSessionStore } from '../src/store';
import type { ScenarioDefinition, ScenarioSessionRecord } from '../src/types';

interface ExploredPath {
  actions: string[];
  choiceScores: number[];
  session: ScenarioSessionRecord;
}

const EXPECTED_PATH_COUNTS: Record<string, number> = {
  'NET-WORK-B-001': 183,
  'NET-WORK-B-002': 83,
  'NET-WORK-B-003': 97,
  'NET-WORK-B-004': 69,
  'NET-WORK-B-005': 181,
  'NET-WORK-B-006': 129,
  'NET-WORK-B-007': 69,
  'NET-WORK-B-008': 97,
  'NET-WORK-B-009': 97,
  'NET-WORK-B-010': 139,
};

function explore(scenario: ScenarioDefinition): ExploredPath[] {
  const pending: ExploredPath[] = [{
    actions: [],
    choiceScores: [],
    session: createSession(scenario, 'explorer-owner', `explore-${scenario.id}`, new Date('2026-11-18T00:00:00Z')),
  }];
  const completed: ExploredPath[] = [];
  while (pending.length > 0) {
    const path = pending.pop()!;
    if (path.session.status === 'completed') {
      completed.push(path);
      continue;
    }
    const node = scenario.nodes.find((candidate) => candidate.id === path.session.currentNodeId)!;
    const view = toSafeView(scenario, path.session);
    expect(view.currentObjective?.actions.length).toBeGreaterThan(0);
    expect(view.currentObjective?.evidence).toEqual(node.evidence);
    for (const action of view.currentObjective?.actions ?? []) {
      const choice = node.options!.find((candidate) => candidate.id === action.id)!;
      const next = applyDecision(
        scenario,
        path.session,
        action.id,
        `${scenario.id}-${path.actions.length}-${completed.length}-${pending.length}`,
        new Date('2026-11-18T00:00:00Z'),
      );
      if (next.status === 'active') {
        const nextNode = scenario.nodes.find((candidate) => candidate.id === next.currentNodeId)!;
        expect(next.revealedEvidence.find((evidence) => evidence.nodeId === nextNode.id)?.items).toEqual(nextNode.evidence);
      }
      pending.push({
        actions: [...path.actions, action.id],
        choiceScores: [...path.choiceScores, choice.score],
        session: next,
      });
    }
  }
  return completed;
}

describe('trusted scenario registry and exhaustive state-aware execution', () => {
  const metadata = listScenarioMetadata();

  it('registers exactly 120 unique safe assignments with trusted career ownership', () => {
    expect(metadata).toHaveLength(120);
    expect(new Set(metadata.map((item) => item.id)).size).toBe(120);
    expect(metadata.filter((item) => item.difficulty === 'beginner')).toHaveLength(80);
    expect(metadata.filter((item) => item.difficulty === 'intermediate')).toHaveLength(40);
    expect(metadata.filter((item) => item.careerTrack === 'dotnet-developer')).toHaveLength(80);
    expect(metadata.filter((item) => item.careerTrack === 'it-support')).toHaveLength(40);
    expect(metadata.every((item) => item.availabilityStatus === 'available')).toBe(true);
    for (const hidden of ['nodes', 'outcomes', 'rootCause', 'technicalExplanation', 'completionAssessment', 'score']) {
      expect(metadata.every((item) => !Object.prototype.hasOwnProperty.call(item, hidden))).toBe(true);
    }
  });

  it('registers the Phase 7.2 pack as 30 Beginner IT Support assignments across all ten categories', () => {
    const expansion = metadata.filter((item) => /^IT-WORK-B-0(?:1[1-9]|2[0-9]|3[0-9]|40)$/.test(item.id));
    expect(expansion).toHaveLength(30);
    expect(expansion.every((item) => item.careerTrack === 'it-support' && item.difficulty === 'beginner')).toBe(true);
    const categoryCounts = expansion.reduce<Record<string, number>>((counts, item) => {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
      return counts;
    }, {});
    expect(Object.keys(categoryCounts)).toHaveLength(10);
    expect(Object.values(categoryCounts).every((count) => count === 3)).toBe(true);
  });

  for (const assignment of metadata) {
    it(`${assignment.id} executes every authored decision sequence through the generic engine`, () => {
      const scenario = scenarioRegistry.getScenario(assignment.id)!;
      const paths = explore(scenario);
      const expectedPathCount = EXPECTED_PATH_COUNTS[assignment.id];
      if (expectedPathCount !== undefined) {
        expect(paths).toHaveLength(expectedPathCount);
      } else {
        expect(paths.length).toBeGreaterThan(0);
      }
      expect(paths.every((path) => path.session.status === 'completed')).toBe(true);
      expect(new Set(paths.map((path) => path.session.completion?.outcomeId))).toEqual(
        new Set(scenario.outcomes.map((outcome) => outcome.id)),
      );
      expect(paths.some((path) => path.session.completion?.outcomeId === 'success')).toBe(true);
      expect(paths.some((path) => path.session.completion?.outcomeId === 'failure')).toBe(true);
      expect(paths.some((path) => path.session.completion?.outcomeId === 'success'
        && path.choiceScores.some((score) => score < 0))).toBe(true);
      for (const path of paths) {
        expect(path.session.totalScore).toBe(path.choiceScores.reduce((total, score) => total + score, 0));
        const tierIds = new Set([
          ...scenario.completionAssessment.tiers.map((tier) => tier.id),
          scenario.completionAssessment.nonSuccessTier,
        ]);
        expect(tierIds.has(path.session.completion!.tierId)).toBe(true);
      }
    });
  }

  it('starts, persists, resumes, and completes all 120 scenarios as independent attempts', async () => {
    const store = new InMemoryScenarioSessionStore();
    let sessionNumber = 0;
    const service = new ScenarioApiService(
      store,
      () => new Date('2026-11-18T00:00:00Z'),
      () => `multi-session-${++sessionNumber}`,
    );
    const owner = 'multi-scenario-owner-0001';

    for (const assignment of metadata) {
      const scenario = getScenario(assignment.id)!;
      const successfulPath = explore(scenario).find((path) => path.session.completion?.outcomeId === 'success')!;
      let view = await service.start(owner, assignment.id);
      expect(view.assignment.id).toBe(assignment.id);
      view = await service.decide(owner, view.session.id, {
        actionId: successfulPath.actions[0],
        expectedVersion: view.session.version,
        requestId: `${assignment.id}-resume-step`,
      });
      expect((await service.current(owner, view.session.id)).session.version).toBe(view.session.version);
      expect((await service.start(owner, assignment.id)).session.id).toBe(view.session.id);
      for (const [index, actionId] of successfulPath.actions.slice(1).entries()) {
        view = await service.decide(owner, view.session.id, {
          actionId,
          expectedVersion: view.session.version,
          requestId: `${assignment.id}-complete-${index}`,
        });
      }
      expect(view.session.status).toBe('completed');
      expect(view.completion?.outcomeId).toBe('success');
    }

    const sessions = await service.sessions(owner);
    expect(sessions).toHaveLength(120);
    expect(new Set(sessions.map((session) => session.assignment.id))).toEqual(new Set(metadata.map((item) => item.id)));
  }, 20_000);
});
