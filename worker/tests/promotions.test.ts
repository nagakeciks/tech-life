import { describe, expect, it } from 'vitest';
import { InMemoryCareerAssignmentStore } from '../src/assignments/store';
import { InMemoryCareerStore } from '../src/careers/store';
import type { EmploymentRecord } from '../src/careers/types';
import { listScenarioMetadata } from '../src/catalog';
import { FinanceService } from '../src/finance/service';
import { InMemoryFinanceStore } from '../src/finance/store';
import { handleRequest } from '../src/index';
import { InMemoryInterviewStore } from '../src/interviews/store';
import { PROMOTION_POLICY_VERSION } from '../src/promotions/policy';
import { PromotionService } from '../src/promotions/service';
import { InMemoryPromotionStore } from '../src/promotions/store';
import type { EmploymentCareerState, SalaryChangeLookup } from '../src/promotions/types';
import { InMemoryCareerRewardStore } from '../src/progression/store';
import type { CareerRewardRecord, TechnicalSkillId } from '../src/progression/types';
import { InMemoryScenarioSessionStore } from '../src/store';

const OWNER = 'promotion-owner-00000001';
const OTHER = 'promotion-owner-00000002';

function employment(
  id = 'employment-current',
  ownerSessionId = OWNER,
  status: 'active' | 'ended' = 'active',
  trackId: 'dotnet-developer' | 'it-support' = 'dotnet-developer',
): EmploymentRecord {
  return {
    id, ownerSessionId, applicationId: `application-${id}`, companyId: trackId === 'dotnet-developer' ? 'nexa-technologies' : 'northstar-it-services',
    vacancyId: trackId === 'dotnet-developer' ? 'nexa-junior-dotnet-001' : 'northstar-it-support-001',
    positionTitle: trackId === 'dotnet-developer' ? 'Junior .NET Developer' : 'IT Support Technician',
    trackId, careerTrack: trackId === 'dotnet-developer' ? '.NET Developer' : 'IT Support',
    jobLevel: 'entry-level', status, startedAt: '2026-11-29T00:00:00.000Z',
    endedAt: status === 'ended' ? '2026-11-29T01:00:00.000Z' : undefined,
    monthlySalarySen: trackId === 'dotnet-developer' ? 320_000 : 280_000,
  };
}

async function fixture(trackId: 'dotnet-developer' | 'it-support' = 'dotnet-developer') {
  const sessions = new InMemoryScenarioSessionStore();
  const interviews = new InMemoryInterviewStore();
  const careers = new InMemoryCareerStore(interviews);
  const assignments = new InMemoryCareerAssignmentStore();
  const rewards = new InMemoryCareerRewardStore();
  const financeStore = new InMemoryFinanceStore();
  const promotionStore = new InMemoryPromotionStore();
  const currentEmployment = employment('employment-current', OWNER, 'active', trackId);
  await careers.createEmployment(currentEmployment);
  let id = 0;
  const now = () => new Date('2026-11-29T00:00:00.000Z');
  const nextId = () => `promotion-id-${++id}`;
  const finance = new FinanceService(financeStore, careers, assignments, sessions, rewards, now, nextId, promotionStore);
  await finance.overview(OWNER);
  const service = new PromotionService(promotionStore, careers, rewards, financeStore, now, nextId);
  return { sessions, interviews, careers, assignments, rewards, financeStore, promotionStore, currentEmployment, finance, service };
}

async function addReward(
  store: InMemoryCareerRewardStore,
  index: number,
  options: {
    owner?: string;
    employmentId?: string;
    careerXp?: number;
    skillId?: TechnicalSkillId;
    skillXp?: number;
    performance?: number;
    success?: boolean;
    difficulty?: 'beginner' | 'intermediate';
    scenarioId?: string;
  } = {},
) {
  const ownerSessionId = options.owner ?? OWNER;
  const employmentId = options.employmentId ?? 'employment-current';
  const scenarioId = options.scenarioId ?? `NET-PROMO-${String(index).padStart(3, '0')}`;
  const record: CareerRewardRecord = {
    id: `reward-${employmentId}-${index}`, ownerSessionId, employmentId,
    scenarioSessionId: `session-${employmentId}-${index}`, scenarioId, scenarioTitle: `Scenario ${index}`,
    scenarioCategory: 'C# and .NET', difficulty: options.difficulty ?? 'beginner',
    outcomeType: options.success === false ? 'failure' : 'success', tierId: options.success === false ? 'not_completed' : 'completed',
    careerXp: options.careerXp ?? 60, skillId: options.skillId ?? 'csharp-dotnet',
    skillName: options.skillId === 'aspnet-core' ? 'ASP.NET Core' : 'C# / .NET', skillXp: options.skillXp ?? 30,
    performanceRating: options.performance ?? 70, totalScore: 80, totalTimeMinutes: 20,
    policyVersion: 'career-rewards-v1', createdAt: `2026-11-29T00:01:${String(index).padStart(2, '0')}.000Z`,
  };
  expect(await store.create(record)).toBe('created');
}

async function makeJuniorEligible(context: Awaited<ReturnType<typeof fixture>>, overrides: Parameters<typeof addReward>[2] = {}) {
  for (let index = 1; index <= 10; index += 1) await addReward(context.rewards, index, overrides);
}

describe('Phase 6.3 career levels and eligibility', () => {
  it('uses explicit vacancy mappings and persists the initial career state', async () => {
    const context = await fixture();
    const overview = await context.service.overview(OWNER);
    expect(overview.policyVersion).toBe(PROMOTION_POLICY_VERSION);
    expect(overview.career).toMatchObject({ level: { id: 'dotnet-junior' }, positionTitle: 'Junior .NET Developer', currentSalarySen: 320_000 });
    expect(await context.promotionStore.getCareerState(OWNER, context.currentEmployment.id)).toMatchObject({
      levelId: 'dotnet-junior', initialSalarySen: 320_000, initialPositionTitle: 'Junior .NET Developer',
    });
  });

  it('requires all Junior-to-Mid thresholds and creates exactly one pending trusted review', async () => {
    const context = await fixture();
    await makeJuniorEligible(context);
    const first = await context.service.overview(OWNER);
    const second = await context.service.overview(OWNER);
    expect(first.eligibility).toMatchObject({ status: 'pending', eligible: true, nextLevel: { id: 'dotnet-mid' } });
    expect(first.pending).toMatchObject({ fromLevel: { id: 'dotnet-junior' }, toLevel: { id: 'dotnet-mid' }, proposedSalarySen: 400_000 });
    expect(first.pending?.requirements.every((item) => item.satisfied)).toBe(true);
    expect(second.pending?.id).toBe(first.pending?.id);
    expect((await context.promotionStore.listReviews(OWNER))).toHaveLength(1);
  });

  it.each([
    ['XP', { careerXp: 50 }, 'career_xp'],
    ['skill level', { skillXp: 0 }, 'technical_skills'],
    ['performance', { performance: 60 }, 'current_performance'],
    ['successful assignments', { success: false }, 'successful_assignments'],
  ] as const)('rejects insufficient %s', async (_label, overrides, requirementId) => {
    const context = await fixture();
    await makeJuniorEligible(context, overrides);
    const overview = await context.service.overview(OWNER);
    expect(overview.pending).toBeUndefined();
    expect(overview.eligibility.status).toBe('not_eligible');
    expect(overview.eligibility.requirements.find((item) => item.id === requirementId)?.satisfied).toBe(false);
  });

  it('does not treat missing Lab rewards or duplicate scenario IDs across employers as distinct achievements', async () => {
    const context = await fixture();
    const prior = employment('employment-prior', OWNER, 'ended');
    await context.careers.createEmployment(prior);
    for (let index = 1; index <= 5; index += 1) {
      await addReward(context.rewards, index, { employmentId: prior.id, scenarioId: `SHARED-${index}`, careerXp: 120, skillXp: 60 });
      await addReward(context.rewards, index + 20, { employmentId: context.currentEmployment.id, scenarioId: `SHARED-${index}`, careerXp: 120, skillXp: 60 });
    }
    const overview = await context.service.overview(OWNER);
    expect(overview.eligibility.requirements.find((item) => item.id === 'successful_assignments')).toMatchObject({ current: 5, satisfied: false });
  });

  it('retains distinct cross-employer .NET achievements but uses current-employer performance', async () => {
    const context = await fixture();
    const prior = employment('employment-prior', OWNER, 'ended');
    await context.careers.createEmployment(prior);
    for (let index = 1; index <= 9; index += 1) await addReward(context.rewards, index, { employmentId: prior.id });
    await addReward(context.rewards, 10, { employmentId: context.currentEmployment.id, performance: 70 });
    expect((await context.service.overview(OWNER)).pending).toBeDefined();

    const low = await fixture();
    const lowPrior = employment('employment-prior-low', OWNER, 'ended');
    await low.careers.createEmployment(lowPrior);
    for (let index = 1; index <= 9; index += 1) await addReward(low.rewards, index, { employmentId: lowPrior.id });
    await addReward(low.rewards, 10, { employmentId: low.currentEmployment.id, performance: 25 });
    expect((await low.service.overview(OWNER)).eligibility.requirements.find((item) => item.id === 'current_performance')?.satisfied).toBe(false);
  });

  it('requires two Level-3 skills, 25 successes, 1800 XP, performance 80, and intermediate work for Senior', async () => {
    const context = await fixture();
    const state: EmploymentCareerState = {
      ownerSessionId: OWNER, employmentId: context.currentEmployment.id, trackId: 'dotnet-developer', levelId: 'dotnet-mid',
      initialPositionTitle: 'Junior .NET Developer', currentPositionTitle: 'Mid-Level .NET Developer', initialSalarySen: 320_000,
      version: 2, createdAt: '2026-11-29T00:00:00.000Z', updatedAt: '2026-11-29T00:00:00.000Z',
    };
    expect(await context.promotionStore.createCareerState(state)).toBe('created');
    for (let index = 1; index <= 25; index += 1) {
      await addReward(context.rewards, index, {
        careerXp: 72, performance: 80, skillXp: 20,
        skillId: index <= 12 ? 'csharp-dotnet' : 'aspnet-core',
        difficulty: index === 25 ? 'intermediate' : 'beginner',
      });
    }
    const overview = await context.service.overview(OWNER);
    expect(overview.pending).toMatchObject({ toLevel: { id: 'dotnet-senior' }, proposedSalarySen: 496_000 });
    expect(overview.pending?.requirements.every((item) => item.satisfied)).toBe(true);
  });

  it('configures IT Support levels without inventing promotion achievements', async () => {
    const context = await fixture('it-support');
    const overview = await context.service.overview(OWNER);
    expect(overview.career?.level.id).toBe('it-support-junior');
    expect(overview.eligibility).toMatchObject({ status: 'unsupported', eligible: false, requirements: [] });
  });
});

describe('promotion decisions and prospective salary', () => {
  it('accepts once, records role and salary history, and applies salary only next month', async () => {
    const context = await fixture();
    await makeJuniorEligible(context);
    const pending = (await context.service.overview(OWNER)).pending!;
    const accepted = await context.service.accept(OWNER, pending.id, { expectedVersion: pending.version, requestId: 'accept-promotion-0001' });
    expect(accepted.career).toMatchObject({ level: { id: 'dotnet-mid' }, positionTitle: 'Mid-Level .NET Developer', currentSalarySen: 320_000 });
    expect(accepted.history[0]).toMatchObject({ previousLevelId: 'dotnet-junior', newLevelId: 'dotnet-mid', previousSalarySen: 320_000, newSalarySen: 400_000 });
    expect(accepted.salaryHistory[0]).toMatchObject({ acceptedDayIndex: 0, effectiveDayIndex: 28, newSalarySen: 400_000 });
    expect(accepted.eligibility.requirements.find((item) => item.id === 'prior_salary_effective')?.satisfied).toBe(false);
    const retry = await context.service.accept(OWNER, pending.id, { expectedVersion: pending.version, requestId: 'accept-promotion-0001' });
    expect(retry.history).toHaveLength(1);
    expect(retry.salaryHistory).toHaveLength(1);
    for (let index = 0; index < 28; index += 1) {
      await context.finance.advance(OWNER, { expectedVersion: index + 1, requestId: `advance-after-promotion-${index}` });
    }
    expect((await context.service.overview(OWNER)).career?.currentSalarySen).toBe(400_000);
    expect((await context.finance.overview(OWNER)).employment?.monthlySalarySen).toBe(400_000);
  });

  it('declines without changing role or salary and generates one new review after a 28-day cooldown', async () => {
    const context = await fixture();
    await makeJuniorEligible(context);
    const pending = (await context.service.overview(OWNER)).pending!;
    const declined = await context.service.decline(OWNER, pending.id, { expectedVersion: pending.version, requestId: 'decline-promotion-01' });
    expect(declined.career).toMatchObject({ level: { id: 'dotnet-junior' }, currentSalarySen: 320_000 });
    expect(declined.eligibility).toMatchObject({ status: 'cooldown', nextReviewDayIndex: 28 });
    expect(declined.history).toHaveLength(0);
    expect(declined.salaryHistory).toHaveLength(0);
    expect((await context.service.overview(OWNER)).pending).toBeUndefined();
    for (let index = 0; index < 28; index += 1) {
      await context.finance.advance(OWNER, { expectedVersion: index + 1, requestId: `decline-cooldown-${index}` });
    }
    const reviewed = await context.service.overview(OWNER);
    expect(reviewed.pending).toBeDefined();
    expect((await context.promotionStore.listReviews(OWNER))).toHaveLength(2);
  });

  it('uses the scheduled salary for future workdays without rewriting prior payroll', async () => {
    const sessions = new InMemoryScenarioSessionStore();
    const interviews = new InMemoryInterviewStore();
    const careers = new InMemoryCareerStore(interviews);
    const assignments = new InMemoryCareerAssignmentStore();
    const rewards = new InMemoryCareerRewardStore();
    const financeStore = new InMemoryFinanceStore();
    await careers.createEmployment(employment('support-employment', OWNER, 'active', 'it-support'));
    for (const [index, scenario] of listScenarioMetadata().filter((item) => item.careerTrack === 'it-support').entries()) {
      await assignments.create({
        id: `support-exhausted-${index}`, ownerSessionId: OWNER, employmentId: 'support-employment',
        companyId: 'northstar-it-services', scenarioId: scenario.id, careerTrack: 'it-support',
        difficulty: 'beginner', category: scenario.category, status: 'completed', sequence: index,
        offeredAt: '2026-11-29T00:00:00.000Z', completedAt: '2026-11-29T00:00:00.000Z', updatedAt: '2026-11-29T00:00:00.000Z',
      });
    }
    const lookup: SalaryChangeLookup = { listSalaryChanges: async () => [{
      id: 'salary-change-1', ownerSessionId: OWNER, employmentId: 'support-employment', promotionId: 'promotion-1',
      previousSalarySen: 280_000, newSalarySen: 350_000, acceptedDayIndex: 16, acceptedGameDate: 'Year 1, Month 1, Day 17 (Wednesday)',
      effectiveDayIndex: 28, effectiveGameDate: 'Year 1, Month 2, Day 1 (Monday)', policyVersion: PROMOTION_POLICY_VERSION,
      createdAt: '2026-11-29T00:00:00.000Z',
    }] };
    let id = 0;
    const finance = new FinanceService(financeStore, careers, assignments, sessions, rewards,
      () => new Date('2026-11-29T00:00:00.000Z'), () => `finance-${++id}`, lookup);
    let payday;
    for (let index = 0; index < 26; index += 1) payday = await finance.advance(OWNER, { expectedVersion: index + 1, requestId: `salary-regression-${index}` });
    expect(payday!.payrolls[0]).toMatchObject({ paidSalarySen: 280_000, eligibleWorkdays: 20 });
    await finance.advance(OWNER, { expectedVersion: 27, requestId: 'salary-regression-26' });
    await finance.advance(OWNER, { expectedVersion: 28, requestId: 'salary-regression-27' });
    const nextMonth = await finance.advance(OWNER, { expectedVersion: 29, requestId: 'salary-regression-28' });
    expect(nextMonth.daySummary).toMatchObject({ accruedSalarySen: 17_500, paidEligible: true });
    expect((await financeStore.listPayroll(OWNER))[0]?.paidSalarySen).toBe(280_000);
  });
});

describe('promotion HTTP ownership and mutation boundary', () => {
  it('rejects forged transitions and keeps promotion records scoped to the session cookie', async () => {
    const context = await fixture();
    await makeJuniorEligible(context);
    const call = (owner: string, path: string, method = 'GET', body?: unknown) => handleRequest(new Request(`http://local.test${path}`, {
      method, headers: { Cookie: `techlife_dev_session=${owner}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }), context.sessions, {}, context.interviews, context.careers, context.rewards, context.assignments, context.financeStore, context.promotionStore);
    const ownerOverview = await call(OWNER, '/api/promotions');
    const ownerBody = await ownerOverview.json() as any;
    const promotionId = ownerBody.data.pending.id;
    const foreign = await call(OTHER, `/api/promotions/${promotionId}/accept`, 'POST', { expectedVersion: 1, requestId: 'foreign-accept-0001', careerLevel: 'dotnet-senior' });
    expect(foreign.status).toBe(404);
    const invalid = await call(OWNER, `/api/promotions/${promotionId}/accept`, 'POST', { expectedVersion: 999, requestId: 'forged-version-001', careerLevel: 'dotnet-senior', performance: 100 });
    expect(invalid.status).toBe(409);
    const accepted = await call(OWNER, `/api/promotions/${promotionId}/accept`, 'POST', { expectedVersion: 1, requestId: 'trusted-accept-0001', careerLevel: 'dotnet-senior', performance: 100 });
    expect(accepted.status).toBe(200);
    expect((await accepted.json() as any).data.career.level.id).toBe('dotnet-mid');
  });
});
