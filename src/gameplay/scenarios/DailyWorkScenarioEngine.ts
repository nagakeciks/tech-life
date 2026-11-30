import type {
  WorkScenario,
  WorkScenarioChoice,
  WorkScenarioClientView,
  WorkScenarioCompletionTier,
  WorkScenarioNode,
  WorkScenarioOutcome,
  WorkScenarioState,
} from '../content/WorkScenarioTypes';

export interface WorkScenarioDecisionResult {
  selectedChoiceId: string;
  feedback: string;
  view: WorkScenarioClientView;
  completion?: {
    outcome: Pick<WorkScenarioOutcome, 'id' | 'type' | 'description' | 'rewards'>;
    tier: Pick<WorkScenarioCompletionTier, 'id' | 'description'>;
    rootCause: string;
    technicalExplanation: string;
    metrics: {
      totalScore: number;
      totalTimeMinutes: number;
      stressChange: number;
      reputationChange: number;
    };
  };
}

function matchesState(required: WorkScenarioState, actual: WorkScenarioState): boolean {
  return Object.entries(required).every(([key, value]) => actual[key] === value);
}

export class DailyWorkScenarioSession {
  private readonly nodesById: Map<string, WorkScenarioNode>;
  private readonly outcomesById: Map<string, WorkScenarioOutcome>;
  private readonly tiersById: Map<string, WorkScenarioCompletionTier>;
  private readonly visitedNodes = new Set<string>();
  private readonly state: WorkScenarioState;
  private activeNodeId: string;
  private resolvedOutcome?: WorkScenarioOutcome;
  private resolvedTier?: WorkScenarioCompletionTier | { id: string };
  private totalScore = 0;
  private totalTimeMinutes = 0;
  private stressChange = 0;
  private reputationChange = 0;
  private decisionsMade = 0;

  constructor(private readonly scenario: WorkScenario) {
    this.nodesById = new Map(scenario.nodes.map((node) => [node.id, node]));
    this.outcomesById = new Map(scenario.outcomes.map((outcome) => [outcome.id, outcome]));
    this.tiersById = new Map(scenario.completionAssessment.tiers.map((tier) => [tier.id, tier]));
    this.state = { ...scenario.initialState };
    this.activeNodeId = scenario.startNodeId;
    if (!this.nodesById.has(this.activeNodeId)) throw new Error(`Unknown start node ${this.activeNodeId}.`);
  }

  clientView(): WorkScenarioClientView {
    const activeNode = this.resolvedOutcome ? undefined : this.nodesById.get(this.activeNodeId);
    return {
      scenarioId: this.scenario.id,
      title: this.scenario.title,
      difficulty: this.scenario.difficulty,
      category: this.scenario.category,
      description: this.scenario.description,
      assignedBy: { ...this.scenario.assignedBy },
      environment: { ...this.scenario.environment },
      activeNode: activeNode && activeNode.type !== 'outcome' ? {
        id: activeNode.id,
        type: activeNode.type,
        prompt: activeNode.prompt,
        evidence: [...activeNode.evidence],
        options: (activeNode.options ?? []).map(({ id, text }) => ({ id, text })),
      } : undefined,
      visibleProgress: {
        decisionsMade: this.decisionsMade,
      },
      completed: this.resolvedOutcome !== undefined,
    };
  }

  choose(choiceId: string): WorkScenarioDecisionResult {
    if (this.resolvedOutcome) throw new Error('The scenario is already complete.');
    const node = this.requireNode(this.activeNodeId);
    if (node.type === 'outcome') throw new Error('The scenario is awaiting server-side outcome resolution.');
    if (this.visitedNodes.has(node.id)) throw new Error(`Node ${node.id} has already awarded its result.`);
    const choice = node.options?.find((option) => option.id === choiceId);
    if (!choice) throw new Error(`Unknown choice ${choiceId} for node ${node.id}.`);

    this.applyChoice(choice);
    this.visitedNodes.add(node.id);
    this.activeNodeId = choice.nextNodeId;
    const nextNode = this.requireNode(this.activeNodeId);
    if (nextNode.type === 'outcome') this.resolve(nextNode);
    const outcome = this.resolvedOutcome as WorkScenarioOutcome | undefined;

    return {
      selectedChoiceId: choice.id,
      feedback: choice.feedback,
      view: this.clientView(),
      completion: outcome && this.resolvedTier ? {
        outcome: { id: outcome.id, type: outcome.type, description: outcome.description, rewards: { ...outcome.rewards } },
        tier: {
          id: this.resolvedTier.id,
          description: 'description' in this.resolvedTier ? this.resolvedTier.description : this.resolvedTier.id,
        },
        rootCause: this.scenario.rootCause,
        technicalExplanation: this.scenario.technicalExplanation,
        metrics: {
          totalScore: this.totalScore,
          totalTimeMinutes: this.totalTimeMinutes,
          stressChange: this.stressChange,
          reputationChange: this.reputationChange,
        },
      } : undefined,
    };
  }

  private applyChoice(choice: WorkScenarioChoice): void {
    for (const [key, value] of Object.entries(choice.stateChanges)) this.state[key] = value;
    this.totalScore += choice.score;
    this.totalTimeMinutes += choice.timeCostMinutes;
    this.stressChange += choice.stressChange;
    this.reputationChange += choice.reputationChange;
    this.decisionsMade += 1;
  }

  private resolve(node: WorkScenarioNode): void {
    const selection = node.outcomeSelection;
    if (!selection || selection.strategy !== 'firstMatchingRequiredState') throw new Error(`Outcome node ${node.id} has no supported resolution strategy.`);
    const outcome = selection.priority
      .map((outcomeId) => this.outcomesById.get(outcomeId))
      .find((candidate) => candidate !== undefined && matchesState(candidate.requiredState, this.state));
    if (!outcome) throw new Error(`No outcome matches state for scenario ${this.scenario.id}.`);
    this.visitedNodes.add(node.id);
    this.resolvedOutcome = outcome;
    this.resolvedTier = this.evaluateCompletion(outcome);
  }

  private evaluateCompletion(outcome: WorkScenarioOutcome): WorkScenarioCompletionTier | { id: string } {
    const assessment = this.scenario.completionAssessment;
    if (outcome.id !== assessment.appliesWhenOutcome) return { id: assessment.nonSuccessTier };
    for (const tierId of assessment.evaluationOrder) {
      const tier = this.tiersById.get(tierId);
      if (!tier) throw new Error(`Unknown completion tier ${tierId}.`);
      if (tier.requiredState && !matchesState(tier.requiredState, this.state)) continue;
      if (tier.minTotalScore !== undefined && this.totalScore < tier.minTotalScore) continue;
      if (tier.maxTotalTimeMinutes !== undefined && this.totalTimeMinutes > tier.maxTotalTimeMinutes) continue;
      return tier;
    }
    return { id: assessment.nonSuccessTier };
  }

  private requireNode(nodeId: string): WorkScenarioNode {
    const node = this.nodesById.get(nodeId);
    if (!node) throw new Error(`Unknown scenario node ${nodeId}.`);
    return node;
  }
}

export class DailyWorkScenarioEngine {
  createSession(scenario: WorkScenario): DailyWorkScenarioSession {
    return new DailyWorkScenarioSession(scenario);
  }
}

