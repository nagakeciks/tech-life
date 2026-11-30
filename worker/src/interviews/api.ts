import { ApiError } from '../api';
import { getInterviewConfiguration, getInterviewTrack, safeInterviewCatalog } from './catalog';
import { DEFAULT_COMPANY_ID, getGameCompany } from './companies';
import {
  applyInterviewAnswer,
  createInterviewAttempt,
  InvalidInterviewAnswerError,
  safeInterviewInvitation,
  toSafeInterviewSummary,
  toSafeInterviewView,
} from './engine';
import { interviewQuestionRepository, type InterviewQuestionRepository } from './questionRepository';
import type { InterviewInvitationRecord, InterviewLifecycleObserver, InterviewStore } from './types';

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;

function validateIdentifier(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 180 || !/^[A-Za-z0-9_:@.%+-]+$/.test(value)) {
    throw new ApiError(400, `${label} is invalid.`, 'INVALID_REQUEST');
  }
  return value;
}

export class InterviewApiService {
  constructor(
    private readonly store: InterviewStore,
    private readonly questions: InterviewQuestionRepository = interviewQuestionRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly id: () => string = () => crypto.randomUUID(),
    private readonly observer?: InterviewLifecycleObserver,
  ) {}

  catalog() {
    return safeInterviewCatalog();
  }

  async createDevelopmentInvitation(ownerSessionId: string, trackId: unknown, configurationId: unknown, companyId: unknown = DEFAULT_COMPANY_ID) {
    const track = getInterviewTrack(validateIdentifier(trackId, 'Track'));
    const configuration = getInterviewConfiguration(validateIdentifier(configurationId, 'Configuration'));
    const company = getGameCompany(validateIdentifier(companyId, 'Company'));
    if (!track || !configuration || !company) throw new ApiError(404, 'That interview configuration is not available.', 'INTERVIEW_CONFIGURATION_NOT_FOUND');
    const now = this.now();
    const timestamp = now.toISOString();
    const invitation: InterviewInvitationRecord = {
      id: this.id(),
      ownerSessionId,
      trackId: track.id,
      companyId: company.id,
      interviewMode: 'onsite',
      source: 'development',
      configurationId: configuration.id,
      status: 'offered',
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      expiresAt: new Date(now.getTime() + INVITATION_LIFETIME_MS).toISOString(),
    };
    if (await this.store.createInvitation(invitation) !== 'created') {
      throw new ApiError(409, 'The interview invitation could not be created. Please try again.', 'INTERVIEW_INVITATION_CONFLICT');
    }
    return safeInterviewInvitation(invitation);
  }

  async invitations(ownerSessionId: string) {
    const records = await this.store.listInvitations(ownerSessionId, this.now().toISOString());
    return records.map(safeInterviewInvitation);
  }

  async acceptInvitation(ownerSessionId: string, invitationId: string) {
    const invitation = await this.requireInvitation(ownerSessionId, invitationId);
    if (invitation.status !== 'offered') {
      await this.observer?.invitationAccepted(invitation);
      return safeInterviewInvitation(invitation);
    }
    const updated: InterviewInvitationRecord = {
      ...invitation,
      status: 'accepted',
      version: invitation.version + 1,
      updatedAt: this.now().toISOString(),
    };
    if (await this.store.updateInvitation(updated, invitation.version)) {
      await this.observer?.invitationAccepted(updated);
      return safeInterviewInvitation(updated);
    }
    return safeInterviewInvitation(await this.requireInvitation(ownerSessionId, invitationId));
  }

  async start(ownerSessionId: string, invitationId: string) {
    const now = this.now();
    const invitation = await this.requireInvitation(ownerSessionId, invitationId);
    const existing = await this.store.findAttemptByInvitation(ownerSessionId, invitation.id, now.toISOString());
    if (existing) {
      if (existing.status === 'completed') await this.observer?.interviewCompleted(invitation, existing);
      else await this.observer?.interviewStarted(invitation, existing);
      return toSafeInterviewView(this.questions, invitation, existing);
    }
    if (invitation.status !== 'accepted') {
      throw new ApiError(409, 'Accept this interview invitation before starting it.', 'INTERVIEW_NOT_ACCEPTED');
    }
    const active = await this.store.findActiveAttempt(ownerSessionId, now.toISOString());
    if (active) {
      throw new ApiError(409, 'Finish or resume the active interview before starting another.', 'ACTIVE_INTERVIEW_CONFLICT');
    }
    const track = getInterviewTrack(invitation.trackId)!;
    const configuration = getInterviewConfiguration(invitation.configurationId)!;
    const selected = this.questions.selectQuestions({
      bankId: track.bankId,
      totalQuestions: configuration.totalQuestions,
      difficultyDistribution: configuration.difficultyDistribution,
    });
    const bankVersion = selected[0]?.bankVersion;
    if (!bankVersion) throw new Error('Interview selection returned no questions.');
    const attempt = createInterviewAttempt(invitation, selected.map((question) => question.key), track.bankId, bankVersion, this.id(), now);
    if (await this.store.createAttempt(attempt) !== 'created') {
      const raced = await this.store.findAttemptByInvitation(ownerSessionId, invitation.id, now.toISOString());
      if (raced) return toSafeInterviewView(this.questions, invitation, raced);
      throw new ApiError(409, 'Another interview started first. Resume it from the accepted invitation.', 'ACTIVE_INTERVIEW_CONFLICT');
    }
    const inProgress: InterviewInvitationRecord = {
      ...invitation,
      status: 'in_progress',
      version: invitation.version + 1,
      updatedAt: now.toISOString(),
    };
    await this.store.updateInvitation(inProgress, invitation.version);
    await this.observer?.interviewStarted(inProgress, attempt);
    return toSafeInterviewView(this.questions, inProgress, attempt);
  }

  async attempts(ownerSessionId: string) {
    const now = this.now().toISOString();
    const attempts = await this.store.listAttempts(ownerSessionId, now);
    const summaries = [];
    for (const attempt of attempts) {
      const invitation = await this.store.getInvitation(attempt.invitationId, ownerSessionId);
      if (invitation) summaries.push(toSafeInterviewSummary(invitation, attempt));
    }
    return summaries;
  }

  async current(ownerSessionId: string, attemptId: string) {
    const attempt = await this.requireAttempt(ownerSessionId, attemptId);
    const invitation = await this.requireInvitation(ownerSessionId, attempt.invitationId);
    return toSafeInterviewView(this.questions, invitation, attempt);
  }

  async answer(
    ownerSessionId: string,
    attemptId: string,
    input: { questionKey: unknown; choiceId: unknown; expectedVersion: unknown; requestId: unknown },
  ) {
    const questionKey = validateIdentifier(input.questionKey, 'Question');
    const choiceId = validateIdentifier(input.choiceId, 'Choice');
    const requestId = validateIdentifier(input.requestId, 'Request');
    if (!Number.isInteger(input.expectedVersion) || (input.expectedVersion as number) < 1) {
      throw new ApiError(400, 'Expected version is invalid.', 'INVALID_REQUEST');
    }
    const attempt = await this.requireAttempt(ownerSessionId, attemptId);
    const invitation = await this.requireInvitation(ownerSessionId, attempt.invitationId);
    if (attempt.answers.some((answer) => answer.requestId === requestId)) {
      if (attempt.status === 'completed') await this.observer?.interviewCompleted(invitation, attempt);
      return toSafeInterviewView(this.questions, invitation, attempt);
    }
    if (attempt.version !== input.expectedVersion) {
      throw new ApiError(409, 'This interview changed in another request. Refresh to restore the current question.', 'STALE_INTERVIEW');
    }
    let updated;
    try {
      updated = applyInterviewAnswer(this.questions, attempt, questionKey, choiceId, requestId, this.now());
    } catch (error) {
      if (error instanceof InvalidInterviewAnswerError) throw new ApiError(422, error.message, 'INVALID_INTERVIEW_ANSWER');
      throw error;
    }
    if (!await this.store.updateAttempt(updated, attempt.version)) {
      const latest = await this.requireAttempt(ownerSessionId, attemptId);
      if (latest.answers.some((answer) => answer.requestId === requestId)) {
        return toSafeInterviewView(this.questions, invitation, latest);
      }
      throw new ApiError(409, 'This interview changed in another request. Refresh to restore the current question.', 'STALE_INTERVIEW');
    }
    let currentInvitation = invitation;
    if (updated.status === 'completed' && invitation.status !== 'completed') {
      const completedInvitation: InterviewInvitationRecord = {
        ...invitation,
        status: 'completed',
        version: invitation.version + 1,
        updatedAt: updated.updatedAt,
      };
      if (await this.store.updateInvitation(completedInvitation, invitation.version)) currentInvitation = completedInvitation;
      else currentInvitation = await this.requireInvitation(ownerSessionId, invitation.id);
      await this.observer?.interviewCompleted(currentInvitation, updated);
    }
    return toSafeInterviewView(this.questions, currentInvitation, updated);
  }

  private async requireInvitation(ownerSessionId: string, invitationId: string): Promise<InterviewInvitationRecord> {
    validateIdentifier(invitationId, 'Invitation');
    const invitation = await this.store.getInvitation(invitationId, ownerSessionId);
    if (!invitation) throw new ApiError(404, 'This interview invitation was not found.', 'INTERVIEW_INVITATION_NOT_FOUND');
    if (invitation.status === 'expired' || invitation.expiresAt <= this.now().toISOString()) {
      throw new ApiError(410, 'This interview invitation has expired.', 'INTERVIEW_INVITATION_EXPIRED');
    }
    return invitation;
  }

  private async requireAttempt(ownerSessionId: string, attemptId: string) {
    validateIdentifier(attemptId, 'Attempt');
    const attempt = await this.store.getAttempt(attemptId, ownerSessionId);
    if (!attempt) throw new ApiError(404, 'This interview attempt was not found.', 'INTERVIEW_ATTEMPT_NOT_FOUND');
    if (attempt.status === 'expired' || attempt.expiresAt <= this.now().toISOString()) {
      throw new ApiError(410, 'This interview attempt has expired.', 'INTERVIEW_ATTEMPT_EXPIRED');
    }
    return attempt;
  }
}
