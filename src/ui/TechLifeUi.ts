import type { AssignmentDifficulty, InboxItem, InboxItemKind } from '../gameplay/inbox/InboxTypes';
import { NotificationManager, type NotificationManagerEvent } from '../gameplay/inbox/NotificationManager';
import { TechLifeUiCoordinator, type TechLifeUiState } from '../gameplay/coordinator/TechLifeUiCoordinator';
import type { UiPreferencesRepository } from '../gameplay/repositories/RepositoryContracts';
import {
  completedScenarioSessionId,
  ScenarioApiError,
  type CareerAssignmentDelivery,
  type SafeScenarioAssignment,
  type SafeScenarioView,
  type ScenarioRepository,
} from '../gameplay/scenarios/ScenarioApiClient';
import type { InterviewPresentationPhase, TechOSAppId } from '../gameplay/techos/TechOSContract';
import {
  InterviewApiError,
  type InterviewCatalog,
  type InterviewRepository,
  type InterviewTrackId,
  type SafeInterviewAttemptSummary,
  type SafeInterviewAttemptView,
} from '../gameplay/interview/InterviewApiClient';
import {
  type CareerProfileView,
  type CareerProgressView,
  type CareerRepository,
  type PromotionOverviewView,
  type SafeJobApplication,
  type SafeJobVacancy,
} from '../gameplay/careers/CareerApiClient';
import type {
  FinanceNoticeView,
  FinanceOverviewView,
  FinanceRepository,
} from '../gameplay/finance/FinanceApiClient';
import {
  Wfh3dDailyPlanner,
  type DailyPlannerAssignmentStatus,
} from '../wfh3d/Wfh3dDailyPlanner';

const CATEGORY_LABELS: Record<InboxItemKind | 'all', string> = {
  all: 'All messages',
  work_assignment: 'Assignments',
  interview_invitation: 'Interviews',
  job_application: 'Applications',
  job_offer: 'Job offers',
  promotion: 'Promotions',
  finance_notice: 'Finance',
  manager_message: 'Manager',
  system_message: 'System',
};

const APP_LABELS: Record<TechOSAppId, { title: string; icon: string }> = {
  inbox: { title: 'Inbox', icon: '✉' },
  planner: { title: 'Daily Planner', icon: '☷' },
  jobs: { title: 'Job Board', icon: '⌘' },
  tasks: { title: 'My Tasks', icon: '✓' },
  career: { title: 'Career', icon: '▥' },
  finance: { title: 'Finance', icon: 'RM' },
  interview: { title: 'Interview', icon: '◈' },
  terminal: { title: 'Terminal', icon: '>_' },
  code_editor: { title: 'Code Editor', icon: '{ }' },
  database: { title: 'Database', icon: '◉' },
  logs: { title: 'Logs', icon: '≡' },
};

function escapeHtml(value: string | undefined): string {
  return (value ?? '').replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
  })[character] ?? character);
}

function formatTechnicalText(value: string): string {
  return value.split('```').map((segment, index) => {
    if (index % 2 === 1) {
      const normalized = segment.replace(/^[A-Za-z0-9_+#.-]+\r?\n/, '');
      return `<pre><code>${escapeHtml(normalized.trim())}</code></pre>`;
    }
    return escapeHtml(segment)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\r?\n/g, '<br>');
  }).join('');
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(date);
}

function assignmentBadge(item: InboxItem): string {
  if (item.actionStatus === 'accepted') return '<span class="tl-status-badge accepted">Accepted</span>';
  if (item.status === 'unread') return '<span class="tl-status-badge unread">New</span>';
  return '';
}

function titleCase(value: string): string {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function formatMoney(sen: number): string {
  return new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR', minimumFractionDigits: 2 }).format(sen / 100);
}

function clientRequestId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function evidenceKind(value: string): { icon: string; label: string } {
  if (/exception|stack|debugger|http 500/i.test(value)) return { icon: '≡', label: 'Runtime evidence' };
  if (/source:|dto:|public |var |code/i.test(value)) return { icon: '{ }', label: 'Code evidence' };
  if (/sql|database|persist/i.test(value)) return { icon: '◉', label: 'Data evidence' };
  return { icon: '◆', label: 'Case evidence' };
}

function isDevelopmentHost(): boolean {
  return location.hostname === '127.0.0.1' || location.hostname === 'localhost';
}

function isInterviewCompositionPreview(): boolean {
  return isDevelopmentHost() && new URLSearchParams(location.search).get('interviewComposition') === '1';
}

export class TechLifeUi {
  private root?: HTMLDivElement;
  private hudRegion?: HTMLElement;
  private overlayRegion?: HTMLElement;
  private toastRegion?: HTMLElement;
  private selectedNotificationId?: string;
  private inboxCategory: InboxItemKind | 'all';
  private taskDetailOpen = false;
  private scenarioView?: SafeScenarioView;
  private taskLoading = false;
  private decisionPending = false;
  private taskError?: string;
  private taskNotice?: string;
  private scenarioSessions?: SafeScenarioView[];
  private sessionListLoading = false;
  private sessionListError?: string;
  private developmentSelectorOpen = false;
  private developmentAssignments?: SafeScenarioAssignment[];
  private developmentSelectorLoading = false;
  private developmentSelectorError?: string;
  private inboxError?: string;
  private interviewLabOpen = false;
  private interviewCatalog?: InterviewCatalog;
  private selectedInterviewCompanyId?: string;
  private interviewLabLoading = false;
  private interviewLabError?: string;
  private interviewView?: SafeInterviewAttemptView;
  private interviewAttempts?: SafeInterviewAttemptSummary[];
  private interviewLoading = false;
  private interviewSubmitting = false;
  private interviewError?: string;
  private selectedInterviewChoice?: string;
  private interviewIntroPending = false;
  private interviewReviewOpen = false;
  private previousInterviewPresentationPhase?: InterviewPresentationPhase;
  private interviewTransitionTimer?: number;
  private careerVacancies?: SafeJobVacancy[];
  private careerProfile?: CareerProfileView;
  private careerProgress?: CareerProgressView;
  private promotionOverview?: PromotionOverviewView;
  private careerLoading = false;
  private careerError?: string;
  private careerTab: 'jobs' | 'applications' | 'profile' = 'jobs';
  private selectedVacancyId?: string;
  private pendingCareerAction?: { type: 'apply' | 'decline' | 'withdraw'; id: string };
  private promotionDecisionPending = false;
  private careerTrackFilter = 'all';
  private careerLevelFilter = 'all';
  private careerCompanyFilter = 'all';
  private careerStatusFilter = 'all';
  private financeOverview?: FinanceOverviewView;
  private financeLoading = false;
  private financeError?: string;
  private financeTransactionFilter: 'all' | 'income' | 'expense' = 'all';
  private financeMonthFilter = 'all';
  private readonly planner: Wfh3dDailyPlanner;
  private mounted = false;
  private previousMode: TechLifeUiState['mode'] = 'OFFICE';
  private unsubscribeNotifications?: () => void;
  private unsubscribeCoordinator?: () => void;
  private unsubscribePlanner?: () => void;

  constructor(
    private readonly notifications: NotificationManager,
    private readonly coordinator: TechLifeUiCoordinator,
    private readonly preferences: UiPreferencesRepository,
    private readonly scenarios: ScenarioRepository,
    private readonly interviews: InterviewRepository,
    private readonly careers: CareerRepository,
    private readonly finance: FinanceRepository,
  ) {
    this.inboxCategory = preferences.load().inboxCategory;
    this.planner = new Wfh3dDailyPlanner({
      finance,
      careers,
      scenarios,
      notifications: () => notifications.list(),
      uiState: () => coordinator.state(),
    });
  }

  mount(): void {
    if (this.mounted) return;
    this.mounted = true;
    const root = document.createElement('div');
    root.id = 'techlife-ui-root';
    root.innerHTML = '<div data-region="hud"></div><div data-region="overlay"></div><div id="techlife-toast-region" aria-live="polite" aria-atomic="false"></div>';
    document.body.appendChild(root);
    this.root = root;
    this.hudRegion = root.querySelector('[data-region="hud"]') ?? undefined;
    this.overlayRegion = root.querySelector('[data-region="overlay"]') ?? undefined;
    this.toastRegion = root.querySelector('#techlife-toast-region') ?? undefined;
    root.addEventListener('click', this.onClick);
    root.addEventListener('change', this.onChange);
    document.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('resize', this.onResize);
    this.unsubscribeNotifications = this.notifications.subscribe((event) => this.onNotificationEvent(event));
    this.unsubscribeCoordinator = this.coordinator.subscribe((state) => this.render(state));
    this.unsubscribePlanner = this.planner.subscribe((snapshot) => {
      if (snapshot.finance) this.financeOverview = snapshot.finance;
      this.render(this.coordinator.state());
    });
    this.render(this.coordinator.state());
    void this.loadCareerData(false);
    void this.loadFinance(false);
    void this.planner.refresh();
  }

  destroy(): void {
    if (!this.mounted) return;
    this.root?.removeEventListener('click', this.onClick);
    this.root?.removeEventListener('change', this.onChange);
    document.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('resize', this.onResize);
    this.unsubscribeNotifications?.();
    this.unsubscribeCoordinator?.();
    this.unsubscribePlanner?.();
    this.planner.dispose();
    if (this.interviewTransitionTimer !== undefined) window.clearTimeout(this.interviewTransitionTimer);
    this.root?.remove();
    this.root = undefined;
    this.mounted = false;
  }

  private readonly onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target || !this.root?.contains(target)) return;
    const action = target.dataset.action;
    const id = target.dataset.id;
    const appId = target.dataset.app as TechOSAppId | undefined;
    switch (action) {
      case 'open-inbox':
        this.inboxError = undefined;
        void this.coordinator.dispatch({ type: 'OPEN_INBOX' });
        break;
      case 'open-career':
        void this.openCareer();
        break;
      case 'close-career':
        void this.coordinator.dispatch({ type: 'CLOSE_CAREER' });
        break;
      case 'select-career-tab':
        if (id === 'jobs' || id === 'applications' || id === 'profile') {
          this.careerTab = id;
          this.selectedVacancyId = undefined;
          this.pendingCareerAction = undefined;
          this.render(this.coordinator.state());
        }
        break;
      case 'view-job':
        if (id) { this.selectedVacancyId = id; this.pendingCareerAction = undefined; this.render(this.coordinator.state()); }
        break;
      case 'back-job-board':
        this.selectedVacancyId = undefined;
        this.pendingCareerAction = undefined;
        this.render(this.coordinator.state());
        break;
      case 'apply-job':
        if (id) { this.pendingCareerAction = { type: 'apply', id }; this.render(this.coordinator.state()); }
        break;
      case 'confirm-apply-job':
        if (id) void this.applyForJob(id);
        break;
      case 'process-hiring-decision':
        if (id) void this.processHiringDecision(id);
        break;
      case 'withdraw-application':
        if (id) { this.pendingCareerAction = { type: 'withdraw', id }; this.render(this.coordinator.state()); }
        break;
      case 'confirm-withdraw-application':
        if (id) void this.withdrawApplication(id);
        break;
      case 'accept-job-offer':
        if (id) void this.acceptJobOffer(id);
        break;
      case 'decline-job-offer':
        if (id) { this.pendingCareerAction = { type: 'decline', id }; this.render(this.coordinator.state()); }
        break;
      case 'confirm-decline-offer':
        if (id) void this.declineJobOffer(id);
        break;
      case 'cancel-career-action':
        this.pendingCareerAction = undefined;
        this.render(this.coordinator.state());
        break;
      case 'career-open-inbox':
        void this.openInboxFromCareer();
        break;
      case 'accept-promotion':
        if (id) void this.respondToPromotion(id, 'accepted');
        break;
      case 'decline-promotion':
        if (id) void this.respondToPromotion(id, 'declined');
        break;
      case 'close-inbox':
        void this.coordinator.dispatch({ type: 'CLOSE_INBOX' });
        break;
      case 'select-notification':
        if (id) void this.selectNotification(id);
        break;
      case 'mark-unread':
        if (id) void this.notifications.markUnread(id);
        break;
      case 'accept-assignment':
        if (id) void this.acceptAssignment(id);
        break;
      case 'accept-interview':
        if (id) void this.acceptInterview(id);
        break;
      case 'open-techos':
        void this.openTechOS();
        break;
      case 'open-planner':
        void this.openDailyPlanner();
        break;
      case 'planner-refresh':
        void this.planner.refresh();
        break;
      case 'planner-open-inbox':
        void this.openPlannerInbox(id);
        break;
      case 'planner-open-assignment':
        void this.openPlannerAssignment();
        break;
      case 'planner-open-result':
        if (id) void this.openPlannerResult(id);
        break;
      case 'planner-open-finance':
        void this.selectTechOSApp('finance');
        break;
      case 'open-finance':
        void this.openFinance();
        break;
      case 'end-workday':
        void this.openEndWorkday();
        break;
      case 'cancel-end-day':
        this.planner.cancelEndWorkday();
        break;
      case 'confirm-end-day':
        void this.advanceGameDay();
        break;
      case 'close-techos':
        void this.coordinator.dispatch({ type: 'CLOSE_TECHOS' });
        break;
      case 'select-app':
        if (appId) void this.selectTechOSApp(appId);
        break;
      case 'minimize-techos':
        void this.coordinator.dispatch({ type: 'MINIMIZE_TECHOS' });
        break;
      case 'restore-techos':
        void this.coordinator.dispatch({ type: 'RESTORE_TECHOS' });
        break;
      case 'open-task-detail':
        void this.openTask();
        break;
      case 'close-task-detail':
        this.taskDetailOpen = false;
        this.render(this.coordinator.state());
        break;
      case 'submit-scenario-decision':
        if (id) void this.submitDecision(id);
        break;
      case 'retry-task':
        void this.openTask();
        break;
      case 'open-development-selector':
        void this.openDevelopmentSelector();
        break;
      case 'close-development-selector':
        this.developmentSelectorOpen = false;
        this.render(this.coordinator.state());
        break;
      case 'create-development-offer':
        if (id) void this.createDevelopmentOffer(id);
        break;
      case 'view-scenario-session':
        if (id) void this.viewScenarioSession(id);
        break;
      case 'open-interview-lab':
        void this.openInterviewLab();
        break;
      case 'close-interview-lab':
        this.interviewLabOpen = false;
        this.render(this.coordinator.state());
        break;
      case 'create-interview-invitation': {
        const trackId = target.dataset.track as InterviewTrackId | undefined;
        const configurationId = target.dataset.configuration;
        if (trackId && configurationId && this.selectedInterviewCompanyId) void this.createInterviewInvitation(trackId, configurationId, this.selectedInterviewCompanyId);
        break;
      }
      case 'attend-interview':
        void this.attendInterview();
        break;
      case 'begin-interview':
        this.interviewIntroPending = false;
        this.interviewReviewOpen = false;
        this.render(this.coordinator.state());
        if (!this.interviewView && !this.interviewLoading) void this.openInterview();
        break;
      case 'select-interview-choice':
        if (id && !this.interviewSubmitting) {
          this.selectedInterviewChoice = id;
          this.render(this.coordinator.state());
        }
        break;
      case 'submit-interview-answer':
        void this.submitInterviewAnswer();
        break;
      case 'leave-interview':
        void this.leaveInterview();
        break;
      case 'view-interview-attempt':
        if (id) void this.viewInterviewAttempt(id);
        break;
      case 'toggle-interview-review':
        this.interviewReviewOpen = !this.interviewReviewOpen;
        this.render(this.coordinator.state());
        break;
    }
  };

  private readonly onResize = (): void => {
    this.syncInterviewCanvasViewport();
  };

  private syncInterviewCanvasViewport(): void {
    window.requestAnimationFrame(() => {
      const stage = this.root?.querySelector<HTMLElement>('.tl-interview-scene-window');
      if (!stage) {
        document.documentElement.style.removeProperty('--tl-interview-canvas-top');
        return;
      }
      document.documentElement.style.setProperty(
        '--tl-interview-canvas-top',
        `${Math.round(stage.getBoundingClientRect().top)}px`,
      );
    });
  }

  private readonly onChange = (event: Event): void => {
    const select = event.target instanceof HTMLSelectElement ? event.target : undefined;
    if (!select) return;
    if (select.dataset.action === 'filter-category') {
      this.inboxCategory = select.value as InboxItemKind | 'all';
      const preferences = this.preferences.load();
      this.preferences.save({ ...preferences, inboxCategory: this.inboxCategory });
      this.selectedNotificationId = undefined;
      this.render(this.coordinator.state());
    } else if (select.dataset.action === 'select-interview-company') {
      this.selectedInterviewCompanyId = select.value;
      this.render(this.coordinator.state());
    } else if (select.dataset.action === 'career-track-filter') {
      this.careerTrackFilter = select.value; this.selectedVacancyId = undefined; this.render(this.coordinator.state());
    } else if (select.dataset.action === 'career-level-filter') {
      this.careerLevelFilter = select.value; this.selectedVacancyId = undefined; this.render(this.coordinator.state());
    } else if (select.dataset.action === 'career-company-filter') {
      this.careerCompanyFilter = select.value; this.selectedVacancyId = undefined; this.render(this.coordinator.state());
    } else if (select.dataset.action === 'career-status-filter') {
      this.careerStatusFilter = select.value; this.render(this.coordinator.state());
    } else if (select.dataset.action === 'finance-transaction-filter') {
      this.financeTransactionFilter = select.value as 'all' | 'income' | 'expense'; this.render(this.coordinator.state());
    } else if (select.dataset.action === 'finance-month-filter') {
      this.financeMonthFilter = select.value; this.render(this.coordinator.state());
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    const endDay = this.planner.snapshot().endDay;
    if (endDay.phase !== 'idle' && endDay.phase !== 'advancing') {
      event.preventDefault();
      event.stopPropagation();
      this.planner.cancelEndWorkday();
      return;
    }
    const state = this.coordinator.state();
    if (state.mode === 'INBOX') {
      event.preventDefault();
      event.stopPropagation();
      void this.coordinator.dispatch({ type: 'CLOSE_INBOX' });
    } else if (state.mode === 'CAREER') {
      event.preventDefault();
      event.stopPropagation();
      void this.coordinator.dispatch({ type: 'CLOSE_CAREER' });
    } else if (state.mode === 'TECHOS') {
      event.preventDefault();
      event.stopPropagation();
      void this.coordinator.dispatch({ type: 'CLOSE_TECHOS' });
    } else if (state.mode === 'INTERVIEW' || state.mode === 'INTERVIEW_TRANSITION') {
      event.preventDefault();
      event.stopPropagation();
      void this.leaveInterview();
    }
  };

  private onNotificationEvent(event: NotificationManagerEvent): void {
    if (event.type === 'received') {
      void this.coordinator.dispatch({ type: 'NOTIFICATION_RECEIVED', notificationId: event.item.id });
      this.showToast(event.item);
    }
    this.render(this.coordinator.state());
  }

  private async selectNotification(itemId: string): Promise<void> {
    this.selectedNotificationId = itemId;
    await this.notifications.markRead(itemId);
    this.render(this.coordinator.state());
  }

  private async acceptAssignment(itemId: string): Promise<void> {
    const notification = this.notifications.get(itemId);
    const candidateId = notification?.relatedContent?.type === 'work_assignment' ? notification.relatedContent.id : undefined;
    const active = this.coordinator.state().activeAssignment;
    if (candidateId && active && active.id !== candidateId && active.status !== 'completed') {
      this.inboxError = `Finish or resume “${active.title}” before accepting another assignment.`;
      this.render(this.coordinator.state());
      return;
    }
    try {
      if (notification?.relatedContent?.careerAssignmentId && !notification.relatedContent.developmentBypass) {
        await this.scenarios.acceptCareerAssignment(notification.relatedContent.careerAssignmentId);
      }
      const item = await this.notifications.acceptAssignment(itemId);
      const accepted = await this.coordinator.dispatch({ type: 'ASSIGNMENT_ACCEPTED', item });
      this.inboxError = accepted ? undefined : 'This assignment conflicts with the current active task.';
      if (accepted) void this.planner.refresh();
    } catch (error) {
      this.inboxError = error instanceof Error ? error.message : 'The assignment could not be accepted.';
    }
    this.render(this.coordinator.state());
  }

  private async acceptInterview(itemId: string): Promise<void> {
    const notification = this.notifications.get(itemId);
    const invitationId = notification?.relatedContent?.type === 'interview_invitation' ? notification.relatedContent.id : undefined;
    const active = this.coordinator.state().activeInterview;
    if (!invitationId || !notification) return;
    if (active && active.id !== invitationId && active.status !== 'completed') {
      this.inboxError = `Finish or resume “${active.title}” before accepting another interview.`;
      this.render(this.coordinator.state());
      return;
    }
    try {
      await this.interviews.acceptInvitation(invitationId);
      const item = await this.notifications.acceptInterview(itemId);
      const accepted = await this.coordinator.dispatch({ type: 'INTERVIEW_ACCEPTED', item });
      if (accepted) {
        // A completed attempt may still be open in the review panel. Do not let
        // that cached view bleed into the newly accepted invitation.
        this.interviewView = undefined;
        this.selectedInterviewChoice = undefined;
      }
      this.inboxError = accepted ? undefined : 'This invitation conflicts with the current active interview.';
      if (notification.relatedContent?.applicationId) await this.loadCareerData(false);
    } catch (error) {
      this.inboxError = error instanceof Error ? error.message : 'The interview invitation could not be accepted.';
    }
    this.render(this.coordinator.state());
  }

  private async openInterviewLab(): Promise<void> {
    this.interviewLabOpen = true;
    this.interviewLabError = undefined;
    if (this.interviewCatalog || this.interviewLabLoading) {
      this.render(this.coordinator.state());
      return;
    }
    this.interviewLabLoading = true;
    this.render(this.coordinator.state());
    try {
      this.interviewCatalog = await this.interviews.getCatalog();
      this.selectedInterviewCompanyId ??= this.interviewCatalog.defaultCompanyId;
    } catch (error) {
      this.interviewLabError = error instanceof Error ? error.message : 'Interview metadata could not be loaded.';
    } finally {
      this.interviewLabLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async createInterviewInvitation(trackId: InterviewTrackId, configurationId: string, companyId: string): Promise<void> {
    if (this.interviewLabLoading) return;
    this.interviewLabLoading = true;
    this.interviewLabError = undefined;
    this.render(this.coordinator.state());
    try {
      const invitation = await this.interviews.createDevelopmentInvitation(trackId, configurationId, companyId);
      const difficulty: AssignmentDifficulty = configurationId === 'advanced' ? 'advanced'
        : configurationId === 'intermediate' ? 'intermediate' : 'beginner';
      const notification: InboxItem = {
        id: `interview-invitation-${invitation.id}`,
        kind: 'interview_invitation',
        status: 'unread',
        subject: `Technical Interview Invitation — ${invitation.positionTitle}`,
        preview: `${invitation.company.name} invited you to an onsite ${invitation.difficultyLabel.toLowerCase()} assessment.`,
        body: `Your application has been shortlisted by ${invitation.company.name}. Attend an onsite technical interview at ${invitation.location}. The assessment contains ${invitation.questionCount} questions. Accepting does not begin the interview or represent a hiring decision.`,
        sender: { id: `hr-${invitation.company.id}`, displayName: `HR Department — ${invitation.company.name}`, role: `${invitation.company.industry} · Talent Team` },
        receivedAt: invitation.createdAt,
        relatedContent: {
          type: 'interview_invitation',
          id: invitation.id,
          title: invitation.title,
          category: invitation.positionTitle,
          difficulty,
          interviewTrackId: invitation.trackId,
          configurationId: invitation.configurationId,
          companyId: invitation.company.id,
          companyName: invitation.company.name,
          companyIndustry: invitation.company.industry,
          companyTheme: invitation.company.visualTheme,
          interviewMode: invitation.interviewMode,
          interviewerName: invitation.company.interviewerName,
          location: invitation.location,
          interviewerCharacterId: invitation.interviewerCharacterId,
        },
        actionType: 'accept_interview',
        actionStatus: 'available',
        actions: [{ id: 'accept', label: 'Accept Interview', route: { appId: 'interview', sessionId: invitation.id } }],
      };
      await this.notifications.add(notification);
      this.selectedNotificationId = notification.id;
      this.inboxCategory = 'all';
      this.interviewLabOpen = false;
    } catch (error) {
      this.interviewLabError = error instanceof Error ? error.message : 'The development interview invitation could not be created.';
    } finally {
      this.interviewLabLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async attendInterview(): Promise<void> {
    const active = this.coordinator.state().activeInterview;
    if (!active) return;
    if (!active.attemptId || this.interviewView?.attempt.id !== active.attemptId) this.interviewView = undefined;
    this.selectedInterviewChoice = undefined;
    this.interviewError = undefined;
    this.interviewIntroPending = true;
    this.interviewReviewOpen = false;
    if (!await this.coordinator.dispatch({ type: 'ATTEND_INTERVIEW' })) {
      this.interviewIntroPending = false;
      this.inboxError = 'The external interview scene is not available.';
      this.render(this.coordinator.state());
      return;
    }
    if (this.interviewTransitionTimer !== undefined) window.clearTimeout(this.interviewTransitionTimer);
    this.interviewTransitionTimer = window.setTimeout(() => {
      this.interviewTransitionTimer = undefined;
      void this.coordinator.dispatch({ type: 'INTERVIEW_ARRIVED' });
    }, 700);
  }

  private async leaveInterview(): Promise<void> {
    if (this.interviewTransitionTimer !== undefined) {
      window.clearTimeout(this.interviewTransitionTimer);
      this.interviewTransitionTimer = undefined;
    }
    this.interviewIntroPending = false;
    this.previousInterviewPresentationPhase = undefined;
    await this.coordinator.dispatch({ type: 'CLOSE_INTERVIEW' });
  }

  private async openInterview(): Promise<void> {
    const interview = this.coordinator.state().activeInterview;
    if (!interview || this.interviewLoading) return;
    this.interviewLoading = true;
    this.interviewError = undefined;
    this.selectedInterviewChoice = undefined;
    this.interviewReviewOpen = false;
    this.render(this.coordinator.state());
    try {
      this.interviewView = interview.attemptId
        ? await this.interviews.getAttempt(interview.attemptId)
        : await this.interviews.startOrResume(interview.id);
      if (this.interviewView.attempt.status === 'active') {
        await this.coordinator.dispatch({ type: 'INTERVIEW_STARTED', attemptId: this.interviewView.attempt.id });
      } else {
        await this.recordInterviewCompletion(this.interviewView);
      }
      await this.loadInterviewHistory();
    } catch (error) {
      this.interviewError = error instanceof Error ? error.message : 'The interview could not be opened.';
    } finally {
      this.interviewLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async loadInterviewHistory(): Promise<void> {
    try {
      this.interviewAttempts = await this.interviews.listAttempts();
    } catch (error) {
      this.interviewError = error instanceof Error ? error.message : 'Interview history could not be loaded.';
    }
  }

  private async viewInterviewAttempt(attemptId: string): Promise<void> {
    if (this.interviewLoading) return;
    this.interviewLoading = true;
    this.interviewError = undefined;
    this.selectedInterviewChoice = undefined;
    this.interviewReviewOpen = false;
    this.render(this.coordinator.state());
    try {
      this.interviewView = await this.interviews.getAttempt(attemptId);
    } catch (error) {
      this.interviewError = error instanceof Error ? error.message : 'The interview result could not be opened.';
    } finally {
      this.interviewLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async submitInterviewAnswer(): Promise<void> {
    const view = this.interviewView;
    const question = view?.currentQuestion;
    const choiceId = this.selectedInterviewChoice;
    if (!view || !question || !choiceId || this.interviewSubmitting) return;
    this.interviewSubmitting = true;
    this.interviewError = undefined;
    this.render(this.coordinator.state());
    try {
      this.interviewView = await this.interviews.submitAnswer(
        view.attempt.id,
        question.key,
        choiceId,
        view.attempt.version,
        clientRequestId(),
      );
      this.selectedInterviewChoice = undefined;
      if (this.interviewView.result) this.interviewReviewOpen = false;
      await this.recordInterviewCompletion(this.interviewView);
      await this.loadInterviewHistory();
    } catch (error) {
      if (error instanceof InterviewApiError && error.code === 'STALE_INTERVIEW') {
        try {
          this.interviewView = await this.interviews.getAttempt(view.attempt.id);
          this.selectedInterviewChoice = undefined;
          this.interviewError = 'The interview changed in another tab. The current question has been restored.';
        } catch (refreshError) {
          this.interviewError = refreshError instanceof Error ? refreshError.message : error.message;
        }
      } else {
        this.interviewError = error instanceof Error ? error.message : 'The answer could not be submitted.';
      }
    } finally {
      this.interviewSubmitting = false;
      this.render(this.coordinator.state());
    }
  }

  private async recordInterviewCompletion(view: SafeInterviewAttemptView): Promise<void> {
    const result = view.result;
    if (!result) return;
    const active = this.coordinator.state().activeInterview;
    if (active) {
      await this.coordinator.dispatch({
        type: 'INTERVIEW_COMPLETED',
        attemptId: view.attempt.id,
        correctAnswers: result.correctAnswers,
        totalQuestions: result.totalQuestions,
        score: result.score,
      });
      const notification = this.notifications.get(active.notificationId);
      if (notification && notification.status !== 'completed') await this.notifications.markCompleted(active.notificationId);
    }
    if (view.invitation.applicationId) await this.loadCareerData(false);
  }

  private async openCareer(): Promise<void> {
    await this.coordinator.dispatch({ type: 'OPEN_CAREER' });
    await this.loadCareerData();
  }

  private async loadCareerData(renderLoading = true): Promise<void> {
    if (this.careerLoading) return;
    this.careerLoading = true;
    this.careerError = undefined;
    if (renderLoading) this.render(this.coordinator.state());
    try {
      const [vacancies, profile, progress, promotions, attempts, assignmentDelivery] = await Promise.all([
        this.careers.listVacancies(), this.careers.getProfile(), this.careers.getProgress(), this.careers.getPromotions(),
        this.interviews.listAttempts(), this.scenarios.getCareerAssignment(),
      ]);
      this.careerVacancies = vacancies;
      this.careerProfile = profile;
      this.careerProgress = progress;
      this.promotionOverview = promotions;
      this.interviewAttempts = attempts;
      await this.syncCareerNotifications(profile);
      await this.syncPromotionNotifications(promotions);
      await this.syncCareerAssignment(assignmentDelivery, profile);
    } catch (error) {
      this.careerError = error instanceof Error ? error.message : 'Career information could not be loaded.';
    } finally {
      this.careerLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async syncPromotionNotifications(overview: PromotionOverviewView): Promise<void> {
    for (const notice of overview.notifications) {
      await this.notifications.add({
        id: notice.id, kind: 'promotion', status: 'unread', subject: notice.title,
        preview: notice.message, body: notice.message,
        sender: { id: 'career-development', displayName: 'Career Development', role: 'Performance & Rewards' },
        receivedAt: notice.createdAt,
        relatedContent: { type: 'promotion', id: notice.promotionId, title: notice.title },
        actionType: 'open_career', actionStatus: notice.kind === 'declined' || notice.kind === 'accepted' || notice.kind === 'salary_effective' ? 'completed' : 'available',
        actions: [{ id: 'open-career', label: 'Open Career', route: { appId: 'career' } }],
      });
    }
  }

  private async respondToPromotion(promotionId: string, decision: 'accepted' | 'declined'): Promise<void> {
    const pending = this.promotionOverview?.pending;
    if (!pending || pending.id !== promotionId || this.promotionDecisionPending) return;
    this.promotionDecisionPending = true;
    this.careerError = undefined;
    this.render(this.coordinator.state());
    try {
      this.promotionOverview = decision === 'accepted'
        ? await this.careers.acceptPromotion(promotionId, pending.version, clientRequestId())
        : await this.careers.declinePromotion(promotionId, pending.version, clientRequestId());
      this.careerProfile = await this.careers.getProfile();
      this.financeOverview = await this.finance.getOverview();
      await this.syncPromotionNotifications(this.promotionOverview);
      await this.syncFinanceNotifications(this.financeOverview.notices);
    } catch (error) {
      this.careerError = error instanceof Error ? error.message : 'The promotion decision could not be saved.';
      try { this.promotionOverview = await this.careers.getPromotions(); } catch { /* keep the original error */ }
    } finally {
      this.promotionDecisionPending = false;
      this.render(this.coordinator.state());
    }
  }

  private async syncCareerAssignment(delivery: CareerAssignmentDelivery, profile = this.careerProfile): Promise<void> {
    const record = delivery.record;
    const assignment = delivery.assignment;
    if (!record || !assignment || !['offered', 'accepted', 'in_progress'].includes(record.status)) return;
    const notificationId = `career-assignment-${record.id}`;
    const accepted = record.status !== 'offered';
    const item: InboxItem = {
      id: notificationId,
      kind: 'work_assignment',
      status: accepted ? 'accepted' : 'unread',
      subject: `New ${titleCase(assignment.difficulty)} ${assignment.careerTrack === 'it-support' ? 'Support Ticket' : 'Assignment'} — ${assignment.title}`,
      preview: assignment.description,
      body: `${assignment.assignedBy.message} This ${assignment.difficulty} assignment is issued by ${profile?.currentEmployment?.company.name ?? 'your employer'}.`,
      sender: {
        id: `career-assignment-${record.companyId}`,
        displayName: profile?.currentEmployment?.company.name ?? 'Engineering Manager',
        role: assignment.assignedBy.role,
      },
      receivedAt: record.offeredAt,
      relatedContent: {
        type: 'work_assignment', id: assignment.id, title: assignment.title,
        category: assignment.category, difficulty: assignment.difficulty as AssignmentDifficulty,
        careerTrack: assignment.careerTrack,
        companyId: record.companyId, companyName: profile?.currentEmployment?.company.name,
        careerAssignmentId: record.id,
      },
      actionType: 'accept_assignment',
      actionStatus: accepted ? 'accepted' : 'available',
      actions: [{ id: 'accept', label: assignment.careerTrack === 'it-support' ? 'Accept Ticket' : 'Accept Assignment', route: { appId: 'tasks', assignmentId: assignment.id } }],
    };
    const stored = await this.notifications.add(item);
    const synchronized = accepted && stored.item.actionStatus !== 'accepted'
      ? await this.notifications.acceptAssignment(notificationId)
      : stored.item;
    const active = this.coordinator.state().activeAssignment;
    if (accepted && (!active || active.id !== assignment.id)) {
      await this.coordinator.dispatch({ type: 'ASSIGNMENT_ACCEPTED', item: synchronized });
    }
  }

  private async applyForJob(vacancyId: string): Promise<void> {
    if (this.careerLoading) return;
    this.careerLoading = true;
    this.careerError = undefined;
    this.render(this.coordinator.state());
    try {
      const application = await this.careers.apply(vacancyId);
      this.pendingCareerAction = undefined;
      this.selectedVacancyId = undefined;
      this.careerTab = 'applications';
      const profile = await this.careers.getProfile();
      this.careerProfile = profile;
      await this.syncCareerNotifications(profile);
      const synced = profile.applications.find((item) => item.id === application.id);
      if (synced?.invitation) this.selectedNotificationId = `interview-invitation-${synced.invitation.id}`;
    } catch (error) {
      this.careerError = error instanceof Error ? error.message : 'The application could not be submitted.';
    } finally {
      this.careerLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async processHiringDecision(applicationId: string): Promise<void> {
    if (this.careerLoading) return;
    this.careerLoading = true;
    this.careerError = undefined;
    this.render(this.coordinator.state());
    try {
      await this.careers.processDecision(applicationId);
      const profile = await this.careers.getProfile();
      this.careerProfile = profile;
      this.careerTab = 'applications';
      await this.syncCareerNotifications(profile);
    } catch (error) {
      this.careerError = error instanceof Error ? error.message : 'The hiring decision could not be processed.';
    } finally {
      this.careerLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async withdrawApplication(applicationId: string): Promise<void> {
    if (this.careerLoading) return;
    this.careerLoading = true;
    this.careerError = undefined;
    this.render(this.coordinator.state());
    try {
      await this.careers.withdraw(applicationId);
      this.careerProfile = await this.careers.getProfile();
      this.pendingCareerAction = undefined;
      await this.syncCareerNotifications(this.careerProfile);
    } catch (error) {
      this.careerError = error instanceof Error ? error.message : 'The application could not be withdrawn.';
    } finally {
      this.careerLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async acceptJobOffer(offerId: string): Promise<void> {
    if (this.careerLoading) return;
    this.careerLoading = true;
    this.careerError = undefined;
    this.render(this.coordinator.state());
    try {
      await this.careers.acceptOffer(offerId);
      this.careerProfile = await this.careers.getProfile();
      this.careerProgress = await this.careers.getProgress();
      this.promotionOverview = await this.careers.getPromotions();
      await this.syncPromotionNotifications(this.promotionOverview);
      await this.syncCareerAssignment(await this.scenarios.getCareerAssignment(), this.careerProfile);
      this.careerTab = 'profile';
      this.pendingCareerAction = undefined;
      await this.syncCareerNotifications(this.careerProfile);
    } catch (error) {
      this.careerError = error instanceof Error ? error.message : 'The job offer could not be accepted.';
    } finally {
      this.careerLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async declineJobOffer(offerId: string): Promise<void> {
    if (this.careerLoading) return;
    this.careerLoading = true;
    this.careerError = undefined;
    this.render(this.coordinator.state());
    try {
      await this.careers.declineOffer(offerId);
      this.careerProfile = await this.careers.getProfile();
      this.pendingCareerAction = undefined;
      this.careerTab = 'applications';
      await this.syncCareerNotifications(this.careerProfile);
    } catch (error) {
      this.careerError = error instanceof Error ? error.message : 'The job offer could not be declined.';
    } finally {
      this.careerLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async openInboxFromCareer(): Promise<void> {
    if (this.coordinator.state().mode === 'CAREER') await this.coordinator.dispatch({ type: 'CLOSE_CAREER' });
    await this.coordinator.dispatch({ type: 'OPEN_INBOX' });
  }

  private interviewNotification(invitation: NonNullable<SafeJobApplication['invitation']>): InboxItem {
    const difficulty: AssignmentDifficulty = invitation.configurationId === 'advanced' ? 'advanced'
      : invitation.configurationId === 'intermediate' ? 'intermediate' : 'beginner';
    return {
      id: `interview-invitation-${invitation.id}`,
      kind: 'interview_invitation', status: invitation.status === 'completed' ? 'completed' : 'unread',
      subject: `Technical Interview Invitation — ${invitation.positionTitle}`,
      preview: `${invitation.company.name} invited you to an onsite ${invitation.difficultyLabel.toLowerCase()} assessment.`,
      body: `Your application has been shortlisted by ${invitation.company.name}. Attend an onsite technical interview at ${invitation.location}. The assessment contains ${invitation.questionCount} questions. Accepting does not begin the interview or represent a hiring decision.`,
      sender: { id: `hr-${invitation.company.id}`, displayName: `HR Department — ${invitation.company.name}`, role: `${invitation.company.industry} · Talent Team` },
      receivedAt: invitation.createdAt,
      relatedContent: {
        type: 'interview_invitation', id: invitation.id, title: invitation.title,
        category: invitation.positionTitle, difficulty, interviewTrackId: invitation.trackId,
        configurationId: invitation.configurationId, companyId: invitation.company.id,
        companyName: invitation.company.name, companyIndustry: invitation.company.industry,
        companyTheme: invitation.company.visualTheme, interviewMode: invitation.interviewMode,
        interviewerName: invitation.company.interviewerName, location: invitation.location,
        interviewerCharacterId: invitation.interviewerCharacterId,
        applicationId: invitation.applicationId, vacancyId: invitation.vacancyId,
      },
      actionType: 'accept_interview',
      actionStatus: invitation.status === 'offered' ? 'available' : invitation.status === 'completed' ? 'completed' : 'accepted',
      actions: [{ id: 'accept', label: 'Accept Interview', route: { appId: 'interview', sessionId: invitation.id } }],
    };
  }

  private async syncCareerNotifications(profile: CareerProfileView): Promise<void> {
    for (const application of profile.applications) {
      await this.notifications.add({
        id: `career-application-${application.id}`, kind: 'job_application', status: 'unread',
        subject: `Application submitted — ${application.vacancy.positionTitle}`,
        preview: `${application.vacancy.company.name} received your application.`,
        body: `Application ${application.id} was submitted for ${application.vacancy.positionTitle}. The published interview requirement is ${application.vacancy.hiringThreshold}%.`,
        sender: { id: `careers-${application.vacancy.company.id}`, displayName: `${application.vacancy.company.name} Careers`, role: application.vacancy.company.industry },
        receivedAt: application.submittedAt,
        relatedContent: { type: 'job_application', id: application.id, applicationId: application.id, vacancyId: application.vacancyId, title: application.vacancy.positionTitle, companyName: application.vacancy.company.name, category: application.vacancy.positionTitle },
        actionType: 'view_application', actionStatus: 'available', actions: [{ id: 'view', label: 'Track Application', route: { appId: 'jobs', applicationId: application.id } }],
      });
      if (application.invitation) await this.notifications.add(this.interviewNotification(application.invitation));
      if (application.decision?.outcome === 'rejected') {
        await this.notifications.add({
          id: `career-decision-${application.decision.id}`, kind: 'job_application', status: 'unread',
          subject: `Application update — ${application.vacancy.positionTitle}`,
          preview: `${application.vacancy.company.name} has completed its hiring decision.`,
          body: application.decision.reason,
          sender: { id: `hr-${application.vacancy.company.id}`, displayName: `HR Department — ${application.vacancy.company.name}`, role: 'Talent Team' },
          receivedAt: application.decision.createdAt,
          relatedContent: { type: 'job_application', id: application.id, applicationId: application.id, vacancyId: application.vacancyId, title: application.vacancy.positionTitle, companyName: application.vacancy.company.name },
          actionType: 'view_application', actionStatus: 'available', actions: [{ id: 'view', label: 'View Decision', route: { appId: 'jobs', applicationId: application.id } }],
        });
      }
      if (application.offer) {
        await this.notifications.add({
          id: `career-offer-${application.offer.id}`, kind: 'job_offer', status: 'unread',
          subject: `Job Offer — ${application.vacancy.positionTitle}`,
          preview: `${application.vacancy.company.name} has issued a job offer.`,
          body: `You met the published hiring requirement for ${application.vacancy.positionTitle}. Review and explicitly accept or decline this offer. No salary terms are included in Phase 5.`,
          sender: { id: `hr-${application.vacancy.company.id}`, displayName: `HR Department — ${application.vacancy.company.name}`, role: 'Talent Team' },
          receivedAt: application.offer.issuedAt,
          relatedContent: { type: 'job_offer', id: application.offer.id, offerId: application.offer.id, applicationId: application.id, vacancyId: application.vacancyId, title: application.vacancy.positionTitle, companyName: application.vacancy.company.name },
          actionType: 'view_offer', actionStatus: application.offer.status === 'offered' ? 'available' : 'completed', actions: [{ id: 'view', label: 'View Offer', route: { appId: 'jobs', applicationId: application.id } }],
        });
      }
      if (application.status === 'hired' || application.status === 'offer_declined') {
        await this.notifications.add({
          id: `career-outcome-${application.id}-${application.status}`, kind: 'job_application', status: 'unread',
          subject: application.status === 'hired' ? `Welcome to ${application.vacancy.company.name}` : `Offer declined — ${application.vacancy.positionTitle}`,
          preview: application.status === 'hired' ? `Employment confirmed as ${application.vacancy.positionTitle}.` : 'No employment record was created.',
          body: application.status === 'hired'
            ? `Congratulations! You've joined ${application.vacancy.company.name} as ${application.vacancy.positionTitle}.`
            : `You declined the ${application.vacancy.positionTitle} offer. Other applications remain unaffected.`,
          sender: { id: `hr-${application.vacancy.company.id}`, displayName: `HR Department — ${application.vacancy.company.name}`, role: 'Talent Team' },
          receivedAt: application.updatedAt,
          relatedContent: { type: 'job_application', id: application.id, applicationId: application.id, vacancyId: application.vacancyId, title: application.vacancy.positionTitle, companyName: application.vacancy.company.name },
          actionType: 'view_application', actionStatus: 'completed', actions: [{ id: 'view', label: 'View Career', route: { appId: 'career' } }],
        });
      }
    }
  }

  private async openTechOS(): Promise<void> {
    await this.coordinator.dispatch({ type: 'OPEN_TECHOS' });
    if (this.coordinator.state().selectedTechOSApp === 'planner') void this.planner.refresh();
    if (this.coordinator.state().selectedTechOSApp === 'tasks') { void this.loadScenarioSessions(); void this.loadCareerData(false); }
    if (this.coordinator.state().selectedTechOSApp === 'jobs' || this.coordinator.state().selectedTechOSApp === 'career') void this.loadCareerData();
    if (this.coordinator.state().selectedTechOSApp === 'finance') void this.loadFinance();
  }

  private async selectTechOSApp(appId: TechOSAppId): Promise<void> {
    await this.coordinator.dispatch({ type: 'SELECT_TECHOS_APP', appId });
    if (appId === 'planner') void this.planner.refresh();
    if (appId === 'tasks') { void this.loadScenarioSessions(); void this.loadCareerData(false); }
    if (appId === 'jobs' || appId === 'career') void this.loadCareerData();
    if (appId === 'finance') void this.loadFinance();
  }

  private async openDailyPlanner(): Promise<void> {
    await this.coordinator.dispatch({ type: 'SELECT_TECHOS_APP', appId: 'planner' });
    if (this.coordinator.state().mode !== 'TECHOS') await this.coordinator.dispatch({ type: 'OPEN_TECHOS' });
    await this.planner.refresh();
  }

  private async openPlannerInbox(notificationId?: string): Promise<void> {
    if (notificationId) {
      this.selectedNotificationId = notificationId;
      try { await this.notifications.markRead(notificationId); } catch { /* trusted Inbox remains the source */ }
    }
    await this.selectTechOSApp('inbox');
  }

  private async openPlannerAssignment(): Promise<void> {
    const assignment = this.planner.snapshot().assignment;
    if (assignment.status === 'offered') {
      await this.openPlannerInbox(assignment.notificationId);
      return;
    }
    if (assignment.sessionId && (assignment.status === 'completed' || assignment.status === 'not_completed')) {
      await this.openPlannerResult(assignment.sessionId);
      return;
    }
    await this.selectTechOSApp('tasks');
    if (['accepted', 'in_progress'].includes(assignment.status)) await this.openTask();
  }

  private async openPlannerResult(sessionId: string): Promise<void> {
    this.planner.markResultReviewed(sessionId);
    await this.selectTechOSApp('tasks');
    await this.viewScenarioSession(sessionId);
  }

  private async openEndWorkday(): Promise<void> {
    if (!this.planner.requestEndWorkday()) {
      await this.planner.refresh();
      this.planner.requestEndWorkday();
    }
  }

  private async openFinance(): Promise<void> {
    if (this.coordinator.state().mode === 'INBOX') await this.coordinator.dispatch({ type: 'CLOSE_INBOX' });
    await this.coordinator.dispatch({ type: 'SELECT_TECHOS_APP', appId: 'finance' });
    await this.coordinator.dispatch({ type: 'OPEN_TECHOS' });
    await this.loadFinance();
  }

  private async loadFinance(renderLoading = true): Promise<void> {
    if (this.financeLoading) return;
    this.financeLoading = true;
    this.financeError = undefined;
    if (renderLoading) this.render(this.coordinator.state());
    try {
      this.financeOverview = await this.finance.getOverview();
      await this.syncFinanceNotifications(this.financeOverview.notices);
    } catch (error) {
      this.financeError = error instanceof Error ? error.message : 'Finance information could not be loaded.';
    } finally {
      this.financeLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async advanceGameDay(): Promise<void> {
    const result = await this.planner.confirmEndWorkday();
    const snapshot = this.planner.snapshot();
    if (snapshot.finance) this.financeOverview = snapshot.finance;
    if (result) {
      await this.syncFinanceNotifications(result.notices);
      await this.loadCareerData(false);
      await this.coordinator.dispatch({ type: 'TRUSTED_DATA_REFRESHED' });
    }
    this.render(this.coordinator.state());
  }

  private async syncFinanceNotifications(notices: FinanceNoticeView[]): Promise<void> {
    for (const notice of notices) {
      await this.notifications.add({
        id: notice.id, kind: 'finance_notice', status: 'unread', subject: notice.title,
        preview: notice.message, body: notice.message,
        sender: { id: 'techlife-finance', displayName: 'Tech Life Finance', role: 'Automated account notice' },
        receivedAt: notice.createdAt,
        relatedContent: { type: 'finance_notice', id: notice.id, title: notice.title },
        actionType: 'open_finance', actionStatus: 'available',
        actions: [{ id: 'open-finance', label: 'Open Finance', route: { appId: 'finance' } }],
      });
    }
  }

  private async openDevelopmentSelector(): Promise<void> {
    this.developmentSelectorOpen = true;
    this.developmentSelectorError = undefined;
    if (this.developmentAssignments || this.developmentSelectorLoading) {
      this.render(this.coordinator.state());
      return;
    }
    this.developmentSelectorLoading = true;
    this.render(this.coordinator.state());
    try {
      this.developmentAssignments = await this.scenarios.listAssignments();
    } catch (error) {
      this.developmentSelectorError = error instanceof Error ? error.message : 'Scenario metadata could not be loaded.';
    } finally {
      this.developmentSelectorLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async createDevelopmentOffer(scenarioId: string): Promise<void> {
    if (this.developmentSelectorLoading) return;
    this.developmentSelectorLoading = true;
    this.developmentSelectorError = undefined;
    this.render(this.coordinator.state());
    try {
      const offer = await this.scenarios.createDevelopmentOffer(scenarioId);
      const assignment = offer.assignment;
      const notification: InboxItem = {
        id: `dev-assignment-${offer.offerId}`,
        kind: 'work_assignment',
        status: 'unread',
        subject: `New Assignment — ${assignment.title}`,
        preview: assignment.description,
        body: `${assignment.assignedBy.message} ${assignment.description}`,
        sender: { id: 'development-assignment-desk', displayName: 'Assignment Desk', role: assignment.assignedBy.role },
        receivedAt: offer.offeredAt,
        relatedContent: {
          type: 'work_assignment',
          id: assignment.id,
          title: assignment.title,
          category: assignment.category,
          difficulty: assignment.difficulty as AssignmentDifficulty,
          careerTrack: assignment.careerTrack,
          developmentBypass: true,
        },
        actionType: 'accept_assignment',
        actionStatus: 'available',
        actions: [{ id: 'accept', label: 'Accept Assignment', route: { appId: 'tasks', assignmentId: assignment.id } }],
      };
      await this.notifications.add(notification);
      this.selectedNotificationId = notification.id;
      this.inboxCategory = 'all';
      this.developmentSelectorOpen = false;
    } catch (error) {
      this.developmentSelectorError = error instanceof Error ? error.message : 'The development assignment could not be created.';
    } finally {
      this.developmentSelectorLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async loadScenarioSessions(): Promise<void> {
    if (this.sessionListLoading) return;
    this.sessionListLoading = true;
    this.sessionListError = undefined;
    try {
      this.scenarioSessions = await this.scenarios.listSessions();
    } catch (error) {
      this.sessionListError = error instanceof Error ? error.message : 'Task history could not be loaded.';
    } finally {
      this.sessionListLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private async viewScenarioSession(sessionId: string): Promise<void> {
    this.taskDetailOpen = true;
    this.taskLoading = true;
    this.scenarioView = undefined;
    this.taskError = undefined;
    this.render(this.coordinator.state());
    try {
      this.scenarioView = await this.scenarios.getSession(sessionId);
    } catch (error) {
      this.taskError = error instanceof Error ? error.message : 'The saved task could not be opened.';
    } finally {
      this.taskLoading = false;
      this.render(this.coordinator.state());
    }
  }

  private upsertScenarioSession(view: SafeScenarioView): void {
    if (!this.scenarioSessions) return;
    this.scenarioSessions = [view, ...this.scenarioSessions.filter((candidate) => candidate.session.id !== view.session.id)];
  }

  private async openTask(): Promise<void> {
    const assignment = this.coordinator.state().activeAssignment;
    if (!assignment || this.taskLoading) return;
    this.taskDetailOpen = true;
    this.taskLoading = true;
    this.scenarioView = undefined;
    this.taskError = undefined;
    this.taskNotice = undefined;
    this.render(this.coordinator.state());
    try {
      if (assignment.status === 'completed') {
        this.scenarioSessions ??= await this.scenarios.listSessions();
        const sessionId = completedScenarioSessionId(this.scenarioSessions, assignment.id);
        if (!sessionId) throw new Error('The completed assignment result could not be found.');
        this.scenarioView = await this.scenarios.getSession(sessionId);
      } else {
        this.scenarioView = await this.scenarios.startOrResume(assignment.id, assignment.developmentBypass);
      }
      this.upsertScenarioSession(this.scenarioView);
      this.taskLoading = false;
      if (assignment.status !== 'completed') {
        await this.coordinator.dispatch({ type: 'SCENARIO_SESSION_STARTED', sessionId: this.scenarioView.session.id });
        await this.recordCompletion(this.scenarioView);
      }
    } catch (error) {
      this.taskLoading = false;
      this.taskError = error instanceof Error ? error.message : 'The assignment could not be opened.';
    }
    this.render(this.coordinator.state());
  }

  private async submitDecision(actionId: string): Promise<void> {
    const view = this.scenarioView;
    if (!view?.currentObjective || this.decisionPending) return;
    this.decisionPending = true;
    this.taskError = undefined;
    this.taskNotice = undefined;
    this.render(this.coordinator.state());
    try {
      this.scenarioView = await this.scenarios.submitDecision(
        view.session.id,
        actionId,
        view.session.version,
        clientRequestId(),
      );
      this.upsertScenarioSession(this.scenarioView);
      await this.recordCompletion(this.scenarioView);
      if (this.scenarioView.completion) this.careerProgress = await this.careers.getProgress();
    } catch (error) {
      if (error instanceof ScenarioApiError && error.code === 'STALE_SESSION') {
        try {
          this.scenarioView = await this.scenarios.getSession(view.session.id);
          this.upsertScenarioSession(this.scenarioView);
          this.taskNotice = 'The task changed in another request, so the latest step has been restored.';
        } catch (refreshError) {
          this.taskError = refreshError instanceof Error ? refreshError.message : error.message;
        }
      } else {
        this.taskError = error instanceof Error ? error.message : 'Your decision could not be submitted.';
      }
    } finally {
      this.decisionPending = false;
      this.render(this.coordinator.state());
    }
  }

  private async recordCompletion(view: SafeScenarioView): Promise<void> {
    const completion = view.completion;
    if (!completion) return;
    await this.coordinator.dispatch({
      type: 'SCENARIO_COMPLETED',
      sessionId: view.session.id,
      outcomeId: completion.outcomeId,
      tierId: completion.tierId,
      totalScore: completion.performance.totalScore,
      totalTimeMinutes: completion.performance.totalTimeMinutes,
    });
    const active = this.coordinator.state().activeAssignment;
    if (active?.notificationId) await this.notifications.markCompleted(active.notificationId);
    if (!active?.developmentBypass) {
      await this.syncCareerAssignment(await this.scenarios.getCareerAssignment());
      [this.careerProgress, this.promotionOverview] = await Promise.all([
        this.careers.getProgress(), this.careers.getPromotions(),
      ]);
      await this.syncPromotionNotifications(this.promotionOverview);
    }
    void this.planner.refresh();
  }

  private render(state: Readonly<TechLifeUiState>): void {
    if (!this.hudRegion || !this.overlayRegion) return;
    this.hudRegion.innerHTML = state.mode === 'OFFICE' ? this.renderHud(state) : '';
    const primaryOverlay = state.mode === 'INBOX'
      ? this.renderInboxModal()
      : state.mode === 'CAREER'
        ? this.renderCareerOverlay()
      : state.mode === 'TECHOS'
        ? this.renderTechOS(state)
        : state.mode === 'INTERVIEW_TRANSITION'
          ? this.renderInterviewTransition(state)
        : state.mode === 'INTERVIEW'
          ? isInterviewCompositionPreview() ? '' : this.renderInterview(state)
          : '';
    const endDay = this.planner.snapshot().endDay;
    this.overlayRegion.innerHTML = `${primaryOverlay}${endDay.phase !== 'idle' ? this.renderEndDayDialog() : ''}`;
    this.syncInterviewCanvasViewport();
    if (state.mode === 'INTERVIEW' && !this.interviewIntroPending && !this.interviewView && !this.interviewLoading) {
      queueMicrotask(() => void this.openInterview());
    }
    const presentationPhase: InterviewPresentationPhase | undefined = state.mode !== 'INTERVIEW'
      ? undefined
      : this.interviewIntroPending
        ? 'intro'
        : this.interviewSubmitting
          ? 'submitting'
          : this.interviewView?.result
            ? 'result'
            : this.interviewView?.currentQuestion
              ? 'question'
              : 'idle';
    if (presentationPhase && presentationPhase !== this.previousInterviewPresentationPhase) {
      this.previousInterviewPresentationPhase = presentationPhase;
      queueMicrotask(() => this.coordinator.presentInterviewPhase(presentationPhase));
    }
    if (this.previousMode !== state.mode) {
      this.previousMode = state.mode;
      queueMicrotask(() => this.root?.querySelector<HTMLElement>('[data-autofocus]')?.focus());
    }
  }

  private renderHud(state: Readonly<TechLifeUiState>): string {
    const unread = this.notifications.countUnread();
    const assignment = state.activeAssignment;
    const interview = state.activeInterview;
    const employment = this.careerProfile?.currentEmployment;
    const calendar = this.financeOverview?.calendar;
    const wfh3d = state.workstationId === 'wfh3d_laptop'
      || new URLSearchParams(window.location.search).get('scene') === 'wfh-3d';
    return `<aside class="tl-hud" aria-label="${wfh3d ? 'WFH status' : 'Office status'}">
      <button class="tl-hud-button" type="button" data-action="open-inbox" aria-label="Open Inbox, ${unread} unread messages">
        <span aria-hidden="true">✉</span><span>Inbox</span>${unread > 0 ? `<span class="tl-unread-count">${unread}</span>` : ''}
      </button>
      <button class="tl-hud-button tl-career-hud" type="button" data-action="open-career" aria-label="Open Job Board"><span aria-hidden="true">⌘</span><span>Jobs</span></button>
      ${calendar ? `<button class="tl-calendar-chip" type="button" data-action="open-planner" title="Open the WFH Daily Planner"><small>${escapeHtml(calendar.current.weekday.toUpperCase())}</small><strong>Y${calendar.current.year} · M${calendar.current.month} · D${calendar.current.day}</strong><span>Daily Planner →</span></button>` : ''}
      ${employment ? `<button class="tl-assignment-chip employment" type="button" data-action="open-career" title="Open Career Profile"><span><small>EMPLOYED</small>${escapeHtml(employment.company.name)} · ${escapeHtml(employment.positionTitle)}</span></button>` : ''}
      ${assignment ? `<div class="tl-assignment-chip${assignment.status === 'completed' ? ' completed' : ''}" title="${escapeHtml(assignment.title)}">${assignment.status === 'completed' ? '' : '<span class="pulse-dot"></span>'}<span><small>${assignment.status === 'completed' ? 'LATEST ASSIGNMENT' : 'ACTIVE ASSIGNMENT'}</small>${escapeHtml(assignment.title)}</span></div>` : '<div class="tl-assignment-chip muted"><span>No active assignment</span></div>'}
      ${interview ? `<button class="tl-assignment-chip interview tl-interview-objective" type="button" data-action="attend-interview" title="${escapeHtml(interview.title)}"><span class="pulse-dot"></span><span><small>${interview.status === 'completed' ? 'INTERVIEW RESULT READY' : 'EXTERNAL INTERVIEW · ONSITE'}</small>${escapeHtml(interview.companyName)} · ${escapeHtml(interview.positionTitle)}</span><b>${interview.status === 'completed' ? 'View result' : interview.status === 'in_progress' ? 'Resume' : 'Attend'} →</b></button>` : ''}
      ${state.workstationId ? `<button class="tl-primary compact" type="button" data-action="open-techos"><span aria-hidden="true">▣</span> Open TechOS</button>` : ''}
    </aside>`;
  }

  private renderEndDayDialog(): string {
    const snapshot = this.planner.snapshot();
    const overview = snapshot.finance;
    const endDay = snapshot.endDay;
    if (!overview) return `<div class="tl-day-modal" role="dialog" aria-modal="true"><section><h2>Calendar unavailable</h2><p>The trusted game date has not loaded.</p><button class="tl-primary" data-action="cancel-end-day">Close</button></section></div>`;
    if (endDay.phase !== 'summary') {
      const date = overview.calendar.current;
      const advancing = endDay.phase === 'advancing';
      const unresolved = endDay.phase === 'retry' || (endDay.phase === 'confirm' && endDay.pendingRequestId);
      const error = endDay.phase === 'retry' || endDay.phase === 'confirm' ? endDay.error : undefined;
      const assignment = snapshot.assignment;
      const unfinished = assignment.status === 'accepted' || assignment.status === 'in_progress';
      const offered = assignment.status === 'offered';
      return `<div class="tl-day-modal" role="dialog" aria-modal="true" aria-labelledby="tl-end-day-title" data-testid="end-workday-dialog"><section>
        <span class="tl-eyebrow">END WORKDAY · TRUSTED CALENDAR</span><h2 id="tl-end-day-title">End ${escapeHtml(date.weekday)}?</h2>
        <div class="tl-day-confirm-facts"><div><small>Current day</small><strong>Year ${date.year} · Month ${date.month} · Day ${date.day}</strong></div><div><small>Assignment</small><strong>${escapeHtml(titleCase(assignment.status))}${assignment.title ? ` · ${escapeHtml(assignment.title)}` : ''}</strong></div></div>
        ${unfinished ? '<div class="tl-task-alert warning"><strong>Unfinished work</strong><span>This accepted assignment will remain resumable. The Worker will decide the committed day classification.</span></div>' : ''}
        ${offered ? '<div class="tl-task-alert warning"><strong>Assignment waiting</strong><span>An offered assignment has not been accepted. Ending the day is still allowed; the Worker remains authoritative.</span></div>' : ''}
        ${!date.isWorkday ? '<div class="tl-task-alert"><strong>Non-Working Day</strong><span>Weekend days do not become normal paid workdays.</span></div>' : ''}
        ${error ? `<div class="tl-task-alert error"><strong>Advance not confirmed</strong><span>${escapeHtml(error)}</span></div>` : ''}
        ${unresolved ? '<p class="tl-idempotency-note">The original protected request is still pending. Retry reuses the same request ID and cannot silently create a second advance.</p>' : '<p>The Worker will classify the day and apply existing salary, payday, expense, and promotion rules exactly once.</p>'}
        <footer><button class="tl-ghost" type="button" data-action="cancel-end-day" ${advancing ? 'disabled' : ''}>Cancel</button><button class="tl-primary" type="button" data-action="confirm-end-day" ${advancing ? 'disabled' : ''} data-autofocus>${advancing ? 'Saving day…' : unresolved ? 'Retry protected request' : 'End Workday'}</button></footer>
      </section></div>`;
    }
    const result = endDay.result;
    const payrollPaid = result.payrolls.reduce((total, item) => total + item.paidSalarySen, 0);
    const monthChanged = result.from.year !== result.current.year || result.from.month !== result.current.month;
    return `<div class="tl-day-modal" role="dialog" aria-modal="true" aria-labelledby="tl-day-result-title" data-testid="workday-summary"><section class="result">
      <span class="tl-eyebrow">WORKDAY SUMMARY · COMMITTED</span><h2 id="tl-day-result-title">${escapeHtml(titleCase(result.daySummary.classification))}</h2>
      <p>${escapeHtml(result.from.label)} is complete. The trusted calendar is now ${escapeHtml(result.current.label)}.</p>
      <div class="tl-day-result-grid"><article><small>Salary accrued today</small><strong>${formatMoney(result.daySummary.accruedSalarySen)}</strong><span>${result.daySummary.paidEligible ? 'Worker marked paid eligible' : 'Not paid eligible'}</span></article><article><small>Recorded Career XP</small><strong>+${result.daySummary.careerXp}</strong><span>Displayed only; no reward mutation</span></article><article><small>Updated cash balance</small><strong>${formatMoney(result.balanceSen)}</strong><span>Committed ledger balance</span></article></div>
      ${payrollPaid > 0 ? `<div class="tl-finance-event success"><strong>Salary Received</strong><span>${formatMoney(payrollPaid)} actually credited for ${result.payrolls.map((item) => `Y${item.year} M${item.month}`).join(', ')}.</span></div>` : ''}
      ${result.expensesCreated.length ? `<div class="tl-workday-expenses"><strong>Monthly expenses</strong>${result.expensesCreated.map((item) => `<span>${escapeHtml(titleCase(item.category))}: ${formatMoney(item.paidAmountSen)} paid · ${formatMoney(item.remainingAmountSen)} outstanding</span>`).join('')}</div>` : ''}
      ${result.transactions.length ? `<div class="tl-workday-transactions"><strong>Committed transactions</strong>${result.transactions.map((item) => `<span>${escapeHtml(item.description)} <b>${formatMoney(item.amountSen)}</b></span>`).join('')}</div>` : ''}
      ${monthChanged ? `<div class="tl-finance-event"><strong>New calendar period</strong><span>Year ${result.from.year}, Month ${result.from.month}, Day ${result.from.day} → Year ${result.current.year}, Month ${result.current.month}, Day ${result.current.day}</span></div>` : ''}
      ${result.notices.map((notice) => `<div class="tl-finance-event ${notice.kind === 'salary_received' ? 'success' : ''}"><strong>${escapeHtml(notice.title)}</strong><span>${escapeHtml(notice.message)}</span></div>`).join('')}
      <footer><button class="tl-primary" type="button" data-action="cancel-end-day" data-autofocus>Continue to ${escapeHtml(result.current.weekday)}</button></footer>
    </section></div>`;
  }

  private renderCareerOverlay(): string {
    const employment = this.careerProfile?.currentEmployment;
    return `<div class="tl-overlay tl-career-overlay" role="dialog" aria-modal="true" aria-labelledby="tl-career-title">
      <section class="tl-career-shell">
        <header class="tl-career-header"><div><span class="tl-eyebrow">CAREER CENTER</span><h1 id="tl-career-title">Job Board</h1><p>${employment ? `${escapeHtml(employment.company.name)} · ${escapeHtml(employment.positionTitle)}` : 'Currently seeking an opportunity'}</p></div><button class="tl-icon-button" type="button" data-action="close-career" data-autofocus aria-label="Close Career Center">×</button></header>
        ${this.renderCareerContent(undefined, false)}
      </section>
    </div>`;
  }

  private renderCareerContent(forcedTab?: 'jobs' | 'applications' | 'profile', embedded = false): string {
    const tab = forcedTab ?? this.careerTab;
    if (this.careerLoading && (!this.careerVacancies || !this.careerProfile)) {
      return '<div class="tl-career-loading"><span class="tl-spinner"></span><h2>Loading Career Center</h2><p>Restoring persisted applications, offers, and employment…</p></div>';
    }
    if (this.careerError && (!this.careerVacancies || !this.careerProfile)) {
      return `<div class="tl-career-loading error"><span>!</span><h2>Career service unavailable</h2><p>${escapeHtml(this.careerError)}</p><button class="tl-primary" type="button" data-action="open-career">Try again</button></div>`;
    }
    const profile = this.careerProfile;
    const applications = profile?.applications ?? [];
    return `<div class="tl-career-app ${embedded ? 'embedded' : ''}">
      ${embedded ? '' : `<nav class="tl-career-tabs" aria-label="Career Center sections"><button type="button" data-action="select-career-tab" data-id="jobs" class="${tab === 'jobs' ? 'active' : ''}">Job Board</button><button type="button" data-action="select-career-tab" data-id="applications" class="${tab === 'applications' ? 'active' : ''}">Applications <span>${applications.length}</span></button><button type="button" data-action="select-career-tab" data-id="profile" class="${tab === 'profile' ? 'active' : ''}">Career Profile</button></nav>`}
      ${this.careerError ? `<div class="tl-task-alert error"><strong>Career update</strong><span>${escapeHtml(this.careerError)}</span></div>` : ''}
      ${this.careerLoading ? '<div class="tl-career-busy"><span class="tl-spinner"></span>Updating trusted career records…</div>' : ''}
      ${tab === 'jobs' ? this.renderJobBoard() : tab === 'applications' ? this.renderApplicationTracker() : this.renderCareerProfile()}
    </div>`;
  }

  private renderJobBoard(): string {
    const vacancies = this.careerVacancies ?? [];
    const applications = this.careerProfile?.applications ?? [];
    const companies = [...new Map(vacancies.map((vacancy) => [vacancy.company.id, vacancy.company])).values()];
    const filtered = vacancies.filter((vacancy) => {
      const application = applications.find((candidate) => candidate.vacancyId === vacancy.id);
      return (this.careerTrackFilter === 'all' || vacancy.trackId === this.careerTrackFilter)
        && (this.careerLevelFilter === 'all' || vacancy.jobLevel === this.careerLevelFilter)
        && (this.careerCompanyFilter === 'all' || vacancy.company.id === this.careerCompanyFilter)
        && (this.careerStatusFilter === 'all'
          || (this.careerStatusFilter === 'not_applied' ? !application : application?.status === this.careerStatusFilter));
    });
    const selected = vacancies.find((vacancy) => vacancy.id === this.selectedVacancyId);
    if (selected) return this.renderVacancyDetail(selected, applications.find((application) => application.vacancyId === selected.id));
    return `<div class="tl-job-board">
      <header class="tl-job-board-summary"><div><span class="tl-eyebrow">OPEN OPPORTUNITIES</span><h2>Find your next role</h2><p>Every listing uses a published, deterministic technical-interview threshold.</p></div><div><strong>${filtered.length}</strong><span>matching vacancies</span></div></header>
      <div class="tl-job-filters">
        <label>Career track<select data-action="career-track-filter"><option value="all">All tracks</option><option value="dotnet-developer"${this.careerTrackFilter === 'dotnet-developer' ? ' selected' : ''}>.NET Developer</option><option value="it-support"${this.careerTrackFilter === 'it-support' ? ' selected' : ''}>IT Support</option></select></label>
        <label>Job level<select data-action="career-level-filter"><option value="all">All levels</option><option value="entry-level"${this.careerLevelFilter === 'entry-level' ? ' selected' : ''}>Entry level</option></select></label>
        <label>Company<select data-action="career-company-filter"><option value="all">All companies</option>${companies.map((company) => `<option value="${escapeHtml(company.id)}"${this.careerCompanyFilter === company.id ? ' selected' : ''}>${escapeHtml(company.name)}</option>`).join('')}</select></label>
        <label>Application status<select data-action="career-status-filter"><option value="all">Any status</option><option value="not_applied"${this.careerStatusFilter === 'not_applied' ? ' selected' : ''}>Not applied</option><option value="interview_invited"${this.careerStatusFilter === 'interview_invited' ? ' selected' : ''}>Interview invited</option><option value="offer_issued"${this.careerStatusFilter === 'offer_issued' ? ' selected' : ''}>Offer issued</option><option value="hired"${this.careerStatusFilter === 'hired' ? ' selected' : ''}>Hired</option><option value="rejected"${this.careerStatusFilter === 'rejected' ? ' selected' : ''}>Rejected</option></select></label>
      </div>
      <div class="tl-vacancy-grid">${filtered.length ? filtered.map((vacancy) => {
        const application = applications.find((candidate) => candidate.vacancyId === vacancy.id);
        return `<article class="tl-vacancy-card theme-${escapeHtml(vacancy.company.visualTheme)}"><header><span>${escapeHtml(vacancy.company.name)}</span>${application ? `<b>${escapeHtml(titleCase(application.status))}</b>` : '<b>Open</b>'}</header><div><small>${escapeHtml(vacancy.company.industry)}</small><h3>${escapeHtml(vacancy.positionTitle)}</h3><p>${escapeHtml(vacancy.description)}</p></div><dl><div><dt>Track</dt><dd>${escapeHtml(vacancy.careerTrack)}</dd></div><div><dt>Level</dt><dd>${escapeHtml(titleCase(vacancy.jobLevel))}</dd></div><div><dt>Requirement</dt><dd>${vacancy.hiringThreshold}% interview</dd></div></dl><footer><span>${vacancy.requiredSkills.slice(0, 2).map((skill) => `<i>${escapeHtml(skill)}</i>`).join('')}</span><button class="tl-primary" type="button" data-action="view-job" data-id="${escapeHtml(vacancy.id)}">View Details</button></footer></article>`;
      }).join('') : '<div class="tl-empty-state"><span>⌘</span><h2>No matching vacancies</h2><p>Adjust the filters to see other entry-level roles.</p></div>'}</div>
    </div>`;
  }

  private renderVacancyDetail(vacancy: SafeJobVacancy, application?: SafeJobApplication): string {
    const confirming = this.pendingCareerAction?.type === 'apply' && this.pendingCareerAction.id === vacancy.id;
    return `<div class="tl-vacancy-detail"><button class="tl-ghost" type="button" data-action="back-job-board">← Job Board</button>
      <header class="theme-${escapeHtml(vacancy.company.visualTheme)}"><div><span class="tl-eyebrow">${escapeHtml(vacancy.company.industry)} · ${escapeHtml(titleCase(vacancy.jobLevel))}</span><h2>${escapeHtml(vacancy.positionTitle)}</h2><p>${escapeHtml(vacancy.company.name)}</p></div><span class="tl-company-mark">${escapeHtml(vacancy.company.name.slice(0, 1))}</span></header>
      <div class="tl-vacancy-detail-grid"><main><section><h3>About the role</h3><p>${escapeHtml(vacancy.description)}</p></section><section><h3>Required skills</h3><ul>${vacancy.requiredSkills.map((skill) => `<li>✓ ${escapeHtml(skill)}</li>`).join('')}</ul></section></main><aside><h3>Interview configuration</h3><dl><div><dt>Career track</dt><dd>${escapeHtml(vacancy.careerTrack)}</dd></div><div><dt>Assessment</dt><dd>10 questions · Entry Level</dd></div><div><dt>Hiring requirement</dt><dd>${vacancy.hiringThreshold}%</dd></div><div><dt>Screening</dt><dd>Eligible submissions receive an invitation</dd></div></dl><small>Meeting the requirement may qualify you for an offer. Employment begins only after explicit offer acceptance.</small></aside></div>
      ${application ? `<div class="tl-application-existing"><span>Application already submitted</span><strong>${escapeHtml(titleCase(application.status))}</strong><button class="tl-ghost" type="button" data-action="select-career-tab" data-id="applications">Open Application Tracker</button></div>`
        : confirming ? `<section class="tl-career-confirm"><div><span>Confirm application</span><h3>Apply to ${escapeHtml(vacancy.company.name)}?</h3><p>This uses your fictional local candidate profile. No résumé or personal data is uploaded.</p></div><footer><button class="tl-ghost" type="button" data-action="cancel-career-action">Cancel</button><button class="tl-primary" type="button" data-action="confirm-apply-job" data-id="${escapeHtml(vacancy.id)}" ${this.careerLoading ? 'disabled' : ''}>Submit Application</button></footer></section>`
          : `<footer class="tl-vacancy-actions"><button class="tl-primary" type="button" data-action="apply-job" data-id="${escapeHtml(vacancy.id)}">Apply for this role</button></footer>`}
    </div>`;
  }

  private renderApplicationTracker(): string {
    const applications = this.careerProfile?.applications ?? [];
    if (!applications.length) return '<div class="tl-empty-state"><span>⌘</span><h2>No applications yet</h2><p>Browse the Job Board and submit an application to begin your career loop.</p><button class="tl-primary" type="button" data-action="select-career-tab" data-id="jobs">Browse Jobs</button></div>';
    return `<div class="tl-application-tracker"><header><div><span class="tl-eyebrow">APPLICATION TRACKER</span><h2>Your applications</h2></div><strong>${applications.length} total</strong></header><div>${applications.map((application) => this.renderApplicationCard(application)).join('')}</div></div>`;
  }

  private renderApplicationCard(application: SafeJobApplication): string {
    const decision = application.decision;
    const offer = application.offer;
    const declineConfirm = offer && this.pendingCareerAction?.type === 'decline' && this.pendingCareerAction.id === offer.id;
    const withdrawConfirm = this.pendingCareerAction?.type === 'withdraw' && this.pendingCareerAction.id === application.id;
    const progress = ['interview_invited', 'interview_accepted', 'interview_in_progress', 'interview_completed', 'offer_issued', 'hired'];
    const progressIndex = progress.indexOf(application.status);
    const action = application.nextAction === 'process_decision'
      ? `<button class="tl-primary" type="button" data-action="process-hiring-decision" data-id="${escapeHtml(application.id)}">Process Hiring Decision</button>`
      : application.nextAction === 'accept_interview' || application.nextAction === 'attend_interview' || application.nextAction === 'resume_interview'
        ? `<button class="tl-primary" type="button" data-action="career-open-inbox">${application.nextAction === 'accept_interview' ? 'Open Invitation' : application.nextAction === 'resume_interview' ? 'Resume Interview' : 'Attend Interview'}</button>${application.status === 'interview_invited' ? `<button class="tl-ghost danger" type="button" data-action="withdraw-application" data-id="${escapeHtml(application.id)}">Withdraw</button>` : ''}`
        : offer?.status === 'offered'
          ? `<button class="tl-primary" type="button" data-action="accept-job-offer" data-id="${escapeHtml(offer.id)}">Accept Offer</button><button class="tl-ghost danger" type="button" data-action="decline-job-offer" data-id="${escapeHtml(offer.id)}">Decline</button>` : '';
    return `<article class="tl-application-card status-${escapeHtml(application.status)}"><header><div><small>${escapeHtml(application.vacancy.company.name)} · ${escapeHtml(application.vacancy.careerTrack)}</small><h3>${escapeHtml(application.vacancy.positionTitle)}</h3><span>Applied ${new Date(application.submittedAt).toLocaleDateString()}</span></div><b>${escapeHtml(titleCase(application.status))}</b></header>
      <div class="tl-application-progress" aria-label="Application progress">${['Applied', 'Invited', 'Interview', 'Decision', 'Offer', 'Employed'].map((label, index) => `<span class="${index <= Math.max(0, progressIndex + 1) ? 'complete' : ''}"><i>${index + 1}</i>${label}</span>`).join('')}</div>
      ${application.interview?.result ? `<div class="tl-application-result"><span>Technical evaluation</span><strong>${application.interview.result.percentage}% · ${escapeHtml(application.interview.result.evaluation.label)}</strong><small>Published hiring requirement: ${application.vacancy.hiringThreshold}%</small></div>` : ''}
      ${decision ? `<div class="tl-hiring-decision ${escapeHtml(decision.outcome)}"><span>${decision.outcome === 'offer' ? 'Hiring requirement met' : 'Application not selected'}</span><p>${escapeHtml(decision.reason)}</p></div>` : ''}
      ${offer ? `<div class="tl-offer-summary"><div><span>Job offer</span><strong>${escapeHtml(application.vacancy.company.name)} · ${escapeHtml(application.vacancy.positionTitle)}</strong><small>Status: ${escapeHtml(titleCase(offer.status))} · ${formatMoney(offer.monthlySalarySen ?? application.vacancy.monthlySalarySen)} per game month</small></div></div>` : ''}
      ${declineConfirm ? `<section class="tl-career-confirm inline"><div><span>Decline this offer?</span><p>No employment record will be created. Other applications remain available.</p></div><footer><button class="tl-ghost" type="button" data-action="cancel-career-action">Keep Offer</button><button class="tl-ghost danger" type="button" data-action="confirm-decline-offer" data-id="${escapeHtml(offer!.id)}">Confirm Decline</button></footer></section>`
        : withdrawConfirm ? `<section class="tl-career-confirm inline"><div><span>Withdraw this application?</span><p>The linked invitation will expire and this application cannot continue.</p></div><footer><button class="tl-ghost" type="button" data-action="cancel-career-action">Keep Application</button><button class="tl-ghost danger" type="button" data-action="confirm-withdraw-application" data-id="${escapeHtml(application.id)}">Confirm Withdrawal</button></footer></section>`
          : `<footer>${action}</footer>`}
    </article>`;
  }

  private renderCareerProfile(): string {
    const profile = this.careerProfile;
    if (!profile) return '<div class="tl-empty-state"><h2>Career profile unavailable</h2></div>';
    const employment = profile.currentEmployment;
    const promotedCareer = this.promotionOverview?.career;
    const currentPosition = promotedCareer?.positionTitle ?? employment?.positionTitle;
    const currentSalary = promotedCareer?.currentSalarySen ?? profile.finance?.currentMonthlySalarySen;
    return `<div class="tl-career-profile"><header><div><span class="tl-eyebrow">PLAYER CAREER PROFILE</span><h2>${currentPosition ? escapeHtml(currentPosition) : 'Open to work'}</h2><p>${employment ? escapeHtml(employment.company.name) : 'No current employer'}</p></div><span class="tl-employment-state ${profile.employmentStatus}">${escapeHtml(titleCase(profile.employmentStatus))}</span></header>
      ${employment ? `<section class="tl-current-employment theme-${escapeHtml(employment.company.visualTheme)}"><div><span>${escapeHtml(employment.company.industry)}</span><h3>${escapeHtml(employment.company.name)}</h3><p>${escapeHtml(currentPosition)}</p></div><dl><div><dt>Career track</dt><dd>${escapeHtml(employment.careerTrack)}</dd></div><div><dt>Career level</dt><dd>${escapeHtml(promotedCareer?.level.title ?? 'Initializing…')}</dd></div><div><dt>Salary</dt><dd>${currentSalary === undefined ? 'Loading…' : `${formatMoney(currentSalary)} / month`}</dd></div><div><dt>Game start date</dt><dd>${escapeHtml(profile.finance?.employmentStartGameDate ?? 'Current game date')}</dd></div><div><dt>Next payday</dt><dd>${escapeHtml(profile.finance?.nextPayday ?? 'Loading…')}</dd></div></dl></section>` : '<section class="tl-current-employment empty"><h3>Not currently employed</h3><p>Applications and legacy interview history remain available without inventing prior employment.</p></section>'}
      <div class="tl-profile-metrics"><article><small>Applications</small><strong>${profile.applications.length}</strong></article><article><small>Completed interviews</small><strong>${profile.completedInterviews}</strong></article><article><small>Employment records</small><strong>${profile.employmentHistory.length}</strong></article></div>
      ${this.renderPromotionDashboard()}
      ${this.renderCareerProgress()}
      <section class="tl-work-availability ${profile.workAvailability.workScenariosAvailable ? 'available' : ''}"><span>Daily work availability</span><p>${escapeHtml(profile.workAvailability.message)}</p>${profile.workAvailability.workScenariosAvailable ? '<button class="tl-primary" type="button" data-action="close-career">Start Working</button>' : ''}</section>
      <section class="tl-employment-history"><div class="tl-panel-kicker"><span>Employment history</span><b>${profile.employmentHistory.length} record${profile.employmentHistory.length === 1 ? '' : 's'}</b></div>${profile.employmentHistory.length ? profile.employmentHistory.map((item) => `<article><div><strong>${escapeHtml(item.company.name)}</strong><span>${escapeHtml(item.positionTitle)}</span></div><small>${new Date(item.startedAt).toLocaleDateString()}${item.endedAt ? ` — ${new Date(item.endedAt).toLocaleDateString()}` : ' — Current'}</small></article>`).join('') : '<p>No historical employment has been fabricated from legacy interviews or scenarios.</p>'}</section>
    </div>`;
  }

  private renderPromotionDashboard(): string {
    const overview = this.promotionOverview;
    if (!overview) return '<section class="tl-promotion-dashboard"><p>Promotion progress is loading from trusted Worker records…</p></section>';
    if (!overview.career) return `<section class="tl-promotion-dashboard empty"><div class="tl-panel-kicker"><span>Career Promotion</span><b>${escapeHtml(overview.policyVersion)}</b></div><p>${escapeHtml(overview.eligibility.message)}</p></section>`;
    const eligibility = overview.eligibility;
    const proposal = overview.pending;
    return `<section class="tl-promotion-dashboard" aria-label="Career promotion progress">
      <div class="tl-panel-kicker"><span>Promotion Progress</span><b>${escapeHtml(overview.policyVersion)}</b></div>
      <header><div><small>Current career level</small><strong>${escapeHtml(overview.career.level.title)}</strong><span>${formatMoney(overview.career.currentSalarySen)} per game month</span></div><div><small>Next career level</small><strong>${escapeHtml(eligibility.nextLevel?.title ?? 'Highest implemented level')}</strong><span class="status-${escapeHtml(eligibility.status)}">${escapeHtml(titleCase(eligibility.status))}</span></div></header>
      <p class="tl-promotion-message">${escapeHtml(eligibility.message)}</p>
      ${eligibility.requirements.length ? `<div class="tl-promotion-requirements">${eligibility.requirements.map((item) => `<article class="${item.satisfied ? 'complete' : ''}"><i>${item.satisfied ? '✓' : '○'}</i><span><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(String(item.current))} / ${escapeHtml(String(item.required))}</small></span></article>`).join('')}</div>` : ''}
      ${proposal ? `<section class="tl-promotion-proposal"><div><span class="tl-eyebrow">PENDING PROMOTION · ${escapeHtml(proposal.policyVersion)}</span><h3>${escapeHtml(proposal.currentPositionTitle)} → ${escapeHtml(proposal.proposedPositionTitle)}</h3><p>${formatMoney(proposal.currentSalarySen)} → <strong>${formatMoney(proposal.proposedSalarySen)}</strong> per game month</p><small>Salary effective ${escapeHtml(proposal.effectiveGameDate)}. Existing accrual and payroll remain unchanged.</small></div><footer><button class="tl-ghost danger" type="button" data-action="decline-promotion" data-id="${escapeHtml(proposal.id)}" ${this.promotionDecisionPending ? 'disabled' : ''}>Decline</button><button class="tl-primary" type="button" data-action="accept-promotion" data-id="${escapeHtml(proposal.id)}" ${this.promotionDecisionPending ? 'disabled' : ''}>${this.promotionDecisionPending ? 'Saving…' : 'Accept Promotion'}</button></footer></section>` : ''}
      <section class="tl-promotion-history"><div class="tl-panel-kicker"><span>Promotion History</span><b>${overview.history.length} accepted</b></div>${overview.history.length ? overview.history.map((item) => `<article><div><strong>${escapeHtml(item.previousPositionTitle)} → ${escapeHtml(item.newPositionTitle)}</strong><span>${formatMoney(item.previousSalarySen)} → ${formatMoney(item.newSalarySen)}</span></div><small>Accepted ${escapeHtml(item.acceptedGameDate)}<br>Salary effective ${escapeHtml(item.effectiveGameDate)}</small></article>`).join('') : '<p>No accepted promotions yet.</p>'}</section>
    </section>`;
  }

  private renderCareerProgress(): string {
    const progress = this.careerProgress;
    if (!progress) return '<section class="tl-career-dashboard"><p>Career progression is loading from the trusted Worker…</p></section>';
    const employee = progress.currentEmploymentPerformance;
    const rating = employee?.overallRating;
    const work = progress.workProgress;
    const relevantSkillIds = new Set(progress.careerRelevantSkillIds);
    const relevantSkills = progress.skills.filter((skill) => relevantSkillIds.has(skill.id));
    const historicalSkills = progress.skills.filter((skill) => !relevantSkillIds.has(skill.id) && skill.xp > 0);
    const unlockPercent = Math.min(100, Math.round((work.intermediateUnlock.completed / work.intermediateUnlock.required) * 100));
    return `<section class="tl-career-dashboard" aria-label="Career Progress Dashboard">
      <div class="tl-panel-kicker"><span>Career Progress Dashboard</span><b>${escapeHtml(progress.rewardPolicyVersion)}</b></div>
      <div class="tl-progress-overview"><article><small>Total career XP</small><strong>${progress.totalXp}</strong><span>Overall XP level ${progress.overallLevel}</span></article><article><small>Rewarded assignments</small><strong>${progress.completedAssignments}</strong><span>Exactly-once career completions</span></article><article><small>Current performance</small><strong>${rating ?? '—'}${rating === undefined ? '' : '<em>/100</em>'}</strong><span>${employee ? `${employee.successfulAssignments} successful · ${employee.failedAssignments} unsuccessful` : 'No eligible work for this employer yet'}</span></article></div>
      <div class="tl-progress-availability">${escapeHtml(progress.availability.message)}</div>
      <section class="tl-work-progress"><div class="tl-panel-kicker"><span>Work Progress</span><b>${!work.intermediate.available ? 'Intermediate content not authored' : work.intermediate.unlocked ? 'Intermediate unlocked' : `${work.intermediateUnlock.completed}/${work.intermediateUnlock.required} to unlock`}</b></div>
        <div class="tl-work-progress-grid"><article><header><span>Beginner</span><b>${work.beginner.completed}/${work.beginner.total}</b></header><div class="tl-skill-bar"><i style="width:${Math.round((work.beginner.completed / work.beginner.total) * 100)}%"></i></div><small>${work.beginner.remaining} unattempted assignment${work.beginner.remaining === 1 ? '' : 's'}</small></article>
        <article class="${work.intermediate.unlocked ? 'unlocked' : 'locked'}"><header><span>Intermediate</span><b>${work.intermediate.completed}/${work.intermediate.total}</b></header><div class="tl-skill-bar"><i style="width:${work.intermediate.available ? work.intermediate.unlocked && work.intermediate.total > 0 ? Math.round((work.intermediate.completed / work.intermediate.total) * 100) : unlockPercent : 0}%"></i></div><small>${!work.intermediate.available ? 'Unavailable in this milestone · no fictional assignments will repeat' : work.intermediate.unlocked ? `${work.intermediate.remaining} unattempted assignments` : `Locked · ${work.intermediateUnlock.required - work.intermediateUnlock.completed} more successful beginner assignments`}</small></article></div>
        <footer><span>Current difficulty <b>${escapeHtml(titleCase(work.currentAssignmentDifficulty ?? 'none'))}</b></span><span>Eligible assignments remaining <b>${work.remainingEligibleAssignments}</b></span></footer>
      </section>
      <section class="tl-skill-dashboard"><div class="tl-panel-kicker"><span>Career-relevant technical skills</span><b>Current track</b></div><div>${relevantSkills.map((skill) => `<article><header><div><strong>${escapeHtml(skill.name)}</strong><span>${escapeHtml(skill.designation)}</span></div><b>Level ${skill.level}</b></header><div class="tl-skill-bar"><i style="width:${skill.progressPercent}%"></i></div><footer><span>${skill.xp} skill XP</span><span>${skill.nextLevelXp === null ? 'Maximum level' : `${skill.currentLevelXp}/100 to next level`}</span></footer></article>`).join('')}</div>${historicalSkills.length ? `<details><summary>Lifetime skills from previous career tracks (${historicalSkills.length})</summary><div>${historicalSkills.map((skill) => `<article><header><div><strong>${escapeHtml(skill.name)}</strong><span>${escapeHtml(skill.designation)}</span></div><b>Level ${skill.level}</b></header><div class="tl-skill-bar"><i style="width:${skill.progressPercent}%"></i></div><footer><span>${skill.xp} skill XP</span><span>Preserved lifetime history</span></footer></article>`).join('')}</div></details>` : ''}</section>
      <section class="tl-performance-dashboard"><div class="tl-panel-kicker"><span>Employee performance</span><b>Quality, not XP</b></div>${employee?.completedAssignments ? `<div class="tl-performance-summary"><article><small>Overall</small><strong>${employee.overallRating}/100</strong></article><article><small>Recent 5</small><strong>${employee.recentRating}/100</strong></article><article><small>Best</small><strong>${employee.bestRating}/100</strong></article><article><small>Average time</small><strong>${employee.averageTimeMinutes} min</strong></article></div>` : '<p>No reward-eligible assignment has been completed for the current employer. Lifetime XP and skills remain preserved.</p>'}</section>
      <section class="tl-recent-career-activity"><div class="tl-panel-kicker"><span>Recent career rewards</span><b>${progress.recentRewards.length} shown</b></div>${progress.recentRewards.length ? progress.recentRewards.slice(0, 5).map((reward) => `<article><div><small>${escapeHtml(reward.scenarioId)} · ${escapeHtml(titleCase(reward.tierId))}</small><strong>${escapeHtml(reward.scenarioTitle)}</strong><span>${new Date(reward.createdAt).toLocaleString()}</span></div><div><b>+${reward.careerXp} XP</b><span>+${reward.skillXp} ${escapeHtml(reward.skillName)} XP</span><small>Performance ${reward.performanceRating}/100</small></div></article>`).join('') : '<p>No career rewards yet. Legacy and Scenario Lab completions are intentionally excluded.</p>'}</section>
    </section>`;
  }

  private renderInboxModal(): string {
    return `<div class="tl-overlay tl-inbox-overlay" role="dialog" aria-modal="true" aria-labelledby="tl-inbox-title">
      <section class="tl-inbox-shell">
        <header class="tl-panel-header">
          <div><span class="tl-eyebrow">COMMUNICATIONS</span><h1 id="tl-inbox-title">Inbox</h1></div>
          <button class="tl-icon-button" type="button" data-action="close-inbox" data-autofocus aria-label="Close Inbox">×</button>
        </header>
        ${this.renderInboxContent('office')}
      </section>
    </div>`;
  }

  private renderInboxContent(context: 'office' | 'techos'): string {
    const allItems = [...this.notifications.list()];
    const items = this.inboxCategory === 'all' ? allItems : allItems.filter((item) => item.kind === this.inboxCategory);
    const selected = items.find((item) => item.id === this.selectedNotificationId) ?? items[0];
    if (selected && !this.selectedNotificationId) this.selectedNotificationId = selected.id;
    return `<div class="tl-inbox-toolbar">
      <label>Category
        <select data-action="filter-category" aria-label="Filter Inbox category">
          ${Object.entries(CATEGORY_LABELS).map(([value, label]) => `<option value="${value}"${this.inboxCategory === value ? ' selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
      <div class="tl-inbox-toolbar-actions"><span>${items.length} message${items.length === 1 ? '' : 's'} · ${this.notifications.countUnread()} unread</span>${isDevelopmentHost() ? '<button class="tl-ghost compact" type="button" data-action="open-development-selector">Scenario Lab</button><button class="tl-ghost compact" type="button" data-action="open-interview-lab">Interview Lab</button>' : ''}</div>
    </div>
    ${this.inboxError ? `<div class="tl-inbox-error"><strong>Assignment not accepted</strong><span>${escapeHtml(this.inboxError)}</span></div>` : ''}
    ${this.developmentSelectorOpen ? this.renderDevelopmentSelector() : ''}
    ${this.interviewLabOpen ? this.renderInterviewLab() : ''}
    <div class="tl-inbox-layout ${context === 'techos' ? 'embedded' : ''}">
      <nav class="tl-message-list" aria-label="Messages">
        ${items.length ? items.map((item) => this.renderMessageRow(item, selected?.id === item.id)).join('') : '<p class="tl-empty">No messages in this category.</p>'}
      </nav>
      <article class="tl-message-detail">${selected ? this.renderMessageDetail(selected) : '<div class="tl-empty-state"><span>✉</span><p>Select a message to read it.</p></div>'}</article>
    </div>`;
  }

  private renderDevelopmentSelector(): string {
    return `<section class="tl-development-selector" aria-label="Development scenario selector">
      <header><div><span class="tl-eyebrow">LOCAL DEVELOPMENT ONLY</span><h2>Scenario Assignment Lab</h2><p>Generate a normal Inbox offer. Acceptance and trusted session rules still apply.</p></div><button class="tl-icon-button" type="button" data-action="close-development-selector" aria-label="Close Scenario Lab">×</button></header>
      ${this.developmentSelectorError ? `<div class="tl-task-alert error"><strong>Scenario Lab unavailable</strong><span>${escapeHtml(this.developmentSelectorError)}</span></div>` : ''}
      ${this.developmentSelectorLoading && !this.developmentAssignments ? '<div class="tl-dev-loading"><span class="tl-spinner"></span>Loading safe assignment metadata…</div>' : ''}
      ${this.developmentAssignments ? `<div class="tl-development-grid">${this.developmentAssignments.map((assignment) => `<article><div><span>${escapeHtml(assignment.id)}</span><b>${escapeHtml(titleCase(assignment.category))}</b></div><h3>${escapeHtml(assignment.title)}</h3><p>${escapeHtml(assignment.description)}</p><footer><small>${escapeHtml(titleCase(assignment.scenarioType))} · ${assignment.estimatedDurationMinutes} min</small><button class="tl-primary" type="button" data-action="create-development-offer" data-id="${escapeHtml(assignment.id)}" ${this.developmentSelectorLoading ? 'disabled' : ''}>Generate offer</button></footer></article>`).join('')}</div>` : ''}
    </section>`;
  }

  private renderInterviewLab(): string {
    const selectedCompany = this.interviewCatalog?.companies.find((company) => company.id === this.selectedInterviewCompanyId);
    return `<section class="tl-development-selector tl-interview-lab" aria-label="Development interview selector">
      <header><div><span class="tl-eyebrow">LOCAL DEVELOPMENT ONLY</span><h2>External Interview Lab</h2><p>Create a company-specific invitation through the normal Inbox and trusted interview flow.</p></div><button class="tl-icon-button" type="button" data-action="close-interview-lab" aria-label="Close Interview Lab">×</button></header>
      ${this.interviewLabError ? `<div class="tl-task-alert error"><strong>Interview Lab unavailable</strong><span>${escapeHtml(this.interviewLabError)}</span></div>` : ''}
      ${this.interviewLabLoading && !this.interviewCatalog ? '<div class="tl-dev-loading"><span class="tl-spinner"></span>Loading safe interview metadata…</div>' : ''}
      ${this.interviewCatalog ? `<label class="tl-company-picker"><span>Hiring company & room theme</span><select data-action="select-interview-company" aria-label="Select hiring company">${this.interviewCatalog.companies.map((company) => `<option value="${escapeHtml(company.id)}"${company.id === this.selectedInterviewCompanyId ? ' selected' : ''}>${escapeHtml(company.name)} · ${escapeHtml(titleCase(company.visualTheme))}</option>`).join('')}</select><small>${escapeHtml(selectedCompany?.industry)} · ${escapeHtml(selectedCompany?.interviewerName)} · ${escapeHtml(titleCase(selectedCompany?.visualTheme ?? 'corporate'))} room</small></label><div class="tl-interview-lab-grid">${this.interviewCatalog.tracks.map((track) => `<article><div><span>${escapeHtml(track.id)}</span><b>External onsite</b></div><h3>${escapeHtml(track.positionTitle)}</h3><p>${escapeHtml(track.description)}</p><footer>${this.interviewCatalog!.configurations.map((configuration) => `<button class="tl-primary" type="button" data-action="create-interview-invitation" data-track="${escapeHtml(track.id)}" data-configuration="${escapeHtml(configuration.id)}" ${this.interviewLabLoading ? 'disabled' : ''}>${escapeHtml(configuration.label)} · ${configuration.difficultyDistribution.beginner}/${configuration.difficultyDistribution.intermediate}/${configuration.difficultyDistribution.advanced}</button>`).join('')}</footer></article>`).join('')}</div>` : ''}
    </section>`;
  }

  private renderMessageRow(item: InboxItem, selected: boolean): string {
    return `<button type="button" class="tl-message-row ${selected ? 'selected' : ''} ${item.status === 'unread' ? 'is-unread' : ''}" data-action="select-notification" data-id="${escapeHtml(item.id)}">
      <span class="tl-message-type" aria-hidden="true">${item.kind === 'work_assignment' ? '▣' : item.kind === 'interview_invitation' ? '◈' : item.kind === 'job_offer' ? '★' : item.kind === 'job_application' ? '⌘' : item.kind === 'manager_message' ? '●' : '◆'}</span>
      <span class="tl-message-copy"><strong>${escapeHtml(item.sender.displayName)}</strong><span>${escapeHtml(item.subject)}</span><small>${escapeHtml(item.preview)}</small></span>
      <span class="tl-message-meta">${formatTimestamp(item.receivedAt)}${item.status === 'unread' ? '<i aria-label="Unread"></i>' : ''}</span>
    </button>`;
  }

  private renderMessageDetail(item: InboxItem): string {
    const content = item.relatedContent;
    const accepted = item.actionStatus === 'accepted';
    const action = item.actionType === 'accept_assignment'
      ? `<button class="tl-primary" type="button" data-action="accept-assignment" data-id="${escapeHtml(item.id)}" ${accepted ? 'disabled' : ''}>${accepted ? 'Assignment accepted' : 'Accept Assignment'}</button>`
      : item.actionType === 'accept_interview'
        ? accepted || item.status === 'completed'
          ? `<button class="tl-primary" type="button" data-action="attend-interview">${item.status === 'completed' ? 'View Interview Result' : 'Attend Interview'}</button>`
          : `<button class="tl-primary" type="button" data-action="accept-interview" data-id="${escapeHtml(item.id)}">Accept Invitation</button>`
      : item.actionType === 'view_invitation'
        ? '<button class="tl-secondary" type="button" disabled title="Interview workflow arrives in a later phase">Invitation noted · Coming later</button>'
      : item.actionType === 'view_application' || item.actionType === 'view_offer' || item.actionType === 'open_career'
        ? '<button class="tl-primary" type="button" data-action="open-career">Open Career Center</button>'
        : item.actionType === 'open_finance'
          ? '<button class="tl-primary" type="button" data-action="open-finance">Open Finance</button>'
        : '';
    return `<div class="tl-detail-heading">
      <div><span class="tl-eyebrow">${escapeHtml(CATEGORY_LABELS[item.kind])}</span><h2>${escapeHtml(item.subject)}</h2></div>${assignmentBadge(item)}
    </div>
    <div class="tl-sender-line"><span class="tl-avatar">${escapeHtml(item.sender.displayName.slice(0, 1))}</span><span><strong>${escapeHtml(item.sender.displayName)}</strong><small>${escapeHtml(item.sender.role)}</small></span><time>${new Date(item.receivedAt).toLocaleString()}</time></div>
    <div class="tl-message-body"><p>${escapeHtml(item.body)}</p>
      ${content ? `<dl class="tl-content-summary"><div><dt>Reference</dt><dd>${escapeHtml(content.title)}</dd></div>${content.companyName ? `<div><dt>Company</dt><dd>${escapeHtml(content.companyName)}</dd></div>` : ''}${content.category ? `<div><dt>Position</dt><dd>${escapeHtml(content.category)}</dd></div>` : ''}${content.interviewMode ? `<div><dt>Interview mode</dt><dd>${escapeHtml(titleCase(content.interviewMode))}</dd></div>` : ''}${content.location ? `<div><dt>Venue</dt><dd>${escapeHtml(content.location)}</dd></div>` : ''}${content.difficulty ? `<div><dt>Difficulty</dt><dd class="capitalize">${content.difficulty}</dd></div>` : ''}</dl>` : ''}
    </div>
    <footer class="tl-detail-actions">${action}${item.status === 'read' ? `<button class="tl-ghost" type="button" data-action="mark-unread" data-id="${escapeHtml(item.id)}">Mark unread</button>` : ''}</footer>`;
  }

  private renderTechOS(state: Readonly<TechLifeUiState>): string {
    const app = APP_LABELS[state.selectedTechOSApp];
    const returnLabel = state.workstationId === 'wfh3d_laptop' ? 'Return to WFH Room' : 'Return to Office';
    const desktopApps: TechOSAppId[] = ['planner', 'inbox', 'tasks', 'finance', 'career', 'jobs', 'terminal', 'code_editor', 'database', 'logs'];
    return `<div class="tl-overlay tl-techos-overlay" role="dialog" aria-modal="true" aria-label="TechOS desktop">
      <div class="tl-monitor-frame">
        <header class="tl-monitor-bar"><span><i></i> TECHOS <small>WORKSTATION ${escapeHtml(state.workstationId?.toUpperCase())}</small></span><button type="button" class="tl-return-office" data-action="close-techos" data-autofocus>${returnLabel}</button></header>
        <main class="tl-desktop">
          <div class="tl-desktop-brand"><strong>TechOS</strong><span>Engineering Workspace</span></div>
          <div class="tl-desktop-icons">${desktopApps.map((appId) => `<button type="button" class="tl-desktop-icon" data-action="select-app" data-app="${appId}"><span>${APP_LABELS[appId].icon}</span><small>${APP_LABELS[appId].title}</small>${appId === 'inbox' && this.notifications.countUnread() ? `<b>${this.notifications.countUnread()}</b>` : ''}</button>`).join('')}</div>
          ${state.techOSMinimized ? '' : `<section class="tl-os-window" aria-label="${escapeHtml(app.title)} window">
            <header class="tl-window-titlebar"><span><i>${app.icon}</i>${escapeHtml(app.title)}</span><div><button type="button" data-action="minimize-techos" aria-label="Minimize window">—</button><button type="button" data-action="close-techos" aria-label="Close TechOS">×</button></div></header>
            <div class="tl-window-content">${this.renderTechOSApp(state.selectedTechOSApp, state)}</div>
          </section>`}
        </main>
        <footer class="tl-taskbar"><button class="tl-start" type="button" aria-label="TechOS menu">T</button><button class="tl-task-button ${state.techOSMinimized ? '' : 'active'}" type="button" data-action="restore-techos"><span>${app.icon}</span>${escapeHtml(app.title)}</button><span class="tl-taskbar-spacer"></span><span class="tl-network">● Online</span><time>${new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date())}</time></footer>
      </div>
    </div>`;
  }

  private renderTechOSApp(appId: TechOSAppId, state: Readonly<TechLifeUiState>): string {
    if (appId === 'planner') return this.renderDailyPlanner();
    if (appId === 'inbox') return `<div class="tl-embedded-inbox">${this.renderInboxContent('techos')}</div>`;
    if (appId === 'jobs') return this.renderCareerContent('jobs', true);
    if (appId === 'tasks') return this.renderTasks(state);
    if (appId === 'career') return this.renderCareerContent('profile', true);
    if (appId === 'finance') return this.renderFinance();
    if (appId === 'interview') return '<div class="tl-coming-soon"><span>◈</span><h2>External Interviews</h2><p>Accepted onsite interviews are attended from the Office HUD. Results remain available from their Inbox invitation and saved interview history.</p></div>';
    const label = APP_LABELS[appId];
    return `<div class="tl-coming-soon developer"><span>${label.icon}</span><h2>${escapeHtml(label.title)}</h2><p>Developer Tools shell</p><small>Not yet implemented. No investigation results are simulated here.</small></div>`;
  }

  private renderDailyPlanner(): string {
    const planner = this.planner.snapshot();
    const finance = planner.finance;
    const career = planner.career;
    if (planner.loading && !finance && !career) {
      return '<div class="tl-scenario-loading" data-testid="daily-planner-loading"><span class="tl-spinner"></span><h2>Opening Daily Planner</h2><p>Loading trusted calendar, employment, assignment, result, and finance records…</p></div>';
    }
    if (planner.loadState === 'unavailable' && !finance && !career) {
      return `<div class="tl-scenario-loading error" data-testid="daily-planner-unavailable"><span>!</span><h2>Daily Planner unavailable</h2><p>${escapeHtml(planner.errors.join(' · ') || 'Trusted gameplay services could not be reached.')}</p><button class="tl-primary" type="button" data-action="planner-refresh">Try again</button></div>`;
    }
    const date = finance?.calendar.current;
    const employment = career?.currentEmployment;
    const currentRole = planner.promotions?.career?.positionTitle ?? employment?.positionTitle;
    const assignment = planner.assignment;
    const completed = planner.latestCompletedSession;
    const statusLabels: Record<DailyPlannerAssignmentStatus, string> = {
      no_assignment: 'No assignment', offered: 'Offered', accepted: 'Accepted', in_progress: 'In Progress',
      completed: 'Completed', not_completed: 'Not Completed', unavailable: 'Unavailable', exhausted: 'Exhausted',
    };
    const action = assignment.status === 'offered'
      ? `<button class="tl-primary" type="button" data-action="planner-open-inbox" data-id="${escapeHtml(assignment.notificationId)}">Open Inbox</button>`
      : assignment.status === 'accepted'
        ? '<button class="tl-primary" type="button" data-action="planner-open-assignment">Start Work</button>'
        : assignment.status === 'in_progress'
          ? '<button class="tl-primary" type="button" data-action="planner-open-assignment">Continue Work</button>'
          : (assignment.status === 'completed' || assignment.status === 'not_completed') && assignment.sessionId
            ? '<button class="tl-primary" type="button" data-action="planner-open-assignment">View Result</button>'
            : '';
    const objectiveIcon: Record<string, string> = { complete: '✓', current: '◉', pending: '○', not_applicable: '—' };
    const assignmentRank: Record<DailyPlannerAssignmentStatus, number> = {
      no_assignment: 0, offered: 1, accepted: 2, in_progress: 3, completed: 4, not_completed: 4, unavailable: 0, exhausted: 0,
    };
    const rank = assignmentRank[assignment.status];
    const daysUntilPayday = finance && date ? Math.max(0, finance.calendar.nextPayday.dayIndex - date.dayIndex) : undefined;
    return `<div class="tl-planner" data-testid="daily-planner" data-load-state="${planner.loadState}">
      <header class="tl-planner-header"><div><span class="tl-eyebrow">WFH DAILY PLANNER</span><h2>${date ? `${escapeHtml(date.weekday)} · Year ${date.year}, Month ${date.month}, Day ${date.day}` : 'Trusted day unavailable'}</h2><p>Assignments, career, calendar, and finance remain owned by the existing Worker services.</p></div><button class="tl-ghost compact" type="button" data-action="planner-refresh" ${planner.loading ? 'disabled' : ''}>${planner.loading ? 'Refreshing…' : 'Refresh'}</button></header>
      ${planner.errors.length ? `<div class="tl-task-alert warning"><strong>Partial trusted data</strong><span>${escapeHtml(planner.errors.join(' · '))}</span></div>` : ''}
      <div class="tl-planner-layout">
        <div class="tl-planner-column">
          <section class="tl-planner-card tl-planner-today"><div class="tl-panel-kicker"><span>Today</span><b class="${date?.isWorkday ? 'workday' : 'nonworkday'}">${date ? date.isWorkday ? 'Workday' : 'Non-Working Day' : 'Unavailable'}</b></div>
            ${date ? `<strong class="tl-planner-date">Y${date.year} · M${date.month} · D${date.day}</strong><p>${escapeHtml(date.weekday)} · ${date.isWorkday ? 'Scheduled WFH workday' : 'Weekend calendar day'}</p>` : '<p>The fictional game calendar could not be loaded.</p>'}
            <dl><div><dt>Employer</dt><dd>${escapeHtml(employment?.company.name ?? 'Not currently employed')}</dd></div><div><dt>Career role</dt><dd>${escapeHtml(currentRole ?? 'Unemployed')}</dd></div><div><dt>Current status</dt><dd>Working From Home</dd></div><div><dt>Next payday</dt><dd>${finance ? `${escapeHtml(finance.calendar.nextPayday.label)}${daysUntilPayday !== undefined ? ` · ${daysUntilPayday} day${daysUntilPayday === 1 ? '' : 's'}` : ''}` : 'Unavailable'}</dd></div></dl>
          </section>
          <section class="tl-planner-card tl-planner-assignment"><div class="tl-panel-kicker"><span>Work Assignment</span><b class="state-${assignment.status}">${escapeHtml(statusLabels[assignment.status])}</b></div>
            ${assignment.title ? `<h3>${escapeHtml(assignment.title)}</h3><div class="tl-planner-tags"><span>${escapeHtml(assignment.difficulty ? titleCase(assignment.difficulty) : 'Difficulty unavailable')}</span><span>${escapeHtml(assignment.category ?? 'Category unavailable')}</span></div>` : `<h3>${escapeHtml(statusLabels[assignment.status])}</h3>`}
            <p>${escapeHtml(assignment.message)}</p><footer>${action}${assignment.notificationId && assignment.status !== 'offered' ? `<button class="tl-ghost" type="button" data-action="planner-open-inbox" data-id="${escapeHtml(assignment.notificationId)}">View Message</button>` : ''}</footer>
          </section>
          <section class="tl-planner-card tl-planner-objectives"><div class="tl-panel-kicker"><span>Daily Objectives</span><b>Guidance only</b></div><ol>${planner.objectives.map((objective) => `<li class="${objective.status}"><i aria-hidden="true">${objectiveIcon[objective.status]}</i><div><strong>${escapeHtml(objective.label)}</strong><span>${escapeHtml(objective.detail)}</span></div><small>${objective.authority === 'trusted' ? 'Trusted state' : 'Local UI'}</small></li>`).join('')}</ol></section>
        </div>
        <div class="tl-planner-column">
          <section class="tl-planner-card tl-planner-progress"><div class="tl-panel-kicker"><span>Workday Progress</span><b>${escapeHtml(statusLabels[assignment.status])}</b></div>
            <div class="tl-progress-steps" aria-label="Assignment lifecycle"><span class="${rank >= 1 ? 'done' : ''}"><i>1</i>Offered</span><span class="${rank >= 2 ? 'done' : ''}"><i>2</i>Accepted</span><span class="${rank >= 3 ? 'done' : ''}"><i>3</i>In progress</span><span class="${rank >= 4 ? 'done' : ''}"><i>4</i>Result</span></div>
            ${completed?.completion ? `<article class="tl-planner-result"><div><small>Latest persisted result</small><strong>${escapeHtml(completed.assignment.title)}</strong><span>${escapeHtml(titleCase(completed.completion.tierId))} · ${completed.completion.performance.totalScore} points · ${completed.completion.performance.totalTimeMinutes} min</span></div><button class="tl-ghost" type="button" data-action="planner-open-result" data-id="${escapeHtml(completed.session.id)}">Review Result</button></article>` : '<p>No completed scenario result is available yet.</p>'}
            <p class="tl-planner-separation">Assignment completion never advances the calendar. End Workday remains explicit.</p>
          </section>
          <section class="tl-planner-card tl-planner-finance"><div class="tl-panel-kicker"><span>Financial Outlook</span><b>Worker derived</b></div>
            ${finance ? `<div class="tl-planner-metrics"><article><small>Current monthly salary</small><strong>${finance.employment ? formatMoney(finance.employment.monthlySalarySen) : 'Unemployed'}</strong><span>Current trusted employment rate</span></article><article><small>Confirmed accrued salary</small><strong>${formatMoney(finance.accruedSalarySen)}</strong><span>${finance.eligiblePaidWorkdays} eligible paid workday${finance.eligiblePaidWorkdays === 1 ? '' : 's'}</span></article><article><small>Expected payday amount</small><strong>${formatMoney(finance.expectedPaydayAmountSen)}</strong><span>Projection, not guaranteed payment</span></article><article><small>Current balance</small><strong>${formatMoney(finance.balanceSen)}</strong><span>${formatMoney(finance.outstandingExpensesSen)} obligations outstanding</span></article></div><button class="tl-ghost compact" type="button" data-action="planner-open-finance">Open full Finance</button>` : '<p>Financial outlook is unavailable. No salary estimate has been fabricated.</p>'}
          </section>
          <section class="tl-planner-card tl-planner-end"><div><span class="tl-eyebrow">EXPLICIT CALENDAR ACTION</span><h3>${date?.isWorkday ? 'Ready to end the workday?' : 'Continue the game calendar'}</h3><p>${assignment.status === 'in_progress' || assignment.status === 'accepted' ? 'Unfinished work will be disclosed in the confirmation and remains resumable.' : 'Review the trusted facts before advancing exactly one day.'}</p></div><button class="tl-primary" type="button" data-action="end-workday" ${!finance ? 'disabled' : ''}>Review End Workday</button></section>
        </div>
      </div>
    </div>`;
  }

  private renderFinance(): string {
    if (this.financeLoading && !this.financeOverview) return '<div class="tl-scenario-loading"><span class="tl-spinner"></span><h2>Opening Finance</h2><p>Loading the trusted calendar and ledger…</p></div>';
    if (this.financeError && !this.financeOverview) return `<div class="tl-scenario-loading error"><span>!</span><h2>Finance unavailable</h2><p>${escapeHtml(this.financeError)}</p><button class="tl-primary" type="button" data-action="open-finance">Try again</button></div>`;
    const overview = this.financeOverview;
    if (!overview) return '<div class="tl-empty-state"><h2>Finance has not loaded</h2></div>';
    const current = overview.calendar.current;
    const monthOptions = [...new Set(overview.transactions.map((item) => `${item.year}:${item.month}`))];
    const filtered = overview.transactions.filter((item) => {
      if (this.financeTransactionFilter === 'income' && item.amountSen <= 0) return false;
      if (this.financeTransactionFilter === 'expense' && item.amountSen >= 0) return false;
      return this.financeMonthFilter === 'all' || `${item.year}:${item.month}` === this.financeMonthFilter;
    });
    const daysUntilPayday = Math.max(0, overview.calendar.nextPayday.dayIndex - current.dayIndex);
    return `<div class="tl-finance-app">
      <header><div><span class="tl-eyebrow">PERSONAL FINANCE</span><h2>${formatMoney(overview.balanceSen)}</h2><p>Available cash · ${escapeHtml(current.label)}</p></div><button class="tl-primary" type="button" data-action="end-workday">End Workday</button></header>
      ${this.financeError ? `<div class="tl-task-alert error"><strong>Refresh warning</strong><span>${escapeHtml(this.financeError)}</span></div>` : ''}
      <div class="tl-finance-metrics"><article><small>Monthly salary</small><strong>${overview.employment ? formatMoney(overview.employment.monthlySalarySen) : 'Unemployed'}</strong><span>${overview.employment ? 'Trusted employment rate' : 'No salary accrual'}</span></article><article><small>Accrued / expected payday</small><strong>${formatMoney(overview.expectedPaydayAmountSen)}</strong><span>${overview.eligiblePaidWorkdays} eligible paid workday${overview.eligiblePaidWorkdays === 1 ? '' : 's'}</span></article><article><small>Next payday</small><strong>${daysUntilPayday} day${daysUntilPayday === 1 ? '' : 's'}</strong><span>${escapeHtml(overview.calendar.nextPayday.label)}</span></article><article class="${overview.outstandingExpensesSen ? 'warning' : ''}"><small>Outstanding expenses</small><strong>${formatMoney(overview.outstandingExpensesSen)}</strong><span>${formatMoney(overview.recurringExpensesSen)} monthly recurring</span></article></div>
      <div class="tl-finance-totals" aria-label="Lifetime finance totals"><span>Total income <strong>${formatMoney(overview.lifetimeIncomeSen)}</strong></span><span>Total expenses <strong>${formatMoney(overview.lifetimeExpensesPaidSen)}</strong></span><span>Net savings <strong>${formatMoney(overview.netSavingsSen)}</strong></span></div>
      <section class="tl-finance-summary"><div class="tl-panel-kicker"><span>Monthly summary</span><b>Ledger derived</b></div>${overview.monthlySummaries.length ? `<div>${overview.monthlySummaries.slice(0, 6).map((item) => `<article><strong>Y${item.year} · M${item.month}</strong><span>Income ${formatMoney(item.incomeSen)}</span><span>Paid ${formatMoney(item.expensesPaidSen)}</span><span>Net ${formatMoney(item.netSavingsSen)}</span><b class="${item.endingBalanceSen < 0 ? 'negative' : ''}">Ending ${formatMoney(item.endingBalanceSen)}</b></article>`).join('')}</div>` : '<p>No processed month yet. End game days to begin the ledger.</p>'}</section>
      <section class="tl-finance-obligations"><div class="tl-panel-kicker"><span>Expense obligations</span><b>${overview.obligations.filter((item) => item.remainingAmountSen > 0).length} outstanding</b></div>${overview.obligations.length ? `<div>${overview.obligations.slice(0, 8).map((item) => `<article class="${item.remainingAmountSen ? 'due' : 'paid'}"><span>${escapeHtml(titleCase(item.category))}<small>Y${item.year} · M${item.month}</small></span><strong>${item.remainingAmountSen ? `${formatMoney(item.remainingAmountSen)} due` : 'Paid'}</strong></article>`).join('')}</div>` : '<p>Monthly expenses are created on Day 28.</p>'}</section>
      <section class="tl-finance-transactions"><header><div class="tl-panel-kicker"><span>Transactions</span><b>${filtered.length} shown</b></div><div><label>Type<select data-action="finance-transaction-filter"><option value="all"${this.financeTransactionFilter === 'all' ? ' selected' : ''}>All</option><option value="income"${this.financeTransactionFilter === 'income' ? ' selected' : ''}>Income</option><option value="expense"${this.financeTransactionFilter === 'expense' ? ' selected' : ''}>Expenses</option></select></label><label>Period<select data-action="finance-month-filter"><option value="all">All months</option>${monthOptions.map((key) => { const [year, month] = key.split(':'); return `<option value="${key}"${this.financeMonthFilter === key ? ' selected' : ''}>Y${year} · M${month}</option>`; }).join('')}</select></label></div></header>
        <div>${filtered.length ? filtered.map((item) => `<article><span class="tl-transaction-icon ${item.amountSen > 0 ? 'income' : 'expense'}">${item.amountSen > 0 ? '+' : '−'}</span><div><strong>${escapeHtml(item.description)}</strong><small>Y${item.year} · M${item.month} · D${item.day} · ${escapeHtml(titleCase(item.category))}</small></div><b class="${item.amountSen > 0 ? 'income' : 'expense'}">${item.amountSen > 0 ? '+' : '−'}${formatMoney(Math.abs(item.amountSen))}</b></article>`).join('') : '<p>No transactions match these filters.</p>'}</div>
      </section>
    </div>`;
  }

  private renderTasks(state: Readonly<TechLifeUiState>): string {
    const assignment = state.activeAssignment;
    const employmentBlocked = Boolean(assignment && !assignment.developmentBypass && this.careerProfile
      && !this.careerProfile.workAvailability.workScenariosAvailable);
    if (!this.scenarioSessions && !this.sessionListLoading && !this.sessionListError) {
      queueMicrotask(() => void this.loadScenarioSessions());
    }
    if (this.taskDetailOpen) return this.renderTaskDetail(assignment?.title ?? this.scenarioView?.assignment.title ?? 'Saved assignment');
    const completed = (this.scenarioSessions ?? []).filter((view) => view.session.status === 'completed' && view.assignment.id !== assignment?.id);
    if (!assignment && completed.length === 0 && !this.sessionListLoading) return `<div class="tl-empty-state tasks"><span>✓</span><h2>No active assignment</h2><p>${escapeHtml(this.careerProfile?.workAvailability.message ?? 'Accept a work assignment from the Inbox, then return to My Tasks.')}</p></div>`;
    const supportTrack = assignment?.careerTrack === 'it-support'
      || this.scenarioView?.assignment.careerTrack === 'it-support'
      || this.careerProfile?.currentEmployment?.trackId === 'it-support';
    return `<div class="tl-tasks-app"><header><div><span class="tl-eyebrow">${supportTrack ? 'SUPPORT QUEUE' : 'ENGINEERING QUEUE'}</span><h2>My Tasks</h2></div>${assignment ? `<span class="tl-status-badge accepted">${escapeHtml(assignment.status.replace('_', ' '))}</span>` : ''}</header>
      ${this.sessionListError ? `<div class="tl-task-alert error"><strong>History unavailable</strong><span>${escapeHtml(this.sessionListError)}</span></div>` : ''}
      ${employmentBlocked ? `<div class="tl-task-alert error"><strong>Assignment unavailable for current employment</strong><span>${escapeHtml(this.careerProfile!.workAvailability.message)}</span></div>` : ''}
      ${assignment && !employmentBlocked ? `<article class="tl-task-card"><div class="tl-task-card-icon">▣</div><div class="tl-task-card-copy"><span class="tl-eyebrow">${assignment.developmentBypass ? 'SCENARIO LAB' : assignment.status === 'completed' ? supportTrack ? 'LATEST SUPPORT TICKET' : 'LATEST ASSIGNMENT' : supportTrack ? 'ACTIVE SUPPORT TICKET' : 'ACTIVE ASSIGNMENT'}</span><h3>${escapeHtml(assignment.title)}</h3><p>Review the current evidence, choose a justified technical response, and preserve an auditable action history.</p><div class="tl-task-metadata">${assignment.companyName ? `<span><small>Company</small>${escapeHtml(assignment.companyName)}</span>` : ''}<span><small>Category</small>${escapeHtml(assignment.category)}</span><span><small>Difficulty</small><span class="capitalize">${escapeHtml(assignment.difficulty ?? 'Not specified')}</span></span><span><small>Status</small>${escapeHtml(assignment.status.replace('_', ' '))}</span></div></div><button class="tl-primary" type="button" data-action="open-task-detail">${assignment.status === 'accepted' ? supportTrack ? 'Start troubleshooting' : 'Start assignment' : assignment.status === 'completed' ? 'View result' : supportTrack ? 'Resume ticket' : 'Resume assignment'}</button></article>` : ''}
      ${this.sessionListLoading ? '<div class="tl-task-history-loading"><span class="tl-spinner"></span>Loading saved assignments…</div>' : ''}
      ${completed.length ? `<section class="tl-completed-tasks"><div class="tl-panel-kicker"><span>Completed assignments</span><b>${completed.length} saved</b></div>${completed.map((view) => `<article><div><span class="tl-result-mini ${escapeHtml(view.completion?.outcomeType)}">${view.completion?.outcomeType === 'success' ? '✓' : '!'}</span><div><small>${escapeHtml(view.assignment.id)} · ${escapeHtml(view.assignment.category)}</small><h3>${escapeHtml(view.assignment.title)}</h3><p>${escapeHtml(titleCase(view.completion?.tierId ?? 'not_completed'))} · ${view.completion?.performance.totalScore ?? 0} points · ${view.completion?.performance.totalTimeMinutes ?? 0} min</p></div></div><button class="tl-ghost" type="button" data-action="view-scenario-session" data-id="${escapeHtml(view.session.id)}">View result</button></article>`).join('')}</section>` : ''}
    </div>`;
  }

  private renderTaskDetail(fallbackTitle: string): string {
    if (this.taskLoading) return `<div class="tl-scenario-loading"><span class="tl-spinner"></span><h2>Opening secure task session</h2><p>Loading the current objective from the trusted scenario service…</p></div>`;
    if (this.taskError && !this.scenarioView) return `<div class="tl-scenario-loading error"><span>!</span><h2>Task service unavailable</h2><p>${escapeHtml(this.taskError)}</p><div><button class="tl-ghost" type="button" data-action="close-task-detail">Back</button><button class="tl-primary" type="button" data-action="retry-task">Try again</button></div></div>`;
    const view = this.scenarioView;
    if (!view) return `<div class="tl-scenario-loading error"><h2>${escapeHtml(fallbackTitle)}</h2><p>The task session is not available.</p></div>`;
    if (view.completion) return this.renderScenarioResult(view);

    const objective = view.currentObjective;
    if (!objective) return '<div class="tl-scenario-loading error"><h2>Task state unavailable</h2><p>The backend did not return a current objective.</p></div>';
    const latest = view.history.at(-1);
    return `<div class="tl-scenario-workbench">
      <header class="tl-scenario-header"><button class="tl-ghost" type="button" data-action="close-task-detail">← My Tasks</button><div><span class="tl-eyebrow">${escapeHtml(view.assignment.id)} · ${escapeHtml(titleCase(view.assignment.scenarioType))}</span><h2>${escapeHtml(view.assignment.title)}</h2></div><span class="tl-status-badge accepted">In progress</span></header>
      <div class="tl-scenario-summary"><p>${escapeHtml(view.assignment.description)}</p><div><span><small>Category</small>${escapeHtml(view.assignment.category)}</span><span><small>Difficulty</small>${escapeHtml(titleCase(view.assignment.difficulty))}</span><span><small>Estimate</small>${view.assignment.estimatedDurationMinutes} min</span>${Object.entries(view.assignment.environment).map(([key, value]) => `<span><small>${escapeHtml(titleCase(key))}</small>${escapeHtml(value)}</span>`).join('')}</div></div>
      ${this.taskError ? `<div class="tl-task-alert error"><strong>Decision not submitted</strong><span>${escapeHtml(this.taskError)}</span></div>` : ''}
      ${this.taskNotice ? `<div class="tl-task-alert"><strong>Task refreshed</strong><span>${escapeHtml(this.taskNotice)}</span></div>` : ''}
      ${latest ? `<div class="tl-decision-feedback"><span>LAST ACTION RESULT</span><strong>${escapeHtml(latest.feedback)}</strong></div>` : ''}
      <div class="tl-workbench-grid">
        <main class="tl-objective-panel"><div class="tl-panel-kicker"><span>Current objective</span><b>${escapeHtml(titleCase(objective.type))}</b></div><h3>${escapeHtml(objective.prompt)}</h3>
          <div class="tl-action-list" aria-label="Available decisions">${objective.actions.map((action, index) => `<button type="button" data-action="submit-scenario-decision" data-id="${escapeHtml(action.id)}" ${this.decisionPending ? 'disabled' : ''}><span>${index + 1}</span><strong>${escapeHtml(action.text)}</strong><em>${this.decisionPending ? 'Submitting…' : 'Choose action →'}</em></button>`).join('')}</div>
        </main>
        <aside class="tl-evidence-panel"><div class="tl-panel-kicker"><span>Evidence locker</span><b>${view.revealedEvidence.reduce((total, group) => total + group.items.length, 0)} items</b></div>${view.revealedEvidence.map((group) => `<section><small>REVEALED DURING ${escapeHtml(titleCase(group.nodeId))}</small>${group.items.map((item) => { const kind = evidenceKind(item); return `<article><i>${kind.icon}</i><div><span>${kind.label}</span><p>${escapeHtml(item)}</p></div></article>`; }).join('')}</section>`).join('')}</aside>
      </div>
      <section class="tl-action-history"><div class="tl-panel-kicker"><span>Action history</span><b>${view.history.length} decisions</b></div>${view.history.length ? view.history.map((entry, index) => `<article><span>${index + 1}</span><div><small>${escapeHtml(titleCase(entry.nodeType))}</small><strong>${escapeHtml(entry.actionText)}</strong><p>${escapeHtml(entry.feedback)}</p></div></article>`).join('') : '<p>No decisions submitted yet. Review the evidence before choosing an action.</p>'}</section>
    </div>`;
  }

  private renderScenarioResult(view: SafeScenarioView): string {
    const result = view.completion!;
    const performance = result.performance;
    return `<div class="tl-scenario-result">
      <header><button class="tl-ghost" type="button" data-action="close-task-detail">← My Tasks</button><span class="tl-eyebrow">ASSIGNMENT COMPLETE</span><h2>${escapeHtml(view.assignment.title)}</h2></header>
      <section class="tl-result-hero ${escapeHtml(result.outcomeType)}"><div class="tl-result-mark">✓</div><div><span>${escapeHtml(titleCase(result.outcomeType))}</span><h3>${escapeHtml(titleCase(result.tierId))} performance</h3><p>${escapeHtml(result.outcomeDescription)}</p><small>${escapeHtml(result.tierDescription)}</small></div></section>
      <div class="tl-performance-grid"><article><small>Total score</small><strong>${performance.totalScore}</strong></article><article><small>Time spent</small><strong>${performance.totalTimeMinutes}<em> min</em></strong></article><article><small>Reputation</small><strong>${signed(performance.reputationChange)}</strong></article><article><small>Stress</small><strong>${signed(performance.stressChange)}</strong></article></div>
      ${result.careerReward ? `<section class="tl-career-reward-summary"><div><span class="tl-eyebrow">CAREER PROGRESSION APPLIED</span><h3>+${result.careerReward.careerXp} Career XP</h3><p>${escapeHtml(result.careerReward.skillName)} improved by ${result.careerReward.skillXp} skill XP.</p></div><div><small>Employee performance</small><strong>${result.careerReward.performanceRating}/100</strong><span>${escapeHtml(titleCase(result.careerReward.tierId))} · ${escapeHtml(result.careerReward.policyVersion)}</span></div></section>` : ''}
      <div class="tl-result-grid"><section><div class="tl-panel-kicker"><span>${view.assignment.careerTrack === 'it-support' ? 'Technical support review' : 'Engineering review'}</span></div><h4>Root cause</h4><p>${escapeHtml(result.rootCause)}</p><h4>Technical explanation</h4><p>${escapeHtml(result.technicalExplanation)}</p></section><section><div class="tl-panel-kicker"><span>Completion record</span></div><h4>Milestones</h4><ul>${result.achievedMilestones.map((milestone) => `<li>✓ ${escapeHtml(milestone)}</li>`).join('')}</ul><h4>Scenario outcome rewards</h4><div class="tl-reward-list">${Object.entries(result.rewards).map(([name, value]) => `<span><small>${escapeHtml(titleCase(name))}</small><strong>${signed(value)}</strong></span>`).join('')}</div></section></div>
    </div>`;
  }

  private renderInterviewTransition(state: Readonly<TechLifeUiState>): string {
    const interview = state.activeInterview;
    if (!interview) return '';
    return `<div class="tl-overlay tl-interview-transition" role="status" aria-live="polite"><section><span class="tl-travel-mark">↗</span><span class="tl-eyebrow">TRAVELLING TO HIRING COMPANY</span><h1>${escapeHtml(interview.companyName)}</h1><p>${escapeHtml(interview.location)}</p><div class="tl-travel-line"><i></i><i></i><i></i></div><small>Your office position and active game state are being preserved.</small></section></div>`;
  }

  private renderInterviewStage(companyName: string, companyTheme: string, interviewerName: string, dialogue: string): string {
    return `<section class="tl-interview-scene-window theme-${escapeHtml(companyTheme)}" aria-label="External company interview room">
      <div class="tl-interview-company-badge"><span class="tl-live-dot"></span><small>ONSITE INTERVIEW</small><strong>${escapeHtml(companyName)}</strong></div>
      <div class="tl-interview-participant-key" aria-hidden="true"><span>INTERVIEWER</span><i></i><span>CANDIDATE</span></div>
      <blockquote><span>INTERVIEWER · ${escapeHtml(interviewerName)}</span><p>${escapeHtml(dialogue)}</p></blockquote>
    </section>`;
  }

  private renderInterview(state: Readonly<TechLifeUiState>): string {
    const active = state.activeInterview;
    const view = this.interviewView;
    if (!active) {
      return `<div class="tl-overlay tl-interview-overlay" role="dialog" aria-modal="true" aria-label="Technical Interview"><section class="tl-interview-shell"><div class="tl-scenario-loading error"><span>!</span><h2>Interview unavailable</h2><p>No accepted interview is available.</p><button class="tl-primary" type="button" data-action="leave-interview">Return to Office</button></div></section></div>`;
    }
    if (this.interviewIntroPending) {
      return `<div class="tl-overlay tl-interview-overlay external" role="dialog" aria-modal="true" aria-labelledby="tl-interview-title"><section class="tl-interview-shell external">
        <header class="tl-interview-topbar"><div><span class="tl-eyebrow">${escapeHtml(active.companyName)} · ONSITE INTERVIEW</span><h1 id="tl-interview-title">${escapeHtml(active.positionTitle)}</h1><small>${escapeHtml(active.companyIndustry)} · ${escapeHtml(active.location)}</small></div><button class="tl-ghost" type="button" data-action="leave-interview">Return to Office</button></header>
        <div class="tl-interview-experience intro">
          ${this.renderInterviewStage(active.companyName, active.companyTheme, active.interviewerName, `Welcome to ${active.companyName}. Let's begin your technical interview for the ${active.positionTitle} position.`)}
          <div class="tl-interview-content"><section class="tl-interview-intro"><span class="tl-eyebrow">INTERVIEWER INTRODUCTION</span><h2>Welcome, and thank you for attending.</h2><p>“We'll ask you ten technical questions. Choose each response carefully and confirm when you are ready. Your evaluation and explanations will be available after the assessment.”</p><dl><div><dt>Interviewer</dt><dd>${escapeHtml(active.interviewerName)}</dd></div><div><dt>Position</dt><dd>${escapeHtml(active.positionTitle)}</dd></div><div><dt>Format</dt><dd>10 questions · ${escapeHtml(titleCase(active.difficulty))}</dd></div></dl><button class="tl-primary" type="button" data-action="begin-interview" data-autofocus>${active.status === 'in_progress' ? 'Resume Technical Assessment' : active.status === 'completed' ? 'Open Completed Evaluation' : 'Begin Technical Assessment'}</button></section></div>
        </div>
      </section></div>`;
    }
    if (this.interviewLoading && !view) {
      return `<div class="tl-overlay tl-interview-overlay external" role="dialog" aria-modal="true" aria-label="Technical Interview"><section class="tl-interview-shell external"><header class="tl-interview-topbar"><div><span class="tl-eyebrow">${escapeHtml(active.companyName)}</span><h1>Preparing secure interview</h1><small>${escapeHtml(active.location)}</small></div></header><div class="tl-interview-experience intro">${this.renderInterviewStage(active.companyName, active.companyTheme, active.interviewerName, 'One moment while I restore the assessment.')}<div class="tl-interview-content"><div class="tl-scenario-loading"><span class="tl-spinner"></span><h2>Restoring trusted attempt</h2><p>Loading your persisted question sequence…</p></div></div></div></section></div>`;
    }
    if (!view && this.interviewError) {
      return `<div class="tl-overlay tl-interview-overlay" role="dialog" aria-modal="true" aria-label="Technical Interview"><section class="tl-interview-shell"><div class="tl-scenario-loading error"><span>!</span><h2>Interview unavailable</h2><p>${escapeHtml(this.interviewError)}</p><button class="tl-primary" type="button" data-action="leave-interview">Return to Office</button></div></section></div>`;
    }
    if (!view) return '';
    const dialogue = view.result
      ? `That concludes the assessment. Your technical evaluation is ready, and this result is not a hiring decision.`
      : `Question ${view.currentQuestion?.position ?? 1} of ${view.attempt.total}. Take your time and confirm one response.`;
    return `<div class="tl-overlay tl-interview-overlay external" role="dialog" aria-modal="true" aria-labelledby="tl-interview-title">
      <section class="tl-interview-shell external">
        <header class="tl-interview-topbar"><div><span class="tl-eyebrow">${escapeHtml(view.invitation.company.name)} · ${escapeHtml(view.invitation.careerTrack)} · ${escapeHtml(view.invitation.difficultyLabel)}</span><h1 id="tl-interview-title">${escapeHtml(view.invitation.positionTitle)} — Technical Interview</h1><small>${escapeHtml(view.invitation.company.industry)} · ${escapeHtml(view.invitation.location)}</small></div><button class="tl-ghost" type="button" data-action="leave-interview" data-autofocus>${view.result ? 'Return to Office' : 'Leave Interview'}</button></header>
        <div class="tl-interview-experience ${view.result ? 'result' : 'question'}">
          ${this.renderInterviewStage(view.invitation.company.name, view.invitation.company.visualTheme, view.invitation.company.interviewerName, dialogue)}
          <div class="tl-interview-content">${this.interviewError ? `<div class="tl-task-alert error tl-interview-alert"><strong>Interview update</strong><span>${escapeHtml(this.interviewError)}</span></div>` : ''}${view.result ? this.renderInterviewResult(view) : this.renderInterviewQuestion(view)}</div>
        </div>
      </section>
    </div>`;
  }

  private renderInterviewQuestion(view: SafeInterviewAttemptView): string {
    const question = view.currentQuestion;
    if (!question) return '<div class="tl-scenario-loading error"><h2>Question unavailable</h2><p>The trusted service did not return the current interview question.</p></div>';
    const answered = view.attempt.answered;
    const progress = Math.round((answered / question.total) * 100);
    return `<div class="tl-interview-session">
      <div class="tl-interview-progress"><div><span>Question ${question.position} of ${question.total}</span><strong>${progress}% complete</strong></div><progress max="${question.total}" value="${answered}">${progress}%</progress></div>
      <main class="tl-interview-question-panel">
        <header><div><span class="tl-eyebrow">${escapeHtml(view.invitation.company.interviewerName)} ASKS</span><h2>${escapeHtml(question.category)}</h2></div><span>${escapeHtml(titleCase(question.difficulty))}</span></header>
        <div class="tl-interview-question-copy">${formatTechnicalText(question.question)}</div>
        <div class="tl-interview-choices" role="radiogroup" aria-label="Answer choices">${question.choices.map((choice) => `<button type="button" role="radio" aria-checked="${this.selectedInterviewChoice === choice.id}" class="${this.selectedInterviewChoice === choice.id ? 'selected' : ''}" data-action="select-interview-choice" data-id="${escapeHtml(choice.id)}" ${this.interviewSubmitting ? 'disabled' : ''}><span>${escapeHtml(choice.id)}</span><strong>${formatTechnicalText(choice.text)}</strong></button>`).join('')}</div>
        <footer><p aria-live="polite">${this.selectedInterviewChoice ? `Answer ${escapeHtml(this.selectedInterviewChoice)} selected. Confirm when ready.` : 'Choose one response. Correctness remains hidden until completion.'}</p><button class="tl-primary" type="button" data-action="submit-interview-answer" ${!this.selectedInterviewChoice || this.interviewSubmitting ? 'disabled' : ''}>${this.interviewSubmitting ? 'Submitting securely…' : 'Confirm Answer'}</button></footer>
      </main>
    </div>`;
  }

  private renderInterviewResult(view: SafeInterviewAttemptView): string {
    const result = view.result!;
    const history = this.renderInterviewHistory(view.attempt.id);
    const application = view.invitation.applicationId
      ? this.careerProfile?.applications.find((candidate) => candidate.id === view.invitation.applicationId)
      : undefined;
    const hiringAction = application?.status === 'interview_completed'
      ? `<button class="tl-primary" type="button" data-action="process-hiring-decision" data-id="${escapeHtml(application.id)}">Process Hiring Decision</button>`
      : application?.status === 'offer_issued'
        ? '<span class="tl-hiring-ready">Job offer issued · return to the Career Center to respond.</span>'
        : application?.status === 'rejected'
          ? '<span class="tl-hiring-ready rejected">Hiring decision: application not selected.</span>' : '';
    return `<div class="tl-interview-result">
      <section class="tl-interview-result-hero ${escapeHtml(result.evaluation.id)}"><div><span>${escapeHtml(view.invitation.company.name.toUpperCase())} · TECHNICAL EVALUATION</span><h2>${escapeHtml(result.evaluation.label)} <strong>${result.percentage}%</strong></h2><p>${result.correctAnswers} correct out of ${result.totalQuestions} questions.</p><small>${escapeHtml(result.evaluation.description)}</small></div><div class="tl-result-mark">${result.percentage >= 50 ? '✓' : '!'}</div></section>
      <dl class="tl-interview-result-context"><div><dt>Position</dt><dd>${escapeHtml(view.invitation.positionTitle)}</dd></div><div><dt>Career track</dt><dd>${escapeHtml(view.invitation.careerTrack)}</dd></div><div><dt>Completed</dt><dd>${new Date(result.completedAt).toLocaleString()}</dd></div></dl>
      <div class="tl-interview-score-grid"><article><small>Score</small><strong>${result.score}<em> / ${result.totalQuestions}</em></strong></article><article><small>Correct</small><strong>${result.correctAnswers}</strong></article><article><small>Incorrect</small><strong>${result.incorrectAnswers}</strong></article></div>
      <section class="tl-interview-category-results"><div class="tl-panel-kicker"><span>Category performance</span><b>One question per represented category</b></div><div>${result.categoryPerformance.map((category) => `<article><span>${escapeHtml(category.category)}</span><strong>${category.correct}/${category.total}</strong></article>`).join('')}</div></section>
      <div class="tl-interview-result-actions">${hiringAction}<button class="tl-primary" type="button" data-action="toggle-interview-review" aria-expanded="${this.interviewReviewOpen}">${this.interviewReviewOpen ? 'Hide Answer Review' : `Review Answers (${result.review.length})`}</button><button class="tl-ghost" type="button" data-action="leave-interview">Return to Office</button><small>This technical evaluation is not a hiring decision. An application-linked hiring decision is processed separately.</small></div>
      ${this.interviewReviewOpen ? `<section class="tl-interview-review"><div class="tl-panel-kicker"><span>Completed answer review</span><b>${result.review.length} answers</b></div>${result.review.map((entry) => {
        const selected = entry.choices.find((choice) => choice.id === entry.selectedChoiceId)?.text ?? entry.selectedChoiceId;
        const correct = entry.choices.find((choice) => choice.id === entry.correctChoiceId)?.text ?? entry.correctChoiceId;
        return `<details><summary><span class="${entry.correct ? 'correct' : 'incorrect'}">${entry.correct ? '✓' : '×'}</span><div><small>${escapeHtml(entry.category)} · ${escapeHtml(titleCase(entry.difficulty))}</small><strong>${formatTechnicalText(entry.question)}</strong></div></summary><div class="tl-review-answer"><p><small>Your answer</small>${formatTechnicalText(selected)}</p><p><small>Correct answer</small>${formatTechnicalText(correct)}</p><p class="explanation"><small>Explanation</small>${formatTechnicalText(entry.explanation)}</p></div></details>`;
      }).join('')}</section>` : ''}
      ${history}
    </div>`;
  }

  private renderInterviewHistory(currentAttemptId: string): string {
    const attempts = (this.interviewAttempts ?? []).filter((attempt) => attempt.attemptId !== currentAttemptId);
    if (!attempts.length) return '';
    return `<details class="tl-interview-history"><summary><span>Previous interview attempts</span><b>${attempts.length} saved</b></summary><div>${attempts.map((attempt) => `<article><div><small>${escapeHtml(attempt.companyName)} · ${escapeHtml(attempt.difficultyLabel)} · ${new Date(attempt.updatedAt).toLocaleDateString()}</small><h3>${escapeHtml(attempt.positionTitle)}</h3><p>${attempt.status === 'completed' ? `${attempt.result?.percentage ?? 0}% · ${escapeHtml(attempt.result?.evaluation.label ?? 'Completed')}` : `${attempt.answered}/${attempt.total} answered`}</p></div><button class="tl-ghost" type="button" data-action="view-interview-attempt" data-id="${escapeHtml(attempt.attemptId)}">${attempt.status === 'completed' ? 'View result' : 'Resume'}</button></article>`).join('')}</div></details>`;
  }

  private showToast(item: InboxItem): void {
    if (!this.toastRegion) return;
    const toast = document.createElement('button');
    toast.type = 'button';
    toast.className = 'tl-toast';
    toast.dataset.action = 'open-inbox';
    toast.innerHTML = `<span class="tl-toast-icon">${item.kind === 'work_assignment' ? '▣' : '✉'}</span><span><small>New notification · ${escapeHtml(item.sender.displayName)}</small><strong>${escapeHtml(item.subject)}</strong><em>${escapeHtml(item.preview)}</em></span>`;
    this.toastRegion.appendChild(toast);
    window.setTimeout(() => toast.classList.add('visible'), 20);
    window.setTimeout(() => {
      toast.classList.remove('visible');
      window.setTimeout(() => toast.remove(), 240);
    }, 5_500);
  }
}

