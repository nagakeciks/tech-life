import type {
  CompletionTier,
  SafeAssignment,
  SafeScenarioView,
  ScenarioCompletion,
  ScenarioDefinition,
  ScenarioNode,
  ScenarioSessionRecord,
  ScenarioState,
} from './types';

const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;

function nodeById(scenario: ScenarioDefinition, nodeId: string): ScenarioNode {
  const node = scenario.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) throw new Error(`Trusted scenario references missing node ${nodeId}.`);
  return node;
}

function stateMatches(actual: ScenarioState, required: ScenarioState | undefined): boolean {
  return Object.entries(required ?? {}).every(([key, value]) => actual[key] === value);
}

function assignmentView(scenario: ScenarioDefinition): SafeAssignment {
  return {
    id: scenario.id,
    careerTrack: scenario.careerTrack,
    title: scenario.title,
    difficulty: scenario.difficulty,
    category: scenario.category,
    scenarioType: scenario.scenarioType,
    estimatedDurationMinutes: scenario.estimatedDurationMinutes,
    description: scenario.description,
    assignedBy: { role: scenario.assignedBy.npcRole, message: scenario.assignedBy.message },
    environment: { ...scenario.environment },
    availabilityStatus: 'available',
  };
}

function tierMatches(tier: CompletionTier, session: ScenarioSessionRecord): boolean {
  return stateMatches(session.state, tier.requiredState)
    && (tier.minTotalScore === undefined || session.totalScore >= tier.minTotalScore)
    && (tier.maxTotalTimeMinutes === undefined || session.totalTimeMinutes <= tier.maxTotalTimeMinutes);
}

function resolveCompletion(
  scenario: ScenarioDefinition,
  outcomeNode: ScenarioNode,
  session: ScenarioSessionRecord,
): ScenarioCompletion {
  const outcomeId = outcomeNode.outcomeSelection?.priority.find((candidate) => {
    const outcome = scenario.outcomes.find((item) => item.id === candidate);
    return outcome ? stateMatches(session.state, outcome.requiredState) : false;
  });
  const outcome = scenario.outcomes.find((candidate) => candidate.id === outcomeId);
  if (!outcome) throw new Error(`Trusted scenario ${scenario.id} could not resolve an outcome.`);

  let tierId = scenario.completionAssessment.nonSuccessTier;
  let tierDescription = 'The assignment did not meet the requirements for a completed performance tier.';
  if (outcome.id === scenario.completionAssessment.appliesWhenOutcome) {
    const tier = scenario.completionAssessment.evaluationOrder
      .map((id) => scenario.completionAssessment.tiers.find((candidate) => candidate.id === id))
      .find((candidate): candidate is CompletionTier => Boolean(candidate && tierMatches(candidate, session)));
    if (tier) {
      tierId = tier.id;
      tierDescription = tier.description;
    }
  }
  return {
    outcomeId: outcome.id,
    outcomeType: outcome.type,
    outcomeDescription: outcome.description,
    tierId,
    tierDescription,
    rewards: { ...outcome.rewards },
    rootCause: scenario.rootCause,
    technicalExplanation: scenario.technicalExplanation,
  };
}

function expiryFrom(now: Date): string {
  return new Date(now.getTime() + SESSION_LIFETIME_MS).toISOString();
}

export function createSession(
  scenario: ScenarioDefinition,
  ownerSessionId: string,
  sessionId: string,
  now = new Date(),
  context: { source: 'career' | 'development'; employmentId?: string } = { source: 'development' },
): ScenarioSessionRecord {
  const start = nodeById(scenario, scenario.startNodeId);
  const timestamp = now.toISOString();
  return {
    id: sessionId,
    ownerSessionId,
    scenarioId: scenario.id,
    source: context.source,
    employmentId: context.employmentId,
    schemaVersion: 1,
    status: 'active',
    currentNodeId: start.id,
    state: { ...scenario.initialState },
    revealedEvidence: [{ nodeId: start.id, items: [...start.evidence] }],
    history: [],
    totalScore: 0,
    totalTimeMinutes: 0,
    stressChange: 0,
    reputationChange: 0,
    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
    expiresAt: expiryFrom(now),
  };
}

export class InvalidDecisionError extends Error {}

export function applyDecision(
  scenario: ScenarioDefinition,
  existing: ScenarioSessionRecord,
  actionId: string,
  requestId: string,
  now = new Date(),
): ScenarioSessionRecord {
  if (existing.status !== 'active') throw new InvalidDecisionError('This scenario is already complete.');
  const current = nodeById(scenario, existing.currentNodeId);
  const choice = current.options?.find((candidate) => candidate.id === actionId && stateMatches(existing.state, candidate.availableWhen));
  if (!choice) throw new InvalidDecisionError('That action is not available for the current objective.');

  const timestamp = now.toISOString();
  const next = nodeById(scenario, choice.nextNodeId);
  const session: ScenarioSessionRecord = {
    ...structuredClone(existing),
    currentNodeId: next.id,
    state: { ...existing.state, ...choice.stateChanges },
    history: [...existing.history, {
      requestId,
      nodeId: current.id,
      nodeType: current.type,
      actionId: choice.id,
      actionText: choice.text,
      feedback: choice.feedback,
      decidedAt: timestamp,
    }],
    totalScore: existing.totalScore + choice.score,
    totalTimeMinutes: existing.totalTimeMinutes + choice.timeCostMinutes,
    stressChange: existing.stressChange + choice.stressChange,
    reputationChange: existing.reputationChange + choice.reputationChange,
    version: existing.version + 1,
    updatedAt: timestamp,
    expiresAt: expiryFrom(now),
  };

  if (next.type === 'outcome') {
    session.status = 'completed';
    session.completion = resolveCompletion(scenario, next, session);
  } else if (!session.revealedEvidence.some((item) => item.nodeId === next.id)) {
    session.revealedEvidence.push({ nodeId: next.id, items: [...next.evidence] });
  }
  return session;
}

const MILESTONE_LABELS: Record<string, string> = {
  investigated: 'Issue investigated',
  rootCauseIdentified: 'Root cause identified',
  fixApplied: 'Corrective fix applied',
  testsPassed: 'Regression tests passed',
  qualityChecksPassed: 'Quality checks completed',
  handoffComplete: 'Engineering handoff completed',
  escalated: 'Issue escalated with evidence',
  remediationApplied: 'Corrective action applied',
  verificationPassed: 'Service restoration verified',
  userNotified: 'User and ticket closure completed',
  dataProtected: 'User data protected',
  scopeConfirmed: 'Incident scope confirmed',
  authorizationVerified: 'Authorization and least privilege verified',
  contained: 'Security threat contained',
  prioritySet: 'Impact and urgency priority established',
  riskyActionTaken: 'Risky action recorded',
};

export function toSafeView(scenario: ScenarioDefinition, session: ScenarioSessionRecord): SafeScenarioView {
  if (session.status === 'expired') throw new Error('Expired sessions cannot be rendered.');
  const current = session.status === 'active' ? nodeById(scenario, session.currentNodeId) : undefined;
  return {
    assignment: assignmentView(scenario),
    session: {
      id: session.id,
      status: session.status,
      version: session.version,
      decisionsTaken: session.history.length,
      updatedAt: session.updatedAt,
      expiresAt: session.expiresAt,
    },
    currentObjective: current ? {
      nodeId: current.id,
      type: current.type,
      prompt: current.prompt,
      evidence: [...current.evidence],
      actions: (current.options ?? [])
        .filter((choice) => stateMatches(session.state, choice.availableWhen))
        .map(({ id, text }) => ({ id, text })),
    } : null,
    revealedEvidence: session.revealedEvidence.map((item) => ({ nodeId: item.nodeId, items: [...item.items] })),
    history: session.history.map(({ requestId: _requestId, ...entry }) => ({ ...entry })),
    completion: session.completion ? {
      ...structuredClone(session.completion),
      performance: {
        totalScore: session.totalScore,
        totalTimeMinutes: session.totalTimeMinutes,
        stressChange: session.stressChange,
        reputationChange: session.reputationChange,
      },
      achievedMilestones: Object.entries(session.state)
        .filter(([, achieved]) => achieved)
        .map(([key]) => MILESTONE_LABELS[key] ?? key),
    } : undefined,
  };
}

export function getSafeAssignment(scenario: ScenarioDefinition): SafeAssignment {
  return assignmentView(scenario);
}
