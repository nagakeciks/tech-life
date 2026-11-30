export type TechnicalQuestionDifficulty = 'beginner' | 'intermediate' | 'advanced';

export interface TechnicalQuestionChoice {
  id: string;
  text: string;
}

export interface TechnicalQuestion {
  id: number;
  category: string;
  difficulty: TechnicalQuestionDifficulty;
  question: string;
  choices: TechnicalQuestionChoice[];
  correctAnswer: string;
  explanation: string;
}

export interface TechnicalQuestionBank {
  title: string;
  language: string;
  version: string;
  totalQuestions: number;
  difficultyCounts: Record<TechnicalQuestionDifficulty, number>;
  questions: TechnicalQuestion[];
}

export interface SourcedTechnicalQuestion extends TechnicalQuestion {
  bankId: string;
}

export function technicalQuestionKey(question: Pick<SourcedTechnicalQuestion, 'bankId' | 'id'>): string {
  return `${question.bankId}:${question.id}`;
}

