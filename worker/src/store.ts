import type { ScenarioSessionRecord, ScenarioSessionStore } from './types';

interface SessionRow {
  id: string;
  payload: string;
}

export class D1ScenarioSessionStore implements ScenarioSessionStore {
  constructor(private readonly database: D1Database) {}

  async findLatest(ownerSessionId: string, scenarioId: string, now: string): Promise<ScenarioSessionRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT id, payload FROM scenario_sessions WHERE owner_session_id = ? AND scenario_id = ? AND expires_at > ? ORDER BY updated_at DESC LIMIT 1',
    ).bind(ownerSessionId, scenarioId, now).first<SessionRow>();
    return row ? JSON.parse(row.payload) as ScenarioSessionRecord : undefined;
  }

  async findActive(ownerSessionId: string, now: string): Promise<ScenarioSessionRecord | undefined> {
    const row = await this.database.prepare(
      "SELECT id, payload FROM scenario_sessions WHERE owner_session_id = ? AND status = 'active' AND expires_at > ? ORDER BY updated_at DESC LIMIT 1",
    ).bind(ownerSessionId, now).first<SessionRow>();
    return row ? JSON.parse(row.payload) as ScenarioSessionRecord : undefined;
  }

  async list(ownerSessionId: string, now: string): Promise<ScenarioSessionRecord[]> {
    const result = await this.database.prepare(
      'SELECT id, payload FROM scenario_sessions WHERE owner_session_id = ? AND expires_at > ? ORDER BY updated_at DESC',
    ).bind(ownerSessionId, now).all<SessionRow>();
    return result.results.map((row) => JSON.parse(row.payload) as ScenarioSessionRecord);
  }

  async listHistory(ownerSessionId: string): Promise<ScenarioSessionRecord[]> {
    const result = await this.database.prepare(
      'SELECT id, payload FROM scenario_sessions WHERE owner_session_id = ? ORDER BY updated_at DESC',
    ).bind(ownerSessionId).all<SessionRow>();
    return result.results.map((row) => JSON.parse(row.payload) as ScenarioSessionRecord);
  }

  async expireActive(ownerSessionId: string, now: string): Promise<void> {
    await this.database.prepare(
      `UPDATE scenario_sessions
       SET status = 'expired', payload = json_set(payload, '$.status', 'expired'), updated_at = ?
       WHERE owner_session_id = ? AND status = 'active' AND expires_at <= ?`,
    ).bind(now, ownerSessionId, now).run();
  }

  async get(sessionId: string, ownerSessionId: string): Promise<ScenarioSessionRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT id, payload FROM scenario_sessions WHERE id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(sessionId, ownerSessionId).first<SessionRow>();
    return row ? JSON.parse(row.payload) as ScenarioSessionRecord : undefined;
  }

  async create(record: ScenarioSessionRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO scenario_sessions
          (id, owner_session_id, scenario_id, status, version, payload, created_at, updated_at, expires_at, source, employment_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        record.id,
        record.ownerSessionId,
        record.scenarioId,
        record.status,
        record.version,
        JSON.stringify(record),
        record.createdAt,
        record.updatedAt,
        record.expiresAt,
        record.source ?? 'legacy',
        record.employmentId ?? null,
      ).run();
      return 'created';
    } catch (error) {
      if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async update(record: ScenarioSessionRecord, expectedVersion: number): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE scenario_sessions
       SET status = ?, version = ?, payload = ?, updated_at = ?, expires_at = ?
       WHERE id = ? AND owner_session_id = ? AND version = ?`,
    ).bind(
      record.status,
      record.version,
      JSON.stringify(record),
      record.updatedAt,
      record.expiresAt,
      record.id,
      record.ownerSessionId,
      expectedVersion,
    ).run();
    return (result.meta.changes ?? 0) === 1;
  }
}

export class InMemoryScenarioSessionStore implements ScenarioSessionStore {
  private readonly sessions = new Map<string, ScenarioSessionRecord>();

  async findLatest(ownerSessionId: string, scenarioId: string, now: string): Promise<ScenarioSessionRecord | undefined> {
    const record = [...this.sessions.values()]
      .filter((candidate) => candidate.ownerSessionId === ownerSessionId
        && candidate.scenarioId === scenarioId && candidate.expiresAt > now)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
    return record ? structuredClone(record) : undefined;
  }

  async findActive(ownerSessionId: string, now: string): Promise<ScenarioSessionRecord | undefined> {
    const record = [...this.sessions.values()]
      .filter((candidate) => candidate.ownerSessionId === ownerSessionId && candidate.status === 'active' && candidate.expiresAt > now)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
    return record ? structuredClone(record) : undefined;
  }

  async list(ownerSessionId: string, now: string): Promise<ScenarioSessionRecord[]> {
    return [...this.sessions.values()]
      .filter((candidate) => candidate.ownerSessionId === ownerSessionId && candidate.expiresAt > now)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((record) => structuredClone(record));
  }

  async listHistory(ownerSessionId: string): Promise<ScenarioSessionRecord[]> {
    return [...this.sessions.values()]
      .filter((candidate) => candidate.ownerSessionId === ownerSessionId)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((record) => structuredClone(record));
  }

  async expireActive(ownerSessionId: string, now: string): Promise<void> {
    for (const [id, record] of this.sessions) {
      if (record.ownerSessionId === ownerSessionId && record.status === 'active' && record.expiresAt <= now) {
        this.sessions.set(id, { ...record, status: 'expired', updatedAt: now });
      }
    }
  }

  async get(sessionId: string, ownerSessionId: string): Promise<ScenarioSessionRecord | undefined> {
    const record = this.sessions.get(sessionId);
    return record?.ownerSessionId === ownerSessionId ? structuredClone(record) : undefined;
  }

  async create(record: ScenarioSessionRecord): Promise<'created' | 'conflict'> {
    const duplicate = [...this.sessions.values()].some((candidate) => candidate.ownerSessionId === record.ownerSessionId
      && candidate.status === 'active');
    if (duplicate || this.sessions.has(record.id)) return 'conflict';
    this.sessions.set(record.id, structuredClone(record));
    return 'created';
  }

  async update(record: ScenarioSessionRecord, expectedVersion: number): Promise<boolean> {
    const current = this.sessions.get(record.id);
    if (!current || current.ownerSessionId !== record.ownerSessionId || current.version !== expectedVersion) return false;
    this.sessions.set(record.id, structuredClone(record));
    return true;
  }
}
