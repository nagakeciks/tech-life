import type { InterviewAttemptRecord, InterviewInvitationRecord, InterviewStore } from './types';
import { legacyCompanyId } from './companies';

interface PayloadRow { payload: string }

function parseInvitation(payload: string): InterviewInvitationRecord {
  const record = JSON.parse(payload) as InterviewInvitationRecord;
  return {
    ...record,
    companyId: record.companyId ?? legacyCompanyId(record.trackId),
    interviewMode: record.interviewMode ?? 'onsite',
    source: record.source ?? 'legacy',
  };
}

function parseAttempt(payload: string): InterviewAttemptRecord {
  const record = JSON.parse(payload) as InterviewAttemptRecord;
  return {
    ...record,
    companyId: record.companyId ?? legacyCompanyId(record.trackId),
    interviewMode: record.interviewMode ?? 'onsite',
    source: record.source ?? 'legacy',
  };
}

export class D1InterviewStore implements InterviewStore {
  constructor(private readonly database: D1Database) {}

  async listInvitations(ownerSessionId: string, now: string): Promise<InterviewInvitationRecord[]> {
    const result = await this.database.prepare(
      'SELECT payload FROM interview_invitations WHERE owner_session_id = ? AND expires_at > ? ORDER BY updated_at DESC',
    ).bind(ownerSessionId, now).all<PayloadRow>();
    return result.results.map((row) => parseInvitation(row.payload));
  }

  async getInvitation(id: string, ownerSessionId: string): Promise<InterviewInvitationRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM interview_invitations WHERE id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(id, ownerSessionId).first<PayloadRow>();
    return row ? parseInvitation(row.payload) : undefined;
  }

  async createInvitation(record: InterviewInvitationRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO interview_invitations
          (id, owner_session_id, track_id, company_id, configuration_id, status, version, payload, created_at, updated_at, expires_at,
           application_id, vacancy_id, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        record.id, record.ownerSessionId, record.trackId, record.companyId, record.configurationId, record.status, record.version,
        JSON.stringify(record), record.createdAt, record.updatedAt, record.expiresAt,
        record.applicationId ?? null, record.vacancyId ?? null, record.source ?? 'legacy',
      ).run();
      return 'created';
    } catch (error) {
      if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async updateInvitation(record: InterviewInvitationRecord, expectedVersion: number): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE interview_invitations
       SET status = ?, version = ?, payload = ?, updated_at = ?, expires_at = ?
       WHERE id = ? AND owner_session_id = ? AND version = ?`,
    ).bind(
      record.status, record.version, JSON.stringify(record), record.updatedAt, record.expiresAt,
      record.id, record.ownerSessionId, expectedVersion,
    ).run();
    return (result.meta.changes ?? 0) === 1;
  }

  async findAttemptByInvitation(ownerSessionId: string, invitationId: string, now: string): Promise<InterviewAttemptRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM interview_attempts WHERE owner_session_id = ? AND invitation_id = ? AND expires_at > ? LIMIT 1',
    ).bind(ownerSessionId, invitationId, now).first<PayloadRow>();
    return row ? parseAttempt(row.payload) : undefined;
  }

  async findActiveAttempt(ownerSessionId: string, now: string): Promise<InterviewAttemptRecord | undefined> {
    const row = await this.database.prepare(
      "SELECT payload FROM interview_attempts WHERE owner_session_id = ? AND status = 'active' AND expires_at > ? ORDER BY updated_at DESC LIMIT 1",
    ).bind(ownerSessionId, now).first<PayloadRow>();
    return row ? parseAttempt(row.payload) : undefined;
  }

  async listAttempts(ownerSessionId: string, now: string): Promise<InterviewAttemptRecord[]> {
    const result = await this.database.prepare(
      'SELECT payload FROM interview_attempts WHERE owner_session_id = ? AND expires_at > ? ORDER BY updated_at DESC',
    ).bind(ownerSessionId, now).all<PayloadRow>();
    return result.results.map((row) => parseAttempt(row.payload));
  }

  async getAttempt(id: string, ownerSessionId: string): Promise<InterviewAttemptRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM interview_attempts WHERE id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(id, ownerSessionId).first<PayloadRow>();
    return row ? parseAttempt(row.payload) : undefined;
  }

  async createAttempt(record: InterviewAttemptRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO interview_attempts
          (id, invitation_id, owner_session_id, track_id, company_id, status, version, payload, created_at, updated_at, expires_at, completed_at,
           application_id, vacancy_id, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        record.id, record.invitationId, record.ownerSessionId, record.trackId, record.companyId, record.status, record.version,
        JSON.stringify(record), record.createdAt, record.updatedAt, record.expiresAt, record.completion?.completedAt ?? null,
        record.applicationId ?? null, record.vacancyId ?? null, record.source ?? 'legacy',
      ).run();
      return 'created';
    } catch (error) {
      if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async updateAttempt(record: InterviewAttemptRecord, expectedVersion: number): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE interview_attempts
       SET status = ?, version = ?, payload = ?, updated_at = ?, expires_at = ?, completed_at = ?
       WHERE id = ? AND owner_session_id = ? AND version = ?`,
    ).bind(
      record.status, record.version, JSON.stringify(record), record.updatedAt, record.expiresAt,
      record.completion?.completedAt ?? null, record.id, record.ownerSessionId, expectedVersion,
    ).run();
    return (result.meta.changes ?? 0) === 1;
  }
}

export class InMemoryInterviewStore implements InterviewStore {
  private readonly invitations = new Map<string, InterviewInvitationRecord>();
  private readonly attempts = new Map<string, InterviewAttemptRecord>();

  async listInvitations(ownerSessionId: string, now: string): Promise<InterviewInvitationRecord[]> {
    return [...this.invitations.values()]
      .filter((record) => record.ownerSessionId === ownerSessionId && record.expiresAt > now)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((record) => structuredClone(record));
  }

  async getInvitation(id: string, ownerSessionId: string): Promise<InterviewInvitationRecord | undefined> {
    const record = this.invitations.get(id);
    return record?.ownerSessionId === ownerSessionId ? structuredClone(record) : undefined;
  }

  async createInvitation(record: InterviewInvitationRecord): Promise<'created' | 'conflict'> {
    if (this.invitations.has(record.id)) return 'conflict';
    this.invitations.set(record.id, structuredClone(record));
    return 'created';
  }

  async updateInvitation(record: InterviewInvitationRecord, expectedVersion: number): Promise<boolean> {
    const current = this.invitations.get(record.id);
    if (!current || current.ownerSessionId !== record.ownerSessionId || current.version !== expectedVersion) return false;
    this.invitations.set(record.id, structuredClone(record));
    return true;
  }

  async findAttemptByInvitation(ownerSessionId: string, invitationId: string, now: string): Promise<InterviewAttemptRecord | undefined> {
    const record = [...this.attempts.values()].find((candidate) => candidate.ownerSessionId === ownerSessionId
      && candidate.invitationId === invitationId && candidate.expiresAt > now);
    return record ? structuredClone(record) : undefined;
  }

  async findActiveAttempt(ownerSessionId: string, now: string): Promise<InterviewAttemptRecord | undefined> {
    const record = [...this.attempts.values()].find((candidate) => candidate.ownerSessionId === ownerSessionId
      && candidate.status === 'active' && candidate.expiresAt > now);
    return record ? structuredClone(record) : undefined;
  }

  async listAttempts(ownerSessionId: string, now: string): Promise<InterviewAttemptRecord[]> {
    return [...this.attempts.values()]
      .filter((record) => record.ownerSessionId === ownerSessionId && record.expiresAt > now)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((record) => structuredClone(record));
  }

  async getAttempt(id: string, ownerSessionId: string): Promise<InterviewAttemptRecord | undefined> {
    const record = this.attempts.get(id);
    return record?.ownerSessionId === ownerSessionId ? structuredClone(record) : undefined;
  }

  async createAttempt(record: InterviewAttemptRecord): Promise<'created' | 'conflict'> {
    const conflict = this.attempts.has(record.id) || [...this.attempts.values()].some((candidate) =>
      candidate.invitationId === record.invitationId
      || (candidate.ownerSessionId === record.ownerSessionId && candidate.status === 'active'));
    if (conflict) return 'conflict';
    this.attempts.set(record.id, structuredClone(record));
    return 'created';
  }

  async updateAttempt(record: InterviewAttemptRecord, expectedVersion: number): Promise<boolean> {
    const current = this.attempts.get(record.id);
    if (!current || current.ownerSessionId !== record.ownerSessionId || current.version !== expectedVersion) return false;
    this.attempts.set(record.id, structuredClone(record));
    return true;
  }
}
