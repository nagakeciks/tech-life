import { getScenario } from '../catalog';
import type { CareerStore } from '../careers/types';
import type { CareerRewardSummary, SafeScenarioView, ScenarioSessionStore } from '../types';
import { calculateCareerReward, CAREER_REWARD_POLICY_VERSION, overallCareerLevel, skillProgress, TECHNICAL_SKILLS } from './policy';
import type { CareerProgressView, CareerRewardRecord, CareerRewardStore, PerformanceView, TechnicalSkillId } from './types';

function round(value: number): number { return Math.round(value * 10) / 10; }

function safeReward(record: CareerRewardRecord): Omit<CareerRewardRecord, 'ownerSessionId'> {
  const { ownerSessionId: _owner, ...safe } = record;
  return safe;
}

function rewardSummary(record: CareerRewardRecord): CareerRewardSummary {
  return {
    id: record.id,
    scenarioSessionId: record.scenarioSessionId,
    scenarioId: record.scenarioId,
    scenarioTitle: record.scenarioTitle,
    employmentId: record.employmentId,
    careerXp: record.careerXp,
    skillId: record.skillId,
    skillName: record.skillName,
    skillXp: record.skillXp,
    performanceRating: record.performanceRating,
    tierId: record.tierId,
    policyVersion: record.policyVersion,
    createdAt: record.createdAt,
  };
}

function performance(records: CareerRewardRecord[], employmentId?: string): PerformanceView {
  const selected = employmentId ? records.filter((item) => item.employmentId === employmentId) : records;
  const recent = selected.slice(0, 5);
  const tierCounts: Record<string, number> = {};
  selected.forEach((item) => { tierCounts[item.tierId] = (tierCounts[item.tierId] ?? 0) + 1; });
  const average = (values: number[]) => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : undefined;
  return {
    employmentId,
    completedAssignments: selected.length,
    successfulAssignments: selected.filter((item) => item.outcomeType === 'success').length,
    failedAssignments: selected.filter((item) => item.outcomeType !== 'success').length,
    overallRating: average(selected.map((item) => item.performanceRating)),
    recentRating: average(recent.map((item) => item.performanceRating)),
    bestRating: selected.length ? Math.max(...selected.map((item) => item.performanceRating)) : undefined,
    averageScenarioScore: average(selected.map((item) => item.totalScore)),
    averageTimeMinutes: average(selected.map((item) => item.totalTimeMinutes)),
    tierCounts,
  };
}

export class CareerProgressionService {
  constructor(
    private readonly rewards: CareerRewardStore,
    private readonly scenarios: ScenarioSessionStore,
    private readonly careers: CareerStore,
    private readonly now: () => Date = () => new Date(),
    private readonly id: () => string = () => crypto.randomUUID(),
  ) {}

  async processCompletedSession(ownerSessionId: string, scenarioSessionId: string): Promise<CareerRewardSummary | undefined> {
    const existing = await this.rewards.getBySession(ownerSessionId, scenarioSessionId);
    if (existing) return rewardSummary(existing);
    const session = await this.scenarios.get(scenarioSessionId, ownerSessionId);
    if (!session?.completion || session.status !== 'completed' || (session.source ?? 'legacy') !== 'career' || !session.employmentId) return undefined;
    const employment = await this.careers.getEmployment(session.employmentId, ownerSessionId);
    if (!employment || employment.trackId !== 'dotnet-developer') return undefined;
    if (await this.rewards.getByEmploymentScenario(ownerSessionId, employment.id, session.scenarioId)) return undefined;
    const scenario = getScenario(session.scenarioId);
    if (!scenario) return undefined;
    const calculated = calculateCareerReward(scenario, session);
    const record: CareerRewardRecord = {
      id: this.id(), ownerSessionId, employmentId: employment.id,
      scenarioSessionId: session.id, scenarioId: scenario.id, scenarioTitle: scenario.title,
      scenarioCategory: scenario.category, difficulty: scenario.difficulty,
      outcomeType: session.completion.outcomeType, tierId: session.completion.tierId,
      careerXp: calculated.careerXp, skillId: calculated.skillId, skillName: calculated.skillName,
      skillXp: calculated.skillXp, performanceRating: calculated.performanceRating,
      totalScore: session.totalScore, totalTimeMinutes: session.totalTimeMinutes,
      policyVersion: CAREER_REWARD_POLICY_VERSION, createdAt: this.now().toISOString(),
    };
    if (await this.rewards.create(record) === 'created') return rewardSummary(record);
    const raced = await this.rewards.getBySession(ownerSessionId, scenarioSessionId);
    return raced ? rewardSummary(raced) : undefined;
  }

  async enrich(ownerSessionId: string, view: SafeScenarioView): Promise<SafeScenarioView> {
    if (!view.completion) return view;
    const reward = await this.processCompletedSession(ownerSessionId, view.session.id);
    return reward ? { ...view, completion: { ...view.completion, careerReward: reward } } : view;
  }

  async dashboard(ownerSessionId: string): Promise<CareerProgressView> {
    const records = await this.rewards.list(ownerSessionId);
    const employmentHistory = await this.careers.listEmployment(ownerSessionId);
    const current = await this.careers.getCurrentEmployment(ownerSessionId);
    const skillTotals = Object.keys(TECHNICAL_SKILLS).reduce((totals, skillId) => {
      totals[skillId as TechnicalSkillId] = records.filter((item) => item.skillId === skillId)
        .reduce((sum, item) => sum + item.skillXp, 0);
      return totals;
    }, {} as Record<TechnicalSkillId, number>);
    const employmentPerformance = employmentHistory.map((employment) => ({
      ...performance(records, employment.id),
      companyId: employment.companyId,
      positionTitle: employment.positionTitle,
    }));
    const totalXp = records.reduce((sum, item) => sum + item.careerXp, 0);
    return {
      totalXp,
      overallLevel: overallCareerLevel(totalXp),
      completedAssignments: records.length,
      skills: (Object.keys(TECHNICAL_SKILLS) as TechnicalSkillId[]).map((skillId) => skillProgress(skillId, skillTotals[skillId])),
      lifetimePerformance: performance(records),
      currentEmploymentPerformance: current
        ? employmentPerformance.find((item) => item.employmentId === current.id)
        : undefined,
      employmentPerformance,
      recentRewards: records.slice(0, 10).map(safeReward),
      rewardPolicyVersion: CAREER_REWARD_POLICY_VERSION,
      availability: current?.trackId === 'dotnet-developer'
        ? { rewardableTrack: current.trackId, message: 'Eligible .NET career assignments can earn career and skill XP.' }
        : current?.trackId === 'it-support'
          ? { rewardableTrack: current.trackId, message: 'IT Support skill progression will begin when dedicated work scenarios are available.' }
          : { message: 'Lifetime XP and skills are retained. Accept an eligible .NET role to earn new career rewards.' },
    };
  }

  async history(ownerSessionId: string): Promise<Array<Omit<CareerRewardRecord, 'ownerSessionId'>>> {
    return (await this.rewards.list(ownerSessionId)).map(safeReward);
  }
}
