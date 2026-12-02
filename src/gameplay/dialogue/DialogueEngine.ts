import { DIALOGUE_CATALOG } from './DialogueCatalog';
import type {
  DialogueContext,
  DialogueContextRequirement,
  DialogueDefinition,
  DialoguePresentation,
  DialogueText,
  OfficeNpcDefinition,
} from './DialogueTypes';

interface ActiveDialogueSession {
  id: string;
  definition: DialogueDefinition;
  npc: OfficeNpcDefinition;
  context: DialogueContext;
  nodeId: string;
}

export class DialogueEngine {
  private active?: ActiveDialogueSession;
  private sequence = 1;

  constructor(private readonly catalog: readonly DialogueDefinition[] = DIALOGUE_CATALOG) {}

  start(npc: OfficeNpcDefinition, context: DialogueContext): DialoguePresentation {
    if (this.active) throw new Error('A dialogue session is already active.');
    const definition = selectDialogue(this.catalog, npc, context);
    if (!definition) throw new Error(`No safe dialogue is available for ${npc.id}.`);
    this.active = {
      id: `dialogue-${this.sequence++}`,
      definition,
      npc,
      context,
      nodeId: definition.startNodeId,
    };
    return this.presentation();
  }

  choose(choiceId: string): DialoguePresentation {
    const session = this.requireActive();
    const node = session.definition.nodes.find((candidate) => candidate.id === session.nodeId);
    if (!node || node.end) throw new Error('The current dialogue node does not accept a response.');
    const choice = node.choices.find((candidate) => candidate.id === choiceId);
    if (!choice) throw new Error(`Response ${choiceId} is not available at ${session.nodeId}.`);
    session.nodeId = choice.nextNodeId;
    return this.presentation();
  }

  cancel(): void { this.active = undefined; }

  complete(): void {
    const session = this.requireActive();
    const node = session.definition.nodes.find((candidate) => candidate.id === session.nodeId);
    if (!node?.end) throw new Error('Dialogue cannot complete before reaching an ending.');
    this.active = undefined;
  }

  isActive(): boolean { return this.active !== undefined; }

  current(): DialoguePresentation | undefined { return this.active ? this.presentation() : undefined; }

  private presentation(): DialoguePresentation {
    const session = this.requireActive();
    const node = session.definition.nodes.find((candidate) => candidate.id === session.nodeId);
    if (!node) throw new Error(`Dialogue node ${session.nodeId} is missing.`);
    return {
      sessionId: session.id,
      dialogueId: session.definition.id,
      topic: session.definition.topic,
      npc: session.npc,
      nodeId: node.id,
      text: resolveText(node.text, session.context),
      choices: node.choices.map((choice) => ({ id: choice.id, text: resolveText(choice.text, session.context) })),
      terminal: node.end === true,
      contextSource: session.context.source,
    };
  }

  private requireActive(): ActiveDialogueSession {
    if (!this.active) throw new Error('No dialogue session is active.');
    return this.active;
  }
}

export function selectDialogue(
  catalog: readonly DialogueDefinition[],
  npc: OfficeNpcDefinition,
  context: DialogueContext,
): DialogueDefinition | undefined {
  const eligible = catalog.filter((dialogue) => dialogue.role === npc.role && matches(context, dialogue.requirements));
  if (!eligible.length) return undefined;
  const scored = eligible.map((dialogue) => ({
    dialogue,
    score: dialogue.priority + (matches(context, dialogue.preferredWhen) && dialogue.preferredWhen ? 1000 : 0),
  }));
  const bestScore = Math.max(...scored.map((candidate) => candidate.score));
  const best = scored.filter((candidate) => candidate.score === bestScore).map((candidate) => candidate.dialogue)
    .sort((a, b) => a.id.localeCompare(b.id));
  const rotation = stableHash(npc.id) + (context.dayIndex ?? 0);
  return best[Math.abs(rotation) % best.length];
}

export function matches(context: DialogueContext, requirement?: DialogueContextRequirement): boolean {
  if (!requirement) return true;
  if (requirement.employment && !requirement.employment.includes(context.employmentStatus)) return false;
  if (requirement.careerTracks && (!context.careerTrack || !requirement.careerTracks.includes(context.careerTrack))) return false;
  if (requirement.newlyEmployed !== undefined && context.newlyEmployed !== requirement.newlyEmployed) return false;
  if (requirement.assignmentStatuses && !requirement.assignmentStatuses.includes(context.assignmentStatus)) return false;
  if (requirement.minimumCompletedAssignments !== undefined
    && context.completedAssignments < requirement.minimumCompletedAssignments) return false;
  if (requirement.promotionStatuses && !requirement.promotionStatuses.includes(context.promotionStatus)) return false;
  return true;
}

function resolveText(text: DialogueText, context: DialogueContext): string {
  const selected = typeof text === 'string'
    ? text
    : context.careerTrack === 'dotnet-developer'
      ? text.dotnet ?? text.default
      : context.careerTrack === 'it-support'
        ? text.itSupport ?? text.default
        : text.default;
  const values: Record<string, string> = {
    companyName: context.companyName ?? 'the company',
    positionTitle: context.positionTitle ?? 'your current role',
    assignmentTitle: context.assignmentTitle ?? 'your current assignment',
    completedAssignments: String(context.completedAssignments),
    completedAssignmentsPlural: context.completedAssignments === 1 ? '' : 's',
    currentDayLabel: context.currentDayLabel ?? 'the current workday',
  };
  return selected.replace(/\{([A-Za-z]+)\}/g, (_match, key: string) => values[key] ?? '');
}

function stableHash(value: string): number {
  let hash = 0;
  for (const character of value) hash = ((hash * 31) + character.charCodeAt(0)) | 0;
  return hash;
}
