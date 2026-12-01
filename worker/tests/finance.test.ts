import { describe, expect, it } from 'vitest';
import { InMemoryCareerAssignmentStore } from '../src/assignments/store';
import { InMemoryCareerStore } from '../src/careers/store';
import type { EmploymentRecord } from '../src/careers/types';
import { FinanceService } from '../src/finance/service';
import { gameDateFromIndex, salaryForWorkday } from '../src/finance/policy';
import { InMemoryFinanceStore } from '../src/finance/store';
import { handleRequest } from '../src/index';
import { InMemoryInterviewStore } from '../src/interviews/store';
import { InMemoryCareerRewardStore } from '../src/progression/store';
import { InMemoryScenarioSessionStore } from '../src/store';
import { getScenario, listScenarioMetadata } from '../src/catalog';

const OWNER = 'finance-owner-000000001';
const OTHER = 'finance-owner-000000002';

function employment(trackId: 'dotnet-developer' | 'it-support' = 'it-support', ownerSessionId = OWNER): EmploymentRecord {
  return {
    id: `employment-${trackId}-${ownerSessionId}`, ownerSessionId, applicationId: `application-${ownerSessionId}`,
    vacancyId: trackId === 'it-support' ? 'northstar-it-support-001' : 'nexa-junior-dotnet-001',
    companyId: trackId === 'it-support' ? 'northstar-it-services' : 'nexa-technologies',
    positionTitle: trackId === 'it-support' ? 'IT Support Technician' : 'Junior .NET Developer', trackId,
    careerTrack: trackId === 'it-support' ? 'IT Support' : '.NET Developer', jobLevel: 'entry-level',
    status: 'active', startedAt: '2026-11-21T00:00:00.000Z',
  };
}

async function fixture(options: { employed?: boolean; trackId?: 'dotnet-developer' | 'it-support' } = {}) {
  const sessions = new InMemoryScenarioSessionStore();
  const interviews = new InMemoryInterviewStore();
  const careers = new InMemoryCareerStore(interviews);
  const assignments = new InMemoryCareerAssignmentStore();
  const rewards = new InMemoryCareerRewardStore();
  const financeStore = new InMemoryFinanceStore();
  if (options.employed ?? true) await careers.createEmployment(employment(options.trackId));
  let id = 0;
  const service = new FinanceService(financeStore, careers, assignments, sessions, rewards,
    () => new Date('2026-11-21T00:00:00.000Z'), () => `finance-id-${++id}`);
  return { service, financeStore, careers, assignments, sessions, interviews, rewards };
}

async function advance(service: FinanceService, count: number, startVersion = 1) {
  let result;
  for (let index = 0; index < count; index += 1) {
    result = await service.advance(OWNER, { expectedVersion: startVersion + index, requestId: `advance-request-${startVersion + index}` });
  }
  return result!;
}

async function exhaustAvailableTrack(context: Awaited<ReturnType<typeof fixture>>, trackId: 'dotnet-developer' | 'it-support') {
  const activeEmployment = (await context.careers.getCurrentEmployment(OWNER))!;
  const scenarios = listScenarioMetadata().filter((item) => item.careerTrack === trackId);
  for (const [index, scenario] of scenarios.entries()) {
    expect(await context.assignments.create({
      id: `exhausted-${trackId}-${index}`, ownerSessionId: OWNER, employmentId: activeEmployment.id,
      companyId: activeEmployment.companyId, scenarioId: scenario.id, careerTrack: scenario.careerTrack,
      difficulty: scenario.difficulty as 'beginner' | 'intermediate', category: scenario.category,
      status: 'completed', sequence: index, offeredAt: '2026-11-21T00:00:00.000Z',
      completedAt: '2026-11-21T00:00:00.000Z', updatedAt: '2026-11-21T00:00:00.000Z',
    })).toBe('created');
  }
}

describe('Phase 6.2 fictional calendar', () => {
  it('uses a stable 28-day calendar with Monday start and correct boundaries', () => {
    expect(gameDateFromIndex(0)).toMatchObject({ year: 1, month: 1, day: 1, weekday: 'Monday', isWorkday: true });
    expect(gameDateFromIndex(25)).toMatchObject({ day: 26, weekday: 'Friday', isPayday: true });
    expect(gameDateFromIndex(27)).toMatchObject({ day: 28, weekday: 'Sunday' });
    expect(gameDateFromIndex(28)).toMatchObject({ year: 1, month: 2, day: 1, weekday: 'Monday' });
    expect(gameDateFromIndex(335)).toMatchObject({ year: 1, month: 12, day: 28 });
    expect(gameDateFromIndex(336)).toMatchObject({ year: 2, month: 1, day: 1 });
  });

  it('initializes once, advances only explicitly, and preserves reload state', async () => {
    const context = await fixture({ employed: false });
    const first = await context.service.overview(OWNER);
    expect(first.calendar.current.dayIndex).toBe(0);
    expect((await context.service.overview(OWNER)).calendar.current.dayIndex).toBe(0);
    await advance(context.service, 3);
    expect((await context.service.overview(OWNER)).calendar).toMatchObject({ current: { dayIndex: 3 }, version: 4 });
    const reloaded = new FinanceService(context.financeStore, context.careers, context.assignments, context.sessions, context.rewards);
    expect((await reloaded.overview(OWNER)).calendar.current.dayIndex).toBe(3);
  });

  it('makes retries idempotent and rejects stale or concurrent transitions', async () => {
    const context = await fixture({ employed: false });
    await context.service.overview(OWNER);
    const first = await context.service.advance(OWNER, { expectedVersion: 1, requestId: 'same-request-0001' });
    const retry = await context.service.advance(OWNER, { expectedVersion: 1, requestId: 'same-request-0001' });
    expect(retry).toEqual(first);
    await expect(context.service.advance(OWNER, { expectedVersion: 1, requestId: 'stale-request-01' }))
      .rejects.toMatchObject({ status: 409, code: 'STALE_CALENDAR_VERSION' });
    const results = await Promise.allSettled([
      context.service.advance(OWNER, { expectedVersion: 2, requestId: 'concurrent-one-01' }),
      context.service.advance(OWNER, { expectedVersion: 2, requestId: 'concurrent-two-01' }),
    ]);
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    expect((await context.financeStore.listDays(OWNER))).toHaveLength(2);
  });
});

describe('salary, payday, and expenses', () => {
  it('allocates integer sen exactly across all twenty workdays', () => {
    expect(Array.from({ length: 20 }, (_, index) => salaryForWorkday(320_003, index + 1)).reduce((a, b) => a + b, 0)).toBe(320_003);
    expect(salaryForWorkday(320_003, 1)).toBe(16_001);
    expect(salaryForWorkday(320_003, 4)).toBe(16_000);
  });

  it('pays a full exhausted-content IT Support month exactly once and applies month-end expenses without negative cash', async () => {
    const context = await fixture();
    await exhaustAvailableTrack(context, 'it-support');
    const payday = await advance(context.service, 26);
    expect(payday.daySummary).toMatchObject({ day: 26, classification: 'no_assignment_available', paidEligible: true });
    expect(payday.payrolls).toHaveLength(1);
    expect(payday.payrolls[0]).toMatchObject({ accruedSalarySen: 280_000, paidSalarySen: 280_000 });
    expect(payday.balanceSen).toBe(280_000);
    await advance(context.service, 2, 27);
    const overview = await context.service.overview(OWNER);
    expect(overview).toMatchObject({ balanceSen: 160_000, outstandingExpensesSen: 0, lifetimeIncomeSen: 280_000, lifetimeExpensesPaidSen: 120_000 });
    expect(overview.obligations).toHaveLength(4);
    expect((await context.financeStore.listPayroll(OWNER))).toHaveLength(1);
    expect((await context.financeStore.listTransactions(OWNER))).toHaveLength(5);
  });

  it('records unemployed days, carries unpaid obligations, and settles them from later salary before current expenses', async () => {
    const context = await fixture({ employed: false });
    await advance(context.service, 28);
    let overview = await context.service.overview(OWNER);
    expect(overview).toMatchObject({ balanceSen: 0, outstandingExpensesSen: 120_000, lifetimeIncomeSen: 0 });
    expect((await context.financeStore.listDays(OWNER)).filter((item) => item.classification === 'unemployed')).toHaveLength(20);
    await context.careers.createEmployment(employment());
    await exhaustAvailableTrack(context, 'it-support');
    await advance(context.service, 28, 29);
    overview = await context.service.overview(OWNER);
    expect(overview).toMatchObject({ balanceSen: 40_000, outstandingExpensesSen: 0, lifetimeIncomeSen: 280_000, lifetimeExpensesPaidSen: 240_000 });
    expect(overview.transactions.some((item) => item.type === 'debt_repayment')).toBe(true);
  });

  it('does not pay a skipped or continued .NET workday', async () => {
    const context = await fixture({ trackId: 'dotnet-developer' });
    const skipped = await context.service.advance(OWNER, { expectedVersion: 1, requestId: 'dotnet-skipped-01' });
    expect(skipped.daySummary).toMatchObject({ classification: 'skipped_workday', accruedSalarySen: 0 });
    await context.assignments.create({
      id: 'assignment-active', ownerSessionId: OWNER, employmentId: employment('dotnet-developer').id,
      companyId: 'nexa-technologies', scenarioId: 'NET-WORK-B-001', difficulty: 'beginner', category: 'C# and .NET',
      status: 'accepted', sequence: 0, offeredAt: '2026-11-21T00:00:00.000Z', acceptedAt: '2026-11-21T00:00:00.000Z', updatedAt: '2026-11-21T00:00:00.000Z',
    });
    const continued = await context.service.advance(OWNER, { expectedVersion: 2, requestId: 'dotnet-continued-01' });
    expect(continued.daySummary).toMatchObject({ classification: 'continued_assignment', accruedSalarySen: 0 });
  });

  it.each(['IT-WORK-B-001', 'IT-WORK-B-040', 'IT-WORK-I-001', 'IT-WORK-I-040'])('classifies completed IT Support ticket %s as paid work exactly once without fabricating XP', async (scenarioId) => {
    const context = await fixture();
    const activeEmployment = (await context.careers.getCurrentEmployment(OWNER))!;
    await context.sessions.create({
      id: 'support-completed-session', ownerSessionId: OWNER, scenarioId, source: 'career',
      employmentId: activeEmployment.id, schemaVersion: 1, status: 'completed', currentNodeId: 'resolve', state: {},
      revealedEvidence: [], history: [], totalScore: 40, totalTimeMinutes: 20, stressChange: -2, reputationChange: 3,
      completion: { outcomeId: 'success', outcomeType: 'success', outcomeDescription: 'Resolved', tierId: 'excellent',
        tierDescription: 'Excellent', rewards: {}, rootCause: 'Synthetic isolated finance fixture', technicalExplanation: 'Synthetic isolated finance fixture' },
      version: 6, createdAt: '2026-11-21T00:00:00.000Z', updatedAt: '2026-11-21T00:00:00.000Z', expiresAt: '2027-11-21T00:00:00.000Z',
    });
    await context.assignments.create({
      id: 'support-completed-assignment', ownerSessionId: OWNER, employmentId: activeEmployment.id,
      companyId: activeEmployment.companyId, scenarioId, careerTrack: 'it-support',
      difficulty: getScenario(scenarioId)!.difficulty as 'beginner' | 'intermediate', category: getScenario(scenarioId)!.category, status: 'completed', sequence: 0,
      scenarioSessionId: 'support-completed-session', offeredAt: '2026-11-21T00:00:00.000Z',
      acceptedAt: '2026-11-21T00:00:00.000Z', startedAt: '2026-11-21T00:00:00.000Z',
      completedAt: '2026-11-21T00:00:00.000Z', updatedAt: '2026-11-21T00:00:00.000Z',
    });
    const completed = await context.service.advance(OWNER, { expectedVersion: 1, requestId: 'support-completed-workday' });
    expect(completed.daySummary).toMatchObject({
      classification: 'completed_assignment', paidEligible: true, accruedSalarySen: 14_000,
      sourceScenarioSessionId: 'support-completed-session', careerXp: 0,
    });
    const next = await context.service.advance(OWNER, { expectedVersion: 2, requestId: 'support-no-duplicate-workday' });
    expect(next.daySummary).toMatchObject({ classification: 'skipped_workday', paidEligible: false, accruedSalarySen: 0 });
  });

  it('prorates employment that begins mid-month and preserves the configured employer association', async () => {
    const context = await fixture({ employed: false });
    await advance(context.service, 7);
    await context.careers.createEmployment(employment());
    await exhaustAvailableTrack(context, 'it-support');
    const payday = await advance(context.service, 19, 8);
    expect(payday.payrolls).toHaveLength(1);
    expect(payday.payrolls[0]).toMatchObject({
      employmentId: employment().id, companyId: 'northstar-it-services', eligibleWorkdays: 15,
      accruedSalarySen: 210_000, paidSalarySen: 210_000, paymentDayIndex: 25,
    });
  });

  it('records a zero-value payroll audit row without fabricating a salary transaction', async () => {
    const context = await fixture({ trackId: 'dotnet-developer' });
    const payday = await advance(context.service, 26);
    expect(payday.payrolls).toHaveLength(1);
    expect(payday.payrolls[0]).toMatchObject({ eligibleWorkdays: 0, paidSalarySen: 0 });
    expect(payday.transactions).toHaveLength(0);
    expect((await context.financeStore.listTransactions(OWNER))).toHaveLength(0);
  });
});

describe('finance HTTP ownership boundary', () => {
  it('keeps calendars and ledgers scoped to the existing HttpOnly identity', async () => {
    const context = await fixture({ employed: false });
    const call = (owner: string, path: string, method = 'GET', body?: unknown) => handleRequest(new Request(`http://local.test${path}`, {
      method, headers: { Cookie: `techlife_dev_session=${owner}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }), context.sessions, {}, context.interviews, context.careers, context.rewards, context.assignments, context.financeStore);
    const first = await call(OWNER, '/api/calendar/advance', 'POST', { expectedVersion: 1, requestId: 'http-advance-owner-01' });
    expect(first.status).toBe(200);
    const foreign = await call(OTHER, '/api/finance');
    expect((await foreign.json() as any).data).toMatchObject({ balanceSen: 0, calendar: { current: { dayIndex: 0 } } });
    const owner = await call(OWNER, '/api/finance');
    expect((await owner.json() as any).data.calendar.current.dayIndex).toBe(1);
  });
});
