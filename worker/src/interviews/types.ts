export type InterviewDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type InterviewTrackId = 'dotnet-developer' | 'it-support';
export type InterviewMode = 'onsite' | 'online';
export type CompanyVisualTheme = 'corporate' | 'startup' | 'it-services';
export type InterviewInvitationStatus = 'offered' | 'accepted' | 'in_progress' | 'completed' | 'expired';
export type InterviewAttemptStatus = 'active' | 'completed' | 'expired';
export type InterviewSource = 'development' | 'application' | 'legacy';

export interface QuestionChoice {
  id: string;
  text: string;
}

export interface QuestionDefinition {
  id: number;
  category: string;
  difficulty: InterviewDifficulty;
  question: string;
  choices: QuestionChoice[];
  correctAnswer: string;
  explanation: string;
}

export interface QuestionBankDefinition {
  title: string;
  language: string;
  version: string;
  totalQuestions: number;
  difficultyCounts: Record<InterviewDifficulty, number>;
  questions: QuestionDefinition[];
}

export interface TrustedInterviewQuestion extends QuestionDefinition {
  key: string;
  bankId: string;
  bankVersion: string;
}

export interface DifficultyDistribution {
  beginner: number;
  intermediate: number;
  advanced: number;
}

export interface InterviewConfiguration {
  id: string;
  label: string;
  totalQuestions: number;
  difficultyDistribution: DifficultyDistribution;
  pointsPerCorrectAnswer: number;
}

export interface InterviewTrack {
  id: InterviewTrackId;
  bankId: string;
  title: string;
  positionTitle: string;
  careerTrack: string;
  interviewerRole: string;
  description: string;
}

export interface GameCompany {
  id: string;
  name: string;
  industry: string;
  visualTheme: CompanyVisualTheme;
  accentColor: string;
  interviewerName: string;
  interviewerCharacterId: string;
}

export interface SafeInterviewCatalog {
  tracks: Array<Omit<InterviewTrack, 'bankId'>>;
  companies: GameCompany[];
  configurations: InterviewConfiguration[];
  defaultCompanyId: string;
  defaultConfigurationId: string;
}

export interface InterviewInvitationRecord {
  id: string;
  ownerSessionId: string;
  trackId: InterviewTrackId;
  companyId: string;
  interviewMode: InterviewMode;
  applicationId?: string;
  vacancyId?: string;
  source?: InterviewSource;
  positionTitle?: string;
  configurationId: string;
  status: InterviewInvitationStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface SafeInterviewInvitation {
  id: string;
  trackId: InterviewTrackId;
  company: GameCompany;
  interviewMode: InterviewMode;
  applicationId?: string;
  vacancyId?: string;
  source: InterviewSource;
  configurationId: string;
  title: string;
  positionTitle: string;
  careerTrack: string;
  difficultyLabel: string;
  questionCount: number;
  interviewerRole: string;
  interviewerCharacterId: string;
  location: string;
  description: string;
  status: InterviewInvitationStatus;
  createdAt: string;
  expiresAt: string;
}

export interface InterviewAnswerRecord {
  requestId: string;
  questionKey: string;
  selectedChoiceId: string;
  correct: boolean;
  answeredAt: string;
}

export interface InterviewEvaluation {
  id: 'excellent' | 'good' | 'needs_improvement' | 'unsuccessful';
  label: string;
  description: string;
}

export interface InterviewCompletionRecord {
  correctAnswers: number;
  incorrectAnswers: number;
  totalQuestions: number;
  percentage: number;
  score: number;
  evaluation: InterviewEvaluation;
  completedAt: string;
}

export interface InterviewAttemptRecord {
  id: string;
  invitationId: string;
  ownerSessionId: string;
  trackId: InterviewTrackId;
  companyId: string;
  interviewMode: InterviewMode;
  applicationId?: string;
  vacancyId?: string;
  source?: InterviewSource;
  bankId: string;
  bankVersion: string;
  configurationId: string;
  questionKeys: string[];
  currentIndex: number;
  answers: InterviewAnswerRecord[];
  status: InterviewAttemptStatus;
  version: number;
  completion?: InterviewCompletionRecord;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface SafeInterviewQuestion {
  key: string;
  category: string;
  difficulty: InterviewDifficulty;
  question: string;
  choices: QuestionChoice[];
  position: number;
  total: number;
}

export interface InterviewCategoryPerformance {
  category: string;
  correct: number;
  total: number;
}

export interface InterviewQuestionReview {
  key: string;
  category: string;
  difficulty: InterviewDifficulty;
  question: string;
  choices: QuestionChoice[];
  selectedChoiceId: string;
  correctChoiceId: string;
  explanation: string;
  correct: boolean;
}

export interface SafeInterviewAttemptView {
  invitation: SafeInterviewInvitation;
  attempt: {
    id: string;
    status: 'active' | 'completed';
    version: number;
    answered: number;
    total: number;
    updatedAt: string;
    expiresAt: string;
  };
  currentQuestion: SafeInterviewQuestion | null;
  result?: InterviewCompletionRecord & {
    categoryPerformance: InterviewCategoryPerformance[];
    review: InterviewQuestionReview[];
  };
}

export interface SafeInterviewAttemptSummary {
  attemptId: string;
  invitationId: string;
  trackId: InterviewTrackId;
  companyId: string;
  companyName: string;
  companyTheme: CompanyVisualTheme;
  title: string;
  positionTitle: string;
  configurationId: string;
  applicationId?: string;
  vacancyId?: string;
  source: InterviewSource;
  difficultyLabel: string;
  status: 'active' | 'completed';
  answered: number;
  total: number;
  updatedAt: string;
  result?: InterviewCompletionRecord;
}

export interface InterviewStore {
  listInvitations(ownerSessionId: string, now: string): Promise<InterviewInvitationRecord[]>;
  getInvitation(id: string, ownerSessionId: string): Promise<InterviewInvitationRecord | undefined>;
  createInvitation(record: InterviewInvitationRecord): Promise<'created' | 'conflict'>;
  updateInvitation(record: InterviewInvitationRecord, expectedVersion: number): Promise<boolean>;
  findAttemptByInvitation(ownerSessionId: string, invitationId: string, now: string): Promise<InterviewAttemptRecord | undefined>;
  findActiveAttempt(ownerSessionId: string, now: string): Promise<InterviewAttemptRecord | undefined>;
  listAttempts(ownerSessionId: string, now: string): Promise<InterviewAttemptRecord[]>;
  getAttempt(id: string, ownerSessionId: string): Promise<InterviewAttemptRecord | undefined>;
  createAttempt(record: InterviewAttemptRecord): Promise<'created' | 'conflict'>;
  updateAttempt(record: InterviewAttemptRecord, expectedVersion: number): Promise<boolean>;
}

export interface InterviewLifecycleObserver {
  invitationAccepted(invitation: InterviewInvitationRecord): Promise<void>;
  interviewStarted(invitation: InterviewInvitationRecord, attempt: InterviewAttemptRecord): Promise<void>;
  interviewCompleted(invitation: InterviewInvitationRecord, attempt: InterviewAttemptRecord): Promise<void>;
}
