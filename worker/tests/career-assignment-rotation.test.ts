import { describe, expect, it } from 'vitest';
import { CareerAssignmentService, MIXED_DIFFICULTY_CYCLE } from '../src/assignments/service';
import { InMemoryCareerAssignmentStore } from '../src/assignments/store';
import type { CareerAssignmentDelivery } from '../src/assignments/types';
import { InMemoryCareerStore } from '../src/careers/store';
import type { EmploymentRecord } from '../src/careers/types';
import { getScenario, listScenarioMetadata } from '../src/catalog';
import { handleRequest } from '../src/index';
import { InMemoryInterviewStore } from '../src/interviews/store';
import { skillForScenarioCategory } from '../src/progression/policy';
import { InMemoryCareerRewardStore } from '../src/progression/store';
import { InMemoryScenarioSessionStore } from '../src/store';
import type { ScenarioSessionRecord } from '../src/types';

const OWNER = 'assignment-owner-00000001';
const OTHER_OWNER = 'assignment-owner-00000002';

function employment(
  id = 'employment-dotnet-one',
  ownerSessionId = OWNER,
  trackId: 'dotnet-developer' | 'it-support' = 'dotnet-developer',
): EmploymentRecord {
  return {
    id, ownerSessionId, applicationId: `application-${id}`, vacancyId: `vacancy-${id}`,
    companyId: trackId === 'dotnet-developer' ? 'nexa-technologies' : 'northstar-it-services',
    positionTitle: trackId === 'dotnet-developer' ? 'Junior .NET Developer' : 'IT Support Technician',
    trackId, careerTrack: trackId === 'dotnet-developer' ? '.NET Developer' : 'IT Support',
    jobLevel: 'entry-level', status: 'active', startedAt: '2026-11-20T00:00:00.000Z',
  };
}

function completedSession(
  scenarioId: string,
  index: number,
  options: { owner?: string; employmentId?: string; source?: 'career' | 'development' | 'legacy'; success?: boolean } = {},
): ScenarioSessionRecord {
  const scenario = getScenario(scenarioId)!;
  const success = options.success ?? true;
  const outcome = scenario.outcomes.find((item) => success ? item.type === 'success' : item.type !== 'success')!;
  const timestamp = `2026-11-20T00:${String(index).padStart(2, '0')}:00.000Z`;
  return {
    id: `rotation-session-${scenarioId}-${index}-${options.source ?? 'career'}`,
    ownerSessionId: options.owner ?? OWNER,
    scenarioId,
    source: options.source ?? 'career',
    employmentId: options.employmentId ?? 'employment-dotnet-one',
    schemaVersion: 1,
    status: 'completed',
    currentNodeId: scenario.startNodeId,
    state: {}, revealedEvidence: [], history: [], totalScore: success ? 40 : 0,
    totalTimeMinutes: 10, stressChange: 0, reputationChange: 0,
    completion: {
      outcomeId: outcome.id, outcomeType: outcome.type, outcomeDescription: outcome.description,
      tierId: success ? 'excellent' : 'not_completed', tierDescription: success ? 'Excellent' : 'Not completed',
      rewards: outcome.rewards, rootCause: scenario.rootCause, technicalExplanation: scenario.technicalExplanation,
    },
    version: 1, createdAt: timestamp, updatedAt: timestamp, expiresAt: '2027-11-20T00:00:00.000Z',
  };
}

async function fixture(withEmployment = true, trackId: 'dotnet-developer' | 'it-support' = 'dotnet-developer') {
  const sessions = new InMemoryScenarioSessionStore();
  const interviews = new InMemoryInterviewStore();
  const careers = new InMemoryCareerStore(interviews);
  const assignments = new InMemoryCareerAssignmentStore();
  if (withEmployment) await careers.createEmployment(employment(trackId === 'dotnet-developer' ? undefined : 'employment-support', OWNER, trackId));
  let id = 0;
  const service = new CareerAssignmentService(
    assignments, sessions, careers,
    () => new Date(Date.UTC(2026, 10, 20, 1, 0, id)),
    () => `career-assignment-${++id}`,
  );
  return { service, sessions, careers, assignments, interviews };
}

async function finishDelivery(
  context: Awaited<ReturnType<typeof fixture>>,
  delivery: CareerAssignmentDelivery,
  index: number,
  success = true,
) {
  const record = delivery.record!;
  await context.service.accept(OWNER, record.id);
  const session = completedSession(record.scenarioId, index, { employmentId: record.employmentId, success });
  expect(await context.sessions.create(session)).toBe('created');
  await context.service.linkSession(OWNER, record.id, session.id);
  await context.service.completeSession(OWNER, session.id);
  return session;
}

describe('server-authoritative career assignment rotation', () => {
  it('reports unavailable work for unemployed players and delivers IT Support tickets', async () => {
    expect((await (await fixture(false)).service.currentOrDeliver(OWNER))).toMatchObject({ state: 'unavailable' });
    expect((await (await fixture(true, 'it-support')).service.currentOrDeliver(OWNER))).toMatchObject({
      state: 'offered', assignment: { careerTrack: 'it-support', difficulty: 'beginner' },
      progress: { careerTrack: 'it-support', beginner: { total: 40 }, intermediate: { total: 40, available: true, unlocked: false } },
    });
  });

  it('delivers all eighty IT Support assignments once, unlocks authored Intermediate work, and reports exhaustion', async () => {
    const context = await fixture(true, 'it-support');
    const seen = new Set<string>();
    for (let index = 0; index < 80; index += 1) {
      const delivery = await context.service.currentOrDeliver(OWNER);
      expect(delivery).toMatchObject({ state: 'offered', assignment: { careerTrack: 'it-support' } });
      if (index < 10) expect(delivery.assignment?.difficulty).toBe('beginner');
      expect(seen.has(delivery.assignment!.id)).toBe(false);
      seen.add(delivery.assignment!.id);
      await finishDelivery(context, delivery, index + 1);
    }
    expect(seen).toEqual(new Set(listScenarioMetadata().filter((item) => item.careerTrack === 'it-support').map((item) => item.id)));
    expect(await context.service.currentOrDeliver(OWNER)).toMatchObject({
      state: 'exhausted', progress: { beginner: { completed: 40, total: 40, remaining: 0 },
        intermediate: { completed: 40, total: 40, remaining: 0, available: true, unlocked: true }, remainingEligibleAssignments: 0 },
    });
  });

  it('preserves consumed 001-010 IT Support history and delivers only expansion content next', async () => {
    const context = await fixture(true, 'it-support');
    for (let index = 1; index <= 10; index += 1) {
      const scenarioId = `IT-WORK-B-${String(index).padStart(3, '0')}`;
      await context.sessions.create(completedSession(scenarioId, index, { employmentId: 'employment-support' }));
    }
    const delivery = await context.service.currentOrDeliver(OWNER);
    expect(delivery).toMatchObject({
      state: 'offered', assignment: { careerTrack: 'it-support', difficulty: 'beginner' },
      progress: { beginner: { completed: 10, total: 40, remaining: 29 }, intermediate: { total: 40, remaining: 40, available: true, unlocked: true } },
    });
    expect(Number(delivery.assignment!.id.slice(-3))).toBeGreaterThanOrEqual(11);
  });

  it('delivers one stable current assignment under repeated and concurrent requests', async () => {
    const context = await fixture();
    expect(await context.service.progress(OWNER)).toMatchObject({
      intermediateUnlock: { completed: 0, required: 10, unlocked: false },
    });
    const deliveries = await Promise.all(Array.from({ length: 8 }, () => context.service.currentOrDeliver(OWNER)));
    expect(new Set(deliveries.map((item) => item.record?.id)).size).toBe(1);
    expect(new Set(deliveries.map((item) => item.assignment?.id)).size).toBe(1);
    expect((await context.assignments.list(OWNER))).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ state: 'offered', assignment: { difficulty: 'beginner' } });
  });

  it.each([
    ['dotnet-developer', 'IT-WORK-B-001', 'it-support'],
    ['it-support', 'NET-WORK-B-001', 'dotnet-developer'],
  ] as const)('rejects a persisted %s employment assignment owned by the %s scenario track', async (employmentTrack, scenarioId, scenarioTrack) => {
    const context = await fixture(true, employmentTrack);
    const activeEmployment = (await context.careers.getCurrentEmployment(OWNER))!;
    await context.assignments.create({
      id: `wrong-track-${employmentTrack}`, ownerSessionId: OWNER, employmentId: activeEmployment.id,
      companyId: activeEmployment.companyId, scenarioId, careerTrack: scenarioTrack,
      difficulty: 'beginner', category: getScenario(scenarioId)!.category, status: 'offered', sequence: 0,
      offeredAt: '2026-11-20T00:00:00.000Z', updatedAt: '2026-11-20T00:00:00.000Z',
    });
    await expect(context.service.accept(OWNER, `wrong-track-${employmentTrack}`)).rejects.toMatchObject({
      code: 'ASSIGNMENT_EMPLOYMENT_MISMATCH',
    });
  });

  it('requires ten distinct successful beginner career sessions from valid .NET employment', async () => {
    const context = await fixture();
    await context.sessions.create(completedSession('NET-WORK-B-001', 1));
    await context.sessions.create(completedSession('NET-WORK-B-001', 2));
    await context.sessions.create(completedSession('NET-WORK-B-002', 3, { source: 'development' }));
    await context.sessions.create(completedSession('NET-WORK-B-003', 4, { success: false }));
    await context.sessions.create(completedSession('NET-WORK-B-004', 5, { employmentId: 'missing-employment' }));
    for (const [offset, id] of ['005', '006', '007', '008', '009', '010', '011', '012'].entries()) {
      await context.sessions.create(completedSession(`NET-WORK-B-${id}`, offset + 6));
    }
    expect(await context.service.progress(OWNER)).toMatchObject({
      intermediateUnlock: { completed: 9, required: 10, unlocked: false },
      intermediate: { unlocked: false },
    });
    await context.sessions.create(completedSession('NET-WORK-B-013', 14));
    expect(await context.service.progress(OWNER)).toMatchObject({
      intermediateUnlock: { completed: 10, required: 10, unlocked: true },
      intermediate: { unlocked: true },
    });
  });

  it('derives IT Support unlock from ten distinct successful Beginner career sessions only', async () => {
    const context = await fixture(true, 'it-support');
    const supportEmploymentId = 'employment-support';
    await context.sessions.create(completedSession('IT-WORK-B-001', 1, { employmentId: supportEmploymentId }));
    await context.sessions.create(completedSession('IT-WORK-B-001', 2, { employmentId: supportEmploymentId }));
    await context.sessions.create(completedSession('IT-WORK-B-002', 3, { employmentId: supportEmploymentId, source: 'development' }));
    await context.sessions.create(completedSession('IT-WORK-B-003', 4, { employmentId: supportEmploymentId, success: false }));
    await context.sessions.create(completedSession('IT-WORK-B-004', 5, { employmentId: 'missing-employment' }));
    await context.sessions.create(completedSession('NET-WORK-B-001', 6, { employmentId: supportEmploymentId }));
    for (const [offset, id] of ['005', '006', '007', '008', '009', '010', '011', '012'].entries()) {
      await context.sessions.create(completedSession(`IT-WORK-B-${id}`, offset + 7, { employmentId: supportEmploymentId }));
    }
    expect(await context.service.progress(OWNER)).toMatchObject({
      careerTrack: 'it-support',
      intermediateUnlock: { completed: 9, required: 10, unlocked: false },
      intermediate: { total: 40, unlocked: false },
    });
    await context.sessions.create(completedSession('IT-WORK-B-013', 20, { employmentId: supportEmploymentId }));
    expect(await context.service.progress(OWNER)).toMatchObject({
      intermediateUnlock: { completed: 10, required: 10, unlocked: true },
      intermediate: { unlocked: true },
    });
  });

  it('preserves IT Support achievements across support employers and restores them after a track change', async () => {
    const context = await fixture(true, 'it-support');
    for (let index = 1; index <= 9; index += 1) {
      await context.sessions.create(completedSession(`IT-WORK-B-${String(index).padStart(3, '0')}`, index, { employmentId: 'employment-support' }));
    }
    const firstSupportEmployment = (await context.careers.getCurrentEmployment(OWNER))!;
    await context.careers.updateEmployment({ ...firstSupportEmployment, status: 'ended', endedAt: '2026-11-20T02:00:00.000Z' });
    const secondSupportEmployment = employment('employment-support-two', OWNER, 'it-support');
    await context.careers.createEmployment(secondSupportEmployment);
    await context.sessions.create(completedSession('IT-WORK-B-010', 10, { employmentId: secondSupportEmployment.id }));
    expect((await context.service.progress(OWNER)).intermediate.unlocked).toBe(true);

    await context.careers.updateEmployment({ ...secondSupportEmployment, status: 'ended', endedAt: '2026-11-20T03:00:00.000Z' });
    const dotnetEmployment = employment('employment-dotnet-after-support');
    await context.careers.createEmployment(dotnetEmployment);
    expect(await context.service.progress(OWNER)).toMatchObject({ careerTrack: 'dotnet-developer', intermediateUnlock: { completed: 0, unlocked: false } });

    await context.careers.updateEmployment({ ...dotnetEmployment, status: 'ended', endedAt: '2026-11-20T04:00:00.000Z' });
    await context.careers.createEmployment(employment('employment-support-three', OWNER, 'it-support'));
    expect(await context.service.progress(OWNER)).toMatchObject({ careerTrack: 'it-support', intermediateUnlock: { completed: 10, unlocked: true } });
  });

  it('keeps the current Beginner support assignment active when Intermediate unlocks', async () => {
    const context = await fixture(true, 'it-support');
    const active = await context.service.currentOrDeliver(OWNER);
    for (let index = 1; index <= 10; index += 1) {
      await context.sessions.create(completedSession(`IT-WORK-B-${String(index + 10).padStart(3, '0')}`, index, { employmentId: 'employment-support' }));
    }
    const afterUnlock = await context.service.currentOrDeliver(OWNER);
    expect(afterUnlock.record?.id).toBe(active.record?.id);
    expect(afterUnlock).toMatchObject({ assignment: { difficulty: 'beginner' }, progress: { intermediate: { unlocked: true } } });
  });

  it('preserves valid successes across .NET employment history and cancels a stale current offer on job change', async () => {
    const context = await fixture();
    for (const [index, item] of listScenarioMetadata().filter((item) => item.difficulty === 'beginner').slice(0, 9).entries()) {
      await context.sessions.create(completedSession(item.id, index + 1));
    }
    const stale = await context.service.currentOrDeliver(OWNER);
    const previous = (await context.careers.getCurrentEmployment(OWNER))!;
    await context.careers.updateEmployment({ ...previous, status: 'ended', endedAt: '2026-11-20T02:00:00.000Z' });
    const nextEmployment = employment('employment-dotnet-two');
    await context.careers.createEmployment(nextEmployment);
    await context.sessions.create(completedSession('NET-WORK-B-020', 20, { employmentId: nextEmployment.id }));
    const replacement = await context.service.currentOrDeliver(OWNER);
    expect(replacement.record?.employmentId).toBe(nextEmployment.id);
    expect(replacement.record?.id).not.toBe(stale.record?.id);
    expect((await context.assignments.get(stale.record!.id, OWNER))?.status).toBe('cancelled');
    expect(replacement.progress.intermediate.unlocked).toBe(true);
  });

  it('cancels a stale IT Support offer on a cross-track job change and preserves the global D1 sequence', async () => {
    const context = await fixture(true, 'it-support');
    const supportOffer = await context.service.currentOrDeliver(OWNER);
    expect(supportOffer.record).toMatchObject({ sequence: 0, careerTrack: 'it-support' });
    const prior = (await context.careers.getCurrentEmployment(OWNER))!;
    await context.careers.updateEmployment({ ...prior, status: 'ended', endedAt: '2026-11-20T02:00:00.000Z' });
    await context.careers.createEmployment(employment('employment-dotnet-after-support'));
    const dotnetOffer = await context.service.currentOrDeliver(OWNER);
    expect((await context.assignments.get(supportOffer.record!.id, OWNER))?.status).toBe('cancelled');
    expect(dotnetOffer).toMatchObject({ record: { sequence: 1, careerTrack: 'dotnet-developer' }, assignment: { careerTrack: 'dotnet-developer' } });
  });

  it('uses the deterministic 70/30 beginner/intermediate cycle after unlock without repeats', async () => {
    const context = await fixture();
    const seen = new Set<string>();
    for (let index = 0; index < 10; index += 1) {
      const delivery = await context.service.currentOrDeliver(OWNER);
      expect(delivery.assignment?.difficulty).toBe('beginner');
      seen.add(delivery.assignment!.id);
      await finishDelivery(context, delivery, index + 1);
    }
    expect((await context.service.progress(OWNER)).intermediate.unlocked).toBe(true);
    const postUnlock: string[] = [];
    for (let index = 0; index < MIXED_DIFFICULTY_CYCLE.length; index += 1) {
      const delivery = await context.service.currentOrDeliver(OWNER);
      postUnlock.push(delivery.assignment!.difficulty);
      expect(seen.has(delivery.assignment!.id)).toBe(false);
      seen.add(delivery.assignment!.id);
      await finishDelivery(context, delivery, index + 20);
    }
    expect(postUnlock).toEqual([...MIXED_DIFFICULTY_CYCLE]);
    expect(postUnlock.filter((item) => item === 'beginner')).toHaveLength(7);
    expect(postUnlock.filter((item) => item === 'intermediate')).toHaveLength(3);
    expect((await context.service.progress(OWNER))).toMatchObject({
      intermediateUnlock: { completed: 10, required: 10, unlocked: true },
    });
  });

  it('uses the same deterministic 70/30 cycle for IT Support without .NET history distortion', async () => {
    const context = await fixture(true, 'it-support');
    const seen = new Set<string>();
    for (let index = 0; index < 10; index += 1) {
      const delivery = await context.service.currentOrDeliver(OWNER);
      expect(delivery.assignment?.difficulty).toBe('beginner');
      seen.add(delivery.assignment!.id);
      await finishDelivery(context, delivery, index + 1);
    }
    const postUnlock: string[] = [];
    for (let index = 0; index < MIXED_DIFFICULTY_CYCLE.length; index += 1) {
      const delivery = await context.service.currentOrDeliver(OWNER);
      postUnlock.push(delivery.assignment!.difficulty);
      expect(delivery.assignment?.careerTrack).toBe('it-support');
      expect(seen.has(delivery.assignment!.id)).toBe(false);
      seen.add(delivery.assignment!.id);
      await finishDelivery(context, delivery, index + 20);
    }
    expect(postUnlock).toEqual([...MIXED_DIFFICULTY_CYCLE]);
  });

  it('falls back between exhausted difficulty pools and reports full exhaustion without repeating work', async () => {
    const beginnerEmpty = await fixture();
    const beginners = listScenarioMetadata().filter((item) => item.difficulty === 'beginner');
    for (const [index, scenario] of beginners.entries()) {
      await beginnerEmpty.sessions.create(completedSession(scenario.id, index + 1));
    }
    expect((await beginnerEmpty.service.currentOrDeliver(OWNER)).assignment?.difficulty).toBe('intermediate');

    const intermediateEmpty = await fixture();
    for (const [index, scenario] of beginners.slice(0, 10).entries()) {
      await intermediateEmpty.sessions.create(completedSession(scenario.id, index + 1));
    }
    for (const [index, scenario] of listScenarioMetadata().filter((item) => item.difficulty === 'intermediate').entries()) {
      await intermediateEmpty.sessions.create(completedSession(scenario.id, index + 20, { success: false }));
    }
    expect((await intermediateEmpty.service.currentOrDeliver(OWNER)).assignment?.difficulty).toBe('beginner');

    const exhausted = await fixture();
    for (const [index, scenario] of listScenarioMetadata().entries()) {
      await exhausted.sessions.create(completedSession(scenario.id, index + 1));
    }
    expect(await exhausted.service.currentOrDeliver(OWNER)).toMatchObject({
      state: 'exhausted', message: "You've completed all currently available work assignments.",
      progress: { remainingEligibleAssignments: 0 },
    });
  });

  it('maps every registered category to an explicit skill and preserves track-specific counts', () => {
    const metadata = listScenarioMetadata();
    expect(metadata.filter((item) => item.difficulty === 'beginner')).toHaveLength(80);
    expect(metadata.filter((item) => item.difficulty === 'intermediate')).toHaveLength(80);
    expect(metadata.filter((item) => item.careerTrack === 'dotnet-developer')).toHaveLength(80);
    expect(metadata.filter((item) => item.careerTrack === 'it-support')).toHaveLength(80);
    expect(metadata.every((item) => skillForScenarioCategory(item.category))).toBe(true);
  });
});

describe('career assignment HTTP trust boundaries', () => {
  it('blocks forced starts until the owned delivered assignment is accepted', async () => {
    const context = await fixture();
    const rewards = new InMemoryCareerRewardStore();
    const call = (owner: string, path: string, method = 'GET', body?: unknown) => handleRequest(
      new Request(`http://local.test${path}`, {
        method, headers: { Cookie: `techlife_dev_session=${owner}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      context.sessions, { enforceEmployment: true }, context.interviews, context.careers, rewards, context.assignments,
    );
    const delivery = (await (await call(OWNER, '/api/career-assignment')).json() as any).data;
    const forced = await call(OWNER, '/api/scenario-sessions', 'POST', { scenarioId: delivery.assignment.id });
    expect(forced.status).toBe(403);
    expect(await forced.json()).toMatchObject({ error: { code: 'ASSIGNMENT_NOT_ACCEPTED' } });
    const otherScenario = listScenarioMetadata().find((item) => item.id !== delivery.assignment.id)!;
    const arbitrary = await call(OWNER, '/api/scenario-sessions', 'POST', { scenarioId: otherScenario.id });
    expect(arbitrary.status).toBe(403);
    const crossOwner = await call(OTHER_OWNER, `/api/career-assignments/${delivery.record.id}/accept`, 'POST', {});
    expect(crossOwner.status).toBe(404);
    expect((await (await call(OWNER, `/api/career-assignments/${delivery.record.id}/accept`, 'POST', {})).json() as any).data.state).toBe('accepted');
    expect((await call(OWNER, '/api/scenario-sessions', 'POST', { scenarioId: delivery.assignment.id })).status).toBe(201);
  });
});
