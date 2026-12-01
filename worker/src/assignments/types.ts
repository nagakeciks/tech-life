import type { SafeAssignment, ScenarioCareerTrack, ScenarioSessionRecord } from '../types';

export type CareerAssignmentStatus = 'offered' | 'accepted' | 'in_progress' | 'completed' | 'not_completed' | 'cancelled';

export interface CareerAssignmentRecord {
  id: string;
  ownerSessionId: string;
  employmentId: string;
  companyId: string;
  scenarioId: string;
  careerTrack?: ScenarioCareerTrack;
  difficulty: 'beginner' | 'intermediate';
  category: string;
  status: CareerAssignmentStatus;
  sequence: number;
  scenarioSessionId?: string;
  offeredAt: string;
  acceptedAt?: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface WorkDifficultyProgress {
  careerTrack?: ScenarioCareerTrack;
  beginner: { completed: number; total: number; remaining: number };
  intermediate: { completed: number; total: number; remaining: number; unlocked: boolean; available: boolean };
  intermediateUnlock: { completed: number; required: number; unlocked: boolean };
  currentAssignmentDifficulty?: 'beginner' | 'intermediate';
  remainingEligibleAssignments: number;
}

export interface CareerAssignmentDelivery {
  state: 'offered' | 'accepted' | 'in_progress' | 'unavailable' | 'exhausted';
  message: string;
  record?: Omit<CareerAssignmentRecord, 'ownerSessionId'>;
  assignment?: SafeAssignment;
  progress: WorkDifficultyProgress;
}

export interface CareerAssignmentStore {
  get(id: string, ownerSessionId: string): Promise<CareerAssignmentRecord | undefined>;
  getCurrent(ownerSessionId: string): Promise<CareerAssignmentRecord | undefined>;
  getBySession(ownerSessionId: string, sessionId: string): Promise<CareerAssignmentRecord | undefined>;
  list(ownerSessionId: string): Promise<CareerAssignmentRecord[]>;
  create(record: CareerAssignmentRecord): Promise<'created' | 'conflict'>;
  update(record: CareerAssignmentRecord, expectedStatus: CareerAssignmentStatus): Promise<boolean>;
}

export interface AssignmentProgressFacts {
  sessions: ScenarioSessionRecord[];
  assignments: CareerAssignmentRecord[];
}
