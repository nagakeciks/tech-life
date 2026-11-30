import dotnetQuestionBank from '../../../Technical_Questions/dotnet_600_technical_questions.json';
import itSupportQuestionBank from '../../../Technical_Questions/it_support_600_technical_questions.json';
import type {
  DifficultyDistribution,
  InterviewDifficulty,
  QuestionBankDefinition,
  TrustedInterviewQuestion,
} from './types';

const DIFFICULTIES: readonly InterviewDifficulty[] = ['beginner', 'intermediate', 'advanced'];

export interface InterviewQuestionSelection {
  bankId: string;
  totalQuestions: number;
  difficultyDistribution: DifficultyDistribution;
}

export interface InterviewQuestionRepository {
  getQuestion(questionKey: string): TrustedInterviewQuestion | undefined;
  selectQuestions(request: InterviewQuestionSelection): TrustedInterviewQuestion[];
  bankSummary(): Array<{ bankId: string; title: string; version: string; questions: number; categories: string[] }>;
}

export function interviewQuestionKey(
  bankId: string,
  bankVersion: string,
  category: string,
  id: number,
): string {
  return `${bankId}@${bankVersion}:${encodeURIComponent(category)}:${id}`;
}

function cloneQuestion(question: TrustedInterviewQuestion): TrustedInterviewQuestion {
  return { ...question, choices: question.choices.map((choice) => ({ ...choice })) };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const output = [...items];
  for (let index = output.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    const current = output[index];
    const swap = output[swapIndex];
    if (current === undefined || swap === undefined) continue;
    output[index] = swap;
    output[swapIndex] = current;
  }
  return output;
}

function validateBank(bankId: string, bank: QuestionBankDefinition): TrustedInterviewQuestion[] {
  if (!bank.title || !bank.version || bank.totalQuestions !== bank.questions.length) {
    throw new Error(`Invalid interview question bank ${bankId}: metadata count does not match its questions.`);
  }
  const numericIds = new Set<number>();
  const compositeKeys = new Set<string>();
  const categoryDifficulties = new Map<string, Record<InterviewDifficulty, number>>();
  const trusted: TrustedInterviewQuestion[] = [];

  for (const question of bank.questions) {
    if (!Number.isInteger(question.id) || numericIds.has(question.id)) {
      throw new Error(`Invalid interview question bank ${bankId}: duplicate or invalid question id ${question.id}.`);
    }
    numericIds.add(question.id);
    if (!question.category || !DIFFICULTIES.includes(question.difficulty)) {
      throw new Error(`Invalid interview question bank ${bankId}: question ${question.id} has invalid classification.`);
    }
    if (!question.question.trim() || !question.explanation.trim() || question.choices.length !== 4) {
      throw new Error(`Invalid interview question bank ${bankId}: question ${question.id} is incomplete.`);
    }
    const choiceIds = new Set(question.choices.map((choice) => choice.id));
    if (choiceIds.size !== 4 || question.choices.some((choice) => !choice.id || !choice.text.trim())
      || !choiceIds.has(question.correctAnswer)) {
      throw new Error(`Invalid interview question bank ${bankId}: question ${question.id} has invalid choices or answer reference.`);
    }
    const key = interviewQuestionKey(bankId, bank.version, question.category, question.id);
    if (compositeKeys.has(key)) throw new Error(`Invalid interview question bank ${bankId}: duplicate composite key ${key}.`);
    compositeKeys.add(key);
    const counts = categoryDifficulties.get(question.category) ?? { beginner: 0, intermediate: 0, advanced: 0 };
    counts[question.difficulty] += 1;
    categoryDifficulties.set(question.category, counts);
    trusted.push({ ...question, key, bankId, bankVersion: bank.version, choices: question.choices.map((choice) => ({ ...choice })) });
  }

  if (categoryDifficulties.size !== 10) throw new Error(`Invalid interview question bank ${bankId}: expected 10 categories.`);
  for (const [category, counts] of categoryDifficulties) {
    for (const difficulty of DIFFICULTIES) {
      if (counts[difficulty] !== 20) {
        throw new Error(`Invalid interview question bank ${bankId}: ${category}/${difficulty} has ${counts[difficulty]} questions.`);
      }
    }
  }
  return trusted;
}

export class TrustedInterviewQuestionRepository implements InterviewQuestionRepository {
  private readonly banks = new Map<string, { definition: QuestionBankDefinition; questions: TrustedInterviewQuestion[] }>();
  private readonly questions = new Map<string, TrustedInterviewQuestion>();

  constructor(
    definitions: Readonly<Record<string, QuestionBankDefinition>> = {
      dotnet: dotnetQuestionBank as QuestionBankDefinition,
      'it-support': itSupportQuestionBank as QuestionBankDefinition,
    },
    private readonly random: () => number = Math.random,
  ) {
    for (const [bankId, definition] of Object.entries(definitions)) {
      const questions = validateBank(bankId, definition);
      this.banks.set(bankId, { definition, questions });
      for (const question of questions) {
        if (this.questions.has(question.key)) throw new Error(`Duplicate interview question key ${question.key}.`);
        this.questions.set(question.key, question);
      }
    }
  }

  getQuestion(questionKey: string): TrustedInterviewQuestion | undefined {
    const question = this.questions.get(questionKey);
    return question ? cloneQuestion(question) : undefined;
  }

  selectQuestions(request: InterviewQuestionSelection): TrustedInterviewQuestion[] {
    const bank = this.banks.get(request.bankId);
    if (!bank) throw new Error(`Unknown interview question bank ${request.bankId}.`);
    const requestedTotal = Object.values(request.difficultyDistribution).reduce((sum, count) => sum + count, 0);
    if (request.totalQuestions !== requestedTotal || !Number.isInteger(request.totalQuestions) || request.totalQuestions <= 0) {
      throw new Error('Interview difficulty distribution must equal the requested question count.');
    }
    const categories = [...new Set(bank.questions.map((question) => question.category))];
    if (request.totalQuestions > categories.length) {
      throw new Error(`One-question-per-category selection supports at most ${categories.length} questions for ${request.bankId}.`);
    }
    const difficultySlots = DIFFICULTIES.flatMap((difficulty) => Array.from(
      { length: request.difficultyDistribution[difficulty] },
      () => difficulty,
    ));
    const selectedCategories = shuffled(categories, this.random).slice(0, request.totalQuestions);
    const selectedDifficulties = shuffled(difficultySlots, this.random);
    const selected = selectedCategories.map((category, index) => {
      const difficulty = selectedDifficulties[index];
      if (!difficulty) throw new Error('Interview selection could not assign a difficulty slot.');
      const candidates = bank.questions.filter((question) => question.category === category && question.difficulty === difficulty);
      const question = candidates[Math.floor(this.random() * candidates.length)];
      if (!question) throw new Error(`No ${difficulty} interview question is available for ${category}.`);
      return question;
    });
    return shuffled(selected, this.random).map(cloneQuestion);
  }

  bankSummary(): Array<{ bankId: string; title: string; version: string; questions: number; categories: string[] }> {
    return [...this.banks].map(([bankId, bank]) => ({
      bankId,
      title: bank.definition.title,
      version: bank.definition.version,
      questions: bank.questions.length,
      categories: [...new Set(bank.questions.map((question) => question.category))].sort(),
    }));
  }
}

export const interviewQuestionRepository = new TrustedInterviewQuestionRepository();
