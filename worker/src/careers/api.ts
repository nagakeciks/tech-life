import { ApiError } from '../api';
import { getInterviewConfiguration } from '../interviews/catalog';
import { getGameCompany } from '../interviews/companies';
import { safeInterviewInvitation, toSafeInterviewSummary } from '../interviews/engine';
import { listScenarioMetadata } from '../catalog';
import type {
  InterviewAttemptRecord,
  InterviewInvitationRecord,
  InterviewLifecycleObserver,
  InterviewStore,
} from '../interviews/types';
import { getJobVacancy, safeJobCatalog, safeJobVacancy } from './catalog';
import type {
  CareerProfileView,
  CareerStore,
  EmploymentRecord,
  HiringDecisionRecord,
  JobApplicationRecord,
  JobOfferRecord,
  SafeJobApplication,
} from './types';

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;

function validateIdentifier(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 180 || !/^[A-Za-z0-9_:@.%+-]+$/.test(value)) {
    throw new ApiError(400, `${label} is invalid.`, 'INVALID_REQUEST');
  }
  return value;
}

export class CareerApiService implements InterviewLifecycleObserver {
  constructor(
    private readonly store: CareerStore,
    private readonly interviews: InterviewStore,
    private readonly now: () => Date = () => new Date(),
    private readonly id: () => string = () => crypto.randomUUID(),
  ) {}

  vacancies() { return safeJobCatalog(); }

  async createDevelopmentEmployment(ownerSessionId: string, vacancyId = 'nexa-junior-dotnet-001'): Promise<CareerProfileView> {
    const current = await this.store.getCurrentEmployment(ownerSessionId);
    if (current) return this.profile(ownerSessionId);
    const vacancy = getJobVacancy(vacancyId);
    if (!vacancy) throw new Error('The WFH QA vacancy is unavailable.');
    const timestamp = this.now().toISOString();
    const applicationId = this.id();
    const invitationId = this.id();
    const application: JobApplicationRecord = {
      id: applicationId, ownerSessionId, vacancyId: vacancy.id, companyId: vacancy.companyId,
      trackId: vacancy.trackId, status: 'hired', interviewInvitationId: invitationId, version: 1,
      submittedAt: timestamp, updatedAt: timestamp,
    };
    const invitation: InterviewInvitationRecord = {
      id: invitationId, ownerSessionId, trackId: vacancy.trackId, companyId: vacancy.companyId,
      interviewMode: 'onsite', applicationId, vacancyId: vacancy.id, source: 'development',
      positionTitle: vacancy.positionTitle, configurationId: vacancy.interviewConfigurationId,
      status: 'completed', version: 1, createdAt: timestamp, updatedAt: timestamp,
      expiresAt: new Date(this.now().getTime() + INVITATION_LIFETIME_MS).toISOString(),
    };
    if (await this.store.createApplicationWithInvitation(application, invitation) !== 'created') {
      throw new ApiError(409, 'The isolated WFH QA application could not be created.', 'QA_FIXTURE_CONFLICT');
    }
    const employment: EmploymentRecord = {
      id: this.id(), ownerSessionId, applicationId, vacancyId: vacancy.id, companyId: vacancy.companyId,
      positionTitle: vacancy.positionTitle, trackId: vacancy.trackId, careerTrack: vacancy.careerTrack,
      jobLevel: vacancy.jobLevel, monthlySalarySen: vacancy.monthlySalarySen, status: 'active', startedAt: timestamp,
    };
    if (await this.store.createEmployment(employment) !== 'created') {
      throw new ApiError(409, 'The isolated WFH QA employment could not be created.', 'QA_FIXTURE_CONFLICT');
    }
    return this.profile(ownerSessionId);
  }

  async applications(ownerSessionId: string): Promise<SafeJobApplication[]> {
    const records = await this.store.listApplications(ownerSessionId);
    return Promise.all(records.map((record) => this.safeApplication(record)));
  }

  async application(ownerSessionId: string, applicationId: string): Promise<SafeJobApplication> {
    return this.safeApplication(await this.requireApplication(ownerSessionId, applicationId));
  }

  async apply(ownerSessionId: string, vacancyIdInput: unknown): Promise<SafeJobApplication> {
    const vacancyId = validateIdentifier(vacancyIdInput, 'Vacancy');
    const vacancy = getJobVacancy(vacancyId);
    if (!vacancy || vacancy.status !== 'open') throw new ApiError(404, 'That vacancy is not available.', 'VACANCY_NOT_FOUND');
    const existing = await this.store.findApplicationByVacancy(ownerSessionId, vacancy.id);
    if (existing) {
      if (!['withdrawn', 'rejected', 'offer_declined'].includes(existing.status)) return this.safeApplication(existing);
      throw new ApiError(409, 'This vacancy already has an application in your history.', 'DUPLICATE_APPLICATION');
    }
    const configuration = getInterviewConfiguration(vacancy.interviewConfigurationId);
    if (!configuration) throw new Error(`Vacancy ${vacancy.id} references an unknown interview configuration.`);
    const timestamp = this.now().toISOString();
    const applicationId = this.id();
    const invitationId = this.id();
    const application: JobApplicationRecord = {
      id: applicationId,
      ownerSessionId,
      vacancyId: vacancy.id,
      companyId: vacancy.companyId,
      trackId: vacancy.trackId,
      status: 'interview_invited',
      interviewInvitationId: invitationId,
      version: 1,
      submittedAt: timestamp,
      updatedAt: timestamp,
    };
    const invitation: InterviewInvitationRecord = {
      id: invitationId,
      ownerSessionId,
      trackId: vacancy.trackId,
      companyId: vacancy.companyId,
      interviewMode: 'onsite',
      applicationId,
      vacancyId: vacancy.id,
      source: 'application',
      positionTitle: vacancy.positionTitle,
      configurationId: configuration.id,
      status: 'offered',
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      expiresAt: new Date(this.now().getTime() + INVITATION_LIFETIME_MS).toISOString(),
    };
    const created = await this.store.createApplicationWithInvitation(application, invitation);
    if (created !== 'created') {
      const raced = await this.store.findApplicationByVacancy(ownerSessionId, vacancy.id);
      if (raced) return this.safeApplication(raced);
      throw new ApiError(409, 'The application could not be created. Please try again.', 'APPLICATION_CONFLICT');
    }
    return this.safeApplication(application);
  }

  async withdraw(ownerSessionId: string, applicationId: string): Promise<SafeJobApplication> {
    const application = await this.requireApplication(ownerSessionId, applicationId);
    if (application.status === 'withdrawn') return this.safeApplication(application);
    if (!['submitted', 'under_review', 'interview_invited'].includes(application.status)) {
      throw new ApiError(409, 'This application can no longer be withdrawn.', 'INVALID_APPLICATION_TRANSITION');
    }
    const updated = this.withStatus(application, 'withdrawn');
    if (!await this.store.updateApplication(updated, application.version)) return this.application(ownerSessionId, application.id);
    const invitation = await this.interviews.getInvitation(application.interviewInvitationId, ownerSessionId);
    if (invitation && invitation.status === 'offered') {
      await this.interviews.updateInvitation({
        ...invitation, status: 'expired', version: invitation.version + 1, updatedAt: updated.updatedAt, expiresAt: updated.updatedAt,
      }, invitation.version);
    }
    return this.safeApplication(updated);
  }

  async processDecision(ownerSessionId: string, applicationId: string): Promise<SafeJobApplication> {
    let application = await this.requireApplication(ownerSessionId, applicationId);
    const existing = await this.store.getDecisionByApplication(application.id, ownerSessionId);
    if (existing) {
      const expectedStatus = existing.outcome === 'offer' ? 'offer_issued' : 'rejected';
      if (application.status === 'interview_completed') {
        const existingOffer = await this.store.getOfferByApplication(application.id, ownerSessionId);
        const reconciled: JobApplicationRecord = {
          ...application,
          status: expectedStatus,
          hiringDecisionId: existing.id,
          offerId: existingOffer?.id,
          version: application.version + 1,
          updatedAt: this.now().toISOString(),
        };
        if (await this.store.updateApplication(reconciled, application.version)) application = reconciled;
      }
      return this.safeApplication(application);
    }
    if (application.status !== 'interview_completed' || !application.interviewAttemptId) {
      throw new ApiError(409, 'Complete this application interview before requesting a hiring decision.', 'INTERVIEW_NOT_COMPLETE');
    }
    const vacancy = getJobVacancy(application.vacancyId);
    if (!vacancy) throw new Error(`Application ${application.id} references missing vacancy ${application.vacancyId}.`);
    const attempt = await this.interviews.getAttempt(application.interviewAttemptId, ownerSessionId);
    if (!attempt?.completion || attempt.status !== 'completed'
      || attempt.applicationId !== application.id || attempt.vacancyId !== vacancy.id || attempt.source !== 'application'
      || attempt.companyId !== vacancy.companyId || attempt.trackId !== vacancy.trackId) {
      throw new ApiError(409, 'The completed interview does not belong to this application.', 'INTERVIEW_APPLICATION_MISMATCH');
    }
    const passed = attempt.completion.percentage >= vacancy.hiringThreshold;
    const timestamp = this.now().toISOString();
    const decision: HiringDecisionRecord = {
      id: this.id(), ownerSessionId, applicationId: application.id, vacancyId: vacancy.id,
      interviewAttemptId: attempt.id, outcome: passed ? 'offer' : 'rejected',
      interviewPercentage: attempt.completion.percentage, requiredPercentage: vacancy.hiringThreshold,
      reason: passed
        ? `The technical result met the published ${vacancy.hiringThreshold}% hiring requirement.`
        : `The technical result did not meet the published ${vacancy.hiringThreshold}% hiring requirement. Review the interview feedback and continue building the assessed skills.`,
      createdAt: timestamp,
    };
    if (await this.store.createDecision(decision) !== 'created') return this.safeApplication(await this.requireApplication(ownerSessionId, application.id));
    let offer: JobOfferRecord | undefined;
    if (passed) {
      offer = {
        id: this.id(), ownerSessionId, applicationId: application.id, vacancyId: vacancy.id,
        companyId: vacancy.companyId, positionTitle: vacancy.positionTitle, trackId: vacancy.trackId,
        jobLevel: vacancy.jobLevel, monthlySalarySen: vacancy.monthlySalarySen,
        status: 'offered', version: 1, issuedAt: timestamp, updatedAt: timestamp,
      };
      if (await this.store.createOffer(offer) !== 'created') offer = await this.store.getOfferByApplication(application.id, ownerSessionId);
    }
    application = {
      ...application,
      status: passed ? 'offer_issued' : 'rejected',
      hiringDecisionId: decision.id,
      offerId: offer?.id,
      version: application.version + 1,
      updatedAt: timestamp,
    };
    await this.store.updateApplication(application, application.version - 1);
    return this.safeApplication(await this.requireApplication(ownerSessionId, application.id));
  }

  async offer(ownerSessionId: string, offerId: string): Promise<Omit<JobOfferRecord, 'ownerSessionId'>> {
    const offer = await this.requireOffer(ownerSessionId, offerId);
    const { ownerSessionId: _owner, ...safe } = offer;
    return safe;
  }

  async acceptOffer(ownerSessionId: string, offerId: string): Promise<CareerProfileView> {
    let offer = await this.requireOffer(ownerSessionId, offerId);
    const application = await this.requireApplication(ownerSessionId, offer.applicationId);
    if (offer.status === 'declined' || application.status === 'offer_declined') {
      throw new ApiError(409, 'This offer was declined and cannot be accepted.', 'OFFER_ALREADY_DECLINED');
    }
    if (offer.status === 'accepted' || application.status === 'hired') {
      if (application.status !== 'hired') {
        await this.store.updateApplication({
          ...application, status: 'hired', version: application.version + 1, updatedAt: offer.updatedAt,
        }, application.version);
      }
      return this.profile(ownerSessionId);
    }
    if (application.status !== 'offer_issued') throw new ApiError(409, 'This application does not have an active offer.', 'INVALID_OFFER_STATE');
    const vacancy = getJobVacancy(application.vacancyId)!;
    const timestamp = this.now().toISOString();
    const current = await this.store.getCurrentEmployment(ownerSessionId);
    if (current && current.applicationId !== application.id) {
      await this.store.updateEmployment({ ...current, status: 'ended', endedAt: timestamp });
    }
    const existingEmployment = (await this.store.listEmployment(ownerSessionId)).find((item) => item.applicationId === application.id);
    if (!existingEmployment) {
      const employment: EmploymentRecord = {
        id: this.id(), ownerSessionId, applicationId: application.id, vacancyId: vacancy.id,
        companyId: vacancy.companyId, positionTitle: vacancy.positionTitle, trackId: vacancy.trackId,
        careerTrack: vacancy.careerTrack, jobLevel: vacancy.jobLevel,
        monthlySalarySen: offer.monthlySalarySen ?? vacancy.monthlySalarySen, status: 'active', startedAt: timestamp,
      };
      if (await this.store.createEmployment(employment) !== 'created') {
        const raced = (await this.store.listEmployment(ownerSessionId)).find((item) => item.applicationId === application.id);
        if (!raced) throw new ApiError(409, 'Employment could not be created. Please refresh and try again.', 'EMPLOYMENT_CONFLICT');
      }
    }
    offer = { ...offer, status: 'accepted', version: offer.version + 1, updatedAt: timestamp };
    await this.store.updateOffer(offer, offer.version - 1);
    await this.store.updateApplication({
      ...application, status: 'hired', version: application.version + 1, updatedAt: timestamp,
    }, application.version);
    return this.profile(ownerSessionId);
  }

  async declineOffer(ownerSessionId: string, offerId: string): Promise<SafeJobApplication> {
    let offer = await this.requireOffer(ownerSessionId, offerId);
    const application = await this.requireApplication(ownerSessionId, offer.applicationId);
    if (offer.status === 'declined') return this.safeApplication(application);
    if (offer.status === 'accepted' || application.status === 'hired') {
      throw new ApiError(409, 'An accepted offer cannot be declined.', 'OFFER_ALREADY_ACCEPTED');
    }
    const timestamp = this.now().toISOString();
    offer = { ...offer, status: 'declined', version: offer.version + 1, updatedAt: timestamp };
    await this.store.updateOffer(offer, offer.version - 1);
    const updated = { ...application, status: 'offer_declined' as const, version: application.version + 1, updatedAt: timestamp };
    await this.store.updateApplication(updated, application.version);
    return this.safeApplication(await this.requireApplication(ownerSessionId, application.id));
  }

  async profile(ownerSessionId: string): Promise<CareerProfileView> {
    const employment = await this.store.getCurrentEmployment(ownerSessionId);
    const history = await this.store.listEmployment(ownerSessionId);
    const attempts = await this.interviews.listAttempts(ownerSessionId, this.now().toISOString());
    const applications = await this.applications(ownerSessionId);
    const workScenariosAvailable = employment
      ? listScenarioMetadata().some((scenario) => scenario.careerTrack === employment.trackId)
      : false;
    return {
      employmentStatus: employment ? 'employed' : 'unemployed',
      currentEmployment: employment ? this.safeEmployment(employment) : undefined,
      employmentHistory: history.map((item) => this.safeEmployment(item)),
      applications,
      completedInterviews: attempts.filter((attempt) => attempt.status === 'completed').length,
      workAvailability: employment
        ? {
          trackId: employment.trackId,
          workScenariosAvailable,
          dotnetScenariosAvailable: employment.trackId === 'dotnet-developer' && workScenariosAvailable,
          message: workScenariosAvailable
            ? `${employment.careerTrack} daily-work assignments are available through My Tasks.`
            : `Dedicated ${employment.careerTrack} daily-work assignments are not available yet.`,
        }
        : {
          workScenariosAvailable: false,
          dotnetScenariosAvailable: false,
          message: 'Accept an eligible job offer to unlock daily-work assignments.',
        },
    };
  }

  async invitationAccepted(invitation: InterviewInvitationRecord): Promise<void> {
    await this.syncApplicationFromInterview(invitation, undefined, 'interview_accepted');
  }

  async interviewStarted(invitation: InterviewInvitationRecord, attempt: InterviewAttemptRecord): Promise<void> {
    await this.syncApplicationFromInterview(invitation, attempt, 'interview_in_progress');
  }

  async interviewCompleted(invitation: InterviewInvitationRecord, attempt: InterviewAttemptRecord): Promise<void> {
    await this.syncApplicationFromInterview(invitation, attempt, 'interview_completed');
  }

  private async syncApplicationFromInterview(
    invitation: InterviewInvitationRecord,
    attempt: InterviewAttemptRecord | undefined,
    status: 'interview_accepted' | 'interview_in_progress' | 'interview_completed',
  ): Promise<void> {
    if (invitation.source !== 'application' || !invitation.applicationId) return;
    const application = await this.store.getApplication(invitation.applicationId, invitation.ownerSessionId);
    if (!application || application.interviewInvitationId !== invitation.id
      || application.vacancyId !== invitation.vacancyId || application.companyId !== invitation.companyId
      || application.trackId !== invitation.trackId) return;
    const rank = ['interview_invited', 'interview_accepted', 'interview_in_progress', 'interview_completed'];
    if (rank.indexOf(application.status) < 0 || rank.indexOf(application.status) >= rank.indexOf(status)) return;
    const updated: JobApplicationRecord = {
      ...application,
      status,
      interviewAttemptId: attempt?.id ?? application.interviewAttemptId,
      version: application.version + 1,
      updatedAt: this.now().toISOString(),
    };
    await this.store.updateApplication(updated, application.version);
  }

  private async safeApplication(record: JobApplicationRecord): Promise<SafeJobApplication> {
    const vacancy = getJobVacancy(record.vacancyId);
    if (!vacancy) throw new Error(`Application ${record.id} references missing vacancy ${record.vacancyId}.`);
    const invitation = await this.interviews.getInvitation(record.interviewInvitationId, record.ownerSessionId);
    const attempt = record.interviewAttemptId
      ? await this.interviews.getAttempt(record.interviewAttemptId, record.ownerSessionId)
      : await this.interviews.findAttemptByInvitation(record.ownerSessionId, record.interviewInvitationId, this.now().toISOString());
    const decision = await this.store.getDecisionByApplication(record.id, record.ownerSessionId);
    const offer = await this.store.getOfferByApplication(record.id, record.ownerSessionId);
    const { ownerSessionId: _owner, ...safeRecord } = record;
    const nextAction: SafeJobApplication['nextAction'] = record.status === 'interview_invited' ? 'accept_interview'
      : record.status === 'interview_accepted' ? 'attend_interview'
        : record.status === 'interview_in_progress' ? 'resume_interview'
          : record.status === 'interview_completed' ? 'process_decision'
            : record.status === 'offer_issued' ? 'view_offer' : 'none';
    return {
      ...safeRecord,
      vacancy: safeJobVacancy(vacancy),
      invitation: invitation ? safeInterviewInvitation(invitation) : undefined,
      interview: invitation && attempt ? toSafeInterviewSummary(invitation, attempt) : undefined,
      decision: decision ? (({ ownerSessionId: _decisionOwner, ...safe }) => safe)(decision) : undefined,
      offer: offer ? (({ ownerSessionId: _offerOwner, ...safe }) => safe)(offer) : undefined,
      nextAction,
    };
  }

  private safeEmployment(record: EmploymentRecord) {
    const company = getGameCompany(record.companyId);
    if (!company) throw new Error(`Employment ${record.id} references missing company ${record.companyId}.`);
    const { ownerSessionId: _owner, ...safe } = record;
    return { ...safe, company: { ...company } };
  }

  private withStatus(application: JobApplicationRecord, status: JobApplicationRecord['status']): JobApplicationRecord {
    return { ...application, status, version: application.version + 1, updatedAt: this.now().toISOString() };
  }

  private async requireApplication(ownerSessionId: string, applicationId: string): Promise<JobApplicationRecord> {
    validateIdentifier(applicationId, 'Application');
    const application = await this.store.getApplication(applicationId, ownerSessionId);
    if (!application) throw new ApiError(404, 'This job application was not found.', 'APPLICATION_NOT_FOUND');
    return application;
  }

  private async requireOffer(ownerSessionId: string, offerId: string): Promise<JobOfferRecord> {
    validateIdentifier(offerId, 'Offer');
    const offer = await this.store.getOffer(offerId, ownerSessionId);
    if (!offer) throw new ApiError(404, 'This job offer was not found.', 'OFFER_NOT_FOUND');
    return offer;
  }
}

