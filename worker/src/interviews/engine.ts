import { getInterviewConfiguration, getInterviewTrack } from './catalog';
import { getGameCompany, legacyCompanyId } from './companies';
import type { InterviewQuestionRepository } from './questionRepository';
import type {
  InterviewAnswerRecord,
  InterviewAttemptRecord,
  InterviewCompletionRecord,
  InterviewEvaluation,
  InterviewInvitationRecord,
  SafeInterviewAttemptSummary,
  SafeInterviewAttemptView,
  SafeInterviewInvitation,
} from './types';

const ATTEMPT_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;

const EVALUATIONS: ReadonlyArray<{ minimum: number; evaluation: InterviewEvaluation }> = [
  { minimum: 90, evaluation: { id: 'excellent', label: 'Excellent', description: 'Exceptional technical breadth across the assessed categories.' } },
  { minimum: 70, evaluation: { id: 'good', label: 'Good', description: 'A solid technical result with a few areas to strengthen.' } },
  { minimum: 50, evaluation: { id: 'needs_improvement', label: 'Needs Improvement', description: 'The fundamentals are developing, but several assessed areas need more practice.' } },
  { minimum: 0, evaluation: { id: 'unsuccessful', label: 'Unsuccessful', description: 'The assessment threshold was not met in this attempt.' } },
];

export class InvalidInterviewAnswerError extends Error {}

function expiry(now: Date): string {
  return new Date(now.getTime() + ATTEMPT_LIFETIME_MS).toISOString();
}

function requireQuestion(repository: InterviewQuestionRepository, key: string) {
  const question = repository.getQuestion(key);
  if (!question) throw new Error(`Persisted interview references missing trusted question ${key}.`);
  return question;
}

export function safeInterviewInvitation(record: InterviewInvitationRecord): SafeInterviewInvitation {
  const track = getInterviewTrack(record.trackId);
  const configuration = getInterviewConfiguration(record.configurationId);
  const company = getGameCompany(record.companyId ?? legacyCompanyId(record.trackId));
  if (!track || !configuration || !company) throw new Error(`Persisted interview invitation ${record.id} references invalid configuration.`);
  return {
    id: record.id,
    trackId: track.id,
    company: { ...company },
    interviewMode: record.interviewMode ?? 'onsite',
    applicationId: record.applicationId,
    vacancyId: record.vacancyId,
    source: record.source ?? 'legacy',
    configurationId: configuration.id,
    title: track.title,
    positionTitle: record.positionTitle ?? track.positionTitle,
    careerTrack: track.careerTrack,
    difficultyLabel: configuration.label,
    questionCount: configuration.totalQuestions,
    interviewerRole: track.interviewerRole,
    interviewerCharacterId: company.interviewerCharacterId,
    location: `${company.name} — Interview Room`,
    description: track.description,
    status: record.status,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  };
}

export function createInterviewAttempt(
  invitation: InterviewInvitationRecord,
  questionKeys: string[],
  bankId: string,
  bankVersion: string,
  attemptId: string,
  now = new Date(),
): InterviewAttemptRecord {
  const timestamp = now.toISOString();
  return {
    id: attemptId,
    invitationId: invitation.id,
    ownerSessionId: invitation.ownerSessionId,
    trackId: invitation.trackId,
    companyId: invitation.companyId,
    interviewMode: invitation.interviewMode,
    applicationId: invitation.applicationId,
    vacancyId: invitation.vacancyId,
    source: invitation.source ?? 'legacy',
    bankId,
    bankVersion,
    configurationId: invitation.configurationId,
    questionKeys: [...questionKeys],
    currentIndex: 0,
    answers: [],
    status: 'active',
    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
    expiresAt: expiry(now),
  };
}

function evaluate(correctAnswers: number, totalQuestions: number): InterviewCompletionRecord {
  const percentage = totalQuestions === 0 ? 0 : Math.round((correctAnswers / totalQuestions) * 100);
  const evaluation = EVALUATIONS.find((candidate) => percentage >= candidate.minimum)?.evaluation ?? EVALUATIONS.at(-1)!.evaluation;
  return {
    correctAnswers,
    incorrectAnswers: totalQuestions - correctAnswers,
    totalQuestions,
    percentage,
    score: correctAnswers,
    evaluation: { ...evaluation },
    completedAt: '',
  };
}

export function applyInterviewAnswer(
  repository: InterviewQuestionRepository,
  existing: InterviewAttemptRecord,
  questionKey: string,
  selectedChoiceId: string,
  requestId: string,
  now = new Date(),
): InterviewAttemptRecord {
  if (existing.status !== 'active') throw new InvalidInterviewAnswerError('This interview is already complete.');
  const currentKey = existing.questionKeys[existing.currentIndex];
  if (!currentKey || questionKey !== currentKey) {
    throw new InvalidInterviewAnswerError('That is not the current interview question.');
  }
  const question = requireQuestion(repository, currentKey);
  if (!question.choices.some((choice) => choice.id === selectedChoiceId)) {
    throw new InvalidInterviewAnswerError('That answer choice is not available for the current question.');
  }
  const timestamp = now.toISOString();
  const answer: InterviewAnswerRecord = {
    requestId,
    questionKey,
    selectedChoiceId,
    correct: selectedChoiceId === question.correctAnswer,
    answeredAt: timestamp,
  };
  const answers = [...existing.answers, answer];
  const currentIndex = existing.currentIndex + 1;
  const completed = currentIndex >= existing.questionKeys.length;
  const completion = completed
    ? { ...evaluate(answers.filter((candidate) => candidate.correct).length, existing.questionKeys.length), completedAt: timestamp }
    : undefined;
  return {
    ...structuredClone(existing),
    answers,
    currentIndex,
    status: completed ? 'completed' : 'active',
    completion,
    version: existing.version + 1,
    updatedAt: timestamp,
    expiresAt: expiry(now),
  };
}

export function toSafeInterviewView(
  repository: InterviewQuestionRepository,
  invitation: InterviewInvitationRecord,
  attempt: InterviewAttemptRecord,
): SafeInterviewAttemptView {
  if (attempt.status === 'expired') throw new Error('Expired interviews cannot be rendered.');
  const currentKey = attempt.status === 'active' ? attempt.questionKeys[attempt.currentIndex] : undefined;
  const current = currentKey ? requireQuestion(repository, currentKey) : undefined;
  const result = attempt.completion ? {
    ...structuredClone(attempt.completion),
    categoryPerformance: [...new Set(attempt.questionKeys.map((key) => requireQuestion(repository, key).category))]
      .map((category) => {
        const keys = attempt.questionKeys.filter((key) => requireQuestion(repository, key).category === category);
        return {
          category,
          correct: attempt.answers.filter((answer) => keys.includes(answer.questionKey) && answer.correct).length,
          total: keys.length,
        };
      }),
    review: attempt.questionKeys.map((key) => {
      const question = requireQuestion(repository, key);
      const answer = attempt.answers.find((candidate) => candidate.questionKey === key);
      if (!answer) throw new Error(`Completed interview ${attempt.id} is missing an answer for ${key}.`);
      return {
        key,
        category: question.category,
        difficulty: question.difficulty,
        question: question.question,
        choices: question.choices.map((choice) => ({ ...choice })),
        selectedChoiceId: answer.selectedChoiceId,
        correctChoiceId: question.correctAnswer,
        explanation: question.explanation,
        correct: answer.correct,
      };
    }),
  } : undefined;

  return {
    invitation: safeInterviewInvitation(invitation),
    attempt: {
      id: attempt.id,
      status: attempt.status,
      version: attempt.version,
      answered: attempt.answers.length,
      total: attempt.questionKeys.length,
      updatedAt: attempt.updatedAt,
      expiresAt: attempt.expiresAt,
    },
    currentQuestion: current ? {
      key: current.key,
      category: current.category,
      difficulty: current.difficulty,
      question: current.question,
      choices: current.choices.map((choice) => ({ ...choice })),
      position: attempt.currentIndex + 1,
      total: attempt.questionKeys.length,
    } : null,
    result,
  };
}

export function toSafeInterviewSummary(
  invitation: InterviewInvitationRecord,
  attempt: InterviewAttemptRecord,
): SafeInterviewAttemptSummary {
  const safeInvitation = safeInterviewInvitation(invitation);
  return {
    attemptId: attempt.id,
    invitationId: invitation.id,
    trackId: invitation.trackId,
    companyId: safeInvitation.company.id,
    companyName: safeInvitation.company.name,
    companyTheme: safeInvitation.company.visualTheme,
    title: safeInvitation.title,
    positionTitle: safeInvitation.positionTitle,
    configurationId: invitation.configurationId,
    applicationId: attempt.applicationId,
    vacancyId: attempt.vacancyId,
    source: attempt.source ?? 'legacy',
    difficultyLabel: safeInvitation.difficultyLabel,
    status: attempt.status === 'completed' ? 'completed' : 'active',
    answered: attempt.answers.length,
    total: attempt.questionKeys.length,
    updatedAt: attempt.updatedAt,
    result: attempt.completion ? structuredClone(attempt.completion) : undefined,
  };
}
