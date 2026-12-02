import { ApiError } from '../api';
import type { CareerStore, EmploymentRecord } from '../careers/types';
import { gameDateFromIndex } from '../finance/policy';
import type { FinanceStore } from '../finance/types';
import { getScenario } from '../catalog';
import { skillForScenarioCategory, skillIdsForCareerTrack, skillProgress } from '../progression/policy';
import type { CareerRewardRecord, CareerRewardStore, TechnicalSkillId } from '../progression/types';
import {
  CAREER_LEVELS,
  DECLINED_REVIEW_COOLDOWN_DAYS,
  PROMOTION_POLICY_VERSION,
  careerLevel,
  initialCareerLevel,
  initialSalaryForEmployment,
  nextCareerLevel,
  nextMonthStartDayIndex,
  promotionPolicyVersion,
  promotionRequirementPolicy,
  salaryAtDay,
  salaryForLevel,
} from './policy';
import type { PromotionRequirementPolicy } from './policy';
import type {
  CareerLevelDefinition,
  EmploymentCareerState,
  EmploymentRoleHistoryRecord,
  PromotionDecisionRecord,
  PromotionEligibilityView,
  PromotionNotice,
  PromotionOverview,
  PromotionProposalView,
  PromotionRequirementResult,
  PromotionReviewRecord,
  PromotionStore,
  SalaryChangeSchedule,
} from './types';

interface DecisionInput { expectedVersion: unknown; requestId: unknown }

function validateVersion(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1) throw new ApiError(400, 'Promotion version must be a positive integer.', 'INVALID_PROMOTION_VERSION');
  return value as number;
}

function validateRequestId(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 180 || !/^[A-Za-z0-9_:@.%+-]+$/.test(value)) {
    throw new ApiError(400, 'Promotion request ID is invalid.', 'INVALID_REQUEST_ID');
  }
  return value;
}

function round(value: number): number { return Math.round(value * 10) / 10; }
function formatMoney(sen: number): string { return `RM${Math.floor(sen / 100).toLocaleString('en-MY')}.${String(sen % 100).padStart(2, '0')}`; }
function withoutOwner<T extends { ownerSessionId: string }>(record: T): Omit<T, 'ownerSessionId'> {
  const { ownerSessionId: _owner, ...safe } = record;
  return safe;
}

export class PromotionService {
  constructor(
    private readonly store: PromotionStore,
    private readonly careers: CareerStore,
    private readonly rewards: CareerRewardStore,
    private readonly finance: FinanceStore,
    private readonly now: () => Date = () => new Date(),
    private readonly id: () => string = () => crypto.randomUUID(),
  ) {}

  levels(): CareerLevelDefinition[] { return CAREER_LEVELS.map((item) => ({ ...item })); }

  async overview(ownerSessionId: string): Promise<PromotionOverview> {
    const employment = await this.careers.getCurrentEmployment(ownerSessionId);
    const [history, salaryHistory, reviews] = await Promise.all([
      this.store.listRoleHistory(ownerSessionId),
      this.store.listSalaryChanges(ownerSessionId),
      this.store.listReviews(ownerSessionId),
    ]);
    if (!employment) {
      return {
        policyVersion: PROMOTION_POLICY_VERSION,
        eligibility: { status: 'unemployed', eligible: false, message: 'Active employment is required for a promotion review.', requirements: [] },
        history: history.map(withoutOwner), salaryHistory: salaryHistory.map(withoutOwner),
        reviews: reviews.map(withoutOwner), notifications: this.notices(reviews, salaryHistory, 0),
      };
    }

    const state = await this.ensureCareerState(ownerSessionId, employment);
    const calendar = await this.finance.getCalendar(ownerSessionId);
    const dayIndex = calendar?.dayIndex ?? 0;
    const currentLevel = careerLevel(state.levelId);
    const currentSalarySen = salaryAtDay(state.initialSalarySen, salaryHistory, employment.id, dayIndex);
    const nextLevel = nextCareerLevel(currentLevel);
    const career = {
      employmentId: employment.id, companyId: employment.companyId, trackId: employment.trackId,
      level: currentLevel, positionTitle: state.currentPositionTitle,
      currentSalarySen, initialSalarySen: state.initialSalarySen,
    };
    const pending = await this.store.getPendingReview(ownerSessionId, employment.id);
    const transitionPolicy = nextLevel ? promotionRequirementPolicy(currentLevel, nextLevel) : undefined;
    let eligibility: PromotionEligibilityView;
    let pendingView: PromotionProposalView | undefined;

    if (!currentLevel.promotionEnabled) {
      eligibility = {
        status: 'unsupported', eligible: false,
        message: 'Promotion reviews are not enabled for the current career level.',
        nextLevel, requirements: [],
      };
    } else if (!nextLevel) {
      eligibility = { status: 'complete', eligible: false, message: 'You are at the highest implemented career level.', requirements: [] };
    } else if (!transitionPolicy) {
      eligibility = {
        status: 'unsupported', eligible: false,
        message: 'This career transition has no trusted promotion requirements and is unavailable.',
        nextLevel, requirements: [],
      };
    } else if (pending && (pending.trackId !== employment.trackId || pending.companyId !== employment.companyId
      || pending.fromLevelId !== currentLevel.id || pending.toLevelId !== nextLevel.id)) {
      eligibility = {
        status: 'unsupported', eligible: false,
        message: 'The stored proposal does not match the active trusted career transition.',
        nextLevel, requirements: [],
      };
    } else if (pending) {
      eligibility = {
        status: 'pending', eligible: true, message: 'A trusted promotion proposal is waiting for your decision.',
        nextLevel, requirements: pending.requirements,
      };
      pendingView = this.proposal(pending, currentLevel, nextLevel, currentSalarySen, dayIndex);
    } else {
      const transitionReviews = reviews.filter((item) => item.employmentId === employment.id
        && item.fromLevelId === currentLevel.id && item.toLevelId === nextLevel.id);
      const latestDecline = transitionReviews.find((item) => item.status === 'declined');
      if (latestDecline?.nextReviewDayIndex !== undefined && dayIndex < latestDecline.nextReviewDayIndex) {
        const nextDate = gameDateFromIndex(latestDecline.nextReviewDayIndex);
        eligibility = {
          status: 'cooldown', eligible: false,
          message: `The declined proposal is recorded. A new review can be generated on ${nextDate.label}.`,
          nextLevel, requirements: latestDecline.requirements, nextReviewDayIndex: latestDecline.nextReviewDayIndex,
        };
      } else {
        const requirements = await this.requirements(ownerSessionId, employment, transitionPolicy, salaryHistory, dayIndex);
        const eligible = requirements.every((item) => item.satisfied);
        eligibility = {
          status: eligible ? 'eligible' : 'not_eligible', eligible,
          message: eligible ? 'All trusted promotion requirements are satisfied.' : 'Complete the remaining requirements to unlock a promotion review.',
          nextLevel, requirements,
        };
        if (eligible) {
          const review = await this.createReview(ownerSessionId, employment, state, currentLevel, nextLevel, currentSalarySen, requirements, transitionReviews, dayIndex);
          if (review) {
            eligibility = { ...eligibility, status: 'pending', message: 'A trusted promotion proposal is waiting for your decision.' };
            pendingView = this.proposal(review, currentLevel, nextLevel, currentSalarySen, dayIndex);
            reviews.unshift(review);
          }
        }
      }
    }

    return {
      policyVersion: PROMOTION_POLICY_VERSION, career, eligibility, pending: pendingView,
      history: history.map(withoutOwner), salaryHistory: salaryHistory.map(withoutOwner),
      reviews: reviews.map(withoutOwner), notifications: this.notices(reviews, salaryHistory, dayIndex),
    };
  }

  async pending(ownerSessionId: string): Promise<PromotionProposalView | null> {
    return (await this.overview(ownerSessionId)).pending ?? null;
  }

  async history(ownerSessionId: string) {
    return (await this.store.listRoleHistory(ownerSessionId)).map(withoutOwner);
  }

  async accept(ownerSessionId: string, promotionId: string, input: DecisionInput): Promise<PromotionOverview> {
    return this.decide(ownerSessionId, promotionId, 'accepted', input);
  }

  async decline(ownerSessionId: string, promotionId: string, input: DecisionInput): Promise<PromotionOverview> {
    return this.decide(ownerSessionId, promotionId, 'declined', input);
  }

  private async decide(
    ownerSessionId: string,
    promotionId: string,
    decisionValue: 'accepted' | 'declined',
    input: DecisionInput,
  ): Promise<PromotionOverview> {
    const expectedVersion = validateVersion(input.expectedVersion);
    const requestId = validateRequestId(input.requestId);
    const existingRequest = await this.store.getDecisionByRequest(ownerSessionId, requestId);
    if (existingRequest) {
      if (existingRequest.promotionId !== promotionId || existingRequest.decision !== decisionValue) {
        throw new ApiError(409, 'That request ID was already used for a different promotion decision.', 'PROMOTION_REQUEST_REUSED');
      }
      return this.overview(ownerSessionId);
    }
    const review = await this.store.getReview(ownerSessionId, promotionId);
    if (!review) throw new ApiError(404, 'That promotion proposal was not found.', 'PROMOTION_NOT_FOUND');
    if (review.status !== 'pending') {
      if (review.status === decisionValue) return this.overview(ownerSessionId);
      throw new ApiError(409, 'That promotion already has a different final decision.', 'PROMOTION_ALREADY_DECIDED');
    }
    if (review.version !== expectedVersion) throw new ApiError(409, 'The promotion proposal changed. Refresh before responding.', 'STALE_PROMOTION_VERSION');
    const employment = await this.careers.getCurrentEmployment(ownerSessionId);
    if (!employment || employment.id !== review.employmentId || employment.companyId !== review.companyId || employment.status !== 'active') {
      throw new ApiError(409, 'This proposal does not belong to the active employment.', 'PROMOTION_EMPLOYMENT_MISMATCH');
    }
    const state = await this.ensureCareerState(ownerSessionId, employment);
    if (state.levelId !== review.fromLevelId || nextCareerLevel(careerLevel(state.levelId))?.id !== review.toLevelId) {
      throw new ApiError(409, 'The proposal is not a valid one-level career transition.', 'PROMOTION_TRANSITION_INVALID');
    }
    const calendar = await this.finance.getCalendar(ownerSessionId);
    const dayIndex = calendar?.dayIndex ?? 0;
    const timestamp = this.now().toISOString();
    const gameDate = gameDateFromIndex(dayIndex);
    const salaryHistory = await this.store.listSalaryChanges(ownerSessionId);
    const currentLevel = careerLevel(state.levelId);
    const targetLevel = careerLevel(review.toLevelId);
    const currentSalarySen = salaryAtDay(state.initialSalarySen, salaryHistory, employment.id, dayIndex);
    const proposedSalarySen = salaryForLevel(state.initialSalarySen, targetLevel);
    let careerState: EmploymentCareerState | undefined;
    let roleHistory: EmploymentRoleHistoryRecord | undefined;
    let salaryChange: SalaryChangeSchedule | undefined;
    let effectiveDayIndex: number | undefined;

    if (decisionValue === 'accepted') {
      const transitionPolicy = promotionRequirementPolicy(currentLevel, targetLevel);
      if (!transitionPolicy || currentLevel.trackId !== employment.trackId || targetLevel.trackId !== employment.trackId) {
        throw new ApiError(409, 'The promotion transition has no trusted policy configuration.', 'PROMOTION_TRANSITION_UNSUPPORTED');
      }
      const currentRequirements = await this.requirements(ownerSessionId, employment, transitionPolicy, salaryHistory, dayIndex);
      if (!currentRequirements.every((item) => item.satisfied)) {
        throw new ApiError(409, 'The trusted promotion requirements are no longer satisfied.', 'PROMOTION_NO_LONGER_ELIGIBLE');
      }
      effectiveDayIndex = nextMonthStartDayIndex(dayIndex);
      const effectiveGameDate = gameDateFromIndex(effectiveDayIndex).label;
      careerState = {
        ...state, levelId: targetLevel.id, currentPositionTitle: targetLevel.title,
        version: state.version + 1, updatedAt: timestamp,
      };
      roleHistory = {
        id: this.id(), ownerSessionId, employmentId: employment.id, promotionId: review.id,
        previousPositionTitle: state.currentPositionTitle, newPositionTitle: targetLevel.title,
        previousLevelId: currentLevel.id, newLevelId: targetLevel.id,
        previousSalarySen: currentSalarySen, newSalarySen: proposedSalarySen,
        acceptedDayIndex: dayIndex, acceptedGameDate: gameDate.label,
        effectiveDayIndex, effectiveGameDate, policyVersion: review.policyVersion ?? promotionPolicyVersion(employment.trackId), createdAt: timestamp,
      };
      salaryChange = {
        id: this.id(), ownerSessionId, employmentId: employment.id, promotionId: review.id,
        previousSalarySen: currentSalarySen, newSalarySen: proposedSalarySen,
        acceptedDayIndex: dayIndex, acceptedGameDate: gameDate.label,
        effectiveDayIndex, effectiveGameDate, policyVersion: review.policyVersion ?? promotionPolicyVersion(employment.trackId), createdAt: timestamp,
      };
    }

    const updatedReview: PromotionReviewRecord = {
      ...review,
      previousSalarySen: currentSalarySen,
      proposedSalarySen,
      status: decisionValue,
      version: review.version + 1,
      decision: decisionValue,
      decidedDayIndex: dayIndex,
      decidedGameDate: gameDate.label,
      effectiveDayIndex,
      effectiveGameDate: effectiveDayIndex === undefined ? undefined : gameDateFromIndex(effectiveDayIndex).label,
      nextReviewDayIndex: decisionValue === 'declined' ? dayIndex + DECLINED_REVIEW_COOLDOWN_DAYS : undefined,
      decidedAt: timestamp,
    };
    const decision: PromotionDecisionRecord = {
      id: this.id(), ownerSessionId, promotionId: review.id, employmentId: employment.id,
      decision: decisionValue, requestId, expectedVersion, decidedDayIndex: dayIndex,
      decidedGameDate: gameDate.label, createdAt: timestamp,
    };
    if (await this.store.commitDecision({ review: updatedReview, decision, careerState, roleHistory, salaryChange }, expectedVersion) !== 'created') {
      const raced = await this.store.getDecisionByRequest(ownerSessionId, requestId);
      if (!raced) throw new ApiError(409, 'The promotion changed in another request. Refresh and try again.', 'PROMOTION_DECISION_CONFLICT');
    }
    return this.overview(ownerSessionId);
  }

  private async ensureCareerState(ownerSessionId: string, employment: EmploymentRecord): Promise<EmploymentCareerState> {
    const existing = await this.store.getCareerState(ownerSessionId, employment.id);
    if (existing) return existing;
    const level = initialCareerLevel(employment);
    const timestamp = this.now().toISOString();
    const state: EmploymentCareerState = {
      ownerSessionId, employmentId: employment.id, trackId: employment.trackId, levelId: level.id,
      initialPositionTitle: employment.positionTitle, currentPositionTitle: employment.positionTitle,
      initialSalarySen: initialSalaryForEmployment(employment), version: 1, createdAt: timestamp, updatedAt: timestamp,
    };
    if (await this.store.createCareerState(state) === 'created') return state;
    const raced = await this.store.getCareerState(ownerSessionId, employment.id);
    if (!raced) throw new Error('Career state initialization conflicted without a persisted state.');
    return raced;
  }

  private async requirements(
    ownerSessionId: string,
    employment: EmploymentRecord,
    policy: PromotionRequirementPolicy,
    salaryHistory: SalaryChangeSchedule[],
    dayIndex: number,
  ): Promise<PromotionRequirementResult[]> {
    const [records, employments] = await Promise.all([this.rewards.list(ownerSessionId), this.careers.listEmployment(ownerSessionId)]);
    const relevantEmploymentIds = new Set(employments.filter((item) => item.trackId === employment.trackId).map((item) => item.id));
    const relevantSkillIds = new Set(skillIdsForCareerTrack(employment.trackId));
    const relevant = records.filter((item) => {
      const scenario = getScenario(item.scenarioId);
      return relevantEmploymentIds.has(item.employmentId) && relevantSkillIds.has(item.skillId)
        && scenario?.careerTrack === employment.trackId
        && scenario.difficulty.toLowerCase() === item.difficulty.toLowerCase()
        && skillForScenarioCategory(scenario.category) === item.skillId;
    });
    const successful = this.distinctSuccessful(relevant);
    const totalXp = relevant.reduce((total, item) => total + item.careerXp, 0);
    const skillLevels = ([...relevantSkillIds] as TechnicalSkillId[]).map((skillId) => skillProgress(
      skillId,
      relevant.filter((item) => item.skillId === skillId).reduce((total, item) => total + item.skillXp, 0),
    ).level);
    const qualifyingSkills = skillLevels.filter((level) => level >= policy.skillLevel).length;
    const currentEmployer = relevant.filter((item) => item.employmentId === employment.id);
    const performance = currentEmployer.length
      ? round(currentEmployer.reduce((total, item) => total + item.performanceRating, 0) / currentEmployer.length)
      : 0;
    const intermediate = new Set(successful.filter((item) => item.difficulty.toLowerCase() === 'intermediate').map((item) => item.scenarioId)).size;
    const futureSchedule = salaryHistory.find((item) => item.employmentId === employment.id && item.effectiveDayIndex > dayIndex);
    return [
      { id: 'active_employment', label: 'Valid active employment', current: true, required: true, satisfied: employment.status === 'active' },
      { id: 'successful_assignments', label: 'Distinct successful normal-work assignments', current: successful.length, required: policy.successfulAssignments, satisfied: successful.length >= policy.successfulAssignments },
      { id: 'career_xp', label: 'Lifetime career XP', current: totalXp, required: policy.careerXp, satisfied: totalXp >= policy.careerXp },
      { id: 'technical_skills', label: `Technical skills at Level ${policy.skillLevel}+`, current: qualifyingSkills, required: policy.skillCount, satisfied: qualifyingSkills >= policy.skillCount },
      { id: 'current_performance', label: 'Current-employer performance', current: performance, required: policy.performance, satisfied: performance >= policy.performance },
      ...(policy.intermediateAssignments > 0 ? [{
        id: 'intermediate_assignment' as const, label: 'Distinct successful intermediate assignments', current: intermediate,
        required: policy.intermediateAssignments, satisfied: intermediate >= policy.intermediateAssignments,
      }] : []),
      { id: 'prior_salary_effective', label: 'Previous promotion salary is effective', current: futureSchedule ? gameDateFromIndex(futureSchedule.effectiveDayIndex).label : true, required: true, satisfied: !futureSchedule },
    ];
  }

  private distinctSuccessful(records: CareerRewardRecord[]): CareerRewardRecord[] {
    const byScenario = new Map<string, CareerRewardRecord>();
    for (const record of records) {
      if (record.outcomeType === 'success' && !byScenario.has(record.scenarioId)) byScenario.set(record.scenarioId, record);
    }
    return [...byScenario.values()];
  }

  private async createReview(
    ownerSessionId: string,
    employment: EmploymentRecord,
    state: EmploymentCareerState,
    currentLevel: CareerLevelDefinition,
    nextLevel: CareerLevelDefinition,
    currentSalarySen: number,
    requirements: PromotionRequirementResult[],
    transitionReviews: PromotionReviewRecord[],
    dayIndex: number,
  ): Promise<PromotionReviewRecord | undefined> {
    const timestamp = this.now().toISOString();
    const effectiveDayIndex = nextMonthStartDayIndex(dayIndex);
    const cycle = Math.max(0, ...transitionReviews.map((item) => item.cycle)) + 1;
    const review: PromotionReviewRecord = {
      id: this.id(), ownerSessionId, employmentId: employment.id, companyId: employment.companyId,
      trackId: employment.trackId, fromLevelId: currentLevel.id, toLevelId: nextLevel.id,
      previousPositionTitle: state.currentPositionTitle, proposedPositionTitle: nextLevel.title,
      previousSalarySen: currentSalarySen, proposedSalarySen: salaryForLevel(state.initialSalarySen, nextLevel),
      proposedEffectiveDayIndex: effectiveDayIndex, status: 'pending', cycle, version: 1,
      policyVersion: promotionPolicyVersion(employment.trackId), requirements,
      createdDayIndex: dayIndex, createdGameDate: gameDateFromIndex(dayIndex).label, createdAt: timestamp,
    };
    if (await this.store.createReview(review) === 'created') return review;
    return this.store.getPendingReview(ownerSessionId, employment.id);
  }

  private proposal(
    review: PromotionReviewRecord,
    fromLevel: CareerLevelDefinition,
    toLevel: CareerLevelDefinition,
    currentSalarySen: number,
    dayIndex: number,
  ): PromotionProposalView {
    const effectiveDayIndex = nextMonthStartDayIndex(dayIndex);
    return {
      id: review.id, employmentId: review.employmentId, companyId: review.companyId,
      fromLevel: { ...fromLevel }, toLevel: { ...toLevel },
      currentPositionTitle: review.previousPositionTitle, proposedPositionTitle: review.proposedPositionTitle,
      currentSalarySen, proposedSalarySen: review.proposedSalarySen,
      effectiveDayIndex, effectiveGameDate: gameDateFromIndex(effectiveDayIndex).label,
      status: review.status, version: review.version,
      policyVersion: review.policyVersion ?? promotionPolicyVersion(review.trackId),
      requirements: review.requirements.map((item) => ({ ...item })), createdGameDate: review.createdGameDate,
    };
  }

  private notices(reviews: PromotionReviewRecord[], salaryHistory: SalaryChangeSchedule[], dayIndex: number): PromotionNotice[] {
    const notices: PromotionNotice[] = [];
    for (const review of reviews) {
      if (review.status === 'pending') {
        notices.push({
          id: `promotion-eligibility-${review.id}`, kind: 'eligibility', promotionId: review.id,
          title: 'Promotion eligibility achieved',
          message: `Your trusted career achievements qualify for a ${review.proposedPositionTitle} review.`, createdAt: review.createdAt,
        }, {
          id: `promotion-proposal-${review.id}`, kind: 'proposal', promotionId: review.id,
          title: 'Promotion proposal received',
          message: `Review the ${review.proposedPositionTitle} proposal and its prospective ${formatMoney(review.proposedSalarySen)} monthly salary.`, createdAt: review.createdAt,
        });
      } else if (review.status === 'accepted') {
        notices.push({
          id: `promotion-accepted-${review.id}`, kind: 'accepted', promotionId: review.id,
          title: 'Promotion accepted', message: `Your role is now ${review.proposedPositionTitle}. The salary change remains prospective.`,
          createdAt: review.decidedAt ?? review.createdAt,
        });
      } else {
        notices.push({
          id: `promotion-declined-${review.id}`, kind: 'declined', promotionId: review.id,
          title: 'Promotion declined', message: 'Your current role and salary were preserved. A controlled future review remains available.',
          createdAt: review.decidedAt ?? review.createdAt,
        });
      }
    }
    for (const schedule of salaryHistory.filter((item) => item.effectiveDayIndex <= dayIndex)) {
      notices.push({
        id: `promotion-salary-effective-${schedule.promotionId}`, kind: 'salary_effective', promotionId: schedule.promotionId,
        title: 'New salary effective', message: `${formatMoney(schedule.newSalarySen)} per game month is now active from ${schedule.effectiveGameDate}.`,
        createdAt: schedule.createdAt,
      });
    }
    return notices;
  }
}
