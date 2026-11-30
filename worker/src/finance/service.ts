import { ApiError } from '../api';
import { listScenarioMetadata } from '../catalog';
import type { CareerAssignmentStore } from '../assignments/types';
import type { CareerStore, EmploymentRecord } from '../careers/types';
import { skillForScenarioCategory } from '../progression/policy';
import type { CareerRewardStore } from '../progression/types';
import type { ScenarioSessionStore } from '../types';
import { salaryAtDay } from '../promotions/policy';
import type { SalaryChangeLookup } from '../promotions/types';
import {
  CALENDAR_POLICY_VERSION,
  DAYS_PER_MONTH,
  EXPENSE_POLICY_VERSION,
  MONTHLY_EXPENSES_SEN,
  NO_ASSIGNMENT_AVAILABLE_PAID,
  SALARY_POLICY_VERSION,
  gameDateFromIndex,
  nextPaydayFrom,
  salaryForVacancy,
  salaryForWorkday,
  workdayOrdinal,
} from './policy';
import type {
  AdvanceCommit,
  AdvanceResult,
  CalendarRecord,
  DailyWorkRecord,
  EmploymentSalarySnapshot,
  ExpenseCategory,
  ExpenseObligation,
  FinanceNotice,
  FinanceOverview,
  FinanceStore,
  FinanceTransaction,
  PayrollRecord,
  WorkdayClassification,
} from './types';

interface AdvanceInput { expectedVersion: unknown; requestId: unknown }

const NO_SALARY_CHANGES: SalaryChangeLookup = { listSalaryChanges: async () => [] };

function validateVersion(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1) throw new ApiError(400, 'Calendar version must be a positive integer.', 'INVALID_CALENDAR_VERSION');
  return value as number;
}

function validateRequestId(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 180 || !/^[A-Za-z0-9_:@.%+-]+$/.test(value)) {
    throw new ApiError(400, 'Request ID is invalid.', 'INVALID_REQUEST_ID');
  }
  return value;
}

function sum(values: number[]): number { return values.reduce((total, value) => total + value, 0); }
function formatMoney(sen: number): string { return `RM${Math.floor(sen / 100).toLocaleString('en-MY')}.${String(sen % 100).padStart(2, '0')}`; }

export class FinanceService {
  constructor(
    private readonly finance: FinanceStore,
    private readonly careers: CareerStore,
    private readonly assignments: CareerAssignmentStore,
    private readonly sessions: ScenarioSessionStore,
    private readonly rewards: CareerRewardStore,
    private readonly now: () => Date = () => new Date(),
    private readonly id: () => string = () => crypto.randomUUID(),
    private readonly salaryChanges: SalaryChangeLookup = NO_SALARY_CHANGES,
  ) {}

  private async calendar(ownerSessionId: string): Promise<CalendarRecord> {
    const existing = await this.finance.getCalendar(ownerSessionId);
    if (existing) return existing;
    const timestamp = this.now().toISOString();
    const record: CalendarRecord = {
      ownerSessionId, dayIndex: 0, version: 1, initializedAt: timestamp, updatedAt: timestamp,
    };
    if (await this.finance.createCalendar(record) === 'created') return record;
    const raced = await this.finance.getCalendar(ownerSessionId);
    if (!raced) throw new Error('Calendar initialization conflicted without a persisted calendar.');
    return raced;
  }

  async overview(ownerSessionId: string): Promise<FinanceOverview> {
    const [calendar, currentEmployment, activeSnapshot, days, transactions, obligations, payroll, salaryChanges] = await Promise.all([
      this.calendar(ownerSessionId),
      this.careers.getCurrentEmployment(ownerSessionId),
      this.finance.getActiveSnapshot(ownerSessionId),
      this.finance.listDays(ownerSessionId),
      this.finance.listTransactions(ownerSessionId),
      this.finance.listObligations(ownerSessionId),
      this.finance.listPayroll(ownerSessionId),
      this.salaryChanges.listSalaryChanges(ownerSessionId),
    ]);
    const current = gameDateFromIndex(calendar.dayIndex);
    const snapshot = activeSnapshot?.employmentId === currentEmployment?.id ? activeSnapshot : undefined;
    const initialMonthlySalarySen = currentEmployment ? (snapshot?.monthlySalarySen
      ?? (Number.isInteger(currentEmployment.monthlySalarySen) && currentEmployment.monthlySalarySen! >= 0
        ? currentEmployment.monthlySalarySen! : salaryForVacancy(currentEmployment.vacancyId, currentEmployment.trackId))) : undefined;
    const monthlySalarySen = currentEmployment && initialMonthlySalarySen !== undefined
      ? salaryAtDay(initialMonthlySalarySen, salaryChanges, currentEmployment.id, current.dayIndex)
      : undefined;
    const startDayIndex = snapshot?.startDayIndex ?? calendar.dayIndex;
    const balanceSen = sum(transactions.map((item) => item.amountSen));
    const outstandingExpensesSen = sum(obligations.map((item) => item.remainingAmountSen));
    const lifetimeIncomeSen = sum(transactions.filter((item) => item.amountSen > 0).map((item) => item.amountSen));
    const lifetimeExpensesPaidSen = -sum(transactions.filter((item) => item.amountSen < 0).map((item) => item.amountSen));
    const periodDays = days.filter((item) => item.employmentId === currentEmployment?.id
      && item.year === current.year && item.month === current.month);
    const accruedSalarySen = sum(periodDays
      .map((item) => item.accruedSalarySen))
      - sum(payroll.filter((item) => item.employmentId === currentEmployment?.id
        && item.year === current.year && item.month === current.month).map((item) => item.paidSalarySen));
    const monthKeys = new Set<string>();
    for (const transaction of transactions) monthKeys.add(`${transaction.year}:${transaction.month}`);
    for (const obligation of obligations) monthKeys.add(`${obligation.year}:${obligation.month}`);
    const monthlySummaries = [...monthKeys].map((key) => {
      const [year, month] = key.split(':').map(Number) as [number, number];
      const monthTransactions = transactions.filter((item) => item.year === year && item.month === month);
      const incomeSen = sum(monthTransactions.filter((item) => item.amountSen > 0).map((item) => item.amountSen));
      const expensesPaidSen = -sum(monthTransactions.filter((item) => item.amountSen < 0).map((item) => item.amountSen));
      const outstandingSen = sum(obligations.filter((item) => item.year === year && item.month === month).map((item) => item.remainingAmountSen));
      const endingBalanceSen = sum(transactions.filter((item) => item.year < year || (item.year === year && item.month <= month)).map((item) => item.amountSen));
      return { year, month, incomeSen, expensesPaidSen, outstandingSen, netSavingsSen: incomeSen - expensesPaidSen, endingBalanceSen };
    }).sort((a, b) => b.year - a.year || b.month - a.month);
    return {
      calendar: { current, version: calendar.version, initializedAt: calendar.initializedAt, nextPayday: nextPaydayFrom(calendar.dayIndex) },
      employment: currentEmployment ? { employmentId: currentEmployment.id, monthlySalarySen: monthlySalarySen!, startGameDate: gameDateFromIndex(startDayIndex) } : undefined,
      accruedSalarySen: Math.max(0, accruedSalarySen),
      eligiblePaidWorkdays: periodDays.filter((item) => item.paidEligible).length,
      expectedPaydayAmountSen: Math.max(0, accruedSalarySen),
      balanceSen, outstandingExpensesSen,
      recurringExpensesSen: sum(Object.values(MONTHLY_EXPENSES_SEN)), lifetimeIncomeSen, lifetimeExpensesPaidSen,
      netSavingsSen: balanceSen,
      transactions: [...transactions].sort((a, b) => b.year - a.year || b.month - a.month || b.day - a.day || b.createdAt.localeCompare(a.createdAt)),
      obligations: [...obligations].sort((a, b) => b.year - a.year || b.month - a.month),
      monthlySummaries,
      notices: this.notices(payroll, obligations),
    };
  }

  async advance(ownerSessionId: string, input: AdvanceInput): Promise<AdvanceResult> {
    const requestId = validateRequestId(input.requestId);
    const existing = await this.finance.getAdvanceByRequest(ownerSessionId, requestId);
    if (existing) return existing.payload;
    const expectedVersion = validateVersion(input.expectedVersion);
    const calendar = await this.calendar(ownerSessionId);
    if (calendar.version !== expectedVersion) throw new ApiError(409, 'The game calendar changed. Refresh before ending the workday.', 'STALE_CALENDAR_VERSION');

    const timestamp = this.now().toISOString();
    const date = gameDateFromIndex(calendar.dayIndex);
    const [employment, employments, activeSnapshot, allSnapshots, assignments, sessions, rewards, previousDays, previousPayroll, previousTransactions, previousObligations, salaryChanges] = await Promise.all([
      this.careers.getCurrentEmployment(ownerSessionId), this.careers.listEmployment(ownerSessionId), this.finance.getActiveSnapshot(ownerSessionId), this.finance.listSnapshots(ownerSessionId),
      this.assignments.list(ownerSessionId), this.sessions.listHistory(ownerSessionId), this.rewards.list(ownerSessionId),
      this.finance.listDays(ownerSessionId), this.finance.listPayroll(ownerSessionId), this.finance.listTransactions(ownerSessionId), this.finance.listObligations(ownerSessionId),
      this.salaryChanges.listSalaryChanges(ownerSessionId),
    ]);

    const closeSnapshots: EmploymentSalarySnapshot[] = [];
    let snapshot = activeSnapshot;
    let newSnapshot: EmploymentSalarySnapshot | undefined;
    if (snapshot && snapshot.employmentId !== employment?.id) {
      const closed = { ...snapshot, endDayIndex: calendar.dayIndex, updatedAt: timestamp };
      closeSnapshots.push(closed); snapshot = undefined;
    }
    if (employment && !snapshot) {
      const historical = allSnapshots.find((item) => item.employmentId === employment.id);
      if (historical && historical.endDayIndex === undefined) snapshot = historical;
      else {
        snapshot = newSnapshot = {
          id: this.id(), ownerSessionId, employmentId: employment.id, vacancyId: employment.vacancyId,
          trackId: employment.trackId,
          monthlySalarySen: Number.isInteger(employment.monthlySalarySen) && employment.monthlySalarySen! >= 0
            ? employment.monthlySalarySen! : salaryForVacancy(employment.vacancyId, employment.trackId),
          startDayIndex: calendar.dayIndex, policyVersion: SALARY_POLICY_VERSION, createdAt: timestamp, updatedAt: timestamp,
        };
      }
    }

    const usedSessionIds = new Set(previousDays.map((item) => item.sourceScenarioSessionId).filter(Boolean));
    const completed = employment && date.isWorkday
      ? assignments.filter((item) => item.employmentId === employment.id && ['completed', 'not_completed'].includes(item.status)
        && !!item.scenarioSessionId && !!item.completedAt && item.completedAt >= calendar.initializedAt && !usedSessionIds.has(item.scenarioSessionId))
        .sort((a, b) => a.completedAt!.localeCompare(b.completedAt!))[0]
      : undefined;
    const currentAssignment = employment ? assignments.find((item) => item.employmentId === employment.id && ['accepted', 'in_progress'].includes(item.status)) : undefined;
    const classification = this.classify(date.isWorkday, employment, completed !== undefined, currentAssignment !== undefined, assignments, sessions);
    const paidEligible = classification === 'completed_assignment'
      || (classification === 'no_assignment_available' && NO_ASSIGNMENT_AVAILABLE_PAID);
    const ordinal = workdayOrdinal(date);
    const effectiveMonthlySalarySen = snapshot && employment
      ? salaryAtDay(snapshot.monthlySalarySen, salaryChanges, employment.id, date.dayIndex)
      : undefined;
    const accruedSalarySen = paidEligible && effectiveMonthlySalarySen !== undefined && ordinal
      ? salaryForWorkday(effectiveMonthlySalarySen, ordinal)
      : 0;
    const reward = completed?.scenarioSessionId ? rewards.find((item) => item.scenarioSessionId === completed.scenarioSessionId) : undefined;
    const day: DailyWorkRecord = {
      id: this.id(), ownerSessionId, dayIndex: date.dayIndex, year: date.year, month: date.month, day: date.day,
      classification, employmentId: employment?.id, sourceScenarioSessionId: completed?.scenarioSessionId,
      paidEligible, accruedSalarySen, careerXp: reward?.careerXp ?? 0, createdAt: timestamp,
    };

    let balance = sum(previousTransactions.map((item) => item.amountSen));
    const transactions: FinanceTransaction[] = [];
    const transaction = (details: Omit<FinanceTransaction, 'id' | 'ownerSessionId' | 'balanceAfterSen' | 'createdAt'>) => {
      if (balance + details.amountSen < 0) throw new Error('Finance transaction would make the balance negative.');
      balance += details.amountSen;
      const item: FinanceTransaction = { id: this.id(), ownerSessionId, balanceAfterSen: balance, createdAt: timestamp, ...details };
      transactions.push(item); return item;
    };

    const payrolls: PayrollRecord[] = [];
    const allDays = [...previousDays, day];
    if (date.isPayday) {
      const employmentIds = new Set(allDays.filter((item) => item.year === date.year && item.month === date.month && item.employmentId).map((item) => item.employmentId!));
      for (const employmentId of employmentIds) {
        if (previousPayroll.some((item) => item.employmentId === employmentId && item.year === date.year && item.month === date.month)) continue;
        const amount = sum(allDays.filter((item) => item.employmentId === employmentId && item.year === date.year && item.month === date.month).map((item) => item.accruedSalarySen));
        const eligibleWorkdays = allDays.filter((item) => item.employmentId === employmentId
          && item.year === date.year && item.month === date.month && item.paidEligible).length;
        const payrollEmployment = employments.find((item) => item.id === employmentId);
        const payrollId = this.id();
        const salaryTransaction = amount > 0 ? transaction({
          type: 'salary', category: 'salary', amountSen: amount, year: date.year, month: date.month, day: date.day,
          sourceType: 'payroll', sourceId: payrollId, description: `Salary paid for Year ${date.year}, Month ${date.month}.`,
        }) : undefined;
        payrolls.push({
          id: payrollId, ownerSessionId, employmentId, year: date.year, month: date.month,
          accruedSalarySen: amount, paidSalarySen: amount, eligibleWorkdays,
          companyId: payrollEmployment?.companyId, positionTitle: payrollEmployment?.positionTitle,
          paymentDayIndex: date.dayIndex, transactionId: salaryTransaction?.id,
          policyVersion: SALARY_POLICY_VERSION, createdAt: timestamp,
        });
      }
    }

    const obligations = previousObligations.map((item) => ({ ...item }));
    if (date.isPayday && balance > 0) {
      for (const obligation of obligations.filter((item) => item.remainingAmountSen > 0)
        .sort((a, b) => a.year - b.year || a.month - b.month || a.category.localeCompare(b.category))) {
        const payment = Math.min(balance, obligation.remainingAmountSen);
        if (payment <= 0) break;
        transaction({ type: 'debt_repayment', category: obligation.category, amountSen: -payment,
          year: date.year, month: date.month, day: date.day, sourceType: 'obligation_repayment',
          sourceId: `${obligation.id}:${date.dayIndex}`, description: `Paid outstanding ${obligation.category} expense.` });
        obligation.paidAmountSen += payment; obligation.remainingAmountSen -= payment; obligation.updatedAt = timestamp;
      }
    }

    const createdObligations: ExpenseObligation[] = [];
    if (date.day === DAYS_PER_MONTH) {
      for (const [category, originalAmountSen] of Object.entries(MONTHLY_EXPENSES_SEN) as Array<[ExpenseCategory, number]>) {
        if (obligations.some((item) => item.year === date.year && item.month === date.month && item.category === category)) continue;
        const obligationId = this.id();
        const payment = Math.min(balance, originalAmountSen);
        if (payment > 0) transaction({ type: 'expense', category, amountSen: -payment,
          year: date.year, month: date.month, day: date.day, sourceType: 'expense_obligation', sourceId: obligationId,
          description: `${category[0]!.toUpperCase()}${category.slice(1)} expense for Year ${date.year}, Month ${date.month}.` });
        const obligation: ExpenseObligation = {
          id: obligationId, ownerSessionId, year: date.year, month: date.month, category,
          originalAmountSen, paidAmountSen: payment, remainingAmountSen: originalAmountSen - payment,
          policyVersion: EXPENSE_POLICY_VERSION, createdAt: timestamp, updatedAt: timestamp,
        };
        obligations.push(obligation); createdObligations.push(obligation);
      }
    }

    const nextCalendar: CalendarRecord = { ...calendar, dayIndex: calendar.dayIndex + 1, version: calendar.version + 1, updatedAt: timestamp };
    const advanceId = this.id();
    const notices = this.notices(payrolls, createdObligations);
    const result: AdvanceResult = {
      requestId, from: date, current: gameDateFromIndex(nextCalendar.dayIndex), calendarVersion: nextCalendar.version,
      daySummary: day, payrolls, transactions, expensesCreated: createdObligations, balanceSen: balance, notices,
    };
    const advance = { id: advanceId, ownerSessionId, requestId, fromDayIndex: calendar.dayIndex,
      toDayIndex: nextCalendar.dayIndex, payload: result, createdAt: timestamp };
    const changedObligationIds = new Set([...createdObligations, ...obligations.filter((item) => {
      const old = previousObligations.find((value) => value.id === item.id); return old && old.remainingAmountSen !== item.remainingAmountSen;
    })].map((item) => item.id));
    const commit: AdvanceCommit = {
      calendar: nextCalendar, advance, day, snapshot: newSnapshot, closeSnapshots, payrolls, transactions,
      obligations: obligations.filter((item) => changedObligationIds.has(item.id)),
    };
    if (await this.finance.commitAdvance(commit, expectedVersion) === 'created') return result;
    const retried = await this.finance.getAdvanceByRequest(ownerSessionId, requestId);
    if (retried) return retried.payload;
    throw new ApiError(409, 'The game calendar advanced in another request. Refresh and try again.', 'CALENDAR_ADVANCE_CONFLICT');
  }

  private classify(
    isWorkday: boolean,
    employment: EmploymentRecord | undefined,
    completed: boolean,
    continued: boolean,
    assignments: Awaited<ReturnType<CareerAssignmentStore['list']>>,
    sessions: Awaited<ReturnType<ScenarioSessionStore['listHistory']>>,
  ): WorkdayClassification {
    if (!isWorkday) return 'weekend';
    if (!employment) return 'unemployed';
    if (completed) return 'completed_assignment';
    if (continued) return 'continued_assignment';
    if (employment.trackId === 'it-support') return 'no_assignment_available';
    const metadata = listScenarioMetadata().filter((item) => skillForScenarioCategory(item.category));
    const usedIds = new Set([
      ...assignments.filter((item) => item.employmentId === employment.id).map((item) => item.scenarioId),
      ...sessions.filter((item) => item.employmentId === employment.id && (item.source ?? 'legacy') === 'career').map((item) => item.scenarioId),
    ]);
    const beginnerAvailable = metadata.some((item) => item.difficulty === 'beginner' && !usedIds.has(item.id));
    const beginnerSuccesses = new Set(sessions.filter((item) => item.employmentId === employment.id
      && item.status === 'completed' && item.completion?.outcomeType === 'success'
      && metadata.some((definition) => definition.id === item.scenarioId && definition.difficulty === 'beginner'))
      .map((item) => item.scenarioId)).size;
    const intermediateAvailable = beginnerSuccesses >= 10
      && metadata.some((item) => item.difficulty === 'intermediate' && !usedIds.has(item.id));
    return beginnerAvailable || intermediateAvailable ? 'skipped_workday' : 'no_assignment_available';
  }

  private notices(payroll: PayrollRecord[], obligations: ExpenseObligation[]): FinanceNotice[] {
    return [
      ...payroll.filter((item) => item.paidSalarySen > 0).map((item) => ({
        id: `finance-payroll-${item.id}`, kind: 'salary_received' as const, title: 'Salary received',
        message: `${item.positionTitle ? `${item.positionTitle}: ` : ''}${formatMoney(item.paidSalarySen)} was credited for Year ${item.year}, Month ${item.month} (${item.eligibleWorkdays} eligible workdays).`, createdAt: item.createdAt,
      })),
      ...obligations.map((item) => ({
        id: `finance-expense-${item.id}-${item.paidAmountSen}`, kind: (item.remainingAmountSen > 0 ? 'expenses_due' : 'expenses_settled') as FinanceNotice['kind'],
        title: item.remainingAmountSen > 0 ? 'Expense payment outstanding' : 'Expense paid',
        message: item.remainingAmountSen > 0
          ? `${item.category} has ${formatMoney(item.remainingAmountSen)} outstanding.`
          : `${item.category} for Year ${item.year}, Month ${item.month} is fully paid.`,
        createdAt: item.updatedAt,
      })),
    ];
  }
}

export { CALENDAR_POLICY_VERSION };
