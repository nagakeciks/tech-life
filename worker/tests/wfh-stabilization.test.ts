import { describe, expect, it } from 'vitest';
import { InMemoryCareerAssignmentStore } from '../src/assignments/store';
import { InMemoryCareerStore } from '../src/careers/store';
import { getScenario } from '../src/catalog';
import { applyDecision, createSession } from '../src/engine';
import { InMemoryFinanceStore } from '../src/finance/store';
import { handleRequest, type RuntimeConfig } from '../src/index';
import { InMemoryInterviewStore } from '../src/interviews/store';
import { InMemoryCareerRewardStore } from '../src/progression/store';
import { InMemoryPromotionStore } from '../src/promotions/store';
import { InMemoryScenarioSessionStore } from '../src/store';

const OWNER = 'wfh-qa-disposable-owner-001';

function successfulPath(scenarioId: string): { actions: string[]; tierId: string; totalScore: number } {
  const scenario = getScenario(scenarioId)!;
  const pending = [{ session: createSession(scenario, OWNER, 'wfh-path-root', new Date('2026-11-29T00:00:00Z')), actions: [] as string[] }];
  let request = 0;
  while (pending.length) {
    const candidate = pending.pop()!;
    if (candidate.session.status === 'completed') {
      if (candidate.session.completion?.tierId !== 'not_completed') {
        return { actions: candidate.actions, tierId: candidate.session.completion!.tierId, totalScore: candidate.session.totalScore };
      }
      continue;
    }
    const node = scenario.nodes.find((item) => item.id === candidate.session.currentNodeId)!;
    for (const choice of node.options ?? []) {
      if (Object.entries(choice.availableWhen ?? {}).every(([key, value]) => candidate.session.state[key] === value)) {
        pending.push({
          session: applyDecision(scenario, candidate.session, choice.id, `wfh-path-${++request}`, new Date('2026-11-29T00:00:00Z')),
          actions: [...candidate.actions, choice.id],
        });
      }
    }
  }
  throw new Error(`No successful path for ${scenarioId}`);
}

async function fixture() {
  const scenarios = new InMemoryScenarioSessionStore();
  const interviews = new InMemoryInterviewStore();
  const careers = new InMemoryCareerStore(interviews);
  const rewards = new InMemoryCareerRewardStore();
  const assignments = new InMemoryCareerAssignmentStore();
  const finance = new InMemoryFinanceStore();
  const promotions = new InMemoryPromotionStore();
  const call = (path: string, method = 'GET', body?: unknown, config: RuntimeConfig = { enforceEmployment: true, enableWfhQaFixtures: true }) => handleRequest(
    new Request(`http://local.test${path}`, {
      method,
      headers: { Cookie: `techlife_dev_session=${OWNER}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    scenarios, config, interviews, careers, rewards, assignments, finance, promotions,
  );
  return { scenarios, interviews, careers, rewards, assignments, finance, promotions, call };
}

describe('Phase 6.3.1 isolated WFH assignment acceptance', () => {
  it('creates a guarded disposable employment fixture and hides the route when disabled', async () => {
    const context = await fixture();
    expect((await context.call('/api/dev/wfh-qa-fixture', 'POST', undefined, { enforceEmployment: true })).status).toBe(404);
    const response = await context.call('/api/dev/wfh-qa-fixture', 'POST');
    expect(response.status).toBe(201);
    expect((await response.json() as any).data).toMatchObject({
      fixtureOwnerSessionId: OWNER,
      profile: { employmentStatus: 'employed', currentEmployment: { trackId: 'dotnet-developer' } },
      assignment: { state: 'offered', record: { status: 'offered' } },
    });
    const retry = await context.call('/api/dev/wfh-qa-fixture', 'POST');
    expect(retry.status).toBe(409);
    expect(await retry.json()).toMatchObject({ error: { code: 'QA_FIXTURE_NOT_PRISTINE' } });
  });

  it('creates an isolated IT Support WFH fixture with a trusted support ticket', async () => {
    const context = await fixture();
    const response = await context.call('/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001', 'POST');
    expect(response.status).toBe(201);
    expect((await response.json() as any).data).toMatchObject({
      fixtureOwnerSessionId: OWNER,
      profile: { employmentStatus: 'employed', currentEmployment: { trackId: 'it-support' } },
      assignment: { state: 'offered', assignment: { careerTrack: 'it-support', difficulty: 'beginner' } },
    });
  });

  it('creates guarded trusted IT Support history and delivers Intermediate work for disposable QA', async () => {
    const context = await fixture();
    const disabled = await context.call(
      '/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001&progress=intermediate',
      'POST', undefined, { enforceEmployment: true },
    );
    expect(disabled.status).toBe(404);

    const response = await context.call('/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001&progress=intermediate', 'POST');
    expect(response.status).toBe(201);
    expect((await response.json() as any).data).toMatchObject({
      fixtureOwnerSessionId: OWNER,
      seededProgress: { successfulBeginnerAssignments: 10, cancelledRotationRecords: 2 },
      profile: { currentEmployment: { trackId: 'it-support' } },
      assignment: {
        state: 'offered',
        assignment: { careerTrack: 'it-support', difficulty: 'intermediate' },
        progress: {
          beginner: { completed: 10, total: 40, remaining: 28 },
          intermediate: { completed: 0, total: 40, remaining: 39, available: true, unlocked: true },
          intermediateUnlock: { completed: 10, required: 10, unlocked: true },
        },
      },
    });
    expect(await context.scenarios.listHistory(OWNER)).toHaveLength(10);
    expect(await context.rewards.list(OWNER)).toHaveLength(10);
    expect(await context.assignments.list(OWNER)).toHaveLength(13);
  });

  it('targets a registered Intermediate support scenario only inside the guarded disposable fixture', async () => {
    const context = await fixture();
    const invalid = await context.call(
      '/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001&progress=intermediate&scenarioId=NET-WORK-I-001',
      'POST',
    );
    expect(invalid.status).toBe(400);
    expect(await context.careers.getCurrentEmployment(OWNER)).toBeUndefined();

    const response = await context.call(
      '/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001&progress=intermediate&scenarioId=IT-WORK-I-021',
      'POST',
    );
    expect(response.status).toBe(201);
    expect((await response.json() as any).data).toMatchObject({
      seededProgress: { targetedScenarioId: 'IT-WORK-I-021' },
      assignment: {
        state: 'offered',
        assignment: { id: 'IT-WORK-I-021', careerTrack: 'it-support', difficulty: 'intermediate' },
        progress: { intermediate: { unlocked: true } },
      },
    });
  });

  it('rejects invalid promotion fixture combinations before creating employment', async () => {
    const context = await fixture();
    const invalid = await context.call(
      '/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001&promotion=unknown-transition',
      'POST',
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: { code: 'INVALID_QA_FIXTURE' } });
    expect(await context.careers.getCurrentEmployment(OWNER)).toBeUndefined();
  });

  it('creates a trusted Junior-to-Engineer proposal from ten distinct support outcomes', async () => {
    const context = await fixture();
    const response = await context.call(
      '/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001&promotion=junior-to-engineer',
      'POST',
    );
    expect(response.status).toBe(201);
    const data = (await response.json() as any).data;
    expect(data).toMatchObject({
      seededProgress: {
        successfulBeginnerAssignments: 10,
        successfulIntermediateAssignments: 0,
        promotionFixture: 'junior-to-engineer',
      },
      promotion: {
        career: { level: { id: 'it-support-junior' }, currentSalarySen: 280_000 },
        pending: {
          toLevel: { id: 'it-support-engineer' }, proposedSalarySen: 350_000,
          policyVersion: 'career-promotions-v2',
        },
      },
    });
    expect(data.promotion.pending.requirements.every((item: { satisfied: boolean }) => item.satisfied)).toBe(true);
    expect(await context.rewards.list(OWNER)).toHaveLength(10);
    expect(await context.promotions.listReviews(OWNER)).toHaveLength(1);
  });

  it('creates an Engineer-to-Senior proposal only after salary effectiveness and trusted Intermediate work', async () => {
    const context = await fixture();
    const response = await context.call(
      '/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001&promotion=engineer-to-senior',
      'POST',
    );
    expect(response.status).toBe(201);
    const data = (await response.json() as any).data;
    expect(data).toMatchObject({
      seededProgress: {
        successfulBeginnerAssignments: 22,
        successfulIntermediateAssignments: 3,
        promotionFixture: 'engineer-to-senior',
      },
      promotion: {
        career: { level: { id: 'it-support-engineer' }, currentSalarySen: 350_000 },
        pending: {
          toLevel: { id: 'it-support-senior' }, proposedSalarySen: 434_000,
          policyVersion: 'career-promotions-v2',
        },
        history: [{ newLevelId: 'it-support-engineer', newSalarySen: 350_000 }],
      },
    });
    expect(data.promotion.pending.requirements.every((item: { satisfied: boolean }) => item.satisfied)).toBe(true);
    expect(await context.rewards.list(OWNER)).toHaveLength(25);
    expect((await context.finance.getCalendar(OWNER))?.dayIndex).toBe(28);
    expect(await context.promotions.listRoleHistory(OWNER)).toHaveLength(1);
    expect(await context.promotions.listSalaryChanges(OWNER)).toHaveLength(1);
  });

  it('continues and completes one trusted assignment across WFH-style close, scene switch, and reload boundaries', async () => {
    const context = await fixture();
    const seeded = (await (await context.call('/api/dev/wfh-qa-fixture', 'POST')).json() as any).data;
    const assignmentId = seeded.assignment.record.id as string;
    const scenarioId = seeded.assignment.assignment.id as string;
    const expected = successfulPath(scenarioId);
    const calendarBeforeWork = (await (await context.call('/api/calendar')).json() as any).data;

    const accepted = await context.call(`/api/career-assignments/${assignmentId}/accept`, 'POST', {});
    expect((await accepted.json() as any).data.state).toBe('accepted');
    let view = (await (await context.call('/api/scenario-sessions', 'POST', { scenarioId })).json() as any).data;
    const sessionId = view.session.id as string;

    const splitAt = Math.max(1, Math.floor(expected.actions.length / 2));
    for (const [index, actionId] of expected.actions.slice(0, splitAt).entries()) {
      view = (await (await context.call(`/api/scenario-sessions/${sessionId}/decisions`, 'POST', {
        actionId, expectedVersion: view.session.version, requestId: `wfh-before-close-${index}`,
      })).json() as any).data;
    }
    const afterTechOsClose = (await (await context.call(`/api/scenario-sessions/${sessionId}`)).json() as any).data;
    expect(afterTechOsClose.session).toMatchObject({ id: sessionId, status: 'active', decisionsTaken: splitAt });
    const activeAfterSceneSwitch = (await (await context.call('/api/scenario-sessions')).json() as any).data;
    expect(activeAfterSceneSwitch).toHaveLength(1);
    expect(activeAfterSceneSwitch[0].session.id).toBe(sessionId);

    view = afterTechOsClose;
    for (const [index, actionId] of expected.actions.slice(splitAt).entries()) {
      view = (await (await context.call(`/api/scenario-sessions/${sessionId}/decisions`, 'POST', {
        actionId, expectedVersion: view.session.version, requestId: `wfh-after-reload-${index}`,
      })).json() as any).data;
    }
    expect(view.completion).toMatchObject({ tierId: expected.tierId, performance: { totalScore: expected.totalScore } });
    expect(view.completion.careerReward).toMatchObject({ careerXp: expect.any(Number), skillXp: expect.any(Number), performanceRating: expect.any(Number) });
    expect(view.completion.careerReward.careerXp).toBeGreaterThan(0);
    expect(view.completion.careerReward.skillXp).toBeGreaterThan(0);
    const rewardId = view.completion.careerReward.id as string;
    const reopened = (await (await context.call(`/api/scenario-sessions/${sessionId}`)).json() as any).data;
    expect(reopened.completion.careerReward.id).toBe(rewardId);
    expect(await context.rewards.list(OWNER)).toHaveLength(1);
    expect((await context.assignments.get(assignmentId, OWNER))?.status).toBe('completed');
    expect((await context.call('/api/scenario-sessions', 'POST', { scenarioId })).status).toBe(403);

    const advanceBody = { expectedVersion: calendarBeforeWork.version, requestId: 'wfh-isolated-day-advance-001' };
    const firstAdvance = (await (await context.call('/api/calendar/advance', 'POST', advanceBody)).json() as any).data;
    const retriedAdvance = (await (await context.call('/api/calendar/advance', 'POST', advanceBody)).json() as any).data;
    expect(retriedAdvance).toEqual(firstAdvance);
    expect(firstAdvance).toMatchObject({ current: { dayIndex: 1 }, daySummary: { classification: 'completed_assignment' } });
    expect(await context.finance.listDays(OWNER)).toHaveLength(1);
    expect(await context.rewards.list(OWNER)).toHaveLength(1);
  });
});
