export type InterviewTrackId = 'dotnet-developer' | 'it-support';
export type InterviewDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type CompanyVisualTheme = 'corporate' | 'startup' | 'it-services';

export interface GameCompany {
  id: string;
  name: string;
  industry: string;
  visualTheme: CompanyVisualTheme;
  accentColor: string;
  interviewerName: string;
  interviewerCharacterId: string;
}

export interface InterviewConfiguration {
  id: string;
  label: string;
  totalQuestions: number;
  difficultyDistribution: Record<InterviewDifficulty, number>;
  pointsPerCorrectAnswer: number;
}

export interface InterviewCatalog {
  tracks: Array<{
    id: InterviewTrackId;
    title: string;
    positionTitle: string;
    careerTrack: string;
    interviewerRole: string;
    description: string;
  }>;
  companies: GameCompany[];
  configurations: InterviewConfiguration[];
  defaultCompanyId: string;
  defaultConfigurationId: string;
}

export interface SafeInterviewInvitation {
  id: string;
  trackId: InterviewTrackId;
  company: GameCompany;
  interviewMode: 'onsite' | 'online';
  applicationId?: string;
  vacancyId?: string;
  source: 'development' | 'application' | 'legacy';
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
  status: 'offered' | 'accepted' | 'in_progress' | 'completed' | 'expired';
  createdAt: string;
  expiresAt: string;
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
  currentQuestion: null | {
    key: string;
    category: string;
    difficulty: InterviewDifficulty;
    question: string;
    choices: Array<{ id: string; text: string }>;
    position: number;
    total: number;
  };
  result?: {
    correctAnswers: number;
    incorrectAnswers: number;
    totalQuestions: number;
    percentage: number;
    score: number;
    evaluation: { id: string; label: string; description: string };
    completedAt: string;
    categoryPerformance: Array<{ category: string; correct: number; total: number }>;
    review: Array<{
      key: string;
      category: string;
      difficulty: InterviewDifficulty;
      question: string;
      choices: Array<{ id: string; text: string }>;
      selectedChoiceId: string;
      correctChoiceId: string;
      explanation: string;
      correct: boolean;
    }>;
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
  source: 'development' | 'application' | 'legacy';
  difficultyLabel: string;
  status: 'active' | 'completed';
  answered: number;
  total: number;
  updatedAt: string;
  result?: {
    correctAnswers: number;
    incorrectAnswers: number;
    totalQuestions: number;
    percentage: number;
    score: number;
    evaluation: { id: string; label: string; description: string };
    completedAt: string;
  };
}

export class InterviewApiError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string) { super(message); }
}

export interface InterviewRepository {
  getCatalog(): Promise<InterviewCatalog>;
  createDevelopmentInvitation(trackId: InterviewTrackId, configurationId: string, companyId: string): Promise<SafeInterviewInvitation>;
  listInvitations(): Promise<SafeInterviewInvitation[]>;
  acceptInvitation(invitationId: string): Promise<SafeInterviewInvitation>;
  startOrResume(invitationId: string): Promise<SafeInterviewAttemptView>;
  listAttempts(): Promise<SafeInterviewAttemptSummary[]>;
  getAttempt(attemptId: string): Promise<SafeInterviewAttemptView>;
  submitAnswer(attemptId: string, questionKey: string, choiceId: string, expectedVersion: number, requestId: string): Promise<SafeInterviewAttemptView>;
}

interface ApiEnvelope<T> { data?: T; error?: { code?: string; message?: string } }

export class WorkerInterviewRepository implements InterviewRepository {
  constructor(private readonly apiBase = '/api') {}

  getCatalog(): Promise<InterviewCatalog> { return this.request('/interview-catalog'); }

  createDevelopmentInvitation(trackId: InterviewTrackId, configurationId: string, companyId: string): Promise<SafeInterviewInvitation> {
    return this.request('/dev/interview-invitations', { method: 'POST', body: JSON.stringify({ trackId, configurationId, companyId }) });
  }

  listInvitations(): Promise<SafeInterviewInvitation[]> { return this.request('/interview-invitations'); }

  acceptInvitation(invitationId: string): Promise<SafeInterviewInvitation> {
    return this.request(`/interview-invitations/${encodeURIComponent(invitationId)}/accept`, { method: 'POST', body: '{}' });
  }

  startOrResume(invitationId: string): Promise<SafeInterviewAttemptView> {
    return this.request('/interview-attempts', { method: 'POST', body: JSON.stringify({ invitationId }) });
  }

  listAttempts(): Promise<SafeInterviewAttemptSummary[]> { return this.request('/interview-attempts'); }

  getAttempt(attemptId: string): Promise<SafeInterviewAttemptView> {
    return this.request(`/interview-attempts/${encodeURIComponent(attemptId)}`);
  }

  submitAnswer(attemptId: string, questionKey: string, choiceId: string, expectedVersion: number, requestId: string): Promise<SafeInterviewAttemptView> {
    return this.request(`/interview-attempts/${encodeURIComponent(attemptId)}/answers`, {
      method: 'POST',
      body: JSON.stringify({ questionKey, choiceId, expectedVersion, requestId }),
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
      throw new InterviewApiError('NETWORK_ERROR', 0, 'The interview service is offline. Start the local backend and try again.');
    }
    let envelope: ApiEnvelope<T>;
    try {
      envelope = await response.json() as ApiEnvelope<T>;
    } catch {
      throw new InterviewApiError('INVALID_RESPONSE', response.status, 'The interview service returned an unreadable response.');
    }
    if (!response.ok || envelope.data === undefined) {
      throw new InterviewApiError(
        envelope.error?.code ?? 'REQUEST_FAILED',
        response.status,
        envelope.error?.message ?? 'The interview request could not be completed.',
      );
    }
    return envelope.data;
  }
}
