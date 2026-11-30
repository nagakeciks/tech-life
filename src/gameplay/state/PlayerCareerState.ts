import type { InboxItemStatus } from '../inbox/InboxTypes';

export interface PlayerSkillProgress {
  xp: number;
  level: number;
}

export interface InterviewHistoryEntry {
  sessionId: string;
  bankIds: string[];
  correctAnswers: number;
  totalQuestions: number;
  score: number;
  completedAt: string;
}

export interface WorkScenarioHistoryEntry {
  sessionId: string;
  scenarioId: string;
  outcomeId: string;
  completionTierId: string;
  totalScore: number;
  totalTimeMinutes: number;
  completedAt: string;
}

export interface ActiveTaskState {
  taskId: string;
  type: 'interview' | 'work_scenario';
  contentId: string;
  sessionId: string;
  startedAt: string;
  status?: 'accepted' | 'in_progress' | 'completed';
}

export interface PlayerCareerState {
  schemaVersion: 1;
  playerId: string;
  careerTrack: string;
  careerLevel: number;
  reputation: number;
  customerSatisfaction: number;
  teamTrust: number;
  stress: number;
  skills: Record<string, PlayerSkillProgress>;
  activeTasks: ActiveTaskState[];
  interviewHistory: InterviewHistoryEntry[];
  workScenarioHistory: WorkScenarioHistoryEntry[];
  inboxStatuses: Record<string, InboxItemStatus>;
  lastSavedAt: string;
}

export interface PlayerProgressRepository {
  load(playerId: string): Promise<PlayerCareerState | undefined>;
  save(state: PlayerCareerState): Promise<void>;
}

export type CareerStateRepository = PlayerProgressRepository;

