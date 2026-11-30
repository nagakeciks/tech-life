import type {
  EmploymentCareerState,
  EmploymentRoleHistoryRecord,
  PromotionDecisionCommit,
  PromotionDecisionRecord,
  PromotionReviewRecord,
  PromotionStore,
  SalaryChangeSchedule,
} from './types';

interface PayloadRow { payload: string }

function clone<T>(value: T): T { return structuredClone(value); }
function isConstraint(error: unknown): boolean {
  return error instanceof Error && /UNIQUE|constraint|stale promotion review/i.test(error.message);
}

export class D1PromotionStore implements PromotionStore {
  constructor(private readonly database: D1Database) {}

  private async one<T>(sql: string, ...bindings: unknown[]): Promise<T | undefined> {
    const row = await this.database.prepare(sql).bind(...bindings).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as T : undefined;
  }

  private async many<T>(sql: string, ...bindings: unknown[]): Promise<T[]> {
    const rows = await this.database.prepare(sql).bind(...bindings).all<PayloadRow>();
    return rows.results.map((row) => JSON.parse(row.payload) as T);
  }

  getCareerState(ownerSessionId: string, employmentId: string) {
    return this.one<EmploymentCareerState>(
      'SELECT payload FROM employment_career_states WHERE owner_session_id = ? AND employment_id = ? LIMIT 1',
      ownerSessionId, employmentId,
    );
  }

  async createCareerState(state: EmploymentCareerState): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO employment_career_states
          (employment_id, owner_session_id, track_id, level_id, initial_position_title,
           current_position_title, initial_salary_sen, version, payload, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        state.employmentId, state.ownerSessionId, state.trackId, state.levelId,
        state.initialPositionTitle, state.currentPositionTitle, state.initialSalarySen,
        state.version, JSON.stringify(state), state.createdAt, state.updatedAt,
      ).run();
      return 'created';
    } catch (error) { if (isConstraint(error)) return 'conflict'; throw error; }
  }

  getReview(ownerSessionId: string, promotionId: string) {
    return this.one<PromotionReviewRecord>(
      'SELECT payload FROM promotion_reviews WHERE owner_session_id = ? AND id = ? LIMIT 1',
      ownerSessionId, promotionId,
    );
  }

  getPendingReview(ownerSessionId: string, employmentId: string) {
    return this.one<PromotionReviewRecord>(
      "SELECT payload FROM promotion_reviews WHERE owner_session_id = ? AND employment_id = ? AND status = 'pending' ORDER BY created_day_index DESC LIMIT 1",
      ownerSessionId, employmentId,
    );
  }

  listReviews(ownerSessionId: string, employmentId?: string) {
    return employmentId
      ? this.many<PromotionReviewRecord>(
        'SELECT payload FROM promotion_reviews WHERE owner_session_id = ? AND employment_id = ? ORDER BY created_day_index DESC, created_at DESC',
        ownerSessionId, employmentId,
      )
      : this.many<PromotionReviewRecord>(
        'SELECT payload FROM promotion_reviews WHERE owner_session_id = ? ORDER BY created_day_index DESC, created_at DESC',
        ownerSessionId,
      );
  }

  async createReview(review: PromotionReviewRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO promotion_reviews
          (id, owner_session_id, employment_id, from_level_id, to_level_id, status, cycle, version,
           created_day_index, decided_day_index, next_review_day_index, payload, created_at, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        review.id, review.ownerSessionId, review.employmentId, review.fromLevelId, review.toLevelId,
        review.status, review.cycle, review.version, review.createdDayIndex, review.decidedDayIndex ?? null,
        review.nextReviewDayIndex ?? null, JSON.stringify(review), review.createdAt, review.decidedAt ?? null,
      ).run();
      return 'created';
    } catch (error) { if (isConstraint(error)) return 'conflict'; throw error; }
  }

  getDecisionByRequest(ownerSessionId: string, requestId: string) {
    return this.one<PromotionDecisionRecord>(
      'SELECT payload FROM promotion_decisions WHERE owner_session_id = ? AND request_id = ? LIMIT 1',
      ownerSessionId, requestId,
    );
  }

  async commitDecision(commit: PromotionDecisionCommit, expectedVersion: number): Promise<'created' | 'conflict'> {
    const { review, decision, careerState, roleHistory, salaryChange } = commit;
    const statements: D1PreparedStatement[] = [
      this.database.prepare(
        `INSERT INTO promotion_decisions
          (id, owner_session_id, promotion_id, employment_id, decision, request_id, expected_version,
           decided_day_index, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        decision.id, decision.ownerSessionId, decision.promotionId, decision.employmentId,
        decision.decision, decision.requestId, decision.expectedVersion, decision.decidedDayIndex,
        JSON.stringify(decision), decision.createdAt,
      ),
      this.database.prepare(
        `UPDATE promotion_reviews SET status = ?, version = ?, decided_day_index = ?, next_review_day_index = ?,
           payload = ?, decided_at = ?
         WHERE id = ? AND owner_session_id = ? AND status = 'pending' AND version = ?`,
      ).bind(
        review.status, review.version, review.decidedDayIndex ?? null, review.nextReviewDayIndex ?? null,
        JSON.stringify(review), review.decidedAt ?? null, review.id, review.ownerSessionId, expectedVersion,
      ),
    ];
    if (careerState) {
      statements.push(this.database.prepare(
        `UPDATE employment_career_states SET level_id = ?, current_position_title = ?, version = ?, payload = ?, updated_at = ?
         WHERE employment_id = ? AND owner_session_id = ? AND version = ?`,
      ).bind(
        careerState.levelId, careerState.currentPositionTitle, careerState.version, JSON.stringify(careerState),
        careerState.updatedAt, careerState.employmentId, careerState.ownerSessionId, careerState.version - 1,
      ));
    }
    if (roleHistory) {
      statements.push(this.database.prepare(
        `INSERT INTO employment_role_history
          (id, owner_session_id, employment_id, promotion_id, previous_level_id, new_level_id,
           accepted_day_index, effective_day_index, payload, policy_version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        roleHistory.id, roleHistory.ownerSessionId, roleHistory.employmentId, roleHistory.promotionId,
        roleHistory.previousLevelId, roleHistory.newLevelId, roleHistory.acceptedDayIndex,
        roleHistory.effectiveDayIndex, JSON.stringify(roleHistory), roleHistory.policyVersion, roleHistory.createdAt,
      ));
    }
    if (salaryChange) {
      statements.push(this.database.prepare(
        `INSERT INTO salary_change_schedules
          (id, owner_session_id, employment_id, promotion_id, previous_salary_sen, new_salary_sen,
           accepted_day_index, effective_day_index, payload, policy_version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        salaryChange.id, salaryChange.ownerSessionId, salaryChange.employmentId, salaryChange.promotionId,
        salaryChange.previousSalarySen, salaryChange.newSalarySen, salaryChange.acceptedDayIndex,
        salaryChange.effectiveDayIndex, JSON.stringify(salaryChange), salaryChange.policyVersion, salaryChange.createdAt,
      ));
    }
    try { await this.database.batch(statements); return 'created'; }
    catch (error) { if (isConstraint(error)) return 'conflict'; throw error; }
  }

  listRoleHistory(ownerSessionId: string) {
    return this.many<EmploymentRoleHistoryRecord>(
      'SELECT payload FROM employment_role_history WHERE owner_session_id = ? ORDER BY accepted_day_index DESC, created_at DESC',
      ownerSessionId,
    );
  }

  listSalaryChanges(ownerSessionId: string) {
    return this.many<SalaryChangeSchedule>(
      'SELECT payload FROM salary_change_schedules WHERE owner_session_id = ? ORDER BY effective_day_index ASC, created_at ASC',
      ownerSessionId,
    );
  }
}

export class InMemoryPromotionStore implements PromotionStore {
  private states = new Map<string, EmploymentCareerState>();
  private reviews = new Map<string, PromotionReviewRecord>();
  private decisions = new Map<string, PromotionDecisionRecord>();
  private roleHistory: EmploymentRoleHistoryRecord[] = [];
  private salaryChanges: SalaryChangeSchedule[] = [];

  async getCareerState(ownerSessionId: string, employmentId: string) {
    const item = this.states.get(employmentId);
    return item?.ownerSessionId === ownerSessionId ? clone(item) : undefined;
  }

  async createCareerState(state: EmploymentCareerState): Promise<'created' | 'conflict'> {
    if (this.states.has(state.employmentId)) return 'conflict';
    this.states.set(state.employmentId, clone(state)); return 'created';
  }

  async getReview(ownerSessionId: string, promotionId: string) {
    const item = this.reviews.get(promotionId);
    return item?.ownerSessionId === ownerSessionId ? clone(item) : undefined;
  }

  async getPendingReview(ownerSessionId: string, employmentId: string) {
    const item = [...this.reviews.values()].find((candidate) => candidate.ownerSessionId === ownerSessionId
      && candidate.employmentId === employmentId && candidate.status === 'pending');
    return item ? clone(item) : undefined;
  }

  async listReviews(ownerSessionId: string, employmentId?: string) {
    return [...this.reviews.values()].filter((item) => item.ownerSessionId === ownerSessionId
      && (!employmentId || item.employmentId === employmentId))
      .sort((a, b) => b.createdDayIndex - a.createdDayIndex || b.createdAt.localeCompare(a.createdAt)).map(clone);
  }

  async createReview(review: PromotionReviewRecord): Promise<'created' | 'conflict'> {
    if (this.reviews.has(review.id) || [...this.reviews.values()].some((item) => item.ownerSessionId === review.ownerSessionId
      && item.employmentId === review.employmentId && (item.status === 'pending'
        || (item.fromLevelId === review.fromLevelId && item.toLevelId === review.toLevelId && item.cycle === review.cycle)))) return 'conflict';
    this.reviews.set(review.id, clone(review)); return 'created';
  }

  async getDecisionByRequest(ownerSessionId: string, requestId: string) {
    const item = [...this.decisions.values()].find((candidate) => candidate.ownerSessionId === ownerSessionId && candidate.requestId === requestId);
    return item ? clone(item) : undefined;
  }

  async commitDecision(commit: PromotionDecisionCommit, expectedVersion: number): Promise<'created' | 'conflict'> {
    const current = this.reviews.get(commit.review.id);
    if (!current || current.ownerSessionId !== commit.review.ownerSessionId || current.status !== 'pending'
      || current.version !== expectedVersion || [...this.decisions.values()].some((item) => item.promotionId === commit.review.id
        || (item.ownerSessionId === commit.decision.ownerSessionId && item.requestId === commit.decision.requestId))) return 'conflict';
    if (commit.careerState) {
      const state = this.states.get(commit.careerState.employmentId);
      if (!state || state.ownerSessionId !== commit.careerState.ownerSessionId || state.version !== commit.careerState.version - 1) return 'conflict';
    }
    this.reviews.set(commit.review.id, clone(commit.review));
    this.decisions.set(commit.decision.id, clone(commit.decision));
    if (commit.careerState) this.states.set(commit.careerState.employmentId, clone(commit.careerState));
    if (commit.roleHistory) this.roleHistory.push(clone(commit.roleHistory));
    if (commit.salaryChange) this.salaryChanges.push(clone(commit.salaryChange));
    return 'created';
  }

  async listRoleHistory(ownerSessionId: string) {
    return this.roleHistory.filter((item) => item.ownerSessionId === ownerSessionId)
      .sort((a, b) => b.acceptedDayIndex - a.acceptedDayIndex).map(clone);
  }

  async listSalaryChanges(ownerSessionId: string) {
    return this.salaryChanges.filter((item) => item.ownerSessionId === ownerSessionId)
      .sort((a, b) => a.effectiveDayIndex - b.effectiveDayIndex).map(clone);
  }
}
