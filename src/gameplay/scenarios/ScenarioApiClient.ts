export interface SafeScenarioAssignment {
  id: string;
  careerTrack: 'dotnet-developer' | 'it-support';
  title: string;
  difficulty: string;
  category: string;
  scenarioType: string;
  estimatedDurationMinutes: number;
  description: string;
  assignedBy: { role: string; message: string };
  environment: Record<string, string>;
  availabilityStatus: 'available';
}

export interface DevelopmentScenarioOffer {
  offerId: string;
  offeredAt: string;
  assignment: SafeScenarioAssignment;
}

export interface CareerAssignmentDelivery {
  state: 'offered' | 'accepted' | 'in_progress' | 'unavailable' | 'exhausted';
  message: string;
  record?: {
    id: string;
    employmentId: string;
    companyId: string;
    scenarioId: string;
    careerTrack?: 'dotnet-developer' | 'it-support';
    difficulty: 'beginner' | 'intermediate';
    category: string;
    status: 'offered' | 'accepted' | 'in_progress' | 'completed' | 'not_completed' | 'cancelled';
    sequence: number;
    scenarioSessionId?: string;
    offeredAt: string;
    acceptedAt?: string;
    startedAt?: string;
    completedAt?: string;
    updatedAt: string;
  };
  assignment?: SafeScenarioAssignment;
  progress: {
    careerTrack?: 'dotnet-developer' | 'it-support';
    beginner: { completed: number; total: number; remaining: number };
    intermediate: { completed: number; total: number; remaining: number; unlocked: boolean; available: boolean };
    intermediateUnlock: { completed: number; required: number; unlocked: boolean };
    currentAssignmentDifficulty?: 'beginner' | 'intermediate';
    remainingEligibleAssignments: number;
  };
}

export interface SafeScenarioView {
  assignment: SafeScenarioAssignment;
  session: {
    id: string;
    status: 'active' | 'completed';
    version: number;
    decisionsTaken: number;
    updatedAt: string;
    expiresAt: string;
  };
  currentObjective: null | {
    nodeId: string;
    type: string;
    prompt: string;
    evidence: string[];
    actions: Array<{ id: string; text: string }>;
  };
  revealedEvidence: Array<{ nodeId: string; items: string[] }>;
  history: Array<{
    nodeId: string;
    nodeType: string;
    actionId: string;
    actionText: string;
    feedback: string;
    decidedAt: string;
  }>;
  completion?: {
    outcomeId: string;
    outcomeType: string;
    outcomeDescription: string;
    tierId: string;
    tierDescription: string;
    rewards: Record<string, number>;
    rootCause: string;
    technicalExplanation: string;
    performance: {
      totalScore: number;
      totalTimeMinutes: number;
      stressChange: number;
      reputationChange: number;
    };
    achievedMilestones: string[];
    careerReward?: {
      id: string;
      scenarioSessionId: string;
      scenarioId: string;
      scenarioTitle: string;
      employmentId: string;
      careerXp: number;
      skillId: string;
      skillName: string;
      skillXp: number;
      performanceRating: number;
      tierId: string;
      policyVersion: string;
      createdAt: string;
    };
  };
}

export function completedScenarioSessionId(
  sessions: readonly { assignment: { id: string }; session: { id: string; status: string } }[] | undefined,
  assignmentId: string,
): string | undefined {
  return sessions?.find((candidate) => (
    candidate.assignment.id === assignmentId && candidate.session.status === 'completed'
  ))?.session.id;
}

interface ApiEnvelope<T> {
  data?: T;
  error?: { code?: string; message?: string };
}

export class ScenarioApiError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string) {
    super(message);
  }
}

export interface ScenarioRepository {
  listAssignments(): Promise<SafeScenarioAssignment[]>;
  createDevelopmentOffer(scenarioId: string): Promise<DevelopmentScenarioOffer>;
  getCareerAssignment(): Promise<CareerAssignmentDelivery>;
  acceptCareerAssignment(assignmentId: string): Promise<CareerAssignmentDelivery>;
  listSessions(): Promise<SafeScenarioView[]>;
  getAssignment(scenarioId: string): Promise<SafeScenarioAssignment>;
  startOrResume(scenarioId: string, developmentBypass?: boolean): Promise<SafeScenarioView>;
  getSession(sessionId: string): Promise<SafeScenarioView>;
  submitDecision(sessionId: string, actionId: string, expectedVersion: number, requestId: string): Promise<SafeScenarioView>;
}

export class WorkerScenarioRepository implements ScenarioRepository {
  constructor(private readonly apiBase = '/api') {}

  listAssignments(): Promise<SafeScenarioAssignment[]> {
    return this.request('/scenarios');
  }

  createDevelopmentOffer(scenarioId: string): Promise<DevelopmentScenarioOffer> {
    return this.request('/dev/assignment-offers', { method: 'POST', body: JSON.stringify({ scenarioId }) });
  }

  getCareerAssignment(): Promise<CareerAssignmentDelivery> {
    return this.request('/career-assignment');
  }

  acceptCareerAssignment(assignmentId: string): Promise<CareerAssignmentDelivery> {
    return this.request(`/career-assignments/${encodeURIComponent(assignmentId)}/accept`, { method: 'POST', body: '{}' });
  }

  listSessions(): Promise<SafeScenarioView[]> {
    return this.request('/scenario-sessions');
  }

  getAssignment(scenarioId: string): Promise<SafeScenarioAssignment> {
    return this.request(`/scenarios/${encodeURIComponent(scenarioId)}/assignment`);
  }

  startOrResume(scenarioId: string, developmentBypass = false): Promise<SafeScenarioView> {
    return this.request('/scenario-sessions', { method: 'POST', body: JSON.stringify({ scenarioId, development: developmentBypass }) });
  }

  getSession(sessionId: string): Promise<SafeScenarioView> {
    return this.request(`/scenario-sessions/${encodeURIComponent(sessionId)}`);
  }

  submitDecision(sessionId: string, actionId: string, expectedVersion: number, requestId: string): Promise<SafeScenarioView> {
    return this.request(`/scenario-sessions/${encodeURIComponent(sessionId)}/decisions`, {
      method: 'POST',
      body: JSON.stringify({ actionId, expectedVersion, requestId }),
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
      throw new ScenarioApiError('NETWORK_ERROR', 0, 'The scenario service is offline. Start the local backend and try again.');
    }

    let envelope: ApiEnvelope<T>;
    try {
      envelope = await response.json() as ApiEnvelope<T>;
    } catch {
      throw new ScenarioApiError('INVALID_RESPONSE', response.status, 'The scenario service returned an unreadable response.');
    }
    if (!response.ok || !envelope.data) {
      throw new ScenarioApiError(
        envelope.error?.code ?? 'REQUEST_FAILED',
        response.status,
        envelope.error?.message ?? 'The scenario request could not be completed.',
      );
    }
    return envelope.data;
  }
}
