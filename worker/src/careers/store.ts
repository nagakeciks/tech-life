import type { InterviewInvitationRecord, InterviewStore } from '../interviews/types';
import type {
  CareerStore,
  EmploymentRecord,
  HiringDecisionRecord,
  JobApplicationRecord,
  JobOfferRecord,
} from './types';

interface PayloadRow { payload: string }

function clone<T>(value: T): T { return structuredClone(value); }

export class D1CareerStore implements CareerStore {
  constructor(private readonly database: D1Database) {}

  async listApplications(ownerSessionId: string): Promise<JobApplicationRecord[]> {
    const rows = await this.database.prepare(
      'SELECT payload FROM job_applications WHERE owner_session_id = ? ORDER BY updated_at DESC',
    ).bind(ownerSessionId).all<PayloadRow>();
    return rows.results.map((row) => JSON.parse(row.payload) as JobApplicationRecord);
  }

  async getApplication(id: string, ownerSessionId: string): Promise<JobApplicationRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM job_applications WHERE id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(id, ownerSessionId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as JobApplicationRecord : undefined;
  }

  async findApplicationByVacancy(ownerSessionId: string, vacancyId: string): Promise<JobApplicationRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM job_applications WHERE owner_session_id = ? AND vacancy_id = ? LIMIT 1',
    ).bind(ownerSessionId, vacancyId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as JobApplicationRecord : undefined;
  }

  async createApplicationWithInvitation(application: JobApplicationRecord, invitation: InterviewInvitationRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.batch([
        this.database.prepare(
          `INSERT INTO interview_invitations
            (id, owner_session_id, track_id, company_id, configuration_id, status, version, payload,
             created_at, updated_at, expires_at, application_id, vacancy_id, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          invitation.id, invitation.ownerSessionId, invitation.trackId, invitation.companyId,
          invitation.configurationId, invitation.status, invitation.version, JSON.stringify(invitation),
          invitation.createdAt, invitation.updatedAt, invitation.expiresAt,
          invitation.applicationId ?? null, invitation.vacancyId ?? null, invitation.source ?? 'application',
        ),
        this.database.prepare(
          `INSERT INTO job_applications
            (id, owner_session_id, vacancy_id, company_id, track_id, status, interview_invitation_id,
             version, payload, submitted_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          application.id, application.ownerSessionId, application.vacancyId, application.companyId,
          application.trackId, application.status, application.interviewInvitationId, application.version,
          JSON.stringify(application), application.submittedAt, application.updatedAt,
        ),
      ]);
      return 'created';
    } catch (error) {
      if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async updateApplication(application: JobApplicationRecord, expectedVersion: number): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE job_applications SET status = ?, version = ?, payload = ?, updated_at = ?
       WHERE id = ? AND owner_session_id = ? AND version = ?`,
    ).bind(
      application.status, application.version, JSON.stringify(application), application.updatedAt,
      application.id, application.ownerSessionId, expectedVersion,
    ).run();
    return (result.meta.changes ?? 0) === 1;
  }

  async getDecisionByApplication(applicationId: string, ownerSessionId: string): Promise<HiringDecisionRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM hiring_decisions WHERE application_id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(applicationId, ownerSessionId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as HiringDecisionRecord : undefined;
  }

  async createDecision(decision: HiringDecisionRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO hiring_decisions
          (id, owner_session_id, application_id, vacancy_id, interview_attempt_id, outcome, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        decision.id, decision.ownerSessionId, decision.applicationId, decision.vacancyId,
        decision.interviewAttemptId, decision.outcome, JSON.stringify(decision), decision.createdAt,
      ).run();
      return 'created';
    } catch (error) {
      if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async getOffer(id: string, ownerSessionId: string): Promise<JobOfferRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM job_offers WHERE id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(id, ownerSessionId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as JobOfferRecord : undefined;
  }

  async getOfferByApplication(applicationId: string, ownerSessionId: string): Promise<JobOfferRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM job_offers WHERE application_id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(applicationId, ownerSessionId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as JobOfferRecord : undefined;
  }

  async createOffer(offer: JobOfferRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO job_offers
          (id, owner_session_id, application_id, vacancy_id, company_id, status, version, payload, issued_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        offer.id, offer.ownerSessionId, offer.applicationId, offer.vacancyId, offer.companyId,
        offer.status, offer.version, JSON.stringify(offer), offer.issuedAt, offer.updatedAt,
      ).run();
      return 'created';
    } catch (error) {
      if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async updateOffer(offer: JobOfferRecord, expectedVersion: number): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE job_offers SET status = ?, version = ?, payload = ?, updated_at = ?
       WHERE id = ? AND owner_session_id = ? AND version = ?`,
    ).bind(offer.status, offer.version, JSON.stringify(offer), offer.updatedAt, offer.id, offer.ownerSessionId, expectedVersion).run();
    return (result.meta.changes ?? 0) === 1;
  }

  async getCurrentEmployment(ownerSessionId: string): Promise<EmploymentRecord | undefined> {
    const row = await this.database.prepare(
      "SELECT payload FROM employment_records WHERE owner_session_id = ? AND status = 'active' LIMIT 1",
    ).bind(ownerSessionId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as EmploymentRecord : undefined;
  }

  async getEmployment(id: string, ownerSessionId: string): Promise<EmploymentRecord | undefined> {
    const row = await this.database.prepare(
      'SELECT payload FROM employment_records WHERE id = ? AND owner_session_id = ? LIMIT 1',
    ).bind(id, ownerSessionId).first<PayloadRow>();
    return row ? JSON.parse(row.payload) as EmploymentRecord : undefined;
  }

  async listEmployment(ownerSessionId: string): Promise<EmploymentRecord[]> {
    const rows = await this.database.prepare(
      'SELECT payload FROM employment_records WHERE owner_session_id = ? ORDER BY started_at DESC',
    ).bind(ownerSessionId).all<PayloadRow>();
    return rows.results.map((row) => JSON.parse(row.payload) as EmploymentRecord);
  }

  async createEmployment(record: EmploymentRecord): Promise<'created' | 'conflict'> {
    try {
      await this.database.prepare(
        `INSERT INTO employment_records
          (id, owner_session_id, application_id, vacancy_id, company_id, track_id, status, payload, started_at, ended_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        record.id, record.ownerSessionId, record.applicationId, record.vacancyId, record.companyId,
        record.trackId, record.status, JSON.stringify(record), record.startedAt, record.endedAt ?? null,
      ).run();
      return 'created';
    } catch (error) {
      if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) return 'conflict';
      throw error;
    }
  }

  async updateEmployment(record: EmploymentRecord): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE employment_records SET status = ?, payload = ?, ended_at = ?
       WHERE id = ? AND owner_session_id = ?`,
    ).bind(record.status, JSON.stringify(record), record.endedAt ?? null, record.id, record.ownerSessionId).run();
    return (result.meta.changes ?? 0) === 1;
  }
}

export class InMemoryCareerStore implements CareerStore {
  private readonly applications = new Map<string, JobApplicationRecord>();
  private readonly decisions = new Map<string, HiringDecisionRecord>();
  private readonly offers = new Map<string, JobOfferRecord>();
  private readonly employments = new Map<string, EmploymentRecord>();

  constructor(private readonly interviews: InterviewStore) {}

  async listApplications(ownerSessionId: string): Promise<JobApplicationRecord[]> {
    return [...this.applications.values()].filter((item) => item.ownerSessionId === ownerSessionId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(clone);
  }
  async getApplication(id: string, ownerSessionId: string): Promise<JobApplicationRecord | undefined> {
    const item = this.applications.get(id); return item?.ownerSessionId === ownerSessionId ? clone(item) : undefined;
  }
  async findApplicationByVacancy(ownerSessionId: string, vacancyId: string): Promise<JobApplicationRecord | undefined> {
    const item = [...this.applications.values()].find((candidate) => candidate.ownerSessionId === ownerSessionId && candidate.vacancyId === vacancyId);
    return item ? clone(item) : undefined;
  }
  async createApplicationWithInvitation(application: JobApplicationRecord, invitation: InterviewInvitationRecord): Promise<'created' | 'conflict'> {
    if (await this.findApplicationByVacancy(application.ownerSessionId, application.vacancyId)) return 'conflict';
    if (await this.interviews.createInvitation(invitation) !== 'created') return 'conflict';
    this.applications.set(application.id, clone(application)); return 'created';
  }
  async updateApplication(application: JobApplicationRecord, expectedVersion: number): Promise<boolean> {
    const current = this.applications.get(application.id);
    if (!current || current.ownerSessionId !== application.ownerSessionId || current.version !== expectedVersion) return false;
    this.applications.set(application.id, clone(application)); return true;
  }
  async getDecisionByApplication(applicationId: string, ownerSessionId: string): Promise<HiringDecisionRecord | undefined> {
    const item = [...this.decisions.values()].find((candidate) => candidate.applicationId === applicationId && candidate.ownerSessionId === ownerSessionId);
    return item ? clone(item) : undefined;
  }
  async createDecision(decision: HiringDecisionRecord): Promise<'created' | 'conflict'> {
    if ([...this.decisions.values()].some((item) => item.applicationId === decision.applicationId || item.interviewAttemptId === decision.interviewAttemptId)) return 'conflict';
    this.decisions.set(decision.id, clone(decision)); return 'created';
  }
  async getOffer(id: string, ownerSessionId: string): Promise<JobOfferRecord | undefined> {
    const item = this.offers.get(id); return item?.ownerSessionId === ownerSessionId ? clone(item) : undefined;
  }
  async getOfferByApplication(applicationId: string, ownerSessionId: string): Promise<JobOfferRecord | undefined> {
    const item = [...this.offers.values()].find((candidate) => candidate.applicationId === applicationId && candidate.ownerSessionId === ownerSessionId);
    return item ? clone(item) : undefined;
  }
  async createOffer(offer: JobOfferRecord): Promise<'created' | 'conflict'> {
    if ([...this.offers.values()].some((item) => item.applicationId === offer.applicationId)) return 'conflict';
    this.offers.set(offer.id, clone(offer)); return 'created';
  }
  async updateOffer(offer: JobOfferRecord, expectedVersion: number): Promise<boolean> {
    const current = this.offers.get(offer.id);
    if (!current || current.ownerSessionId !== offer.ownerSessionId || current.version !== expectedVersion) return false;
    this.offers.set(offer.id, clone(offer)); return true;
  }
  async getCurrentEmployment(ownerSessionId: string): Promise<EmploymentRecord | undefined> {
    const item = [...this.employments.values()].find((candidate) => candidate.ownerSessionId === ownerSessionId && candidate.status === 'active');
    return item ? clone(item) : undefined;
  }
  async getEmployment(id: string, ownerSessionId: string): Promise<EmploymentRecord | undefined> {
    const item = this.employments.get(id);
    return item?.ownerSessionId === ownerSessionId ? clone(item) : undefined;
  }
  async listEmployment(ownerSessionId: string): Promise<EmploymentRecord[]> {
    return [...this.employments.values()].filter((item) => item.ownerSessionId === ownerSessionId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map(clone);
  }
  async createEmployment(record: EmploymentRecord): Promise<'created' | 'conflict'> {
    if (this.employments.has(record.id) || [...this.employments.values()].some((item) => item.applicationId === record.applicationId
      || (record.status === 'active' && item.ownerSessionId === record.ownerSessionId && item.status === 'active'))) return 'conflict';
    this.employments.set(record.id, clone(record)); return 'created';
  }
  async updateEmployment(record: EmploymentRecord): Promise<boolean> {
    const current = this.employments.get(record.id);
    if (!current || current.ownerSessionId !== record.ownerSessionId) return false;
    this.employments.set(record.id, clone(record)); return true;
  }
}

