import type { CareerAssignmentRecord, CareerAssignmentStatus, CareerAssignmentStore } from './types';

interface PayloadRow { payload: string }

function clone<T>(value: T): T { return structuredClone(value); }

export class D1CareerAssignmentStore implements CareerAssignmentStore {
  constructor(private readonly database: D1Database) {}

  private parse(row: PayloadRow | null): CareerAssignmentRecord | undefined {
    return row ? JSON.parse(row.payload) as CareerAssignmentRecord : undefined;
  }

  async get(id: string, ownerSessionId: string): Promise<CareerAssignmentRecord | undefined> {
    return this.parse(await this.database.prepare(
      'SELECT payload FROM career_assignments WHERE id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(id, ownerSessionId).first<PayloadRow>());
  }

  async getCurrent(ownerSessionId: string): Promise<CareerAssignmentRecord | undefined> {
    return this.parse(await this.database.prepare(
      `SELECT payload FROM career_assignments
       WHERE owner_session_id = ? AND status IN ('offered','accepted','in_progress')
       ORDER BY offered_at DESC LIMIT 1`,
    ).bind(ownerSessionId).first<PayloadRow>());
  }

  async getBySession(ownerSessionId: string, sessionId: string): Promise<CareerAssignmentRecord | undefined> {
    return this.parse(await this.database.prepare(
      'SELECT payload FROM career_assignments WHERE owner_session_id = ? AND scenario_session_id = ? LIMIT 1',
    ).bind(ownerSessionId, sessionId).first<PayloadRow>());
  }

  async list(ownerSessionId: string): Promise<CareerAssignmentRecord[]> {
    const rows = await this.database.prepare(
      'SELECT payload FROM career_assignments WHERE owner_session_id = ? ORDER BY sequence, offered_at',
    ).bind(ownerSessionId).all<PayloadRow>();
    return rows.results.map((row) => JSON.parse(row.payload) as CareerAssignmentRecord);
  }

  async create(record: CareerAssignmentRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO career_assignments
          (id, owner_session_id, employment_id, company_id, scenario_id, difficulty, status,
           sequence, scenario_session_id, payload, offered_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        record.id, record.ownerSessionId, record.employmentId, record.companyId, record.scenarioId,
        record.difficulty, record.status, record.sequence, record.scenarioSessionId ?? null,
        JSON.stringify(record), record.offeredAt, record.updatedAt,
      ).run();
      return 'created';
    } catch (error) {
      if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async update(record: CareerAssignmentRecord, expectedStatus: CareerAssignmentStatus): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE career_assignments
       SET status = ?, scenario_session_id = ?, payload = ?, updated_at = ?
       WHERE id = ? AND owner_session_id = ? AND status = ?`,
    ).bind(
      record.status, record.scenarioSessionId ?? null, JSON.stringify(record), record.updatedAt,
      record.id, record.ownerSessionId, expectedStatus,
    ).run();
    return (result.meta.changes ?? 0) === 1;
  }
}

export class InMemoryCareerAssignmentStore implements CareerAssignmentStore {
  private readonly records = new Map<string, CareerAssignmentRecord>();

  async get(id: string, ownerSessionId: string) {
    const record = this.records.get(id);
    return record?.ownerSessionId === ownerSessionId ? clone(record) : undefined;
  }
  async getCurrent(ownerSessionId: string) {
    const record = [...this.records.values()].find((item) => item.ownerSessionId === ownerSessionId
      && ['offered', 'accepted', 'in_progress'].includes(item.status));
    return record ? clone(record) : undefined;
  }
  async getBySession(ownerSessionId: string, sessionId: string) {
    const record = [...this.records.values()].find((item) => item.ownerSessionId === ownerSessionId && item.scenarioSessionId === sessionId);
    return record ? clone(record) : undefined;
  }
  async list(ownerSessionId: string) {
    return [...this.records.values()].filter((item) => item.ownerSessionId === ownerSessionId)
      .sort((a, b) => a.sequence - b.sequence).map(clone);
  }
  async create(record: CareerAssignmentRecord): Promise<'created' | 'conflict'> {
    if (this.records.has(record.id) || [...this.records.values()].some((item) => item.ownerSessionId === record.ownerSessionId
      && (item.scenarioId === record.scenarioId || ['offered', 'accepted', 'in_progress'].includes(item.status)))) return 'conflict';
    this.records.set(record.id, clone(record));
    return 'created';
  }
  async update(record: CareerAssignmentRecord, expectedStatus: CareerAssignmentStatus): Promise<boolean> {
    const current = this.records.get(record.id);
    if (!current || current.ownerSessionId !== record.ownerSessionId || current.status !== expectedStatus) return false;
    this.records.set(record.id, clone(record));
    return true;
  }
}
