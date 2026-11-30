import type { InterviewTrackId } from '../interviews/types';

export const CALENDAR_POLICY_VERSION = 'techlife-calendar-v1';
export const SALARY_POLICY_VERSION = 'techlife-salary-v1';
export const EXPENSE_POLICY_VERSION = 'techlife-expenses-v1';

export const DAYS_PER_WEEK = 7;
export const DAYS_PER_MONTH = 28;
export const MONTHS_PER_YEAR = 12;
export const WORKDAYS_PER_MONTH = 20;
export const PAYDAY_DAY_OF_MONTH = 26;
export const NO_ASSIGNMENT_AVAILABLE_PAID = true;
export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export const MONTHLY_EXPENSES_SEN = {
  rent: 65_000,
  food: 35_000,
  transportation: 12_000,
  utilities: 8_000,
} as const;

export const MONTHLY_SALARY_BY_VACANCY_SEN: Readonly<Record<string, number>> = {
  'nexa-junior-dotnet-001': 320_000,
  'nexa-graduate-software-001': 300_000,
  'pixelforge-junior-backend-001': 330_000,
  'northstar-it-support-001': 280_000,
  'northstar-junior-support-001': 300_000,
  'pixelforge-helpdesk-001': 290_000,
};

const TRACK_FALLBACK_SALARY_SEN: Readonly<Record<InterviewTrackId, number>> = {
  'dotnet-developer': 320_000,
  'it-support': 280_000,
};

export interface GameDate {
  dayIndex: number;
  year: number;
  month: number;
  day: number;
  weekdayIndex: number;
  weekday: typeof WEEKDAY_NAMES[number];
  isWorkday: boolean;
  isPayday: boolean;
  label: string;
}

export function gameDateFromIndex(dayIndex: number): GameDate {
  if (!Number.isInteger(dayIndex) || dayIndex < 0) throw new Error('Game day index must be a non-negative integer.');
  const year = Math.floor(dayIndex / (DAYS_PER_MONTH * MONTHS_PER_YEAR)) + 1;
  const withinYear = dayIndex % (DAYS_PER_MONTH * MONTHS_PER_YEAR);
  const month = Math.floor(withinYear / DAYS_PER_MONTH) + 1;
  const day = (withinYear % DAYS_PER_MONTH) + 1;
  const weekdayIndex = dayIndex % DAYS_PER_WEEK;
  const weekday = WEEKDAY_NAMES[weekdayIndex]!;
  const isWorkday = weekdayIndex < 5;
  return {
    dayIndex, year, month, day, weekdayIndex, weekday, isWorkday,
    isPayday: day === PAYDAY_DAY_OF_MONTH,
    label: `Year ${year}, Month ${month}, Day ${day} (${weekday})`,
  };
}

export function nextPaydayFrom(dayIndex: number): GameDate {
  let candidate = gameDateFromIndex(dayIndex);
  if (candidate.day > PAYDAY_DAY_OF_MONTH) {
    candidate = gameDateFromIndex(dayIndex + (DAYS_PER_MONTH - candidate.day + 1));
  }
  return gameDateFromIndex(candidate.dayIndex + (PAYDAY_DAY_OF_MONTH - candidate.day));
}

export function workdayOrdinal(date: GameDate): number | undefined {
  if (!date.isWorkday) return undefined;
  return Math.floor((date.day - 1) / DAYS_PER_WEEK) * 5 + date.weekdayIndex + 1;
}

export function salaryForWorkday(monthlySalarySen: number, ordinal: number): number {
  if (!Number.isInteger(monthlySalarySen) || monthlySalarySen < 0) throw new Error('Monthly salary must be non-negative integer sen.');
  if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > WORKDAYS_PER_MONTH) throw new Error('Workday ordinal is invalid.');
  const base = Math.floor(monthlySalarySen / WORKDAYS_PER_MONTH);
  return base + (ordinal <= monthlySalarySen % WORKDAYS_PER_MONTH ? 1 : 0);
}

export function salaryForVacancy(vacancyId: string, trackId: InterviewTrackId): number {
  return MONTHLY_SALARY_BY_VACANCY_SEN[vacancyId] ?? TRACK_FALLBACK_SALARY_SEN[trackId];
}

export function monthKey(year: number, month: number): string { return `Y${year}M${month}`; }

