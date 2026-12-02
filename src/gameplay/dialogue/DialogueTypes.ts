import type { CharacterId } from '../../characters/CharacterTypes';

export const NPC_ROLES = ['manager', 'mentor', 'colleague'] as const;
export type NpcRole = typeof NPC_ROLES[number];

export interface OfficeNpcDefinition {
  id: string;
  displayName: string;
  role: NpcRole;
  roleLabel: string;
  characterId: CharacterId;
  gridX: number;
  gridY: number;
  careerRelevance: string;
}

export type DialogueCareerTrack = 'dotnet-developer' | 'it-support';
export type DialogueEmploymentStatus = 'unknown' | 'unemployed' | 'employed';
export type DialogueAssignmentStatus = 'none' | 'offered' | 'accepted' | 'in_progress' | 'completed';
export type DialoguePromotionStatus = 'unknown' | 'not_eligible' | 'eligible' | 'pending' | 'promoted' | 'complete';

export interface DialogueContext {
  employmentStatus: DialogueEmploymentStatus;
  careerTrack?: DialogueCareerTrack;
  positionTitle?: string;
  companyName?: string;
  newlyEmployed: boolean;
  assignmentStatus: DialogueAssignmentStatus;
  assignmentTitle?: string;
  completedAssignments: number;
  promotionStatus: DialoguePromotionStatus;
  currentDayLabel?: string;
  dayIndex?: number;
  source: 'authoritative' | 'partial' | 'fallback';
}

export interface DialogueContextRequirement {
  employment?: Array<DialogueEmploymentStatus>;
  careerTracks?: DialogueCareerTrack[];
  newlyEmployed?: boolean;
  assignmentStatuses?: DialogueAssignmentStatus[];
  minimumCompletedAssignments?: number;
  promotionStatuses?: DialoguePromotionStatus[];
}

export interface ContextualDialogueText {
  default: string;
  dotnet?: string;
  itSupport?: string;
}

export type DialogueText = string | ContextualDialogueText;

export interface DialogueChoiceDefinition {
  id: string;
  text: DialogueText;
  nextNodeId: string;
}

export interface DialogueNodeDefinition {
  id: string;
  speaker: 'npc';
  text: DialogueText;
  choices: DialogueChoiceDefinition[];
  end?: boolean;
}

export interface DialogueDefinition {
  id: string;
  role: NpcRole;
  topic: string;
  startNodeId: string;
  priority: number;
  requirements?: DialogueContextRequirement;
  preferredWhen?: DialogueContextRequirement;
  nodes: DialogueNodeDefinition[];
}

export interface DialoguePresentation {
  sessionId: string;
  dialogueId: string;
  topic: string;
  npc: OfficeNpcDefinition;
  nodeId: string;
  text: string;
  choices: Array<{ id: string; text: string }>;
  terminal: boolean;
  contextSource: DialogueContext['source'];
}

export type DialogueUiState =
  | { status: 'loading'; npc: OfficeNpcDefinition }
  | { status: 'active'; presentation: DialoguePresentation };

export type DialogueCompletion = 'completed' | 'cancelled' | 'unavailable';

export interface DialogueContextSource {
  resolve(localAssignment?: { status: DialogueAssignmentStatus; title?: string }): Promise<DialogueContext>;
}
