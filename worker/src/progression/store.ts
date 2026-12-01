import type { CareerRewardRecord, CareerRewardStore } from './types';

interface PayloadRow { payload: string }

function clone<T>(value: T): T { return structuredClone(value); }

export class D1CareerRewardStore implements CareerRewardStore {
  constructor(private readonly database: D1Database) {}

  async getBySession(ownerSessionId: string, scenarioSessionId: string): Promise<CareerRewardRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM career_reward_ledger WHERE owner_session_id = ? AND scenario_session_id = ? LIMIT 1',
    ).bind(ownerSessionId, scenarioSessionId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as CareerRewardRecord : undefined;
  }

  async getByEmploymentScenario(ownerSessionId: string, employmentId: string, scenarioId: string): Promise<CareerRewardRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM career_reward_ledger WHERE owner_session_id = ? AND employment_id = ? AND scenario_id = ? LIMIT 1',
    ).bind(ownerSessionId, employmentId, scenarioId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as CareerRewardRecord : undefined;
  }

  async create(record: CareerRewardRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO career_reward_ledger
          (id, owner_session_id, employment_id, scenario_session_id, scenario_id, skill_id,
           career_xp, skill_xp, performance_rating, policy_version, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        record.id, record.ownerSessionId, record.employmentId, record.scenarioSessionId,
        record.scenarioId, record.skillId, record.careerXp, record.skillXp,
        record.performanceRating, record.policyVersion, JSON.stringify(record), record.createdAt,
      ).run();
      return 'created';
    } catch (error) {
      // Only uniqueness races are idempotent conflicts. CHECK/foreign-key
      // failures are schema or integrity defects and must remain visible.
      if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async list(ownerSessionId: string): Promise<CareerRewardRecord[]> {
    const rows = await this.database.prepare(
      'SELECT payload FROM career_reward_ledger WHERE owner_session_id = ? ORDER BY created_at DESC',
    ).bind(ownerSessionId).all<PayloadRow>();
    return rows.results.map((row) => JSON.parse(row.payload) as CareerRewardRecord);
  }
}

export class InMemoryCareerRewardStore implements CareerRewardStore {
  private readonly records = new Map<string, CareerRewardRecord>();

  async getBySession(ownerSessionId: string, scenarioSessionId: string): Promise<CareerRewardRecord | undefined> {
    const item = [...this.records.values()].find((candidate) => candidate.ownerSessionId === ownerSessionId
      && candidate.scenarioSessionId === scenarioSessionId);
    return item ? clone(item) : undefined;
  }

  async getByEmploymentScenario(ownerSessionId: string, employmentId: string, scenarioId: string): Promise<CareerRewardRecord | undefined> {
    const item = [...this.records.values()].find((candidate) => candidate.ownerSessionId === ownerSessionId
      && candidate.employmentId === employmentId && candidate.scenarioId === scenarioId);
    return item ? clone(item) : undefined;
  }

  async create(record: CareerRewardRecord): Promise<'created' | 'conflict'> {
    if ([...this.records.values()].some((candidate) => candidate.scenarioSessionId === record.scenarioSessionId
      || (candidate.ownerSessionId === record.ownerSessionId && candidate.employmentId === record.employmentId
        && candidate.scenarioId === record.scenarioId))) return 'conflict';
    this.records.set(record.id, clone(record));
    return 'created';
  }

  async list(ownerSessionId: string): Promise<CareerRewardRecord[]> {
    return [...this.records.values()].filter((item) => item.ownerSessionId === ownerSessionId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt)).map(clone);
  }
}
