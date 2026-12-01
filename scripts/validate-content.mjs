import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warnings = [];
const compositeQuestionKeys = new Set();
const compositeScenarioIds = new Set();
const scenarioSkillCategories = new Map([
  ['dotnet-developer', new Set([
    'C# and .NET', 'Async and Concurrency', 'Performance and Memory', 'Testing',
    'ASP.NET Core', 'API Integration', 'Background Services', 'Caching and Performance',
    'Resilience', 'Security', 'Security and Authentication',
    'Database and EF Core', 'Entity Framework Core', 'SQL Server and Data Access',
    'Software Development Operations', 'Deployment and Configuration', 'Observability',
  ])],
  ['it-support', new Set([
    'Hardware & Peripherals', 'Operating Systems & Troubleshooting', 'Networking & Connectivity',
    'Identity & Access Management', 'Microsoft 365 & Collaboration', 'Security & Incident Response',
    'IT Service Management & Troubleshooting', 'Servers, Virtualization & Storage',
    'Cloud & Endpoint Management', 'Scripting, Monitoring & Automation',
  ])],
]);
const itSupportEnvironmentKeys = new Set([
  'operatingSystem', 'deviceType', 'networkEnvironment', 'managementPlatform', 'affectedService',
  'identityPlatform', 'collaborationService', 'serviceDesk', 'serverPlatform', 'storagePlatform',
  'automationPlatform', 'monitoringPlatform', 'securityPlatform',
]);

function fail(location, message) {
  errors.push(`${location}: ${message}`);
}

function warn(location, message) {
  warnings.push(`${location}: ${message}`);
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireCondition(condition, location, message) {
  if (!condition) fail(location, message);
}

function requireString(value, location) {
  requireCondition(typeof value === 'string' && value.trim().length > 0, location, 'expected a non-empty string');
}

function requireNumber(value, location) {
  requireCondition(typeof value === 'number' && Number.isFinite(value), location, 'expected a finite number');
}

function readJson(relativePath) {
  const absolutePath = path.join(projectRoot, relativePath);
  try {
    return JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
  } catch (error) {
    fail(relativePath, `invalid JSON (${error instanceof Error ? error.message : String(error)})`);
    return undefined;
  }
}

function jsonFiles(relativeDirectory) {
  const absoluteDirectory = path.join(projectRoot, relativeDirectory);
  if (!fs.existsSync(absoluteDirectory)) {
    fail(relativeDirectory, 'directory is missing');
    return [];
  }
  return fs.readdirSync(absoluteDirectory)
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .sort()
    .map((name) => path.join(relativeDirectory, name));
}

function countBy(values, select) {
  const counts = new Map();
  for (const value of values) {
    const key = select(value);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Object.fromEntries([...counts].sort(([left], [right]) => String(left).localeCompare(String(right))));
}

function hasCycle(nodesById, startNodeId) {
  const visiting = new Set();
  const visited = new Set();
  let cycle = false;

  function visit(nodeId) {
    if (visiting.has(nodeId)) {
      cycle = true;
      return;
    }
    if (visited.has(nodeId)) return;
    visiting.add(nodeId);
    const node = nodesById.get(nodeId);
    for (const option of node?.options ?? []) visit(option.nextNodeId);
    visiting.delete(nodeId);
    visited.add(nodeId);
  }

  visit(startNodeId);
  return cycle;
}

function reachableNodeIds(nodesById, startNodeId) {
  const reachable = new Set();
  const pending = [startNodeId];
  while (pending.length > 0) {
    const nodeId = pending.pop();
    if (typeof nodeId !== 'string' || reachable.has(nodeId)) continue;
    reachable.add(nodeId);
    const node = nodesById.get(nodeId);
    for (const option of node?.options ?? []) pending.push(option.nextNodeId);
  }
  return reachable;
}

function validateQuestionBank(relativePath, bankSummaries) {
  const data = readJson(relativePath);
  if (!isObject(data)) return;
  const location = relativePath;
  requireString(data.title, `${location}.title`);
  requireString(data.language, `${location}.language`);
  requireString(data.version, `${location}.version`);
  requireCondition(Number.isInteger(data.totalQuestions), `${location}.totalQuestions`, 'expected an integer');
  requireCondition(isObject(data.difficultyCounts), `${location}.difficultyCounts`, 'expected an object');
  requireCondition(Array.isArray(data.questions), `${location}.questions`, 'expected an array');
  if (!Array.isArray(data.questions)) return;

  const ids = new Set();
  const bankId = path.basename(relativePath, path.extname(relativePath));
  const categories = countBy(data.questions, (question) => question.category);
  const difficulties = countBy(data.questions, (question) => question.difficulty);

  requireCondition(data.totalQuestions === data.questions.length, location, `totalQuestions=${data.totalQuestions} but found ${data.questions.length}`);
  for (const [difficulty, expectedCount] of Object.entries(data.difficultyCounts ?? {})) {
    requireCondition(difficulties[difficulty] === expectedCount, `${location}.difficultyCounts.${difficulty}`, `declares ${expectedCount} but found ${difficulties[difficulty] ?? 0}`);
  }

  data.questions.forEach((question, index) => {
    const questionLocation = `${location}.questions[${index}]`;
    requireCondition(isObject(question), questionLocation, 'expected an object');
    if (!isObject(question)) return;
    requireCondition(Number.isInteger(question.id), `${questionLocation}.id`, 'expected an integer');
    requireCondition(!ids.has(question.id), `${questionLocation}.id`, `duplicate id ${question.id}`);
    ids.add(question.id);
    requireString(question.category, `${questionLocation}.category`);
    requireCondition(['beginner', 'intermediate', 'advanced'].includes(question.difficulty), `${questionLocation}.difficulty`, `unsupported value ${String(question.difficulty)}`);
    requireString(question.question, `${questionLocation}.question`);
    requireString(question.correctAnswer, `${questionLocation}.correctAnswer`);
    requireString(question.explanation, `${questionLocation}.explanation`);
    const compositeKey = `${bankId}@${data.version}:${encodeURIComponent(question.category)}:${question.id}`;
    requireCondition(!compositeQuestionKeys.has(compositeKey), `${questionLocation}.id`, `duplicate composite identity ${compositeKey}`);
    compositeQuestionKeys.add(compositeKey);
    requireCondition(Array.isArray(question.choices), `${questionLocation}.choices`, 'expected an array');
    if (!Array.isArray(question.choices)) return;
    requireCondition(question.choices.length === 4, `${questionLocation}.choices`, `expected 4 choices, found ${question.choices.length}`);
    const choiceIds = new Set();
    question.choices.forEach((choice, choiceIndex) => {
      const choiceLocation = `${questionLocation}.choices[${choiceIndex}]`;
      requireCondition(isObject(choice), choiceLocation, 'expected an object');
      if (!isObject(choice)) return;
      requireString(choice.id, `${choiceLocation}.id`);
      requireString(choice.text, `${choiceLocation}.text`);
      requireCondition(!choiceIds.has(choice.id), `${choiceLocation}.id`, `duplicate choice id ${String(choice.id)}`);
      choiceIds.add(choice.id);
    });
    requireCondition(choiceIds.has(question.correctAnswer), `${questionLocation}.correctAnswer`, `does not reference a choice (${String(question.correctAnswer)})`);
  });

  bankSummaries.push({ file: relativePath, title: data.title, version: data.version, questions: data.questions.length, categories, difficulties });
}

function validateScenarioFile(relativePath, scenarioSummaries) {
  const data = readJson(relativePath);
  if (!isObject(data)) return;
  requireString(data.schemaVersion, `${relativePath}.schemaVersion`);
  requireCondition(data.contentType === 'work_scenarios', `${relativePath}.contentType`, 'expected work_scenarios');
  requireString(data.career, `${relativePath}.career`);
  requireCondition(scenarioSkillCategories.has(data.career), `${relativePath}.career`, `unsupported career track ${String(data.career)}`);
  requireCondition(isObject(data.batch), `${relativePath}.batch`, 'expected an object');
  requireCondition(isObject(data.scenarioEngine), `${relativePath}.scenarioEngine`, 'expected an object');
  requireCondition(Array.isArray(data.scenarios), `${relativePath}.scenarios`, 'expected an array');
  if (!Array.isArray(data.scenarios)) return;

  const scenarioIds = new Set();
  for (const [scenarioIndex, sourceScenario] of data.scenarios.entries()) {
    const location = `${relativePath}.scenarios[${scenarioIndex}]`;
    requireCondition(isObject(sourceScenario), location, 'expected an object');
    if (!isObject(sourceScenario)) continue;
    if (!sourceScenario.scenarioType) warn(`${location}.scenarioType`, 'missing; runtime compatibility value general_maintenance is used');
    if (!isObject(sourceScenario.completionAssessment)) warn(`${location}.completionAssessment`, 'missing; runtime compatibility tiers are used');
    const scenario = {
      ...sourceScenario,
      scenarioType: sourceScenario.scenarioType || 'general_maintenance',
      completionAssessment: isObject(sourceScenario.completionAssessment) ? sourceScenario.completionAssessment : {
        serverOnly: true,
        appliesWhenOutcome: 'success',
        evaluationOrder: ['excellent', 'efficient', 'completed'],
        tiers: [
          { id: 'excellent', description: 'Strong evidence and thorough verification.', minTotalScore: 36 },
          { id: 'efficient', description: 'Correctly solved with limited rework.', minTotalScore: 27, maxTotalTimeMinutes: sourceScenario.estimatedDurationMinutes + 4 },
          { id: 'completed', description: 'Fixed and adequately verified.' },
        ],
        nonSuccessTier: 'not_completed',
      },
    };
    requireString(scenario.id, `${location}.id`);
    requireCondition(!scenarioIds.has(scenario.id), `${location}.id`, `duplicate scenario id ${String(scenario.id)}`);
    requireCondition(!compositeScenarioIds.has(scenario.id), `${location}.id`, `duplicate scenario id across packs ${String(scenario.id)}`);
    scenarioIds.add(scenario.id);
    compositeScenarioIds.add(scenario.id);
    requireString(scenario.title, `${location}.title`);
    requireString(scenario.category, `${location}.category`);
    requireCondition(scenarioSkillCategories.get(data.career)?.has(scenario.category), `${location}.category`,
      `no ${String(data.career)} technical skill mapping for ${String(scenario.category)}`);
    requireString(scenario.scenarioType, `${location}.scenarioType`);
    requireCondition(['beginner', 'intermediate', 'advanced'].includes(scenario.difficulty), `${location}.difficulty`, `unsupported value ${String(scenario.difficulty)}`);
    requireCondition(Array.isArray(scenario.skills) && scenario.skills.every((skill) => typeof skill === 'string' && skill.length > 0), `${location}.skills`, 'expected non-empty string entries');
    requireNumber(scenario.estimatedDurationMinutes, `${location}.estimatedDurationMinutes`);
    requireString(scenario.description, `${location}.description`);
    requireCondition(isObject(scenario.assignedBy), `${location}.assignedBy`, 'expected an object');
    requireString(scenario.assignedBy?.npcRole, `${location}.assignedBy.npcRole`);
    requireString(scenario.assignedBy?.message, `${location}.assignedBy.message`);
    requireCondition(isObject(scenario.environment), `${location}.environment`, 'expected an object');
    if (data.career === 'dotnet-developer') {
      for (const key of ['framework', 'applicationType', 'database']) requireString(scenario.environment?.[key], `${location}.environment.${key}`);
    } else if (data.career === 'it-support') {
      const environmentEntries = Object.entries(scenario.environment ?? {});
      requireCondition(environmentEntries.length >= 3, `${location}.environment`, 'IT Support scenarios require at least three relevant environment fields');
      requireString(scenario.environment?.affectedService, `${location}.environment.affectedService`);
      for (const [key, value] of environmentEntries) {
        requireCondition(itSupportEnvironmentKeys.has(key), `${location}.environment.${key}`, 'unsupported IT Support environment field');
        requireString(value, `${location}.environment.${key}`);
      }
    }
    requireCondition(isObject(scenario.initialState), `${location}.initialState`, 'expected an object');
    const stateKeys = new Set(Object.keys(scenario.initialState ?? {}));
    for (const [key, value] of Object.entries(scenario.initialState ?? {})) requireCondition(typeof value === 'boolean', `${location}.initialState.${key}`, 'expected a boolean');
    requireString(scenario.startNodeId, `${location}.startNodeId`);
    requireCondition(Array.isArray(scenario.nodes), `${location}.nodes`, 'expected an array');
    requireCondition(Array.isArray(scenario.outcomes), `${location}.outcomes`, 'expected an array');
    requireString(scenario.rootCause, `${location}.rootCause`);
    requireString(scenario.technicalExplanation, `${location}.technicalExplanation`);
    if (!Array.isArray(scenario.nodes) || !Array.isArray(scenario.outcomes)) continue;

    const nodesById = new Map();
    for (const [nodeIndex, node] of scenario.nodes.entries()) {
      const nodeLocation = `${location}.nodes[${nodeIndex}]`;
      requireCondition(isObject(node), nodeLocation, 'expected an object');
      if (!isObject(node)) continue;
      requireString(node.id, `${nodeLocation}.id`);
      requireCondition(!nodesById.has(node.id), `${nodeLocation}.id`, `duplicate node id ${String(node.id)}`);
      nodesById.set(node.id, node);
      requireCondition(['investigation', 'diagnosis', 'implementation', 'verification', 'communication', 'outcome'].includes(node.type), `${nodeLocation}.type`, `unsupported value ${String(node.type)}`);
      requireString(node.prompt, `${nodeLocation}.prompt`);
      requireCondition(Array.isArray(node.evidence) && node.evidence.every((item) => typeof item === 'string'), `${nodeLocation}.evidence`, 'expected a string array');
      if (node.type === 'outcome') {
        requireCondition(node.options === undefined, `${nodeLocation}.options`, 'outcome nodes must not expose options');
        requireCondition(isObject(node.outcomeSelection), `${nodeLocation}.outcomeSelection`, 'expected an outcome selection');
      } else {
        requireCondition(Array.isArray(node.options) && node.options.length > 0, `${nodeLocation}.options`, 'expected at least one choice');
      }
      const optionIds = new Set();
      for (const [optionIndex, option] of (node.options ?? []).entries()) {
        const optionLocation = `${nodeLocation}.options[${optionIndex}]`;
        requireCondition(isObject(option), optionLocation, 'expected an object');
        if (!isObject(option)) continue;
        requireString(option.id, `${optionLocation}.id`);
        requireCondition(!optionIds.has(option.id), `${optionLocation}.id`, `duplicate option id ${String(option.id)}`);
        optionIds.add(option.id);
        requireString(option.text, `${optionLocation}.text`);
        requireString(option.feedback, `${optionLocation}.feedback`);
        for (const key of ['score', 'timeCostMinutes', 'stressChange', 'reputationChange']) requireNumber(option[key], `${optionLocation}.${key}`);
        requireCondition(isObject(option.stateChanges), `${optionLocation}.stateChanges`, 'expected an object');
        for (const [key, value] of Object.entries(option.stateChanges ?? {})) {
          requireCondition(stateKeys.has(key), `${optionLocation}.stateChanges.${key}`, 'state key is not declared by initialState');
          requireCondition(typeof value === 'boolean', `${optionLocation}.stateChanges.${key}`, 'expected a boolean');
        }
        if (option.availableWhen !== undefined) {
          requireCondition(isObject(option.availableWhen), `${optionLocation}.availableWhen`, 'expected an object');
          for (const [key, value] of Object.entries(option.availableWhen ?? {})) {
            requireCondition(stateKeys.has(key), `${optionLocation}.availableWhen.${key}`, 'state key is not declared by initialState');
            requireCondition(typeof value === 'boolean', `${optionLocation}.availableWhen.${key}`, 'expected a boolean');
          }
        }
        requireString(option.nextNodeId, `${optionLocation}.nextNodeId`);
      }
    }

    requireCondition(nodesById.has(scenario.startNodeId), `${location}.startNodeId`, `unknown node ${String(scenario.startNodeId)}`);
    for (const [nodeId, node] of nodesById) {
      for (const option of node.options ?? []) requireCondition(nodesById.has(option.nextNodeId), `${location}.nodes.${nodeId}.options.${option.id}.nextNodeId`, `unknown node ${String(option.nextNodeId)}`);
    }
    const reachable = reachableNodeIds(nodesById, scenario.startNodeId);
    for (const nodeId of nodesById.keys()) requireCondition(reachable.has(nodeId), `${location}.nodes.${nodeId}`, 'node is unreachable from startNodeId');
    requireCondition(!hasCycle(nodesById, scenario.startNodeId), `${location}.nodes`, 'graph contains a cycle; repeat rewards would be possible');

    const outcomeIds = new Set();
    let emptyFallbacks = 0;
    for (const [outcomeIndex, outcome] of scenario.outcomes.entries()) {
      const outcomeLocation = `${location}.outcomes[${outcomeIndex}]`;
      requireCondition(isObject(outcome), outcomeLocation, 'expected an object');
      if (!isObject(outcome)) continue;
      requireString(outcome.id, `${outcomeLocation}.id`);
      requireCondition(!outcomeIds.has(outcome.id), `${outcomeLocation}.id`, `duplicate outcome id ${String(outcome.id)}`);
      outcomeIds.add(outcome.id);
      requireCondition(['escalated', 'success', 'partial_success', 'failure'].includes(outcome.type), `${outcomeLocation}.type`, `unsupported value ${String(outcome.type)}`);
      requireString(outcome.description, `${outcomeLocation}.description`);
      requireCondition(isObject(outcome.requiredState), `${outcomeLocation}.requiredState`, 'expected an object');
      if (Object.keys(outcome.requiredState ?? {}).length === 0) emptyFallbacks += 1;
      for (const [key, value] of Object.entries(outcome.requiredState ?? {})) {
        requireCondition(stateKeys.has(key), `${outcomeLocation}.requiredState.${key}`, 'state key is not declared by initialState');
        requireCondition(typeof value === 'boolean', `${outcomeLocation}.requiredState.${key}`, 'expected a boolean');
      }
      requireCondition(isObject(outcome.rewards), `${outcomeLocation}.rewards`, 'expected an object');
      for (const [key, value] of Object.entries(outcome.rewards ?? {})) requireNumber(value, `${outcomeLocation}.rewards.${key}`);
    }
    requireCondition(emptyFallbacks === 1, `${location}.outcomes`, `expected exactly one empty requiredState fallback, found ${emptyFallbacks}`);

    const outcomeNodes = scenario.nodes.filter((node) => node.type === 'outcome');
    requireCondition(outcomeNodes.length === 1, `${location}.nodes`, `expected exactly one outcome node, found ${outcomeNodes.length}`);
    for (const outcomeNode of outcomeNodes) {
      const selection = outcomeNode.outcomeSelection;
      requireCondition(selection?.strategy === 'firstMatchingRequiredState', `${location}.nodes.${outcomeNode.id}.outcomeSelection.strategy`, 'unsupported strategy');
      requireCondition(Array.isArray(selection?.priority), `${location}.nodes.${outcomeNode.id}.outcomeSelection.priority`, 'expected an array');
      for (const outcomeId of selection?.priority ?? []) requireCondition(outcomeIds.has(outcomeId), `${location}.nodes.${outcomeNode.id}.outcomeSelection.priority`, `unknown outcome ${String(outcomeId)}`);
      const lastPriority = selection?.priority?.at(-1);
      const fallback = scenario.outcomes.find((outcome) => Object.keys(outcome.requiredState).length === 0);
      requireCondition(lastPriority === fallback?.id, `${location}.nodes.${outcomeNode.id}.outcomeSelection.priority`, 'empty requiredState fallback must be last');
    }

    const assessment = scenario.completionAssessment;
    requireCondition(isObject(assessment), `${location}.completionAssessment`, 'expected an object');
    requireCondition(assessment?.serverOnly === true, `${location}.completionAssessment.serverOnly`, 'must be true');
    requireCondition(outcomeIds.has(assessment?.appliesWhenOutcome), `${location}.completionAssessment.appliesWhenOutcome`, 'unknown outcome');
    requireCondition(Array.isArray(assessment?.tiers), `${location}.completionAssessment.tiers`, 'expected an array');
    const tierIds = new Set((assessment?.tiers ?? []).map((tier) => tier.id));
    requireCondition(Array.isArray(assessment?.evaluationOrder), `${location}.completionAssessment.evaluationOrder`, 'expected an array');
    for (const tierId of assessment?.evaluationOrder ?? []) requireCondition(tierIds.has(tierId), `${location}.completionAssessment.evaluationOrder`, `unknown tier ${String(tierId)}`);
    for (const [tierIndex, tier] of (assessment?.tiers ?? []).entries()) {
      const tierLocation = `${location}.completionAssessment.tiers[${tierIndex}]`;
      requireString(tier.id, `${tierLocation}.id`);
      requireString(tier.description, `${tierLocation}.description`);
      if (tier.requiredState !== undefined) {
        requireCondition(isObject(tier.requiredState), `${tierLocation}.requiredState`, 'expected an object');
        for (const [key, value] of Object.entries(tier.requiredState ?? {})) {
          requireCondition(stateKeys.has(key), `${tierLocation}.requiredState.${key}`, 'state key is not declared by initialState');
          requireCondition(typeof value === 'boolean', `${tierLocation}.requiredState.${key}`, 'expected a boolean');
        }
      }
      if (tier.minTotalScore !== undefined) requireNumber(tier.minTotalScore, `${tierLocation}.minTotalScore`);
      if (tier.maxTotalTimeMinutes !== undefined) requireNumber(tier.maxTotalTimeMinutes, `${tierLocation}.maxTotalTimeMinutes`);
    }
  }

  if (isObject(data.batch) && Number.isInteger(data.batch.start) && Number.isInteger(data.batch.end)) {
    const declaredCount = data.batch.end - data.batch.start + 1;
    requireCondition(declaredCount === data.scenarios.length, `${relativePath}.batch`, `declares ${declaredCount} scenarios but found ${data.scenarios.length}`);
    requireCondition(['beginner', 'intermediate', 'advanced'].includes(data.batch.difficulty), `${relativePath}.batch.difficulty`, 'unsupported batch difficulty');
    requireCondition(data.scenarios.every((scenario) => scenario.difficulty === data.batch.difficulty), `${relativePath}.batch.difficulty`, 'does not match every scenario difficulty');
  }
  scenarioSummaries.push({
    file: relativePath,
    schemaVersion: data.schemaVersion,
    career: data.career,
    scenarios: data.scenarios.length,
    categories: countBy(data.scenarios, (scenario) => scenario.category),
    difficulties: countBy(data.scenarios, (scenario) => scenario.difficulty),
    scenarioTypes: countBy(data.scenarios, (scenario) => scenario.scenarioType || 'general_maintenance'),
    nodes: data.scenarios.reduce((total, scenario) => total + scenario.nodes.length, 0),
    choices: data.scenarios.reduce((total, scenario) => total + scenario.nodes.reduce((nodeTotal, node) => nodeTotal + (node.options?.length ?? 0), 0), 0),
  });
}

function validateOfficeAssets() {
  const manifestPath = 'public/assets/office/manifests/office_assets.json';
  const mapPath = 'public/assets/office/maps/office_floor_01.json';
  const manifest = readJson(manifestPath);
  const map = readJson(mapPath);
  if (!isObject(manifest) || !isObject(map)) return undefined;
  requireCondition(Array.isArray(manifest.assets), `${manifestPath}.assets`, 'expected an array');
  requireCondition(Array.isArray(manifest.floors), `${manifestPath}.floors`, 'expected an array');
  requireCondition(Array.isArray(manifest.workstationLayouts), `${manifestPath}.workstationLayouts`, 'expected an array');
  requireCondition(Array.isArray(map.objects), `${mapPath}.objects`, 'expected an array');
  requireCondition(Array.isArray(map.layers?.floor), `${mapPath}.layers.floor`, 'expected an array');
  if (!Array.isArray(manifest.assets) || !Array.isArray(map.objects)) return undefined;
  const assetIds = new Set(manifest.assets.map((asset) => asset.assetId));
  const objectIds = new Set();
  for (const [index, object] of map.objects.entries()) {
    requireCondition(!objectIds.has(object.id), `${mapPath}.objects[${index}].id`, `duplicate object id ${String(object.id)}`);
    objectIds.add(object.id);
    requireCondition(assetIds.has(object.assetId), `${mapPath}.objects[${index}].assetId`, `unknown office asset ${String(object.assetId)}`);
  }
  requireCondition(map.layers?.floor?.length === map.width * map.height, `${mapPath}.layers.floor`, `expected ${map.width * map.height} tiles, found ${map.layers?.floor?.length ?? 0}`);
  for (const [key, url] of Object.entries(manifest.textures ?? {})) {
    requireCondition(typeof url === 'string' && url.startsWith('/'), `${manifestPath}.textures.${key}`, 'expected a root-relative URL');
    if (typeof url === 'string') requireCondition(fs.existsSync(path.join(projectRoot, 'public', url.replace(/^\//, ''))), `${manifestPath}.textures.${key}`, `missing file ${url}`);
  }

  const characterIds = ['female_01', 'female_02', 'female_03', 'female_04', 'female_05', 'male_01', 'male_02', 'male_03', 'male_04', 'male_05'];
  for (const characterId of characterIds) {
    for (const fileName of ['manifest.json', 'spritesheet.png']) {
      const relativePath = path.join('public', 'assets', 'characters', characterId, fileName);
      requireCondition(fs.existsSync(path.join(projectRoot, relativePath)), relativePath, 'required character asset is missing');
    }
    readJson(path.join('public', 'assets', 'characters', characterId, 'manifest.json'));
  }
  return { assets: manifest.assets.length, floorTiles: manifest.floors.length, workstationLayouts: manifest.workstationLayouts.length, mapObjects: map.objects.length, characters: characterIds.length };
}

const questionFiles = jsonFiles('Technical_Questions');
const scenarioFiles = jsonFiles('Work_Scenarios');
if (questionFiles.length === 0) warn('Technical_Questions', 'no JSON files found');
if (scenarioFiles.length === 0) warn('Work_Scenarios', 'no JSON files found');

const bankSummaries = [];
const scenarioSummaries = [];
for (const relativePath of questionFiles) validateQuestionBank(relativePath, bankSummaries);
for (const relativePath of scenarioFiles) validateScenarioFile(relativePath, scenarioSummaries);
const officeSummary = validateOfficeAssets();

for (const message of warnings) console.warn(`WARN ${message}`);
if (errors.length > 0) {
  for (const message of errors) console.error(`ERROR ${message}`);
  console.error(`\nValidation failed with ${errors.length} error(s) and ${warnings.length} warning(s).`);
  process.exitCode = 1;
} else {
  console.log('Content and copied office assets are structurally valid.');
  for (const summary of bankSummaries) console.log(`Questions: ${summary.title} v${summary.version} — ${summary.questions} (${JSON.stringify(summary.difficulties)})`);
  for (const summary of scenarioSummaries) console.log(`Scenarios: ${summary.career} schema ${summary.schemaVersion} — ${summary.scenarios}, ${summary.nodes} nodes, ${summary.choices} choices`);
  if (officeSummary) console.log(`Office: ${officeSummary.characters} characters, ${officeSummary.assets} assets, ${officeSummary.workstationLayouts} workstation layouts, ${officeSummary.mapObjects} placed objects`);
}
