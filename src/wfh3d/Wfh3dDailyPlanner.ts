import type { CareerProfileView, CareerProgressView, PromotionOverviewView } from '../gameplay/careers/CareerApiClient';
import type { TechLifeUiState } from '../gameplay/coordinator/TechLifeUiCoordinator';
import {
  FinanceApiError,
  type AdvanceDayResultView,
  type FinanceOverviewView,
  type FinanceRepository,
} from '../gameplay/finance/FinanceApiClient';
import type { InboxItem } from '../gameplay/inbox/InboxTypes';
import type {
  CareerAssignmentDelivery,
  SafeScenarioView,
  ScenarioRepository,
} from '../gameplay/scenarios/ScenarioApiClient';

export type DailyPlannerLoadState = 'loading' | 'ready' | 'partial' | 'unavailable';
export type DailyPlannerAssignmentStatus =
  | 'no_assignment'
  | 'offered'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'not_completed'
  | 'unavailable'
  | 'exhausted';
export type DailyPlannerObjectiveStatus = 'complete' | 'current' | 'pending' | 'not_applicable';

export interface DailyPlannerObjective {
  id: 'review_inbox' | 'accept_assignment' | 'complete_assignment' | 'review_result' | 'end_workday';
  label: string;
  status: DailyPlannerObjectiveStatus;
  authority: 'trusted' | 'local';
  detail: string;
}

export interface DailyPlannerAssignment {
  status: DailyPlannerAssignmentStatus;
  title?: string;
  scenarioId?: string;
  difficulty?: string;
  category?: string;
  notificationId?: string;
  sessionId?: string;
  message: string;
}

export type DailyPlannerEndDayState =
  | { phase: 'idle' }
  | { phase: 'confirm'; error?: string; pendingRequestId?: string }
  | { phase: 'advancing'; requestId: string }
  | { phase: 'retry'; requestId: string; error: string }
  | { phase: 'summary'; result: AdvanceDayResultView };

export interface DailyPlannerSnapshot {
  loadState: DailyPlannerLoadState;
  loading: boolean;
  errors: string[];
  finance?: FinanceOverviewView;
  career?: CareerProfileView;
  progress?: CareerProgressView;
  promotions?: PromotionOverviewView;
  delivery?: CareerAssignmentDelivery;
  sessions: SafeScenarioView[];
  latestCompletedSession?: SafeScenarioView;
  assignment: DailyPlannerAssignment;
  objectives: DailyPlannerObjective[];
  unreadCount: number;
  endDay: DailyPlannerEndDayState;
}

export interface DailyPlannerServices {
  finance: FinanceRepository;
  careers: {
    getProfile(): Promise<CareerProfileView>;
    getProgress(): Promise<CareerProgressView>;
    getPromotions(): Promise<PromotionOverviewView>;
  };
  scenarios: Pick<ScenarioRepository, 'getCareerAssignment' | 'listSessions'>;
  notifications(): readonly InboxItem[];
  uiState(): Readonly<TechLifeUiState>;
}

interface PendingAdvance {
  expectedVersion: number;
  requestId: string;
}

type Listener = (snapshot: Readonly<DailyPlannerSnapshot>) => void;

function requestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function latestCompleted(sessions: readonly SafeScenarioView[]): SafeScenarioView | undefined {
  return [...sessions]
    .filter((session) => session.session.status === 'completed' && session.completion)
    .sort((left, right) => right.session.updatedAt.localeCompare(left.session.updatedAt))[0];
}

function notificationFor(
  notifications: readonly InboxItem[],
  scenarioId: string | undefined,
): InboxItem | undefined {
  if (!scenarioId) return undefined;
  return notifications.find((item) => (
    item.kind === 'work_assignment'
    && item.relatedContent?.type === 'work_assignment'
    && item.relatedContent.id === scenarioId
  ));
}

/**
 * Read-heavy shared planner state. It projects existing Worker facts and owns only
 * transient UI state plus the unresolved idempotency key for End Workday.
 */
export class Wfh3dDailyPlanner {
  private readonly listeners = new Set<Listener>();
  private readonly reviewedSessionIds = new Set<string>();
  private generation = 0;
  private disposed = false;
  private inFlight?: Promise<AdvanceDayResultView | undefined>;
  private pendingAdvance?: PendingAdvance;
  private value: DailyPlannerSnapshot = {
    loadState: 'loading',
    loading: false,
    errors: [],
    sessions: [],
    assignment: { status: 'no_assignment', message: 'Loading the trusted assignment queue…' },
    objectives: [],
    unreadCount: 0,
    endDay: { phase: 'idle' },
  };

  constructor(
    private readonly services: DailyPlannerServices,
    private readonly createRequestId: () => string = requestId,
  ) {
    this.project();
  }

  snapshot(): Readonly<DailyPlannerSnapshot> {
    return {
      ...this.value,
      errors: [...this.value.errors],
      sessions: [...this.value.sessions],
      assignment: { ...this.value.assignment },
      objectives: this.value.objectives.map((objective) => ({ ...objective })),
      endDay: { ...this.value.endDay },
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  async refresh(): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.generation;
    this.value = { ...this.value, loading: true, errors: [] };
    this.emit();
    const [finance, career, progress, promotions, delivery, sessions] = await Promise.allSettled([
      this.services.finance.getOverview(),
      this.services.careers.getProfile(),
      this.services.careers.getProgress(),
      this.services.careers.getPromotions(),
      this.services.scenarios.getCareerAssignment(),
      this.services.scenarios.listSessions(),
    ]);
    if (this.disposed || generation !== this.generation) return;

    const errors: string[] = [];
    const accepted = <T>(result: PromiseSettledResult<T>, label: string, current: T | undefined): T | undefined => {
      if (result.status === 'fulfilled') return result.value;
      errors.push(`${label}: ${message(result.reason, 'Unavailable')}`);
      return current;
    };
    const nextFinance = accepted(finance, 'Calendar and finance', this.value.finance);
    const nextCareer = accepted(career, 'Employment', this.value.career);
    const nextProgress = accepted(progress, 'Career progress', this.value.progress);
    const nextPromotions = accepted(promotions, 'Career role', this.value.promotions);
    const nextDelivery = accepted(delivery, 'Assignment queue', this.value.delivery);
    const nextSessions = accepted(sessions, 'Assignment history', this.value.sessions) ?? [];
    const succeeded = [finance, career, progress, promotions, delivery, sessions]
      .filter((result) => result.status === 'fulfilled').length;
    this.value = {
      ...this.value,
      loadState: succeeded === 6 ? 'ready' : succeeded > 0 ? 'partial' : 'unavailable',
      loading: false,
      errors,
      finance: nextFinance,
      career: nextCareer,
      progress: nextProgress,
      promotions: nextPromotions,
      delivery: nextDelivery,
      sessions: nextSessions,
      latestCompletedSession: latestCompleted(nextSessions),
    };
    this.project();
    this.emit();
  }

  markResultReviewed(sessionId: string): void {
    if (this.disposed || !sessionId) return;
    this.reviewedSessionIds.add(sessionId);
    this.project();
    this.emit();
  }

  requestEndWorkday(): boolean {
    if (this.disposed || !this.value.finance || this.value.endDay.phase === 'advancing') return false;
    this.value = {
      ...this.value,
      endDay: {
        phase: 'confirm',
        pendingRequestId: this.pendingAdvance?.requestId,
        error: this.value.endDay.phase === 'retry' ? this.value.endDay.error : undefined,
      },
    };
    this.project();
    this.emit();
    return true;
  }

  cancelEndWorkday(): void {
    if (this.disposed || this.value.endDay.phase === 'advancing') return;
    this.value = { ...this.value, endDay: { phase: 'idle' } };
    this.project();
    this.emit();
  }

  confirmEndWorkday(): Promise<AdvanceDayResultView | undefined> {
    if (this.inFlight) return this.inFlight;
    const overview = this.value.finance;
    if (this.disposed || !overview || !['confirm', 'retry'].includes(this.value.endDay.phase)) {
      return Promise.resolve(undefined);
    }
    this.pendingAdvance ??= {
      expectedVersion: overview.calendar.version,
      requestId: this.createRequestId(),
    };
    const pending = this.pendingAdvance;
    this.value = { ...this.value, endDay: { phase: 'advancing', requestId: pending.requestId } };
    this.project();
    this.emit();
    this.inFlight = this.advance(pending).finally(() => { this.inFlight = undefined; });
    return this.inFlight;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.generation += 1;
    this.listeners.clear();
  }

  private async advance(pending: PendingAdvance): Promise<AdvanceDayResultView | undefined> {
    try {
      return await this.complete(await this.services.finance.advanceDay(pending.expectedVersion, pending.requestId));
    } catch (error) {
      if (this.disposed) return undefined;
      if (this.isStale(error)) {
        this.pendingAdvance = undefined;
        await this.refresh();
        this.value = { ...this.value, endDay: { phase: 'confirm', error: message(error, 'The calendar changed. Review the current day before trying again.') } };
        this.project();
        this.emit();
        return undefined;
      }

      // A lost response may hide a successful commit. Refresh first; if the
      // version moved, replay only the original idempotency key to recover it.
      let overview: FinanceOverviewView | undefined;
      try {
        overview = await this.services.finance.getOverview();
        this.value = { ...this.value, finance: overview };
      } catch { /* keep the original network failure and unresolved request */ }
      if (overview && overview.calendar.version !== pending.expectedVersion) {
        try {
          return await this.complete(await this.services.finance.advanceDay(pending.expectedVersion, pending.requestId));
        } catch (reconcileError) {
          if (this.isStale(reconcileError)) {
            this.pendingAdvance = undefined;
            await this.refresh();
            this.value = { ...this.value, endDay: { phase: 'confirm', error: message(reconcileError, 'The calendar changed in another request.') } };
            this.project();
            this.emit();
            return undefined;
          }
        }
      }
      this.value = {
        ...this.value,
        endDay: {
          phase: 'retry',
          requestId: pending.requestId,
          error: `${message(error, 'The workday response was interrupted.')} Retry will reuse the same protected request.`,
        },
      };
      this.project();
      this.emit();
      return undefined;
    }
  }

  private async complete(result: AdvanceDayResultView): Promise<AdvanceDayResultView> {
    this.pendingAdvance = undefined;
    await this.refresh();
    if (!this.disposed) {
      this.value = { ...this.value, endDay: { phase: 'summary', result } };
      this.project();
      this.emit();
    }
    return result;
  }

  private isStale(error: unknown): boolean {
    return error instanceof FinanceApiError
      ? error.status === 409
      : typeof error === 'object' && error !== null
        && ('status' in error && (error as { status?: unknown }).status === 409
          || 'code' in error && String((error as { code?: unknown }).code).includes('CALENDAR'));
  }

  private project(): void {
    const notifications = this.services.notifications();
    const uiState = this.services.uiState();
    const delivery = this.value.delivery;
    const delivered = delivery?.assignment;
    const deliveredRecord = delivery?.record;
    const active = uiState.activeAssignment;
    const scenarioId = delivered?.id ?? active?.id;
    const assignmentNotice = notificationFor(notifications, scenarioId);
    const deliveredSession = deliveredRecord?.scenarioSessionId
      ? this.value.sessions.find((session) => session.session.id === deliveredRecord.scenarioSessionId)
      : undefined;
    const activeSession = !deliveredSession && active
      ? [...this.value.sessions].find((session) => session.assignment.id === active.id)
      : undefined;
    const session = deliveredSession ?? activeSession;
    let status: DailyPlannerAssignmentStatus = 'no_assignment';
    if (delivery?.state === 'unavailable' || delivery?.state === 'exhausted') status = delivery.state;
    else if (deliveredRecord) status = deliveredRecord.status === 'cancelled' ? 'no_assignment' : deliveredRecord.status;
    else if (delivery?.state) status = delivery.state;
    else if (active) status = active.status === 'ready' ? 'accepted' : active.status;
    const assignment: DailyPlannerAssignment = {
      status,
      title: delivered?.title ?? active?.title,
      scenarioId,
      difficulty: delivered?.difficulty ?? active?.difficulty,
      category: delivered?.category ?? active?.category,
      notificationId: assignmentNotice?.id ?? active?.notificationId,
      sessionId: session?.session.id ?? deliveredRecord?.scenarioSessionId,
      message: delivery?.message ?? (active ? 'Open My Tasks to continue this assignment.' : 'No assignment is currently active.'),
    };
    const unreadWork = notifications.filter((item) => item.kind === 'work_assignment' && item.status === 'unread').length;
    const completedSession = this.value.latestCompletedSession;
    const reviewed = completedSession ? this.reviewedSessionIds.has(completedSession.session.id) : false;
    const accepted = ['accepted', 'in_progress', 'completed', 'not_completed'].includes(status);
    const completed = status === 'completed' || status === 'not_completed'
      || (!!completedSession && active?.status === 'completed' && completedSession.assignment.id === active.id);
    const unavailable = status === 'unavailable' || status === 'exhausted';
    const objectives: DailyPlannerObjective[] = [
      {
        id: 'review_inbox', label: 'Review today’s Inbox', authority: 'trusted',
        status: unreadWork === 0 ? 'complete' : 'current',
        detail: unreadWork === 0 ? 'No unread work assignment messages.' : `${unreadWork} unread work assignment message${unreadWork === 1 ? '' : 's'}.`,
      },
      {
        id: 'accept_assignment', label: 'Accept work assignment', authority: 'trusted',
        status: unavailable ? 'not_applicable' : accepted ? 'complete' : status === 'offered' ? 'current' : 'pending',
        detail: unavailable ? assignment.message : accepted ? 'Worker assignment state is accepted or later.' : status === 'offered' ? 'An assignment is waiting in Inbox.' : 'Waiting for a trusted assignment offer.',
      },
      {
        id: 'complete_assignment', label: 'Complete assigned work', authority: 'trusted',
        status: unavailable ? 'not_applicable' : completed ? 'complete' : accepted ? 'current' : 'pending',
        detail: completed ? 'A persisted scenario result is available.' : status === 'in_progress' ? 'The trusted scenario session is still active.' : unavailable ? assignment.message : 'Complete the assignment through My Tasks.',
      },
      {
        id: 'review_result', label: 'Review result', authority: 'local',
        status: !completedSession ? 'pending' : reviewed ? 'complete' : 'current',
        detail: !completedSession ? 'No persisted result is available yet.' : reviewed ? 'Reviewed in this UI session; this is not a trusted achievement.' : 'Open the persisted result. Review state is local and temporary.',
      },
      {
        id: 'end_workday', label: 'End Workday', authority: 'trusted',
        status: this.value.endDay.phase === 'summary' ? 'complete' : completed || unavailable || !this.value.finance?.calendar.current.isWorkday ? 'current' : 'pending',
        detail: this.value.endDay.phase === 'summary' ? 'The Worker committed exactly one calendar advancement.' : 'Calendar advancement remains an explicit player action.',
      },
    ];
    this.value = {
      ...this.value,
      assignment,
      objectives,
      unreadCount: notifications.filter((item) => item.status === 'unread').length,
    };
  }

  private emit(): void {
    if (this.disposed) return;
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}
