export type WorkScenarioDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type WorkScenarioNodeType =
  | 'investigation'
  | 'diagnosis'
  | 'implementation'
  | 'verification'
  | 'communication'
  | 'outcome';
export type WorkScenarioOutcomeType = 'escalated' | 'success' | 'partial_success' | 'failure';
export type WorkScenarioState = Record<string, boolean>;

export interface WorkScenarioChoice {
  id: string;
  text: string;
  feedback: string;
  score: number;
  timeCostMinutes: number;
  stressChange: number;
  reputationChange: number;
  stateChanges: WorkScenarioState;
  nextNodeId: string;
}

export interface WorkScenarioOutcomeSelection {
  strategy: 'firstMatchingRequiredState';
  priority: string[];
}

export interface WorkScenarioNode {
  id: string;
  type: WorkScenarioNodeType;
  prompt: string;
  evidence: string[];
  options?: WorkScenarioChoice[];
  outcomeSelection?: WorkScenarioOutcomeSelection;
}

export interface WorkScenarioRewards {
  programmingXP: number;
  debuggingXP: number;
  databaseXP: number;
  reputation: number;
  customerSatisfaction: number;
  teamTrust: number;
  stressChange: number;
}

export interface WorkScenarioOutcome {
  id: string;
  type: WorkScenarioOutcomeType;
  description: string;
  requiredState: WorkScenarioState;
  rewards: WorkScenarioRewards;
}

export interface WorkScenarioCompletionTier {
  id: string;
  description: string;
  requiredState?: WorkScenarioState;
  minTotalScore?: number;
  maxTotalTimeMinutes?: number;
}

export interface WorkScenarioCompletionAssessment {
  serverOnly: true;
  appliesWhenOutcome: string;
  evaluationOrder: string[];
  tiers: WorkScenarioCompletionTier[];
  nonSuccessTier: string;
}

export interface WorkScenario {
  id: string;
  title: string;
  difficulty: WorkScenarioDifficulty;
  category: string;
  skills: string[];
  estimatedDurationMinutes: number;
  description: string;
  assignedBy: {
    npcRole: string;
    message: string;
  };
  environment: {
    framework: string;
    applicationType: string;
    database: string;
  };
  initialState: WorkScenarioState;
  startNodeId: string;
  nodes: WorkScenarioNode[];
  outcomes: WorkScenarioOutcome[];
  rootCause: string;
  technicalExplanation: string;
  scenarioType: string;
  completionAssessment: WorkScenarioCompletionAssessment;
}

export interface WorkScenarioFile {
  schemaVersion: string;
  contentType: 'work_scenarios';
  career: string;
  batch: {
    difficulty: WorkScenarioDifficulty;
    start: number;
    end: number;
  };
  scenarioEngine: {
    stateChanges: string;
    terminalResolution: string;
    completionAssessment: string;
    clientVisibility: string;
    serverOnlyFields: string[];
    noRepeatRewards: string;
  };
  scenarios: WorkScenario[];
}

export interface WorkScenarioClientNode {
  id: string;
  type: WorkScenarioNodeType;
  prompt: string;
  evidence: string[];
  options: Array<Pick<WorkScenarioChoice, 'id' | 'text'>>;
}

export interface WorkScenarioClientView {
  scenarioId: string;
  title: string;
  difficulty: WorkScenarioDifficulty;
  category: string;
  description: string;
  assignedBy: WorkScenario['assignedBy'];
  environment: WorkScenario['environment'];
  activeNode?: WorkScenarioClientNode;
  visibleProgress: {
    decisionsMade: number;
  };
  completed: boolean;
}

