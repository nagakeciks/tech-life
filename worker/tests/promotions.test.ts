import { describe, expect, it } from 'vitest';
import { InMemoryCareerAssignmentStore } from '../src/assignments/store';
import { InMemoryCareerStore } from '../src/careers/store';
import type { EmploymentRecord } from '../src/careers/types';
import { listScenarioMetadata } from '../src/catalog';
import { FinanceService } from '../src/finance/service';
import { InMemoryFinanceStore } from '../src/finance/store';
import { handleRequest } from '../src/index';
import { InMemoryInterviewStore } from '../src/interviews/store';
import {
  DOTNET_PROMOTION_POLICY_VERSION,
  IT_SUPPORT_PROMOTION_POLICY_VERSION,
  PROMOTION_REQUIREMENTS,
  PROMOTION_POLICY_VERSION,
  careerLevel,
  nextMonthStartDayIndex,
  promotionRequirementPolicy,
} from '../src/promotions/policy';
import { PromotionService } from '../src/promotions/service';
import { InMemoryPromotionStore } from '../src/promotions/store';
import type { EmploymentCareerState, SalaryChangeLookup } from '../src/promotions/types';
import { InMemoryCareerRewardStore } from '../src/progression/store';
import { skillForScenarioCategory, TECHNICAL_SKILLS } from '../src/progression/policy';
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
    trackId?: 'dotnet-developer' | 'it-support';
  } = {},
) {
  const ownerSessionId = options.owner ?? OWNER;
  const employmentId = options.employmentId ?? 'employment-current';
  const difficulty = options.difficulty ?? 'beginner';
  const supportSkills = new Set<TechnicalSkillId>([
    'hardware-endpoints', 'operating-systems-troubleshooting', 'networking', 'identity-access',
    'microsoft-365-collaboration', 'security-incident-response', 'it-operations-automation',
  ]);
  const trackId = options.trackId ?? (options.skillId && supportSkills.has(options.skillId) ? 'it-support' : 'dotnet-developer');
  const candidates = listScenarioMetadata().filter((item) => item.careerTrack === trackId
    && item.difficulty === difficulty
    && (!options.skillId || skillForScenarioCategory(item.category) === options.skillId));
  const scenario = options.scenarioId
    ? listScenarioMetadata().find((item) => item.id === options.scenarioId)
    : candidates[(index - 1) % candidates.length];
  if (!scenario) throw new Error(`No ${trackId} ${difficulty} scenario is available for promotion test ${index}.`);
  const expectedSkill = skillForScenarioCategory(scenario.category);
  if (!expectedSkill || (options.skillId && options.skillId !== expectedSkill)) {
    throw new Error(`Scenario ${scenario.id} does not match the requested promotion-test skill.`);
  }
  const record: CareerRewardRecord = {
    id: `reward-${employmentId}-${index}`, ownerSessionId, employmentId,
    scenarioSessionId: `session-${employmentId}-${index}`, scenarioId: scenario.id, scenarioTitle: scenario.title,
    scenarioCategory: scenario.category, difficulty,
    outcomeType: options.success === false ? 'failure' : 'success', tierId: options.success === false ? 'not_completed' : 'completed',
    careerXp: options.careerXp ?? 60, skillId: expectedSkill,
    skillName: TECHNICAL_SKILLS[expectedSkill].name, skillXp: options.skillXp ?? 30,
    performanceRating: options.performance ?? 70, totalScore: 80, totalTimeMinutes: 20,
    policyVersion: 'career-rewards-v1', createdAt: `2026-11-29T00:01:${String(index).padStart(2, '0')}.000Z`,
  };
  expect(await store.create(record)).toBe('created');
}

async function makeJuniorEligible(context: Awaited<ReturnType<typeof fixture>>, overrides: Parameters<typeof addReward>[2] = {}) {
  for (let index = 1; index <= 10; index += 1) {
    await addReward(context.rewards, index, { skillId: 'csharp-dotnet', ...overrides });
  }
}

function scenarioIds(
  trackId: 'dotnet-developer' | 'it-support',
  difficulty: 'beginner' | 'intermediate',
  skillId?: TechnicalSkillId,
): string[] {
  return listScenarioMetadata().filter((item) => item.careerTrack === trackId && item.difficulty === difficulty
    && (!skillId || skillForScenarioCategory(item.category) === skillId)).map((item) => item.id);
}

async function makeSupportJuniorEligible(
  context: Awaited<ReturnType<typeof fixture>>,
  overrides: Parameters<typeof addReward>[2] = {},
) {
  const ids = [
    ...scenarioIds('it-support', 'beginner', 'hardware-endpoints').slice(0, 6),
    ...scenarioIds('it-support', 'beginner', 'networking').slice(0, 4),
  ];
  expect(ids).toHaveLength(10);
  for (const [offset, scenarioId] of ids.entries()) {
    await addReward(context.rewards, offset + 1, {
      trackId: 'it-support', scenarioId, careerXp: 60, skillXp: 30, performance: 70, ...overrides,
    });
  }
}

async function setSupportEngineerState(context: Awaited<ReturnType<typeof fixture>>) {
  const state: EmploymentCareerState = {
    ownerSessionId: OWNER, employmentId: context.currentEmployment.id, trackId: 'it-support', levelId: 'it-support-engineer',
    initialPositionTitle: 'IT Support Technician', currentPositionTitle: 'IT Support Engineer', initialSalarySen: 280_000,
    version: 2, createdAt: '2026-11-29T00:00:00.000Z', updatedAt: '2026-11-29T00:00:00.000Z',
  };
  expect(await context.promotionStore.createCareerState(state)).toBe('created');
}

async function makeSupportSeniorEligible(context: Awaited<ReturnType<typeof fixture>>) {
  const ids = [
    ...scenarioIds('it-support', 'beginner', 'hardware-endpoints'),
    ...scenarioIds('it-support', 'intermediate', 'hardware-endpoints'),
  ].slice(0, 13).concat([
    ...scenarioIds('it-support', 'beginner', 'it-operations-automation'),
    ...scenarioIds('it-support', 'intermediate', 'it-operations-automation'),
  ].slice(0, 12));
  expect(new Set(ids).size).toBe(25);
  for (const [offset, scenarioId] of ids.entries()) {
    const scenario = listScenarioMetadata().find((item) => item.id === scenarioId)!;
    await addReward(context.rewards, offset + 1, {
      trackId: 'it-support', scenarioId, difficulty: scenario.difficulty as 'beginner' | 'intermediate',
      careerXp: 72, skillXp: 20, performance: 80,
    });
  }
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
    const shared = scenarioIds('dotnet-developer', 'beginner').slice(0, 5);
    for (const [offset, scenarioId] of shared.entries()) {
      await addReward(context.rewards, offset + 1, { employmentId: prior.id, scenarioId, careerXp: 120, skillXp: 60 });
      await addReward(context.rewards, offset + 21, { employmentId: context.currentEmployment.id, scenarioId, careerXp: 120, skillXp: 60 });
    }
    const overview = await context.service.overview(OWNER);
    expect(overview.eligibility.requirements.find((item) => item.id === 'successful_assignments')).toMatchObject({ current: 5, satisfied: false });
  });

  it('retains distinct cross-employer .NET achievements but uses current-employer performance', async () => {
    const context = await fixture();
    const prior = employment('employment-prior', OWNER, 'ended');
    await context.careers.createEmployment(prior);
    for (let index = 1; index <= 9; index += 1) await addReward(context.rewards, index, { employmentId: prior.id, skillId: 'csharp-dotnet' });
    await addReward(context.rewards, 10, { employmentId: context.currentEmployment.id, performance: 70, skillId: 'csharp-dotnet' });
    expect((await context.service.overview(OWNER)).pending).toBeDefined();

    const low = await fixture();
    const lowPrior = employment('employment-prior-low', OWNER, 'ended');
    await low.careers.createEmployment(lowPrior);
    for (let index = 1; index <= 9; index += 1) await addReward(low.rewards, index, { employmentId: lowPrior.id, skillId: 'csharp-dotnet' });
    await addReward(low.rewards, 10, { employmentId: low.currentEmployment.id, performance: 25, skillId: 'csharp-dotnet' });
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

  it('enables IT Support levels but remains ineligible without trusted achievements', async () => {
    const context = await fixture('it-support');
    const overview = await context.service.overview(OWNER);
    expect(overview.career?.level.id).toBe('it-support-junior');
    expect(overview.eligibility).toMatchObject({ status: 'not_eligible', eligible: false, nextLevel: { id: 'it-support-engineer' } });
    expect(overview.eligibility.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'successful_assignments', current: 0, required: 10, satisfied: false }),
      expect.objectContaining({ id: 'career_xp', current: 0, required: 600, satisfied: false }),
      expect.objectContaining({ id: 'technical_skills', current: 0, required: 2, satisfied: false }),
      expect.objectContaining({ id: 'current_performance', current: 0, required: 70, satisfied: false }),
    ]));
  });

  it('fails closed for unsupported or cross-track promotion transitions', () => {
    expect(promotionRequirementPolicy(careerLevel('dotnet-junior'), careerLevel('it-support-engineer'))).toBeUndefined();
    expect(promotionRequirementPolicy(careerLevel('it-support-junior'), careerLevel('it-support-senior'))).toBeUndefined();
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

describe('Phase 7.4 IT Support promotion eligibility', () => {
  it('creates exactly one Junior-to-Engineer proposal after all trusted thresholds are met', async () => {
    const context = await fixture('it-support');
    await makeSupportJuniorEligible(context);
    const first = await context.service.overview(OWNER);
    const second = await context.service.overview(OWNER);
    expect(first.pending).toMatchObject({
      fromLevel: { id: 'it-support-junior' }, toLevel: { id: 'it-support-engineer' },
      proposedSalarySen: 350_000, policyVersion: IT_SUPPORT_PROMOTION_POLICY_VERSION,
    });
    expect(first.pending?.requirements.every((item) => item.satisfied)).toBe(true);
    expect(second.pending?.id).toBe(first.pending?.id);
    expect((await context.promotionStore.listReviews(OWNER))).toHaveLength(1);
  });

  it.each([
    ['career XP', { careerXp: 50 }, 'career_xp'],
    ['technical skills', { skillXp: 0 }, 'technical_skills'],
    ['current-employer performance', { performance: 60 }, 'current_performance'],
    ['successful work', { success: false }, 'successful_assignments'],
  ] as const)('enforces the Junior-to-Engineer %s requirement independently', async (_label, overrides, requirementId) => {
    const context = await fixture('it-support');
    await makeSupportJuniorEligible(context, overrides);
    const overview = await context.service.overview(OWNER);
    expect(overview.pending).toBeUndefined();
    expect(overview.eligibility.status).toBe('not_eligible');
    expect(overview.eligibility.requirements.find((item) => item.id === requirementId)?.satisfied).toBe(false);
  });

  it('excludes .NET work and malformed cross-track rewards from IT Support totals', async () => {
    const context = await fixture('it-support');
    for (let index = 1; index <= 10; index += 1) {
      await addReward(context.rewards, index, {
        employmentId: context.currentEmployment.id, trackId: 'dotnet-developer', skillId: 'csharp-dotnet',
        careerXp: 100, skillXp: 60, performance: 100,
      });
    }
    const overview = await context.service.overview(OWNER);
    expect(overview.eligibility.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'successful_assignments', current: 0, satisfied: false }),
      expect.objectContaining({ id: 'career_xp', current: 0, satisfied: false }),
      expect.objectContaining({ id: 'technical_skills', current: 0, satisfied: false }),
      expect.objectContaining({ id: 'current_performance', current: 0, satisfied: false }),
    ]));
  });

  it('preserves same-track achievements across employers but requires current-employer performance', async () => {
    const context = await fixture('it-support');
    const prior = employment('support-employment-prior', OWNER, 'ended', 'it-support');
    await context.careers.createEmployment(prior);
    const ids = [
      ...scenarioIds('it-support', 'beginner', 'hardware-endpoints').slice(0, 6),
      ...scenarioIds('it-support', 'beginner', 'networking').slice(0, 4),
    ];
    for (const [offset, scenarioId] of ids.entries()) {
      await addReward(context.rewards, offset + 1, {
        employmentId: offset === ids.length - 1 ? context.currentEmployment.id : prior.id,
        trackId: 'it-support', scenarioId, careerXp: 60, skillXp: 30,
        performance: offset === ids.length - 1 ? 70 : 100,
      });
    }
    expect((await context.service.overview(OWNER)).pending).toBeDefined();

    const low = await fixture('it-support');
    const lowPrior = employment('support-employment-prior-low', OWNER, 'ended', 'it-support');
    await low.careers.createEmployment(lowPrior);
    for (const [offset, scenarioId] of ids.entries()) {
      await addReward(low.rewards, offset + 1, {
        employmentId: offset === ids.length - 1 ? low.currentEmployment.id : lowPrior.id,
        trackId: 'it-support', scenarioId, careerXp: 60, skillXp: 30,
        performance: offset === ids.length - 1 ? 25 : 100,
      });
    }
    expect((await low.service.overview(OWNER)).eligibility.requirements
      .find((item) => item.id === 'current_performance')).toMatchObject({ current: 25, satisfied: false });
  });

  it('requires 25 successes, 1800 XP, two Level-3 skills, performance 80, and three Intermediate successes for Senior', async () => {
    const context = await fixture('it-support');
    await setSupportEngineerState(context);
    await makeSupportSeniorEligible(context);
    const overview = await context.service.overview(OWNER);
    expect(overview.pending).toMatchObject({
      fromLevel: { id: 'it-support-engineer' }, toLevel: { id: 'it-support-senior' },
      proposedSalarySen: 434_000, policyVersion: IT_SUPPORT_PROMOTION_POLICY_VERSION,
    });
    expect(overview.pending?.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'successful_assignments', current: 25, required: 25, satisfied: true }),
      expect.objectContaining({ id: 'career_xp', current: 1_800, required: 1_800, satisfied: true }),
      expect.objectContaining({ id: 'technical_skills', current: 2, required: 2, satisfied: true }),
      expect.objectContaining({ id: 'current_performance', current: 80, required: 80, satisfied: true }),
      expect.objectContaining({ id: 'intermediate_assignment', required: 3, satisfied: true }),
    ]));
  });

  it('does not substitute Beginner work for the Senior Intermediate requirement', async () => {
    const context = await fixture('it-support');
    await setSupportEngineerState(context);
    const ids = scenarioIds('it-support', 'beginner').slice(0, 25);
    for (const [offset, scenarioId] of ids.entries()) {
      await addReward(context.rewards, offset + 1, {
        trackId: 'it-support', scenarioId, careerXp: 72, skillXp: 200, performance: 80,
      });
    }
    const overview = await context.service.overview(OWNER);
    expect(overview.pending).toBeUndefined();
    expect(overview.eligibility.requirements.find((item) => item.id === 'intermediate_assignment'))
      .toMatchObject({ current: 0, required: 3, satisfied: false });
  });

  it('fails closed when an enabled transition requirement is absent', async () => {
    const context = await fixture('it-support');
    const key = 'it-support-junior:it-support-engineer' as const;
    const configured = PROMOTION_REQUIREMENTS[key];
    delete (PROMOTION_REQUIREMENTS as Record<string, unknown>)[key];
    try {
      const overview = await context.service.overview(OWNER);
      expect(overview.eligibility).toMatchObject({ status: 'unsupported', eligible: false, requirements: [] });
      expect(overview.pending).toBeUndefined();
    } finally {
      (PROMOTION_REQUIREMENTS as Record<string, unknown>)[key] = configured;
    }
  });
});

describe('Phase 7.4 IT Support decisions, cooldown, and salary scheduling', () => {
  it('accepts Junior-to-Engineer exactly once and preserves salary until next month', async () => {
    const context = await fixture('it-support');
    await makeSupportJuniorEligible(context);
    const pending = (await context.service.overview(OWNER)).pending!;
    const accepted = await context.service.accept(OWNER, pending.id, {
      expectedVersion: pending.version, requestId: 'support-accept-engineer-0001',
    });
    expect(accepted.career).toMatchObject({
      level: { id: 'it-support-engineer' }, positionTitle: 'IT Support Engineer', currentSalarySen: 280_000,
    });
    expect(accepted.history[0]).toMatchObject({
      previousLevelId: 'it-support-junior', newLevelId: 'it-support-engineer',
      previousSalarySen: 280_000, newSalarySen: 350_000, policyVersion: IT_SUPPORT_PROMOTION_POLICY_VERSION,
    });
    expect(accepted.salaryHistory[0]).toMatchObject({
      acceptedDayIndex: 0, effectiveDayIndex: 28, newSalarySen: 350_000,
      policyVersion: IT_SUPPORT_PROMOTION_POLICY_VERSION,
    });
    const retried = await context.service.accept(OWNER, pending.id, {
      expectedVersion: pending.version, requestId: 'support-accept-engineer-0001',
    });
    expect(retried.history).toHaveLength(1);
    expect(retried.salaryHistory).toHaveLength(1);
    for (let index = 0; index < 28; index += 1) {
      await context.finance.advance(OWNER, { expectedVersion: index + 1, requestId: `support-engineer-salary-${index}` });
    }
    expect((await context.service.overview(OWNER)).career?.currentSalarySen).toBe(350_000);
    expect((await context.finance.overview(OWNER)).employment?.monthlySalarySen).toBe(350_000);
  });

  it('declines idempotently, preserves role and salary, and enforces exactly 28 game days of cooldown', async () => {
    const context = await fixture('it-support');
    await makeSupportJuniorEligible(context);
    const pending = (await context.service.overview(OWNER)).pending!;
    const declined = await context.service.decline(OWNER, pending.id, {
      expectedVersion: pending.version, requestId: 'support-decline-engineer-01',
    });
    expect(declined.career).toMatchObject({ level: { id: 'it-support-junior' }, currentSalarySen: 280_000 });
    expect(declined.eligibility).toMatchObject({ status: 'cooldown', nextReviewDayIndex: 28 });
    const retry = await context.service.decline(OWNER, pending.id, {
      expectedVersion: pending.version, requestId: 'support-decline-engineer-01',
    });
    expect(retry.reviews.filter((item) => item.status === 'declined')).toHaveLength(1);
    for (let index = 0; index < 27; index += 1) {
      await context.finance.advance(OWNER, { expectedVersion: index + 1, requestId: `support-decline-cooldown-${index}` });
    }
    expect((await context.service.overview(OWNER)).eligibility.status).toBe('cooldown');
    await context.finance.advance(OWNER, { expectedVersion: 28, requestId: 'support-decline-cooldown-27' });
    expect((await context.service.overview(OWNER)).pending).toBeDefined();
  });

  it('blocks Senior review until the Engineer salary is effective, then accepts the one-level Senior transition', async () => {
    const context = await fixture('it-support');
    await makeSupportJuniorEligible(context);
    const engineerProposal = (await context.service.overview(OWNER)).pending!;
    await context.service.accept(OWNER, engineerProposal.id, {
      expectedVersion: engineerProposal.version, requestId: 'support-engineer-before-senior',
    });
    const used = new Set(scenarioIds('it-support', 'beginner', 'hardware-endpoints').slice(0, 6)
      .concat(scenarioIds('it-support', 'beginner', 'networking').slice(0, 4)));
    const required = [
      ...scenarioIds('it-support', 'intermediate', 'hardware-endpoints').slice(0, 2),
      ...scenarioIds('it-support', 'intermediate', 'networking').slice(0, 3),
      ...listScenarioMetadata().filter((item) => item.careerTrack === 'it-support' && !used.has(item.id))
        .map((item) => item.id),
    ].filter((id, index, all) => !used.has(id) && all.indexOf(id) === index).slice(0, 15);
    expect(required).toHaveLength(15);
    for (const [offset, scenarioId] of required.entries()) {
      const scenario = listScenarioMetadata().find((item) => item.id === scenarioId)!;
      await addReward(context.rewards, offset + 101, {
        trackId: 'it-support', scenarioId, difficulty: scenario.difficulty as 'beginner' | 'intermediate',
        careerXp: 80, skillXp: 30, performance: 100,
      });
    }
    const blocked = await context.service.overview(OWNER);
    expect(blocked.pending).toBeUndefined();
    expect(blocked.eligibility.requirements.find((item) => item.id === 'prior_salary_effective')?.satisfied).toBe(false);
    for (let index = 0; index < 28; index += 1) {
      await context.finance.advance(OWNER, { expectedVersion: index + 1, requestId: `support-senior-gate-${index}` });
    }
    const seniorProposal = (await context.service.overview(OWNER)).pending!;
    expect(seniorProposal).toMatchObject({ toLevel: { id: 'it-support-senior' }, proposedSalarySen: 434_000 });
    const senior = await context.service.accept(OWNER, seniorProposal.id, {
      expectedVersion: seniorProposal.version, requestId: 'support-accept-senior-0001',
    });
    expect(senior.career).toMatchObject({ level: { id: 'it-support-senior' }, currentSalarySen: 350_000 });
    expect(senior.history).toHaveLength(2);
    expect(senior.salaryHistory).toHaveLength(2);
    expect(senior.salaryHistory[1]).toMatchObject({ previousSalarySen: 350_000, newSalarySen: 434_000, effectiveDayIndex: 56 });
  });

  it('calculates prospective salary boundaries for day 1, payday, expense day, month, and year transitions', () => {
    expect(nextMonthStartDayIndex(0)).toBe(28);
    expect(nextMonthStartDayIndex(25)).toBe(28);
    expect(nextMonthStartDayIndex(27)).toBe(28);
    expect(nextMonthStartDayIndex(28)).toBe(56);
    expect(nextMonthStartDayIndex(335)).toBe(336);
  });

  it('keeps the .NET promotion record policy at v1 while IT Support uses v2', async () => {
    const dotnet = await fixture();
    await makeJuniorEligible(dotnet);
    expect((await dotnet.service.overview(OWNER)).pending?.policyVersion).toBe(DOTNET_PROMOTION_POLICY_VERSION);
    const support = await fixture('it-support');
    await makeSupportJuniorEligible(support);
    expect((await support.service.overview(OWNER)).pending?.policyVersion).toBe(IT_SUPPORT_PROMOTION_POLICY_VERSION);
  });

  it('rejects stale, conflicting, and parallel decisions without duplicating history or salary', async () => {
    const context = await fixture('it-support');
    await makeSupportJuniorEligible(context);
    const pending = (await context.service.overview(OWNER)).pending!;
    await expect(context.service.accept(OWNER, pending.id, {
      expectedVersion: pending.version + 1, requestId: 'support-stale-accept-0001',
    })).rejects.toMatchObject({ code: 'STALE_PROMOTION_VERSION' });

    const parallel = await Promise.allSettled([
      context.service.accept(OWNER, pending.id, { expectedVersion: pending.version, requestId: 'support-parallel-accept-1' }),
      context.service.accept(OWNER, pending.id, { expectedVersion: pending.version, requestId: 'support-parallel-accept-2' }),
    ]);
    expect(parallel.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    expect((await context.promotionStore.listRoleHistory(OWNER))).toHaveLength(1);
    expect(await context.promotionStore.listSalaryChanges(OWNER)).toHaveLength(1);
    await expect(context.service.decline(OWNER, pending.id, {
      expectedVersion: pending.version, requestId: 'support-decline-after-accept',
    })).rejects.toMatchObject({ code: 'PROMOTION_ALREADY_DECIDED' });
  });

  it('rejects an old-employer proposal after the player changes employers', async () => {
    const context = await fixture('it-support');
    await makeSupportJuniorEligible(context);
    const pending = (await context.service.overview(OWNER)).pending!;
    expect(await context.careers.updateEmployment({
      ...context.currentEmployment, status: 'ended', endedAt: '2026-11-30T00:00:00.000Z',
    })).toBe(true);
    const replacement = employment('support-employment-replacement', OWNER, 'active', 'it-support');
    expect(await context.careers.createEmployment(replacement)).toBe('created');
    await expect(context.service.accept(OWNER, pending.id, {
      expectedVersion: pending.version, requestId: 'support-old-employer-accept',
    })).rejects.toMatchObject({ code: 'PROMOTION_EMPLOYMENT_MISMATCH' });
    expect(await context.promotionStore.listRoleHistory(OWNER)).toHaveLength(0);
    expect(await context.promotionStore.listSalaryChanges(OWNER)).toHaveLength(0);
  });

  it('rejects accept after decline and preserves immutable progress and employment history', async () => {
    const context = await fixture('it-support');
    await makeSupportJuniorEligible(context);
    const pending = (await context.service.overview(OWNER)).pending!;
    await context.service.decline(OWNER, pending.id, {
      expectedVersion: pending.version, requestId: 'support-final-decline-0001',
    });
    await expect(context.service.accept(OWNER, pending.id, {
      expectedVersion: pending.version, requestId: 'support-accept-after-decline',
    })).rejects.toMatchObject({ code: 'PROMOTION_ALREADY_DECIDED' });
    expect(await context.rewards.list(OWNER)).toHaveLength(10);
    expect(await context.careers.listEmployment(OWNER)).toHaveLength(1);
    expect(await context.promotionStore.listRoleHistory(OWNER)).toHaveLength(0);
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
