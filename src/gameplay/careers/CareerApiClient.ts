import type {
  GameCompany,
  InterviewTrackId,
  SafeInterviewAttemptSummary,
  SafeInterviewInvitation,
} from '../interview/InterviewApiClient';

export type ApplicationStatus =
  | 'submitted' | 'under_review' | 'interview_invited' | 'interview_accepted'
  | 'interview_in_progress' | 'interview_completed' | 'offer_issued' | 'hired'
  | 'rejected' | 'withdrawn' | 'offer_declined';

export interface SafeJobVacancy {
  id: string;
  companyId: string;
  company: GameCompany;
  positionTitle: string;
  trackId: InterviewTrackId;
  careerTrack: string;
  jobLevel: 'entry-level';
  description: string;
  requiredSkills: string[];
  interviewConfigurationId: string;
  hiringThreshold: number;
  screeningRule: 'auto_invite';
  status: 'open';
  monthlySalarySen: number;
}

export interface SafeJobApplication {
  id: string;
  vacancyId: string;
  companyId: string;
  trackId: InterviewTrackId;
  status: ApplicationStatus;
  interviewInvitationId: string;
  interviewAttemptId?: string;
  hiringDecisionId?: string;
  offerId?: string;
  version: number;
  submittedAt: string;
  updatedAt: string;
  vacancy: SafeJobVacancy;
  invitation?: SafeInterviewInvitation;
  interview?: SafeInterviewAttemptSummary;
  decision?: {
    id: string;
    applicationId: string;
    vacancyId: string;
    interviewAttemptId: string;
    outcome: 'offer' | 'rejected';
    interviewPercentage: number;
    requiredPercentage: number;
    reason: string;
    createdAt: string;
  };
  offer?: {
    id: string;
    applicationId: string;
    vacancyId: string;
    companyId: string;
    positionTitle: string;
    trackId: InterviewTrackId;
    jobLevel: 'entry-level';
    status: 'offered' | 'accepted' | 'declined';
    version: number;
    issuedAt: string;
    updatedAt: string;
    monthlySalarySen?: number;
  };
  nextAction: 'accept_interview' | 'attend_interview' | 'resume_interview' | 'process_decision' | 'view_offer' | 'none';
}

export interface SafeEmployment {
  id: string;
  applicationId: string;
  vacancyId: string;
  companyId: string;
  company: GameCompany;
  positionTitle: string;
  trackId: InterviewTrackId;
  careerTrack: string;
  jobLevel: 'entry-level';
  status: 'active' | 'ended';
  startedAt: string;
  endedAt?: string;
  monthlySalarySen?: number;
}

export interface CareerProfileView {
  employmentStatus: 'unemployed' | 'employed';
  currentEmployment?: SafeEmployment;
  employmentHistory: SafeEmployment[];
  applications: SafeJobApplication[];
  completedInterviews: number;
  workAvailability: {
    trackId?: InterviewTrackId;
    workScenariosAvailable: boolean;
    dotnetScenariosAvailable: boolean;
    message: string;
  };
  finance?: { currentMonthlySalarySen?: number; employmentStartGameDate?: string; nextPayday: string };
}

export interface TechnicalSkillView {
  id: 'csharp-dotnet' | 'aspnet-core' | 'database-ef-core' | 'devops'
    | 'hardware-endpoints' | 'operating-systems-troubleshooting' | 'networking'
    | 'identity-access' | 'microsoft-365-collaboration' | 'security-incident-response'
    | 'it-operations-automation';
  name: string;
  xp: number;
  level: number;
  designation: string;
  currentLevelXp: number;
  nextLevelXp: number | null;
  progressPercent: number;
}

export interface CareerRewardView {
  id: string;
  employmentId: string;
  scenarioSessionId: string;
  scenarioId: string;
  scenarioTitle: string;
  scenarioCategory: string;
  difficulty: string;
  outcomeType: string;
  tierId: string;
  careerXp: number;
  skillId: TechnicalSkillView['id'];
  skillName: string;
  skillXp: number;
  performanceRating: number;
  totalScore: number;
  totalTimeMinutes: number;
  policyVersion: string;
  createdAt: string;
}

export interface PerformanceView {
  employmentId?: string;
  companyId?: string;
  positionTitle?: string;
  completedAssignments: number;
  successfulAssignments: number;
  failedAssignments: number;
  overallRating?: number;
  recentRating?: number;
  bestRating?: number;
  averageScenarioScore?: number;
  averageTimeMinutes?: number;
  tierCounts: Record<string, number>;
}

export interface CareerProgressView {
  totalXp: number;
  overallLevel: number;
  completedAssignments: number;
  skills: TechnicalSkillView[];
  careerRelevantSkillIds: TechnicalSkillView['id'][];
  lifetimePerformance: PerformanceView;
  currentEmploymentPerformance?: PerformanceView;
  employmentPerformance: PerformanceView[];
  recentRewards: CareerRewardView[];
  rewardPolicyVersion: string;
  availability: { rewardableTrack?: string; message: string };
  workProgress: {
    careerTrack?: 'dotnet-developer' | 'it-support';
    beginner: { completed: number; total: number; remaining: number };
    intermediate: { completed: number; total: number; remaining: number; unlocked: boolean; available: boolean };
    intermediateUnlock: { completed: number; required: number; unlocked: boolean };
    currentAssignmentDifficulty?: 'beginner' | 'intermediate';
    remainingEligibleAssignments: number;
  };
}

export type CareerLevelId = 'dotnet-junior' | 'dotnet-mid' | 'dotnet-senior'
  | 'it-support-junior' | 'it-support-engineer' | 'it-support-senior';

export interface CareerLevelDefinitionView {
  id: CareerLevelId;
  trackId: InterviewTrackId;
  rank: number;
  title: string;
  salaryMultiplierBps: number;
  promotionEnabled: boolean;
}

export interface PromotionRequirementView {
  id: string;
  label: string;
  current: number | string | boolean;
  required: number | string | boolean;
  satisfied: boolean;
}

export interface PromotionProposalView {
  id: string;
  employmentId: string;
  companyId: string;
  fromLevel: CareerLevelDefinitionView;
  toLevel: CareerLevelDefinitionView;
  currentPositionTitle: string;
  proposedPositionTitle: string;
  currentSalarySen: number;
  proposedSalarySen: number;
  effectiveDayIndex: number;
  effectiveGameDate: string;
  status: 'pending' | 'accepted' | 'declined';
  version: number;
  policyVersion: string;
  requirements: PromotionRequirementView[];
  createdGameDate: string;
}

export interface PromotionOverviewView {
  policyVersion: string;
  career?: {
    employmentId: string;
    companyId: string;
    trackId: InterviewTrackId;
    level: CareerLevelDefinitionView;
    positionTitle: string;
    currentSalarySen: number;
    initialSalarySen: number;
  };
  eligibility: {
    status: 'unemployed' | 'unsupported' | 'not_eligible' | 'eligible' | 'pending' | 'cooldown' | 'complete';
    eligible: boolean;
    message: string;
    nextLevel?: CareerLevelDefinitionView;
    requirements: PromotionRequirementView[];
    nextReviewDayIndex?: number;
  };
  pending?: PromotionProposalView;
  history: Array<{
    id: string;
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
  }>;
  salaryHistory: Array<{
    id: string;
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
  }>;
  reviews: Array<{ id: string; status: 'pending' | 'accepted' | 'declined'; decision?: 'accepted' | 'declined'; createdGameDate: string; decidedGameDate?: string }>;
  notifications: Array<{
    id: string;
    kind: 'eligibility' | 'proposal' | 'accepted' | 'declined' | 'salary_effective';
    title: string;
    message: string;
    promotionId: string;
    createdAt: string;
  }>;
}

export class CareerApiError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string) { super(message); }
}

export interface CareerRepository {
  listVacancies(): Promise<SafeJobVacancy[]>;
  listApplications(): Promise<SafeJobApplication[]>;
  getApplication(applicationId: string): Promise<SafeJobApplication>;
  apply(vacancyId: string): Promise<SafeJobApplication>;
  withdraw(applicationId: string): Promise<SafeJobApplication>;
  processDecision(applicationId: string): Promise<SafeJobApplication>;
  acceptOffer(offerId: string): Promise<CareerProfileView>;
  declineOffer(offerId: string): Promise<SafeJobApplication>;
  getProfile(): Promise<CareerProfileView>;
  getProgress(): Promise<CareerProgressView>;
  getRewards(): Promise<CareerRewardView[]>;
  getCareerLevels(): Promise<CareerLevelDefinitionView[]>;
  getPromotions(): Promise<PromotionOverviewView>;
  acceptPromotion(promotionId: string, expectedVersion: number, requestId: string): Promise<PromotionOverviewView>;
  declinePromotion(promotionId: string, expectedVersion: number, requestId: string): Promise<PromotionOverviewView>;
}

interface ApiEnvelope<T> { data?: T; error?: { code?: string; message?: string } }

export class WorkerCareerRepository implements CareerRepository {
  constructor(private readonly apiBase = '/api') {}

  listVacancies(): Promise<SafeJobVacancy[]> { return this.request('/jobs'); }
  listApplications(): Promise<SafeJobApplication[]> { return this.request('/job-applications'); }
  getApplication(applicationId: string): Promise<SafeJobApplication> {
    return this.request(`/job-applications/${encodeURIComponent(applicationId)}`);
  }
  apply(vacancyId: string): Promise<SafeJobApplication> {
    return this.request('/job-applications', { method: 'POST', body: JSON.stringify({ vacancyId }) });
  }
  withdraw(applicationId: string): Promise<SafeJobApplication> {
    return this.request(`/job-applications/${encodeURIComponent(applicationId)}/withdraw`, { method: 'POST', body: '{}' });
  }
  processDecision(applicationId: string): Promise<SafeJobApplication> {
    return this.request(`/job-applications/${encodeURIComponent(applicationId)}/process-decision`, { method: 'POST', body: '{}' });
  }
  acceptOffer(offerId: string): Promise<CareerProfileView> {
    return this.request(`/job-offers/${encodeURIComponent(offerId)}/accept`, { method: 'POST', body: '{}' });
  }
  declineOffer(offerId: string): Promise<SafeJobApplication> {
    return this.request(`/job-offers/${encodeURIComponent(offerId)}/decline`, { method: 'POST', body: '{}' });
  }
  getProfile(): Promise<CareerProfileView> { return this.request('/career-profile'); }
  getProgress(): Promise<CareerProgressView> { return this.request('/career-progress'); }
  getRewards(): Promise<CareerRewardView[]> { return this.request('/career-rewards'); }
  getCareerLevels(): Promise<CareerLevelDefinitionView[]> { return this.request('/career-levels'); }
  getPromotions(): Promise<PromotionOverviewView> { return this.request('/promotions'); }
  acceptPromotion(promotionId: string, expectedVersion: number, requestId: string): Promise<PromotionOverviewView> {
    return this.request(`/promotions/${encodeURIComponent(promotionId)}/accept`, {
      method: 'POST', body: JSON.stringify({ expectedVersion, requestId }),
    });
  }
  declinePromotion(promotionId: string, expectedVersion: number, requestId: string): Promise<PromotionOverviewView> {
    return this.request(`/promotions/${encodeURIComponent(promotionId)}/decline`, {
      method: 'POST', body: JSON.stringify({ expectedVersion, requestId }),
    });
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.apiBase}${path}`, {
        ...init,
        credentials: 'same-origin',
        headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
      });
    } catch {
      throw new CareerApiError('NETWORK_ERROR', 0, 'The career service is offline. Start the local backend and try again.');
    }
    let envelope: ApiEnvelope<T>;
    try { envelope = await response.json() as ApiEnvelope<T>; }
    catch { throw new CareerApiError('INVALID_RESPONSE', response.status, 'The career service returned an unreadable response.'); }
    if (!response.ok || envelope.data === undefined) {
      throw new CareerApiError(envelope.error?.code ?? 'REQUEST_FAILED', response.status,
        envelope.error?.message ?? 'The career request could not be completed.');
    }
    return envelope.data;
  }
}

