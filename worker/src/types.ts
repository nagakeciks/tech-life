export type ScenarioState = Record<string, boolean>;
export type ScenarioCareerTrack = 'dotnet-developer' | 'it-support';

export interface ScenarioChoice {
  id: string;
  text: string;
  feedback: string;
  score: number;
  timeCostMinutes: number;
  stressChange: number;
  reputationChange: number;
  stateChanges: ScenarioState;
  availableWhen?: ScenarioState;
  nextNodeId: string;
}

export interface ScenarioNode {
  id: string;
  type: string;
  prompt: string;
  evidence: string[];
  options?: ScenarioChoice[];
  outcomeSelection?: {
    strategy: 'firstMatchingRequiredState';
    priority: string[];
  };
}

export interface ScenarioOutcome {
  id: string;
  type: string;
  description: string;
  requiredState: ScenarioState;
  rewards: Record<string, number>;
}

export interface CompletionTier {
  id: string;
  description: string;
  requiredState?: ScenarioState;
  minTotalScore?: number;
  maxTotalTimeMinutes?: number;
}

export interface ScenarioDefinition {
  id: string;
  careerTrack: ScenarioCareerTrack;
  title: string;
  difficulty: string;
  category: string;
  skills: string[];
  estimatedDurationMinutes: number;
  description: string;
  assignedBy: { npcRole: string; message: string };
  environment: Record<string, string>;
  initialState: ScenarioState;
  startNodeId: string;
  nodes: ScenarioNode[];
  outcomes: ScenarioOutcome[];
  rootCause: string;
  technicalExplanation: string;
  scenarioType: string;
  completionAssessment: {
    serverOnly: true;
    appliesWhenOutcome: string;
    evaluationOrder: string[];
    tiers: CompletionTier[];
    nonSuccessTier: string;
  };
}

export interface RevealedEvidence {
  nodeId: string;
  items: string[];
}

export interface DecisionHistoryEntry {
  requestId: string;
  nodeId: string;
  nodeType: string;
  actionId: string;
  actionText: string;
  feedback: string;
  decidedAt: string;
}

export interface ScenarioCompletion {
  outcomeId: string;
  outcomeType: string;
  outcomeDescription: string;
  tierId: string;
  tierDescription: string;
  rewards: Record<string, number>;
  rootCause: string;
  technicalExplanation: string;
}

export type ScenarioSessionSource = 'career' | 'development' | 'legacy';

export interface CareerRewardSummary {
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
}

export interface ScenarioSessionRecord {
  id: string;
  ownerSessionId: string;
  scenarioId: string;
  source?: ScenarioSessionSource;
  employmentId?: string;
  schemaVersion: 1;
  status: 'active' | 'completed' | 'expired';
  currentNodeId: string;
  state: ScenarioState;
  revealedEvidence: RevealedEvidence[];
  history: DecisionHistoryEntry[];
  totalScore: number;
  totalTimeMinutes: number;
  stressChange: number;
  reputationChange: number;
  completion?: ScenarioCompletion;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface SafeAssignment {
  id: string;
  careerTrack: ScenarioCareerTrack;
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

export interface SafeScenarioView {
  assignment: SafeAssignment;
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
  revealedEvidence: RevealedEvidence[];
  history: Array<Omit<DecisionHistoryEntry, 'requestId'>>;
  completion?: ScenarioCompletion & {
    performance: {
      totalScore: number;
      totalTimeMinutes: number;
      stressChange: number;
      reputationChange: number;
    };
    achievedMilestones: string[];
    careerReward?: CareerRewardSummary;
  };
}

export interface ScenarioSessionStore {
  findLatest(ownerSessionId: string, scenarioId: string, now: string): Promise<ScenarioSessionRecord | undefined>;
  findActive(ownerSessionId: string, now: string): Promise<ScenarioSessionRecord | undefined>;
  list(ownerSessionId: string, now: string): Promise<ScenarioSessionRecord[]>;
  listHistory(ownerSessionId: string): Promise<ScenarioSessionRecord[]>;
  expireActive(ownerSessionId: string, now: string): Promise<void>;
  get(sessionId: string, ownerSessionId: string): Promise<ScenarioSessionRecord | undefined>;
  create(record: ScenarioSessionRecord): Promise<'created' | 'conflict'>;
  update(record: ScenarioSessionRecord, expectedVersion: number): Promise<boolean>;
}
