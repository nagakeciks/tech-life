export interface GameDateView {
  dayIndex: number;
  year: number;
  month: number;
  day: number;
  weekdayIndex: number;
  weekday: string;
  isWorkday: boolean;
  isPayday: boolean;
  label: string;
}

export interface FinanceTransactionView {
  id: string;
  type: 'salary' | 'expense' | 'debt_repayment';
  category: string;
  amountSen: number;
  balanceAfterSen: number;
  year: number;
  month: number;
  day: number;
  description: string;
  createdAt: string;
}

export interface ExpenseObligationView {
  id: string;
  year: number;
  month: number;
  category: string;
  originalAmountSen: number;
  paidAmountSen: number;
  remainingAmountSen: number;
  updatedAt: string;
}

export interface FinanceNoticeView {
  id: string;
  kind: 'salary_received' | 'expenses_due' | 'expenses_settled';
  title: string;
  message: string;
  createdAt: string;
}

export interface PayrollView {
  id: string;
  employmentId: string;
  year: number;
  month: number;
  accruedSalarySen: number;
  eligiblePaidWorkdays: number;
  paidSalarySen: number;
  createdAt: string;
}

export interface FinanceOverviewView {
  calendar: { current: GameDateView; version: number; initializedAt: string; nextPayday: GameDateView };
  employment?: { employmentId: string; monthlySalarySen: number; startGameDate: GameDateView };
  accruedSalarySen: number;
  eligiblePaidWorkdays: number;
  expectedPaydayAmountSen: number;
  balanceSen: number;
  outstandingExpensesSen: number;
  recurringExpensesSen: number;
  lifetimeIncomeSen: number;
  lifetimeExpensesPaidSen: number;
  netSavingsSen: number;
  transactions: FinanceTransactionView[];
  obligations: ExpenseObligationView[];
  monthlySummaries: Array<{ year: number; month: number; incomeSen: number; expensesPaidSen: number; outstandingSen: number; netSavingsSen: number; endingBalanceSen: number }>;
  notices: FinanceNoticeView[];
}

export interface AdvanceDayResultView {
  requestId: string;
  from: GameDateView;
  current: GameDateView;
  calendarVersion: number;
  daySummary: {
    classification: 'completed_assignment' | 'continued_assignment' | 'no_assignment_available' | 'skipped_workday' | 'weekend' | 'unemployed';
    paidEligible: boolean;
    accruedSalarySen: number;
    careerXp: number;
  };
  payrolls: PayrollView[];
  transactions: FinanceTransactionView[];
  expensesCreated: ExpenseObligationView[];
  balanceSen: number;
  notices: FinanceNoticeView[];
}

export class FinanceApiError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string) { super(message); }
}

export interface FinanceRepository {
  getOverview(): Promise<FinanceOverviewView>;
  advanceDay(expectedVersion: number, requestId: string): Promise<AdvanceDayResultView>;
}

interface ApiEnvelope<T> { data?: T; error?: { code?: string; message?: string } }

export class WorkerFinanceRepository implements FinanceRepository {
  constructor(private readonly apiBase = '/api') {}
  getOverview(): Promise<FinanceOverviewView> { return this.request('/finance'); }
  advanceDay(expectedVersion: number, requestId: string): Promise<AdvanceDayResultView> {
    return this.request('/calendar/advance', { method: 'POST', body: JSON.stringify({ expectedVersion, requestId }) });
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.apiBase}${path}`, {
        ...init, credentials: 'same-origin',
        headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
      });
    } catch { throw new FinanceApiError('NETWORK_ERROR', 0, 'The finance service is offline. Start the local backend and try again.'); }
    let envelope: ApiEnvelope<T>;
    try { envelope = await response.json() as ApiEnvelope<T>; }
    catch { throw new FinanceApiError('INVALID_RESPONSE', response.status, 'The finance service returned an unreadable response.'); }
    if (!response.ok || envelope.data === undefined) {
      throw new FinanceApiError(envelope.error?.code ?? 'REQUEST_FAILED', response.status, envelope.error?.message ?? 'The finance request could not be completed.');
    }
    return envelope.data;
  }
}
