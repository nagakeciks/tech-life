import { describe, expect, it } from 'vitest';
import { getInterviewConfiguration, getInterviewTrack } from '../src/interviews/catalog';
import {
  applyInterviewAnswer,
  createInterviewAttempt,
  toSafeInterviewView,
} from '../src/interviews/engine';
import {
  TrustedInterviewQuestionRepository,
  interviewQuestionKey,
} from '../src/interviews/questionRepository';
import type { InterviewInvitationRecord } from '../src/interviews/types';

function invitation(trackId: 'dotnet-developer' | 'it-support' = 'dotnet-developer'): InterviewInvitationRecord {
  return {
    id: `invitation-${trackId}`,
    ownerSessionId: 'owner-interview-engine-0001',
    trackId,
    companyId: trackId === 'it-support' ? 'northstar-it-services' : 'nexa-technologies',
    interviewMode: 'onsite',
    configurationId: 'entry-level',
    status: 'in_progress',
    version: 2,
    createdAt: '2026-11-18T00:00:00.000Z',
    updatedAt: '2026-11-18T00:00:00.000Z',
    expiresAt: '2026-11-25T00:00:00.000Z',
  };
}

describe('trusted interview question repository', () => {
  it('validates both 600-question banks and creates collision-safe composite identities', () => {
    const repository = new TrustedInterviewQuestionRepository(undefined, () => 0.25);
    const summaries = repository.bankSummary();
    expect(summaries).toHaveLength(2);
    expect(summaries.map((bank) => [bank.bankId, bank.questions, bank.categories.length])).toEqual([
      ['dotnet', 600, 10],
      ['it-support', 600, 10],
    ]);
    expect(interviewQuestionKey('dotnet', '2.0', 'C# Fundamentals', 1))
      .not.toBe(interviewQuestionKey('it-support', '1.0', 'C# Fundamentals', 1));
  });

  for (const trackId of ['dotnet-developer', 'it-support'] as const) {
    it(`selects ten category-complete 7/3 questions for ${trackId}`, () => {
      const repository = new TrustedInterviewQuestionRepository(undefined, () => 0.31);
      const track = getInterviewTrack(trackId)!;
      const configuration = getInterviewConfiguration('entry-level')!;
      const selected = repository.selectQuestions({
        bankId: track.bankId,
        totalQuestions: configuration.totalQuestions,
        difficultyDistribution: configuration.difficultyDistribution,
      });
      expect(selected).toHaveLength(10);
      expect(new Set(selected.map((question) => question.key)).size).toBe(10);
      expect(new Set(selected.map((question) => question.category)).size).toBe(10);
      expect(selected.filter((question) => question.difficulty === 'beginner')).toHaveLength(7);
      expect(selected.filter((question) => question.difficulty === 'intermediate')).toHaveLength(3);
      expect(selected.every((question) => question.bankId === track.bankId)).toBe(true);
    });
  }

  it('randomizes selection while preserving the configured structure', () => {
    const configuration = getInterviewConfiguration('entry-level')!;
    const first = new TrustedInterviewQuestionRepository(undefined, () => 0.01).selectQuestions({
      bankId: 'dotnet', totalQuestions: 10, difficultyDistribution: configuration.difficultyDistribution,
    });
    const second = new TrustedInterviewQuestionRepository(undefined, () => 0.91).selectQuestions({
      bankId: 'dotnet', totalQuestions: 10, difficultyDistribution: configuration.difficultyDistribution,
    });
    expect(first.map((question) => question.key)).not.toEqual(second.map((question) => question.key));
  });
});

describe('trusted interview progression and scoring', () => {
  function selected(repository: TrustedInterviewQuestionRepository) {
    const configuration = getInterviewConfiguration('entry-level')!;
    return repository.selectQuestions({
      bankId: 'dotnet', totalQuestions: 10, difficultyDistribution: configuration.difficultyDistribution,
    });
  }

  it('does not expose correctness, explanations, future questions, or scoring while active', () => {
    const repository = new TrustedInterviewQuestionRepository(undefined, () => 0.42);
    const questions = selected(repository);
    const attempt = createInterviewAttempt(invitation(), questions.map((question) => question.key), 'dotnet', '2.0', 'attempt-safe');
    const serialized = JSON.stringify(toSafeInterviewView(repository, invitation(), attempt));
    expect(serialized).not.toContain('correctAnswer');
    expect(serialized).not.toContain('explanation');
    expect(serialized).not.toContain('percentage');
    expect(serialized).not.toContain(questions[1]!.question);
    expect(serialized).toContain(questions[0]!.question);
  });

  it('scores an all-correct interview as Excellent and authorizes completed review', () => {
    const repository = new TrustedInterviewQuestionRepository(undefined, () => 0.44);
    const questions = selected(repository);
    let attempt = createInterviewAttempt(invitation(), questions.map((question) => question.key), 'dotnet', '2.0', 'attempt-correct');
    for (const [index, question] of questions.entries()) {
      attempt = applyInterviewAnswer(repository, attempt, question.key, question.correctAnswer, `correct-${index}`);
    }
    const view = toSafeInterviewView(repository, invitation(), attempt);
    expect(view.result).toMatchObject({ correctAnswers: 10, percentage: 100, score: 10, evaluation: { id: 'excellent' } });
    expect(view.result?.review).toHaveLength(10);
    expect(view.result?.review.every((entry) => entry.correct && Boolean(entry.explanation))).toBe(true);
  });

  it('calculates all-incorrect and mixed evaluation thresholds from actual answers', () => {
    const repository = new TrustedInterviewQuestionRepository(undefined, () => 0.47);
    const questions = selected(repository);
    let failed = createInterviewAttempt(invitation(), questions.map((question) => question.key), 'dotnet', '2.0', 'attempt-failed');
    for (const [index, question] of questions.entries()) {
      const wrong = question.choices.find((choice) => choice.id !== question.correctAnswer)!;
      failed = applyInterviewAnswer(repository, failed, question.key, wrong.id, `wrong-${index}`);
    }
    expect(failed.completion).toMatchObject({ correctAnswers: 0, percentage: 0, evaluation: { id: 'unsuccessful' } });

    let mixed = createInterviewAttempt(invitation(), questions.map((question) => question.key), 'dotnet', '2.0', 'attempt-mixed');
    for (const [index, question] of questions.entries()) {
      const choiceId = index < 7 ? question.correctAnswer : question.choices.find((choice) => choice.id !== question.correctAnswer)!.id;
      mixed = applyInterviewAnswer(repository, mixed, question.key, choiceId, `mixed-${index}`);
    }
    expect(mixed.completion).toMatchObject({ correctAnswers: 7, percentage: 70, evaluation: { id: 'good' } });
  });

  it('rejects forged question and choice references', () => {
    const repository = new TrustedInterviewQuestionRepository(undefined, () => 0.52);
    const questions = selected(repository);
    const attempt = createInterviewAttempt(invitation(), questions.map((question) => question.key), 'dotnet', '2.0', 'attempt-invalid');
    expect(() => applyInterviewAnswer(repository, attempt, questions[1]!.key, 'A', 'forged-question')).toThrow('not the current');
    expect(() => applyInterviewAnswer(repository, attempt, questions[0]!.key, 'Z', 'forged-choice')).toThrow('not available');
  });
});
