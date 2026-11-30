import type {
  AdvanceCommit,
  CalendarAdvanceRecord,
  CalendarRecord,
  DailyWorkRecord,
  EmploymentSalarySnapshot,
  ExpenseObligation,
  FinanceStore,
  FinanceTransaction,
  PayrollRecord,
} from './types';

interface PayloadRow { payload: string }

function clone<T>(value: T): T { return structuredClone(value); }
function isConstraint(error: unknown): boolean { return error instanceof Error && /UNIQUE|constraint|stale calendar version/i.test(error.message); }

export class D1FinanceStore implements FinanceStore {
  constructor(private readonly database: D1Database) {}

  private async one<T>(sql: string, ...bindings: unknown[]): Promise<T | undefined> {
    const row = await this.database.prepare(sql).bind(...bindings).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as T : undefined;
  }

  private async many<T>(sql: string, ...bindings: unknown[]): Promise<T[]> {
    const rows = await this.database.prepare(sql).bind(...bindings).all<PayloadRow>();
    return rows.results.map((row) => JSON.parse(row.payload) as T);
  }

  async getCalendar(ownerSessionId: string): Promise<CalendarRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT owner_session_id, day_index, version, initialized_at, updated_at FROM player_game_calendars WHERE owner_session_id = ? LIMIT 1',
    ).bind(ownerSessionId).first<{ owner_session_id: string; day_index: number; version: number; initialized_at: string; updated_at: string }>();
    return row ? { ownerSessionId: row.owner_session_id, dayIndex: row.day_index, version: row.version, initializedAt: row.initialized_at, updatedAt: row.updated_at } : undefined;
  }

  async createCalendar(record: CalendarRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        'INSERT INTO player_game_calendars (owner_session_id, day_index, version, initialized_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      ).bind(record.ownerSessionId, record.dayIndex, record.version, record.initializedAt, record.updatedAt).run();
      return 'created';
    } catch (error) { if (isConstraint(error)) return 'conflict'; throw error; }
  }

  getAdvanceByRequest(ownerSessionId: string, requestId: string) {
    return this.one<CalendarAdvanceRecord>('SELECT payload FROM calendar_advancements WHERE owner_session_id = ? AND request_id = ? LIMIT 1', ownerSessionId, requestId);
  }

  getAdvanceFromDay(ownerSessionId: string, fromDayIndex: number) {
    return this.one<CalendarAdvanceRecord>('SELECT payload FROM calendar_advancements WHERE owner_session_id = ? AND from_day_index = ? LIMIT 1', ownerSessionId, fromDayIndex);
  }

  getActiveSnapshot(ownerSessionId: string) {
    return this.one<EmploymentSalarySnapshot>('SELECT payload FROM employment_salary_snapshots WHERE owner_session_id = ? AND end_day_index IS NULL LIMIT 1', ownerSessionId);
  }

  listSnapshots(ownerSessionId: string) {
    return this.many<EmploymentSalarySnapshot>('SELECT payload FROM employment_salary_snapshots WHERE owner_session_id = ? ORDER BY start_day_index DESC', ownerSessionId);
  }

  listDays(ownerSessionId: string) {
    return this.many<DailyWorkRecord>('SELECT payload FROM daily_work_records WHERE owner_session_id = ? ORDER BY day_index ASC', ownerSessionId);
  }

  listPayroll(ownerSessionId: string) {
    return this.many<PayrollRecord>('SELECT payload FROM payroll_records WHERE owner_session_id = ? ORDER BY year DESC, month DESC', ownerSessionId);
  }

  listTransactions(ownerSessionId: string) {
    return this.many<FinanceTransaction>('SELECT payload FROM financial_transactions WHERE owner_session_id = ? ORDER BY year DESC, month DESC, day DESC, created_at DESC', ownerSessionId);
  }

  listObligations(ownerSessionId: string) {
    return this.many<ExpenseObligation>('SELECT payload FROM expense_obligations WHERE owner_session_id = ? ORDER BY year DESC, month DESC, category ASC', ownerSessionId);
  }

  async commitAdvance(commit: AdvanceCommit, expectedCalendarVersion: number): Promise<'created' | 'conflict'> {
    const statements: D1PreparedStatement[] = [];
    for (const snapshot of commit.closeSnapshots) {
      statements.push(this.database.prepare(
        'UPDATE employment_salary_snapshots SET end_day_index = ?, payload = ?, updated_at = ? WHERE id = ? AND owner_session_id = ? AND end_day_index IS NULL',
      ).bind(snapshot.endDayIndex ?? null, JSON.stringify(snapshot), snapshot.updatedAt, snapshot.id, snapshot.ownerSessionId));
    }
    if (commit.snapshot) {
      const snapshot = commit.snapshot;
      statements.push(this.database.prepare(
        `INSERT INTO employment_salary_snapshots
          (id, owner_session_id, employment_id, vacancy_id, track_id, monthly_salary_sen, start_day_index, end_day_index, policy_version, payload, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(snapshot.id, snapshot.ownerSessionId, snapshot.employmentId, snapshot.vacancyId, snapshot.trackId,
        snapshot.monthlySalarySen, snapshot.startDayIndex, snapshot.endDayIndex ?? null, snapshot.policyVersion,
        JSON.stringify(snapshot), snapshot.createdAt, snapshot.updatedAt));
    }
    const advance = commit.advance;
    statements.push(this.database.prepare(
      `INSERT INTO calendar_advancements
        (id, owner_session_id, request_id, from_version, from_day_index, to_day_index, payload, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(advance.id, advance.ownerSessionId, advance.requestId, expectedCalendarVersion,
      advance.fromDayIndex, advance.toDayIndex, JSON.stringify(advance), advance.createdAt));
    const day = commit.day;
    statements.push(this.database.prepare(
      `INSERT INTO daily_work_records
        (id, owner_session_id, day_index, year, month, day, classification, employment_id, source_scenario_session_id,
         paid_eligible, accrued_salary_sen, career_xp, payload, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(day.id, day.ownerSessionId, day.dayIndex, day.year, day.month, day.day, day.classification,
      day.employmentId ?? null, day.sourceScenarioSessionId ?? null, day.paidEligible ? 1 : 0,
      day.accruedSalarySen, day.careerXp, JSON.stringify(day), day.createdAt));
    for (const payroll of commit.payrolls) {
      statements.push(this.database.prepare(
        `INSERT INTO payroll_records
          (id, owner_session_id, employment_id, year, month, accrued_salary_sen, paid_salary_sen, transaction_id, policy_version, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(payroll.id, payroll.ownerSessionId, payroll.employmentId, payroll.year, payroll.month,
        payroll.accruedSalarySen, payroll.paidSalarySen, payroll.transactionId ?? null,
        payroll.policyVersion, JSON.stringify(payroll), payroll.createdAt));
    }
    for (const obligation of commit.obligations) {
      statements.push(this.database.prepare(
        `INSERT INTO expense_obligations
          (id, owner_session_id, year, month, category, original_amount_sen, paid_amount_sen, remaining_amount_sen,
           policy_version, payload, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_session_id, year, month, category) DO UPDATE SET
           paid_amount_sen = excluded.paid_amount_sen, remaining_amount_sen = excluded.remaining_amount_sen,
           payload = excluded.payload, updated_at = excluded.updated_at`,
      ).bind(obligation.id, obligation.ownerSessionId, obligation.year, obligation.month, obligation.category,
        obligation.originalAmountSen, obligation.paidAmountSen, obligation.remainingAmountSen,
        obligation.policyVersion, JSON.stringify(obligation), obligation.createdAt, obligation.updatedAt));
    }
    for (const transaction of commit.transactions) {
      statements.push(this.database.prepare(
        `INSERT INTO financial_transactions
          (id, owner_session_id, type, category, amount_sen, balance_after_sen, year, month, day,
           source_type, source_id, description, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(transaction.id, transaction.ownerSessionId, transaction.type, transaction.category,
        transaction.amountSen, transaction.balanceAfterSen, transaction.year, transaction.month, transaction.day,
        transaction.sourceType, transaction.sourceId, transaction.description, JSON.stringify(transaction), transaction.createdAt));
    }
    statements.push(this.database.prepare(
      'UPDATE player_game_calendars SET day_index = ?, version = ?, updated_at = ? WHERE owner_session_id = ? AND version = ? AND day_index = ?',
    ).bind(commit.calendar.dayIndex, commit.calendar.version, commit.calendar.updatedAt, commit.calendar.ownerSessionId,
      expectedCalendarVersion, advance.fromDayIndex));
    try { await this.database.batch(statements); return 'created'; }
    catch (error) { if (isConstraint(error)) return 'conflict'; throw error; }
  }
}

export class InMemoryFinanceStore implements FinanceStore {
  private calendars = new Map<string, CalendarRecord>();
  private advances = new Map<string, CalendarAdvanceRecord>();
  private snapshots: EmploymentSalarySnapshot[] = [];
  private days: DailyWorkRecord[] = [];
  private payroll: PayrollRecord[] = [];
  private transactions: FinanceTransaction[] = [];
  private obligations: ExpenseObligation[] = [];

  async getCalendar(ownerSessionId: string) { const item = this.calendars.get(ownerSessionId); return item ? clone(item) : undefined; }
  async createCalendar(record: CalendarRecord): Promise<'created' | 'conflict'> {
    if (this.calendars.has(record.ownerSessionId)) return 'conflict'; this.calendars.set(record.ownerSessionId, clone(record)); return 'created';
  }
  async getAdvanceByRequest(ownerSessionId: string, requestId: string) {
    const item = [...this.advances.values()].find((value) => value.ownerSessionId === ownerSessionId && value.requestId === requestId); return item ? clone(item) : undefined;
  }
  async getAdvanceFromDay(ownerSessionId: string, fromDayIndex: number) {
    const item = [...this.advances.values()].find((value) => value.ownerSessionId === ownerSessionId && value.fromDayIndex === fromDayIndex); return item ? clone(item) : undefined;
  }
  async getActiveSnapshot(ownerSessionId: string) { const item = this.snapshots.find((value) => value.ownerSessionId === ownerSessionId && value.endDayIndex === undefined); return item ? clone(item) : undefined; }
  async listSnapshots(ownerSessionId: string) { return this.snapshots.filter((x) => x.ownerSessionId === ownerSessionId).map(clone); }
  async listDays(ownerSessionId: string) { return this.days.filter((x) => x.ownerSessionId === ownerSessionId).sort((a, b) => a.dayIndex - b.dayIndex).map(clone); }
  async listPayroll(ownerSessionId: string) { return this.payroll.filter((x) => x.ownerSessionId === ownerSessionId).map(clone); }
  async listTransactions(ownerSessionId: string) { return this.transactions.filter((x) => x.ownerSessionId === ownerSessionId).map(clone); }
  async listObligations(ownerSessionId: string) { return this.obligations.filter((x) => x.ownerSessionId === ownerSessionId).map(clone); }

  async commitAdvance(commit: AdvanceCommit, expectedCalendarVersion: number): Promise<'created' | 'conflict'> {
    const current = this.calendars.get(commit.calendar.ownerSessionId);
    if (!current || current.version !== expectedCalendarVersion || current.dayIndex !== commit.advance.fromDayIndex
      || [...this.advances.values()].some((x) => x.ownerSessionId === commit.advance.ownerSessionId
        && (x.requestId === commit.advance.requestId || x.fromDayIndex === commit.advance.fromDayIndex))) return 'conflict';
    if (this.days.some((x) => x.ownerSessionId === commit.day.ownerSessionId && (x.dayIndex === commit.day.dayIndex
      || (!!commit.day.sourceScenarioSessionId && x.sourceScenarioSessionId === commit.day.sourceScenarioSessionId)))) return 'conflict';
    for (const closing of commit.closeSnapshots) {
      const index = this.snapshots.findIndex((x) => x.id === closing.id && x.ownerSessionId === closing.ownerSessionId);
      if (index >= 0) this.snapshots[index] = clone(closing);
    }
    if (commit.snapshot) this.snapshots.push(clone(commit.snapshot));
    this.advances.set(commit.advance.id, clone(commit.advance));
    this.days.push(clone(commit.day));
    this.payroll.push(...commit.payrolls.map(clone));
    for (const obligation of commit.obligations) {
      const index = this.obligations.findIndex((x) => x.ownerSessionId === obligation.ownerSessionId && x.year === obligation.year && x.month === obligation.month && x.category === obligation.category);
      if (index >= 0) this.obligations[index] = clone(obligation); else this.obligations.push(clone(obligation));
    }
    this.transactions.push(...commit.transactions.map(clone));
    this.calendars.set(commit.calendar.ownerSessionId, clone(commit.calendar));
    return 'created';
  }
}
