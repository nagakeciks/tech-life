import type { EmploymentRecord } from '../careers/types';

export type TechnicalSkillId =
  | 'csharp-dotnet' | 'aspnet-core' | 'database-ef-core' | 'devops'
  | 'hardware-endpoints' | 'operating-systems-troubleshooting' | 'networking'
  | 'identity-access' | 'microsoft-365-collaboration' | 'security-incident-response'
  | 'it-operations-automation';

export interface CareerRewardRecord {
  id: string;
  ownerSessionId: string;
  employmentId: string;
  scenarioSessionId: string;
  scenarioId: string;
  scenarioTitle: string;
  scenarioCategory: string;
  difficulty: string;
  outcomeType: string;
  tierId: string;
  careerXp: number;
  skillId: TechnicalSkillId;
  skillName: string;
  skillXp: number;
  performanceRating: number;
  totalScore: number;
  totalTimeMinutes: number;
  policyVersion: string;
  createdAt: string;
}

export interface TechnicalSkillView {
  id: TechnicalSkillId;
  name: string;
  xp: number;
  level: number;
  designation: string;
  currentLevelXp: number;
  nextLevelXp: number | null;
  progressPercent: number;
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
  careerRelevantSkillIds: TechnicalSkillId[];
  lifetimePerformance: PerformanceView;
  currentEmploymentPerformance?: PerformanceView;
  employmentPerformance: PerformanceView[];
  recentRewards: Array<Omit<CareerRewardRecord, 'ownerSessionId'>>;
  rewardPolicyVersion: string;
  availability: {
    rewardableTrack?: string;
    message: string;
  };
}

export interface CareerRewardStore {
  getBySession(ownerSessionId: string, scenarioSessionId: string): Promise<CareerRewardRecord | undefined>;
  getByEmploymentScenario(ownerSessionId: string, employmentId: string, scenarioId: string): Promise<CareerRewardRecord | undefined>;
  create(record: CareerRewardRecord): Promise<'created' | 'conflict'>;
  list(ownerSessionId: string): Promise<CareerRewardRecord[]>;
}

export interface EmploymentLookup {
  getEmployment(id: string, ownerSessionId: string): Promise<EmploymentRecord | undefined>;
}
