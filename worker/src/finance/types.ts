import type { EmploymentRecord } from '../careers/types';
import type { GameDate } from './policy';

export type WorkdayClassification =
  | 'completed_assignment'
  | 'continued_assignment'
  | 'no_assignment_available'
  | 'skipped_workday'
  | 'weekend'
  | 'unemployed';

export type FinanceTransactionType = 'salary' | 'expense' | 'debt_repayment';
export type ExpenseCategory = 'rent' | 'food' | 'transportation' | 'utilities';

export interface CalendarRecord {
  ownerSessionId: string;
  dayIndex: number;
  version: number;
  initializedAt: string;
  updatedAt: string;
}

export interface EmploymentSalarySnapshot {
  id: string;
  ownerSessionId: string;
  employmentId: string;
  vacancyId: string;
  trackId: EmploymentRecord['trackId'];
  monthlySalarySen: number;
  startDayIndex: number;
  endDayIndex?: number;
  policyVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface DailyWorkRecord {
  id: string;
  ownerSessionId: string;
  dayIndex: number;
  year: number;
  month: number;
  day: number;
  classification: WorkdayClassification;
  employmentId?: string;
  sourceScenarioSessionId?: string;
  paidEligible: boolean;
  accruedSalarySen: number;
  careerXp: number;
  createdAt: string;
}

export interface PayrollRecord {
  id: string;
  ownerSessionId: string;
  employmentId: string;
  year: number;
  month: number;
  accruedSalarySen: number;
  paidSalarySen: number;
  eligibleWorkdays: number;
  companyId?: string;
  positionTitle?: string;
  paymentDayIndex: number;
  transactionId?: string;
  policyVersion: string;
  createdAt: string;
}

export interface FinanceTransaction {
  id: string;
  ownerSessionId: string;
  type: FinanceTransactionType;
  category: string;
  amountSen: number;
  balanceAfterSen: number;
  year: number;
  month: number;
  day: number;
  sourceType: string;
  sourceId: string;
  description: string;
  createdAt: string;
}

export interface ExpenseObligation {
  id: string;
  ownerSessionId: string;
  year: number;
  month: number;
  category: ExpenseCategory;
  originalAmountSen: number;
  paidAmountSen: number;
  remainingAmountSen: number;
  policyVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdvanceResult {
  requestId: string;
  from: GameDate;
  current: GameDate;
  calendarVersion: number;
  daySummary: DailyWorkRecord;
  payrolls: PayrollRecord[];
  transactions: FinanceTransaction[];
  expensesCreated: ExpenseObligation[];
  balanceSen: number;
  notices: FinanceNotice[];
}

export interface CalendarAdvanceRecord {
  id: string;
  ownerSessionId: string;
  requestId: string;
  fromDayIndex: number;
  toDayIndex: number;
  payload: AdvanceResult;
  createdAt: string;
}

export interface FinanceNotice {
  id: string;
  kind: 'salary_received' | 'expenses_due' | 'expenses_settled';
  title: string;
  message: string;
  createdAt: string;
}

export interface MonthlyFinanceSummary {
  year: number;
  month: number;
  incomeSen: number;
  expensesPaidSen: number;
  outstandingSen: number;
  netSavingsSen: number;
  endingBalanceSen: number;
}

export interface FinanceOverview {
  calendar: { current: GameDate; version: number; initializedAt: string; nextPayday: GameDate };
  employment?: { employmentId: string; monthlySalarySen: number; startGameDate: GameDate };
  accruedSalarySen: number;
  eligiblePaidWorkdays: number;
  expectedPaydayAmountSen: number;
  balanceSen: number;
  outstandingExpensesSen: number;
  recurringExpensesSen: number;
  lifetimeIncomeSen: number;
  lifetimeExpensesPaidSen: number;
  netSavingsSen: number;
  transactions: FinanceTransaction[];
  obligations: ExpenseObligation[];
  monthlySummaries: MonthlyFinanceSummary[];
  notices: FinanceNotice[];
}

export interface AdvanceCommit {
  calendar: CalendarRecord;
  advance: CalendarAdvanceRecord;
  day: DailyWorkRecord;
  snapshot?: EmploymentSalarySnapshot;
  closeSnapshots: EmploymentSalarySnapshot[];
  payrolls: PayrollRecord[];
  transactions: FinanceTransaction[];
  obligations: ExpenseObligation[];
}

export interface FinanceStore {
  getCalendar(ownerSessionId: string): Promise<CalendarRecord | undefined>;
  createCalendar(record: CalendarRecord): Promise<'created' | 'conflict'>;
  getAdvanceByRequest(ownerSessionId: string, requestId: string): Promise<CalendarAdvanceRecord | undefined>;
  getAdvanceFromDay(ownerSessionId: string, fromDayIndex: number): Promise<CalendarAdvanceRecord | undefined>;
  getActiveSnapshot(ownerSessionId: string): Promise<EmploymentSalarySnapshot | undefined>;
  listSnapshots(ownerSessionId: string): Promise<EmploymentSalarySnapshot[]>;
  listDays(ownerSessionId: string): Promise<DailyWorkRecord[]>;
  listPayroll(ownerSessionId: string): Promise<PayrollRecord[]>;
  listTransactions(ownerSessionId: string): Promise<FinanceTransaction[]>;
  listObligations(ownerSessionId: string): Promise<ExpenseObligation[]>;
  commitAdvance(commit: AdvanceCommit, expectedCalendarVersion: number): Promise<'created' | 'conflict'>;
}

