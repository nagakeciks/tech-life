import { NPC_ROLES, type DialogueDefinition } from './DialogueTypes';

export interface DialogueCatalogValidation {
  valid: boolean;
  errors: string[];
}

export function validateDialogueCatalog(catalog: readonly DialogueDefinition[]): DialogueCatalogValidation {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const dialogue of catalog) {
    if (!dialogue.id.trim()) errors.push('Dialogue ID must not be empty.');
    if (ids.has(dialogue.id)) errors.push(`Duplicate dialogue ID ${dialogue.id}.`);
    ids.add(dialogue.id);
    if (!NPC_ROLES.includes(dialogue.role)) errors.push(`${dialogue.id} has invalid role ${dialogue.role}.`);
    if (!dialogue.topic.trim()) errors.push(`${dialogue.id} has no topic.`);
    if (!dialogue.nodes.length) { errors.push(`${dialogue.id} has no nodes.`); continue; }

    const nodes = new Map(dialogue.nodes.map((node) => [node.id, node]));
    if (nodes.size !== dialogue.nodes.length) errors.push(`${dialogue.id} has duplicate node IDs.`);
    if (!nodes.has(dialogue.startNodeId)) errors.push(`${dialogue.id} start node ${dialogue.startNodeId} does not exist.`);
    for (const node of dialogue.nodes) {
      if (!node.id.trim()) errors.push(`${dialogue.id} contains an empty node ID.`);
      if (node.speaker !== 'npc') errors.push(`${dialogue.id}/${node.id} has invalid speaker metadata.`);
      if (!hasText(node.text)) errors.push(`${dialogue.id}/${node.id} has no dialogue text.`);
      if (node.end && node.choices.length) errors.push(`${dialogue.id}/${node.id} is terminal but still has choices.`);
      if (!node.end && !node.choices.length) errors.push(`${dialogue.id}/${node.id} is a dead end without an end marker.`);
      const choiceIds = new Set<string>();
      for (const choice of node.choices) {
        if (!choice.id.trim() || choiceIds.has(choice.id)) errors.push(`${dialogue.id}/${node.id} has an empty or duplicate choice ID.`);
        choiceIds.add(choice.id);
        if (!hasText(choice.text)) errors.push(`${dialogue.id}/${node.id}/${choice.id} has no response text.`);
        if (!nodes.has(choice.nextNodeId)) errors.push(`${dialogue.id}/${node.id}/${choice.id} references missing node ${choice.nextNodeId}.`);
      }
    }

    if (nodes.has(dialogue.startNodeId)) {
      const reachable = reachableFrom(dialogue.startNodeId, nodes);
      for (const nodeId of nodes.keys()) if (!reachable.has(nodeId)) errors.push(`${dialogue.id}/${nodeId} is unreachable from the start node.`);
      if (![...reachable].some((nodeId) => nodes.get(nodeId)?.end)) errors.push(`${dialogue.id} has no reachable ending.`);
      if (hasCycle(dialogue.startNodeId, nodes)) errors.push(`${dialogue.id} contains an unintended dialogue loop.`);
      for (const nodeId of reachable) {
        if (!canReachEnd(nodeId, nodes, new Set())) errors.push(`${dialogue.id}/${nodeId} cannot reach an ending.`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

function hasText(value: DialogueDefinition['nodes'][number]['text']): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  return value.default.trim().length > 0
    && (value.dotnet === undefined || value.dotnet.trim().length > 0)
    && (value.itSupport === undefined || value.itSupport.trim().length > 0);
}

function reachableFrom(start: string, nodes: Map<string, DialogueDefinition['nodes'][number]>): Set<string> {
  const seen = new Set<string>();
  const pending = [start];
  while (pending.length) {
    const nodeId = pending.pop()!;
    if (seen.has(nodeId)) continue;
    seen.add(nodeId);
    for (const choice of nodes.get(nodeId)?.choices ?? []) pending.push(choice.nextNodeId);
  }
  return seen;
}

function hasCycle(start: string, nodes: Map<string, DialogueDefinition['nodes'][number]>): boolean {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (nodeId: string): boolean => {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    for (const choice of nodes.get(nodeId)?.choices ?? []) if (visit(choice.nextNodeId)) return true;
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  };
  return visit(start);
}

function canReachEnd(
  nodeId: string,
  nodes: Map<string, DialogueDefinition['nodes'][number]>,
  visiting: Set<string>,
): boolean {
  const node = nodes.get(nodeId);
  if (!node) return false;
  if (node.end) return true;
  if (visiting.has(nodeId)) return false;
  const nextVisiting = new Set(visiting).add(nodeId);
  return node.choices.some((choice) => canReachEnd(choice.nextNodeId, nodes, nextVisiting));
}
