import type { CareerProfileView } from '../gameplay/careers/CareerApiClient';
import type { TechLifeUiState } from '../gameplay/coordinator/TechLifeUiCoordinator';
import type { FinanceOverviewView } from '../gameplay/finance/FinanceApiClient';

export interface Wfh3dTrustedStatusServices {
  careers: { getProfile(): Promise<CareerProfileView> };
  finance: { getOverview(): Promise<FinanceOverviewView> };
}

export interface Wfh3dStatusSnapshot {
  loadState: 'loading' | 'ready' | 'partial' | 'unavailable';
  dateLabel: string;
  employmentLabel: string;
  assignmentLabel: string;
  workdayLabel: string;
  unreadCount: number;
}

type Listener = (snapshot: Readonly<Wfh3dStatusSnapshot>) => void;

export class Wfh3dStatusController {
  private value: Wfh3dStatusSnapshot = {
    loadState: 'loading',
    dateLabel: 'Loading trusted date…',
    employmentLabel: 'Loading employment…',
    assignmentLabel: 'No active assignment',
    workdayLabel: 'Loading workday…',
    unreadCount: 0,
  };
  private generation = 0;
  private disposed = false;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly services: Wfh3dTrustedStatusServices) {}

  snapshot(): Readonly<Wfh3dStatusSnapshot> { return { ...this.value }; }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  setUnread(count: number): void {
    if (this.disposed) return;
    const unreadCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    if (unreadCount === this.value.unreadCount) return;
    this.value = { ...this.value, unreadCount };
    this.emit();
  }

  setCoordinatorState(state: Readonly<TechLifeUiState>): void {
    if (this.disposed) return;
    const assignment = state.activeAssignment;
    const assignmentLabel = assignment
      ? `${assignment.title} · ${assignment.status.replace('_', ' ')}`
      : 'No active assignment';
    if (assignmentLabel === this.value.assignmentLabel) return;
    this.value = { ...this.value, assignmentLabel };
    this.emit();
  }

  async refresh(): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.generation;
    const [career, finance] = await Promise.allSettled([
      this.services.careers.getProfile(),
      this.services.finance.getOverview(),
    ]);
    if (this.disposed || generation !== this.generation) return;
    const careerReady = career.status === 'fulfilled';
    const financeReady = finance.status === 'fulfilled';
    const currentDate = financeReady ? finance.value.calendar.current : undefined;
    this.value = {
      ...this.value,
      loadState: careerReady && financeReady ? 'ready' : careerReady || financeReady ? 'partial' : 'unavailable',
      dateLabel: currentDate?.label ?? 'Date unavailable',
      employmentLabel: careerReady
        ? career.value.currentEmployment?.positionTitle ?? 'Unemployed'
        : 'Employment unavailable',
      workdayLabel: currentDate
        ? currentDate.isWorkday
          ? currentDate.isPayday ? 'Workday · Payday' : 'Workday'
          : 'Non-workday'
        : 'Workday unavailable',
    };
    this.emit();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.generation += 1;
    this.listeners.clear();
  }

  private emit(): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}
