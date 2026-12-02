import type { EmploymentRecord } from '../careers/types';
import type { InterviewTrackId } from '../interviews/types';

export type CareerLevelId =
  | 'dotnet-junior'
  | 'dotnet-mid'
  | 'dotnet-senior'
  | 'it-support-junior'
  | 'it-support-engineer'
  | 'it-support-senior';

export interface CareerLevelDefinition {
  id: CareerLevelId;
  trackId: InterviewTrackId;
  rank: number;
  title: string;
  salaryMultiplierBps: number;
  promotionEnabled: boolean;
}

export interface EmploymentCareerState {
  ownerSessionId: string;
  employmentId: string;
  trackId: InterviewTrackId;
  levelId: CareerLevelId;
  initialPositionTitle: string;
  currentPositionTitle: string;
  initialSalarySen: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PromotionRequirementResult {
  id: 'active_employment' | 'successful_assignments' | 'career_xp' | 'technical_skills'
    | 'current_performance' | 'intermediate_assignment' | 'prior_salary_effective';
  label: string;
  current: number | string | boolean;
  required: number | string | boolean;
  satisfied: boolean;
}

export type PromotionReviewStatus = 'pending' | 'accepted' | 'declined';

export interface PromotionReviewRecord {
  id: string;
  ownerSessionId: string;
  employmentId: string;
  companyId: string;
  trackId: InterviewTrackId;
  fromLevelId: CareerLevelId;
  toLevelId: CareerLevelId;
  previousPositionTitle: string;
  proposedPositionTitle: string;
  previousSalarySen: number;
  proposedSalarySen: number;
  proposedEffectiveDayIndex: number;
  status: PromotionReviewStatus;
  cycle: number;
  version: number;
  policyVersion: string;
  requirements: PromotionRequirementResult[];
  createdDayIndex: number;
  createdGameDate: string;
  createdAt: string;
  decidedDayIndex?: number;
  decidedGameDate?: string;
  effectiveDayIndex?: number;
  effectiveGameDate?: string;
  decision?: 'accepted' | 'declined';
  nextReviewDayIndex?: number;
  decidedAt?: string;
}

export interface PromotionDecisionRecord {
  id: string;
  ownerSessionId: string;
  promotionId: string;
  employmentId: string;
  decision: 'accepted' | 'declined';
  requestId: string;
  expectedVersion: number;
  decidedDayIndex: number;
  decidedGameDate: string;
  createdAt: string;
}

export interface EmploymentRoleHistoryRecord {
  id: string;
  ownerSessionId: string;
  employmentId: string;
  promotionId: string;
  previousPositionTitle: string;
  newPositionTitle: string;
  previousLevelId: CareerLevelId;
  newLevelId: CareerLevelId;
  previousSalarySen: number;
  newSalarySen: number;
  acceptedDayIndex: number;
  acceptedGameDate: string;
  effectiveDayIndex: number;
  effectiveGameDate: string;
  policyVersion: string;
  createdAt: string;
}

export interface SalaryChangeSchedule {
  id: string;
  ownerSessionId: string;
  employmentId: string;
  promotionId: string;
  previousSalarySen: number;
  newSalarySen: number;
  acceptedDayIndex: number;
  acceptedGameDate: string;
  effectiveDayIndex: number;
  effectiveGameDate: string;
  policyVersion: string;
  createdAt: string;
}

export interface PromotionNotice {
  id: string;
  kind: 'eligibility' | 'proposal' | 'accepted' | 'declined' | 'salary_effective';
  title: string;
  message: string;
  promotionId: string;
  createdAt: string;
}

export interface PromotionEligibilityView {
  status: 'unemployed' | 'unsupported' | 'not_eligible' | 'eligible' | 'pending' | 'cooldown' | 'complete';
  eligible: boolean;
  message: string;
  nextLevel?: CareerLevelDefinition;
  requirements: PromotionRequirementResult[];
  nextReviewDayIndex?: number;
}

export interface PromotionProposalView {
  id: string;
  employmentId: string;
  companyId: string;
  fromLevel: CareerLevelDefinition;
  toLevel: CareerLevelDefinition;
  currentPositionTitle: string;
  proposedPositionTitle: string;
  currentSalarySen: number;
  proposedSalarySen: number;
  effectiveDayIndex: number;
  effectiveGameDate: string;
  status: PromotionReviewStatus;
  version: number;
  policyVersion: string;
  requirements: PromotionRequirementResult[];
  createdGameDate: string;
}

export interface PromotionOverview {
  policyVersion: string;
  career?: {
    employmentId: string;
    companyId: string;
    trackId: InterviewTrackId;
    level: CareerLevelDefinition;
    positionTitle: string;
    currentSalarySen: number;
    initialSalarySen: number;
  };
  eligibility: PromotionEligibilityView;
  pending?: PromotionProposalView;
  history: Array<Omit<EmploymentRoleHistoryRecord, 'ownerSessionId'>>;
  salaryHistory: Array<Omit<SalaryChangeSchedule, 'ownerSessionId'>>;
  reviews: Array<Omit<PromotionReviewRecord, 'ownerSessionId'>>;
  notifications: PromotionNotice[];
}

export interface PromotionDecisionCommit {
  review: PromotionReviewRecord;
  decision: PromotionDecisionRecord;
  careerState?: EmploymentCareerState;
  roleHistory?: EmploymentRoleHistoryRecord;
  salaryChange?: SalaryChangeSchedule;
}

export interface SalaryChangeLookup {
  listSalaryChanges(ownerSessionId: string): Promise<SalaryChangeSchedule[]>;
}

export interface PromotionStore extends SalaryChangeLookup {
  getCareerState(ownerSessionId: string, employmentId: string): Promise<EmploymentCareerState | undefined>;
  createCareerState(state: EmploymentCareerState): Promise<'created' | 'conflict'>;
  getReview(ownerSessionId: string, promotionId: string): Promise<PromotionReviewRecord | undefined>;
  getPendingReview(ownerSessionId: string, employmentId: string): Promise<PromotionReviewRecord | undefined>;
  listReviews(ownerSessionId: string, employmentId?: string): Promise<PromotionReviewRecord[]>;
  createReview(review: PromotionReviewRecord): Promise<'created' | 'conflict'>;
  getDecisionByRequest(ownerSessionId: string, requestId: string): Promise<PromotionDecisionRecord | undefined>;
  commitDecision(commit: PromotionDecisionCommit, expectedVersion: number): Promise<'created' | 'conflict'>;
  listRoleHistory(ownerSessionId: string): Promise<EmploymentRoleHistoryRecord[]>;
}

export interface PromotionDependencies {
  getCurrentEmployment(ownerSessionId: string): Promise<EmploymentRecord | undefined>;
}
