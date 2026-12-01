import beginnerPack1 from '../../Work_Scenarios/tech_life_dotnet_work_scenarios_beginner_001_010.json';
import beginnerPack2 from '../../Work_Scenarios/tech_life_dotnet_work_scenarios_beginner_011_040.json';
import intermediatePack from '../../Work_Scenarios/tech_life_dotnet_work_scenarios_intermediate_001_040.json';
import itSupportBeginnerPack from '../../Work_Scenarios/tech_life_it_support_work_scenarios_beginner_001_010.json';
import itSupportBeginnerExpansionPack from '../../Work_Scenarios/tech_life_it_support_work_scenarios_beginner_011_040.json';
import itSupportIntermediatePack from '../../Work_Scenarios/tech_life_it_support_work_scenarios_intermediate_001_040.json';
import type { SafeAssignment, ScenarioCareerTrack, ScenarioDefinition, ScenarioNode, ScenarioState } from './types';

const SUPPORTED_NODE_TYPES = new Set([
  'investigation', 'diagnosis', 'implementation', 'verification', 'communication', 'outcome',
]);
type PartialScenarioDefinition = Omit<ScenarioDefinition, 'careerTrack' | 'scenarioType' | 'completionAssessment'> & {
  scenarioType?: string;
  completionAssessment?: ScenarioDefinition['completionAssessment'];
};

function normalizeDefinition(source: PartialScenarioDefinition, careerTrack: ScenarioCareerTrack): ScenarioDefinition {
  return {
    ...source,
    careerTrack,
    scenarioType: source.scenarioType || 'general_maintenance',
    completionAssessment: source.completionAssessment ?? {
      serverOnly: true,
      appliesWhenOutcome: 'success',
      evaluationOrder: ['excellent', 'efficient', 'completed'],
      tiers: [
        { id: 'excellent', description: 'The assignment was solved with strong evidence and thorough verification.', minTotalScore: 36 },
        { id: 'efficient', description: 'The assignment was correctly solved and verified with limited rework.', minTotalScore: 27, maxTotalTimeMinutes: source.estimatedDurationMinutes + 4 },
        { id: 'completed', description: 'The assignment was fixed and adequately verified.' },
      ],
      nonSuccessTier: 'not_completed',
    },
  };
}

interface TrustedScenarioPack {
  career: string;
  scenarios: unknown[];
}

const scenarioPacks: TrustedScenarioPack[] = [
  beginnerPack1,
  beginnerPack2,
  intermediatePack,
  itSupportBeginnerPack,
  itSupportBeginnerExpansionPack,
  itSupportIntermediatePack,
];
const definitions = scenarioPacks.flatMap((pack) => {
  if (pack.career !== 'dotnet-developer' && pack.career !== 'it-support') {
    throw new Error(`Invalid trusted scenario pack career ${pack.career}.`);
  }
  return pack.scenarios.map((scenario) => normalizeDefinition(
    scenario as PartialScenarioDefinition,
    pack.career as ScenarioCareerTrack,
  ));
});

function fail(scenarioId: string, message: string): never {
  throw new Error(`Invalid trusted scenario ${scenarioId}: ${message}`);
}

function requireStateKeys(scenario: ScenarioDefinition, state: ScenarioState | undefined, location: string): void {
  for (const [key, value] of Object.entries(state ?? {})) {
    if (!(key in scenario.initialState)) fail(scenario.id, `${location} references undeclared state ${key}.`);
    if (typeof value !== 'boolean') fail(scenario.id, `${location}.${key} must be boolean.`);
  }
}

function reachableFrom(nodeId: string, nodes: ReadonlyMap<string, ScenarioNode>, visited = new Set<string>()): Set<string> {
  if (visited.has(nodeId)) return visited;
  visited.add(nodeId);
  for (const choice of nodes.get(nodeId)?.options ?? []) reachableFrom(choice.nextNodeId, nodes, visited);
  return visited;
}

function assertAcyclic(scenario: ScenarioDefinition, nodes: ReadonlyMap<string, ScenarioNode>): void {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (nodeId: string): void => {
    if (visiting.has(nodeId)) fail(scenario.id, `graph contains a cycle at ${nodeId}.`);
    if (visited.has(nodeId)) return;
    visiting.add(nodeId);
    for (const choice of nodes.get(nodeId)?.options ?? []) visit(choice.nextNodeId);
    visiting.delete(nodeId);
    visited.add(nodeId);
  };
  visit(scenario.startNodeId);
}

export function validateScenarioDefinition(scenario: ScenarioDefinition): void {
  if (!scenario.id || !scenario.title || !scenario.description) fail(scenario.id || '<missing>', 'metadata is incomplete.');
  if (scenario.careerTrack !== 'dotnet-developer' && scenario.careerTrack !== 'it-support') {
    fail(scenario.id, `career track ${scenario.careerTrack} is unsupported.`);
  }
  const stateKeys = Object.keys(scenario.initialState);
  if (stateKeys.length === 0 || Object.values(scenario.initialState).some((value) => typeof value !== 'boolean')) {
    fail(scenario.id, 'initialState must contain boolean fields.');
  }

  const nodes = new Map<string, ScenarioNode>();
  for (const node of scenario.nodes) {
    if (!node.id || nodes.has(node.id)) fail(scenario.id, `node id ${node.id || '<missing>'} is missing or duplicated.`);
    if (!SUPPORTED_NODE_TYPES.has(node.type)) fail(scenario.id, `node ${node.id} has unsupported type ${node.type}.`);
    if (!Array.isArray(node.evidence) || node.evidence.some((item) => typeof item !== 'string')) {
      fail(scenario.id, `node ${node.id} evidence must be a string array.`);
    }
    nodes.set(node.id, node);
  }
  if (!nodes.has(scenario.startNodeId)) fail(scenario.id, `start node ${scenario.startNodeId} does not exist.`);
  if (nodes.get(scenario.startNodeId)?.type === 'outcome') fail(scenario.id, 'start node cannot be an outcome.');

  for (const node of nodes.values()) {
    if (node.type === 'outcome') {
      if (node.options !== undefined) fail(scenario.id, `outcome node ${node.id} must not have choices.`);
      if (node.outcomeSelection?.strategy !== 'firstMatchingRequiredState') {
        fail(scenario.id, `outcome node ${node.id} has an unsupported selection strategy.`);
      }
      continue;
    }
    if (!node.options?.length) fail(scenario.id, `decision node ${node.id} has no choices.`);
    const choiceIds = new Set<string>();
    for (const choice of node.options ?? []) {
      if (!choice.id || choiceIds.has(choice.id)) fail(scenario.id, `choice ${node.id}.${choice.id || '<missing>'} is duplicated.`);
      choiceIds.add(choice.id);
      if (!nodes.has(choice.nextNodeId)) fail(scenario.id, `choice ${node.id}.${choice.id} targets missing node ${choice.nextNodeId}.`);
      for (const [metric, value] of Object.entries({
        score: choice.score,
        timeCostMinutes: choice.timeCostMinutes,
        stressChange: choice.stressChange,
        reputationChange: choice.reputationChange,
      })) {
        if (!Number.isFinite(value)) fail(scenario.id, `choice ${node.id}.${choice.id} has invalid ${metric}.`);
      }
      requireStateKeys(scenario, choice.stateChanges, `choice ${node.id}.${choice.id}.stateChanges`);
      requireStateKeys(scenario, choice.availableWhen, `choice ${node.id}.${choice.id}.availableWhen`);
    }
  }

  const reachable = reachableFrom(scenario.startNodeId, nodes);
  for (const nodeId of nodes.keys()) if (!reachable.has(nodeId)) fail(scenario.id, `node ${nodeId} is unreachable.`);
  assertAcyclic(scenario, nodes);

  const outcomeNodes = [...nodes.values()].filter((node) => node.type === 'outcome');
  if (outcomeNodes.length !== 1) fail(scenario.id, `expected one outcome node, found ${outcomeNodes.length}.`);
  for (const node of nodes.values()) {
    if (!reachableFrom(node.id, nodes).has(outcomeNodes[0]!.id)) fail(scenario.id, `node ${node.id} cannot reach the outcome node.`);
  }

  const outcomeIds = new Set<string>();
  let fallbackId: string | undefined;
  for (const outcome of scenario.outcomes) {
    if (!outcome.id || outcomeIds.has(outcome.id)) fail(scenario.id, `outcome ${outcome.id || '<missing>'} is duplicated.`);
    outcomeIds.add(outcome.id);
    requireStateKeys(scenario, outcome.requiredState, `outcome ${outcome.id}.requiredState`);
    if (Object.keys(outcome.requiredState).length === 0) {
      if (fallbackId) fail(scenario.id, 'multiple empty-state outcome fallbacks exist.');
      fallbackId = outcome.id;
    }
    if (Object.values(outcome.rewards).some((value) => !Number.isFinite(value))) {
      fail(scenario.id, `outcome ${outcome.id} contains an invalid reward.`);
    }
  }
  if (!fallbackId) fail(scenario.id, 'an empty-state outcome fallback is required.');
  const priority = outcomeNodes[0]!.outcomeSelection?.priority ?? [];
  if (priority.length !== outcomeIds.size || new Set(priority).size !== priority.length || priority.some((id) => !outcomeIds.has(id))) {
    fail(scenario.id, 'outcome priority must reference every outcome exactly once.');
  }
  if (priority.at(-1) !== fallbackId) fail(scenario.id, 'empty-state outcome fallback must be last.');

  const tierIds = new Set<string>();
  for (const tier of scenario.completionAssessment.tiers) {
    if (!tier.id || tierIds.has(tier.id)) fail(scenario.id, `completion tier ${tier.id || '<missing>'} is duplicated.`);
    tierIds.add(tier.id);
    requireStateKeys(scenario, tier.requiredState, `completion tier ${tier.id}.requiredState`);
    if (tier.minTotalScore !== undefined && !Number.isFinite(tier.minTotalScore)) fail(scenario.id, `tier ${tier.id} score is invalid.`);
    if (tier.maxTotalTimeMinutes !== undefined && !Number.isFinite(tier.maxTotalTimeMinutes)) fail(scenario.id, `tier ${tier.id} time is invalid.`);
  }
  if (!outcomeIds.has(scenario.completionAssessment.appliesWhenOutcome)) {
    fail(scenario.id, 'completion assessment references an unknown outcome.');
  }
  if (scenario.completionAssessment.evaluationOrder.some((id) => !tierIds.has(id))) {
    fail(scenario.id, 'completion evaluation order references an unknown tier.');
  }
}

function safeMetadata(scenario: ScenarioDefinition): SafeAssignment {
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

export interface ScenarioRegistry {
  getScenario(id: string): ScenarioDefinition | undefined;
  listScenarios(): SafeAssignment[];
}

const definitionMap = new Map<string, ScenarioDefinition>();
for (const definition of definitions) {
  if (definitionMap.has(definition.id)) fail(definition.id, 'scenario id is duplicated in the content pack.');
  validateScenarioDefinition(definition);
  definitionMap.set(definition.id, definition);
}

export const scenarioRegistry: ScenarioRegistry = {
  getScenario: (id) => definitionMap.get(id),
  listScenarios: () => [...definitionMap.values()].map(safeMetadata),
};

export function getScenario(scenarioId: string): ScenarioDefinition | undefined {
  return scenarioRegistry.getScenario(scenarioId);
}

export function listScenarioMetadata(): SafeAssignment[] {
  return scenarioRegistry.listScenarios();
}

export function listScenarioDefinitions(): readonly ScenarioDefinition[] {
  return [...definitionMap.values()];
}

/** Stable Phase 3 regression fixture; registry execution is not limited to it. */
export function trustedScenarioId(): string {
  return 'NET-WORK-B-001';
}
