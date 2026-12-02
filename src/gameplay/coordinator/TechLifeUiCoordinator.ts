import type { InboxItem } from '../inbox/InboxTypes';
import type { AssignmentSummary, InterviewSummary, PlayerProgressRepository, UiPreferencesRepository } from '../repositories/RepositoryContracts';
import type { PlayerCareerState } from '../state/PlayerCareerState';
import type { InterviewPresentationPhase, OfficeUiBridge, TechLifeUiMode, TechOSAppId } from '../techos/TechOSContract';
import { FallbackDialogueContextSource } from '../dialogue/DialogueContextResolver';
import { DialogueEngine } from '../dialogue/DialogueEngine';
import type {
  DialogueCompletion,
  DialogueContextSource,
  DialogueUiState,
  OfficeNpcDefinition,
} from '../dialogue/DialogueTypes';

export type TechLifeUiCommand =
  | { type: 'OPEN_INBOX' }
  | { type: 'CLOSE_INBOX' }
  | { type: 'OPEN_CAREER' }
  | { type: 'CLOSE_CAREER' }
  | { type: 'NOTIFICATION_RECEIVED'; notificationId: string }
  | { type: 'ASSIGNMENT_ACCEPTED'; item: InboxItem }
  | { type: 'INTERVIEW_ACCEPTED'; item: InboxItem }
  | { type: 'ATTEND_INTERVIEW' }
  | { type: 'INTERVIEW_ARRIVED' }
  | { type: 'CLOSE_INTERVIEW' }
  | { type: 'INTERVIEW_STARTED'; attemptId: string }
  | { type: 'INTERVIEW_COMPLETED'; attemptId: string; correctAnswers: number; totalQuestions: number; score: number }
  | { type: 'SCENARIO_SESSION_STARTED'; sessionId: string }
  | { type: 'SCENARIO_COMPLETED'; sessionId: string; outcomeId: string; tierId: string; totalScore: number; totalTimeMinutes: number }
  | { type: 'WORKSTATION_READY'; workstationId: string }
  | { type: 'WORKSTATION_LEFT'; workstationId?: string }
  | { type: 'OPEN_TECHOS' }
  | { type: 'CLOSE_TECHOS' }
  | { type: 'SELECT_TECHOS_APP'; appId: TechOSAppId }
  | { type: 'MINIMIZE_TECHOS' }
  | { type: 'RESTORE_TECHOS' }
  | { type: 'DIALOGUE_CHOICE'; choiceId: string }
  | { type: 'CLOSE_DIALOGUE' };

export type TechLifeUiEvent = TechLifeUiCommand
  | { type: 'DIALOGUE_STARTED'; npcId: string }
  | { type: 'DIALOGUE_READY'; dialogueId: string }
  | { type: 'DIALOGUE_FINISHED'; result: DialogueCompletion };

export interface TechLifeUiState {
  mode: TechLifeUiMode;
  activeAssignment?: AssignmentSummary;
  activeInterview?: InterviewSummary;
  workstationId?: string;
  selectedTechOSApp: TechOSAppId;
  techOSMinimized: boolean;
  dialogue?: DialogueUiState;
}

type UiStateListener = (state: Readonly<TechLifeUiState>, event: TechLifeUiEvent) => void;

function defaultPlayerState(playerId: string): PlayerCareerState {
  return {
    schemaVersion: 1,
    playerId,
    careerTrack: 'dotnet-developer',
    careerLevel: 1,
    reputation: 0,
    customerSatisfaction: 0,
    teamTrust: 0,
    stress: 0,
    skills: {},
    activeTasks: [],
    interviewHistory: [],
    workScenarioHistory: [],
    inboxStatuses: {},
    lastSavedAt: new Date().toISOString(),
  };
}

function assignmentFromItem(item: InboxItem): AssignmentSummary | undefined {
  const content = item.relatedContent;
  if (item.kind !== 'work_assignment' || !content || content.type !== 'work_assignment') return undefined;
  return {
    id: content.id,
    notificationId: item.id,
    title: content.title,
    category: content.category ?? 'General Engineering',
    difficulty: content.difficulty,
    careerTrack: content.careerTrack,
    companyName: content.companyName,
    developmentBypass: content.developmentBypass,
    status: item.status === 'completed' ? 'completed' : 'accepted',
  };
}

function interviewFromItem(item: InboxItem): InterviewSummary | undefined {
  const content = item.relatedContent;
  if (item.kind !== 'interview_invitation' || !content || content.type !== 'interview_invitation'
    || !content.interviewTrackId || !content.configurationId) return undefined;
  const itSupport = content.interviewTrackId === 'it-support';
  const companyName = content.companyName ?? (itSupport ? 'Northstar IT Services' : 'Nexa Technologies');
  return {
    id: content.id,
    notificationId: item.id,
    title: content.title,
    positionTitle: content.category ?? content.title,
    careerTrack: content.interviewTrackId === 'dotnet-developer' ? '.NET Developer' : 'IT Support',
    trackId: content.interviewTrackId,
    configurationId: content.configurationId,
    difficulty: content.difficulty ?? 'beginner',
    companyId: content.companyId ?? (itSupport ? 'northstar-it-services' : 'nexa-technologies'),
    companyName,
    companyIndustry: content.companyIndustry ?? (itSupport ? 'Managed IT services' : 'Enterprise software'),
    companyTheme: content.companyTheme ?? (itSupport ? 'it-services' : 'corporate'),
    interviewMode: content.interviewMode ?? 'onsite',
    interviewerName: content.interviewerName ?? (itSupport ? 'Sara Malik' : 'Maya Chen'),
    location: content.location ?? `${companyName} — Interview Room`,
    interviewerCharacterId: content.interviewerCharacterId ?? (itSupport ? 'female_04' : 'female_05'),
    status: item.status === 'completed' ? 'completed' : 'accepted',
  };
}

export class TechLifeUiCoordinator {
  private readonly listeners = new Set<UiStateListener>();
  private officeBridge?: OfficeUiBridge;
  private playerState: PlayerCareerState;
  private stateValue: TechLifeUiState;
  private readonly dialogueEngine = new DialogueEngine();
  private dialogueSequence = 0;
  private dialogueCompletion?: (result: DialogueCompletion) => void;

  constructor(
    private readonly progressRepository: PlayerProgressRepository,
    private readonly preferencesRepository: UiPreferencesRepository,
    private readonly dialogueContextSource: DialogueContextSource = new FallbackDialogueContextSource(),
    private readonly playerId = 'demo-player',
  ) {
    const preferences = preferencesRepository.load();
    this.playerState = defaultPlayerState(playerId);
    this.stateValue = {
      mode: 'OFFICE',
      selectedTechOSApp: preferences.selectedTechOSApp,
      techOSMinimized: false,
    };
  }

  async initialize(items: readonly InboxItem[]): Promise<void> {
    this.playerState = await this.progressRepository.load(this.playerId) ?? defaultPlayerState(this.playerId);
    const workTask = this.playerState.activeTasks.find((task) => task.type === 'work_scenario');
    const workItem = workTask ? items.find((candidate) => candidate.id === workTask.taskId) : undefined;
    const assignment = workItem ? assignmentFromItem(workItem) : undefined;
    if (assignment && workTask?.status) assignment.status = workTask.status;
    const interviewTask = this.playerState.activeTasks.find((task) => task.type === 'interview');
    const interviewItem = interviewTask ? items.find((candidate) => candidate.id === interviewTask.taskId) : undefined;
    const interview = interviewItem ? interviewFromItem(interviewItem) : undefined;
    if (interview && interviewTask?.status) {
      interview.status = interviewTask.status;
      if (interviewTask.sessionId !== 'pending') interview.attemptId = interviewTask.sessionId;
    }
    this.stateValue = { ...this.stateValue, activeAssignment: assignment, activeInterview: interview };
  }

  state(): Readonly<TechLifeUiState> {
    return {
      ...this.stateValue,
      activeAssignment: this.stateValue.activeAssignment ? { ...this.stateValue.activeAssignment } : undefined,
      activeInterview: this.stateValue.activeInterview ? { ...this.stateValue.activeInterview } : undefined,
      dialogue: cloneDialogueState(this.stateValue.dialogue),
    };
  }

  registerOfficeBridge(bridge: OfficeUiBridge): () => void {
    this.officeBridge = bridge;
    bridge.setInputEnabled(this.stateValue.mode === 'OFFICE');
    return () => {
      if (this.officeBridge === bridge) this.officeBridge = undefined;
    };
  }

  async dispatch(command: TechLifeUiCommand): Promise<boolean> {
    switch (command.type) {
      case 'OPEN_INBOX':
        this.setMode('INBOX');
        break;
      case 'CLOSE_INBOX':
        if (this.stateValue.mode !== 'INBOX') return false;
        this.setMode('OFFICE');
        break;
      case 'OPEN_CAREER':
        this.setMode('CAREER');
        break;
      case 'CLOSE_CAREER':
        if (this.stateValue.mode !== 'CAREER') return false;
        this.setMode('OFFICE');
        break;
      case 'NOTIFICATION_RECEIVED':
        break;
      case 'ASSIGNMENT_ACCEPTED': {
        const assignment = assignmentFromItem(command.item);
        if (!assignment) return false;
        const active = this.stateValue.activeAssignment;
        if (active && active.id !== assignment.id && active.status !== 'completed') return false;
        this.stateValue = { ...this.stateValue, activeAssignment: assignment };
        this.playerState.activeTasks = [...this.playerState.activeTasks.filter((task) => task.type !== 'work_scenario'), {
          taskId: command.item.id,
          type: 'work_scenario',
          contentId: assignment.id,
          sessionId: `demo-${assignment.id}`,
          startedAt: new Date().toISOString(),
          status: 'accepted',
        }];
        this.playerState.inboxStatuses[command.item.id] = 'accepted';
        this.playerState.lastSavedAt = new Date().toISOString();
        await this.progressRepository.save(this.playerState);
        break;
      }
      case 'INTERVIEW_ACCEPTED': {
        const interview = interviewFromItem(command.item);
        if (!interview) return false;
        const active = this.stateValue.activeInterview;
        if (active && active.id !== interview.id && active.status !== 'completed') return false;
        this.stateValue = { ...this.stateValue, activeInterview: interview };
        this.playerState.activeTasks = [...this.playerState.activeTasks.filter((task) => task.type !== 'interview'), {
          taskId: command.item.id,
          type: 'interview',
          contentId: interview.id,
          sessionId: 'pending',
          startedAt: new Date().toISOString(),
          status: 'accepted',
        }];
        this.playerState.inboxStatuses[command.item.id] = 'accepted';
        this.playerState.lastSavedAt = new Date().toISOString();
        await this.progressRepository.save(this.playerState);
        break;
      }
      case 'ATTEND_INTERVIEW': {
        const interview = this.stateValue.activeInterview;
        if (!interview || !this.officeBridge || interview.interviewMode !== 'onsite') return false;
        this.setMode('INTERVIEW_TRANSITION');
        this.officeBridge.enterExternalInterview(interview);
        break;
      }
      case 'INTERVIEW_ARRIVED': {
        if (this.stateValue.mode !== 'INTERVIEW_TRANSITION') return false;
        this.setMode('INTERVIEW');
        break;
      }
      case 'CLOSE_INTERVIEW':
        if (this.stateValue.mode !== 'INTERVIEW' && this.stateValue.mode !== 'INTERVIEW_TRANSITION') return false;
        this.officeBridge?.leaveExternalInterview();
        this.setMode('OFFICE');
        break;
      case 'INTERVIEW_STARTED': {
        const interview = this.stateValue.activeInterview;
        if (!interview) return false;
        this.stateValue = { ...this.stateValue, activeInterview: { ...interview, attemptId: command.attemptId, status: 'in_progress' } };
        const task = this.playerState.activeTasks.find((candidate) => candidate.type === 'interview' && candidate.contentId === interview.id);
        if (task) {
          task.sessionId = command.attemptId;
          task.status = 'in_progress';
        }
        this.playerState.lastSavedAt = new Date().toISOString();
        await this.progressRepository.save(this.playerState);
        break;
      }
      case 'INTERVIEW_COMPLETED': {
        const interview = this.stateValue.activeInterview;
        if (!interview) return false;
        this.stateValue = { ...this.stateValue, activeInterview: { ...interview, attemptId: command.attemptId, status: 'completed' } };
        const task = this.playerState.activeTasks.find((candidate) => candidate.type === 'interview' && candidate.sessionId === command.attemptId);
        if (task) task.status = 'completed';
        if (!this.playerState.interviewHistory.some((entry) => entry.sessionId === command.attemptId)) {
          this.playerState.interviewHistory.push({
            sessionId: command.attemptId,
            bankIds: [interview.trackId],
            correctAnswers: command.correctAnswers,
            totalQuestions: command.totalQuestions,
            score: command.score,
            completedAt: new Date().toISOString(),
          });
        }
        this.playerState.lastSavedAt = new Date().toISOString();
        await this.progressRepository.save(this.playerState);
        break;
      }
      case 'SCENARIO_SESSION_STARTED': {
        const assignment = this.stateValue.activeAssignment;
        if (!assignment) return false;
        this.stateValue = { ...this.stateValue, activeAssignment: { ...assignment, status: 'in_progress' } };
        const task = this.playerState.activeTasks.find((candidate) => candidate.contentId === assignment.id);
        if (task) {
          task.sessionId = command.sessionId;
          task.status = 'in_progress';
        }
        this.playerState.lastSavedAt = new Date().toISOString();
        await this.progressRepository.save(this.playerState);
        break;
      }
      case 'SCENARIO_COMPLETED': {
        const assignment = this.stateValue.activeAssignment;
        if (!assignment) return false;
        this.stateValue = { ...this.stateValue, activeAssignment: { ...assignment, status: 'completed' } };
        const task = this.playerState.activeTasks.find((candidate) => candidate.sessionId === command.sessionId);
        if (task) task.status = 'completed';
        if (!this.playerState.workScenarioHistory.some((entry) => entry.sessionId === command.sessionId)) {
          this.playerState.workScenarioHistory.push({
            sessionId: command.sessionId,
            scenarioId: assignment.id,
            outcomeId: command.outcomeId,
            completionTierId: command.tierId,
            totalScore: command.totalScore,
            totalTimeMinutes: command.totalTimeMinutes,
            completedAt: new Date().toISOString(),
          });
        }
        this.playerState.lastSavedAt = new Date().toISOString();
        await this.progressRepository.save(this.playerState);
        break;
      }
      case 'WORKSTATION_READY':
        this.stateValue = { ...this.stateValue, workstationId: command.workstationId };
        break;
      case 'WORKSTATION_LEFT':
        if (command.workstationId && command.workstationId !== this.stateValue.workstationId) return false;
        this.stateValue = { ...this.stateValue, workstationId: undefined };
        break;
      case 'OPEN_TECHOS':
        if (!this.stateValue.workstationId) return false;
        this.stateValue = { ...this.stateValue, techOSMinimized: false };
        this.setMode('TECHOS');
        break;
      case 'CLOSE_TECHOS':
        if (this.stateValue.mode !== 'TECHOS') return false;
        this.stateValue = { ...this.stateValue, techOSMinimized: false };
        this.setMode('OFFICE');
        break;
      case 'SELECT_TECHOS_APP':
        this.stateValue = { ...this.stateValue, selectedTechOSApp: command.appId, techOSMinimized: false };
        this.savePreferences();
        break;
      case 'MINIMIZE_TECHOS':
        if (this.stateValue.mode !== 'TECHOS') return false;
        this.stateValue = { ...this.stateValue, techOSMinimized: true };
        break;
      case 'RESTORE_TECHOS':
        if (this.stateValue.mode !== 'TECHOS') return false;
        this.stateValue = { ...this.stateValue, techOSMinimized: false };
        break;
      case 'DIALOGUE_CHOICE': {
        if (this.stateValue.mode !== 'DIALOGUE' || this.stateValue.dialogue?.status !== 'active') return false;
        try {
          const presentation = this.dialogueEngine.choose(command.choiceId);
          this.stateValue = { ...this.stateValue, dialogue: { status: 'active', presentation } };
        } catch { return false; }
        break;
      }
      case 'CLOSE_DIALOGUE': {
        if (this.stateValue.mode !== 'DIALOGUE' || !this.dialogueCompletion) return false;
        const completed = this.stateValue.dialogue?.status === 'active'
          && this.stateValue.dialogue.presentation.terminal;
        this.finishDialogue(completed ? 'completed' : 'cancelled', true);
        break;
      }
    }
    this.emit(command);
    return true;
  }

  subscribe(listener: UiStateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  presentInterviewPhase(phase: InterviewPresentationPhase): void {
    if (this.stateValue.mode === 'INTERVIEW') this.officeBridge?.setExternalInterviewPhase(phase);
  }

  beginNpcDialogue(npc: OfficeNpcDefinition): Promise<DialogueCompletion> {
    if (this.stateValue.mode !== 'OFFICE' || this.dialogueCompletion || this.dialogueEngine.isActive()) {
      return Promise.resolve('unavailable');
    }
    const sequence = ++this.dialogueSequence;
    const completion = new Promise<DialogueCompletion>((resolve) => { this.dialogueCompletion = resolve; });
    this.stateValue = { ...this.stateValue, dialogue: { status: 'loading', npc } };
    this.setMode('DIALOGUE');
    this.emit({ type: 'DIALOGUE_STARTED', npcId: npc.id });
    void this.prepareDialogue(sequence, npc);
    return completion;
  }

  cancelActiveDialogue(): void {
    if (this.dialogueCompletion) this.finishDialogue('cancelled', true);
  }

  private async prepareDialogue(sequence: number, npc: OfficeNpcDefinition): Promise<void> {
    try {
      const active = this.stateValue.activeAssignment;
      const context = await this.dialogueContextSource.resolve(active ? {
        status: active.status === 'ready' ? 'offered' : active.status,
        title: active.title,
      } : undefined);
      if (sequence !== this.dialogueSequence || !this.dialogueCompletion || this.stateValue.mode !== 'DIALOGUE') return;
      const presentation = this.dialogueEngine.start(npc, context);
      this.stateValue = { ...this.stateValue, dialogue: { status: 'active', presentation } };
      this.emit({ type: 'DIALOGUE_READY', dialogueId: presentation.dialogueId });
    } catch {
      if (sequence === this.dialogueSequence && this.dialogueCompletion) this.finishDialogue('unavailable', true);
    }
  }

  private finishDialogue(result: DialogueCompletion, restoreOffice: boolean): void {
    const resolve = this.dialogueCompletion;
    if (!resolve) return;
    const terminal = this.stateValue.dialogue?.status === 'active' && this.stateValue.dialogue.presentation.terminal;
    if (result === 'completed' && terminal) this.dialogueEngine.complete();
    else this.dialogueEngine.cancel();
    this.dialogueCompletion = undefined;
    this.dialogueSequence += 1;
    this.stateValue = { ...this.stateValue, dialogue: undefined };
    if (restoreOffice) this.setMode('OFFICE');
    this.emit({ type: 'DIALOGUE_FINISHED', result });
    resolve(result);
  }

  private setMode(mode: TechLifeUiMode): void {
    if (this.stateValue.mode === mode) return;
    if (this.stateValue.mode === 'DIALOGUE' && mode !== 'DIALOGUE' && this.dialogueCompletion) {
      this.finishDialogue('cancelled', false);
    }
    const officeInputWasEnabled = this.stateValue.mode === 'OFFICE';
    if (officeInputWasEnabled && mode !== 'OFFICE' && mode !== 'DIALOGUE') this.officeBridge?.cancelConversation();
    this.stateValue = { ...this.stateValue, mode };
    const officeInputIsEnabled = mode === 'OFFICE';
    if (officeInputWasEnabled !== officeInputIsEnabled) this.officeBridge?.setInputEnabled(officeInputIsEnabled);
    if (mode === 'OFFICE') queueMicrotask(() => this.officeBridge?.focusGame());
  }

  private savePreferences(): void {
    const existing = this.preferencesRepository.load();
    this.preferencesRepository.save({ ...existing, selectedTechOSApp: this.stateValue.selectedTechOSApp });
  }

  private emit(event: TechLifeUiEvent): void {
    const snapshot = this.state();
    for (const listener of this.listeners) listener(snapshot, event);
  }
}

function cloneDialogueState(dialogue: DialogueUiState | undefined): DialogueUiState | undefined {
  if (!dialogue) return undefined;
  if (dialogue.status === 'loading') return { status: 'loading', npc: { ...dialogue.npc } };
  return {
    status: 'active',
    presentation: {
      ...dialogue.presentation,
      npc: { ...dialogue.presentation.npc },
      choices: dialogue.presentation.choices.map((choice) => ({ ...choice })),
    },
  };
}

