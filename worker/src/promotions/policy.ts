import type { EmploymentRecord } from '../careers/types';
import { DAYS_PER_MONTH, gameDateFromIndex, salaryForVacancy } from '../finance/policy';
import type { CareerLevelDefinition, CareerLevelId, SalaryChangeSchedule } from './types';

export const DOTNET_PROMOTION_POLICY_VERSION = 'career-promotions-v1';
export const IT_SUPPORT_PROMOTION_POLICY_VERSION = 'career-promotions-v2';
export const PROMOTION_POLICY_VERSION = IT_SUPPORT_PROMOTION_POLICY_VERSION;
export const DECLINED_REVIEW_COOLDOWN_DAYS = DAYS_PER_MONTH;

export const CAREER_LEVELS: readonly CareerLevelDefinition[] = [
  { id: 'dotnet-junior', trackId: 'dotnet-developer', rank: 1, title: 'Junior .NET Developer', salaryMultiplierBps: 10_000, promotionEnabled: true },
  { id: 'dotnet-mid', trackId: 'dotnet-developer', rank: 2, title: 'Mid-Level .NET Developer', salaryMultiplierBps: 12_500, promotionEnabled: true },
  { id: 'dotnet-senior', trackId: 'dotnet-developer', rank: 3, title: 'Senior .NET Developer', salaryMultiplierBps: 15_500, promotionEnabled: true },
  { id: 'it-support-junior', trackId: 'it-support', rank: 1, title: 'Junior IT Support', salaryMultiplierBps: 10_000, promotionEnabled: true },
  { id: 'it-support-engineer', trackId: 'it-support', rank: 2, title: 'IT Support Engineer', salaryMultiplierBps: 12_500, promotionEnabled: true },
  { id: 'it-support-senior', trackId: 'it-support', rank: 3, title: 'Senior IT Support Engineer', salaryMultiplierBps: 15_500, promotionEnabled: true },
];

export const INITIAL_LEVEL_BY_VACANCY: Readonly<Record<string, CareerLevelId>> = {
  'nexa-junior-dotnet-001': 'dotnet-junior',
  'nexa-graduate-software-001': 'dotnet-junior',
  'pixelforge-junior-backend-001': 'dotnet-junior',
  'northstar-it-support-001': 'it-support-junior',
  'northstar-junior-support-001': 'it-support-junior',
  'pixelforge-helpdesk-001': 'it-support-junior',
};

export const PROMOTION_REQUIREMENTS = {
  'dotnet-junior:dotnet-mid': {
    successfulAssignments: 10,
    careerXp: 600,
    skillCount: 1,
    skillLevel: 2,
    performance: 70,
    intermediateAssignments: 0,
  },
  'dotnet-mid:dotnet-senior': {
    successfulAssignments: 25,
    careerXp: 1_800,
    skillCount: 2,
    skillLevel: 3,
    performance: 80,
    intermediateAssignments: 1,
  },
  'it-support-junior:it-support-engineer': {
    successfulAssignments: 10,
    careerXp: 600,
    skillCount: 2,
    skillLevel: 2,
    performance: 70,
    intermediateAssignments: 0,
  },
  'it-support-engineer:it-support-senior': {
    successfulAssignments: 25,
    careerXp: 1_800,
    skillCount: 2,
    skillLevel: 3,
    performance: 80,
    intermediateAssignments: 3,
  },
} as const;

export type PromotionRequirementPolicy = (typeof PROMOTION_REQUIREMENTS)[keyof typeof PROMOTION_REQUIREMENTS];

export function promotionPolicyVersion(trackId: CareerLevelDefinition['trackId']): string {
  return trackId === 'it-support' ? IT_SUPPORT_PROMOTION_POLICY_VERSION : DOTNET_PROMOTION_POLICY_VERSION;
}

export function promotionRequirementPolicy(
  current: CareerLevelDefinition,
  next: CareerLevelDefinition,
): PromotionRequirementPolicy | undefined {
  if (current.trackId !== next.trackId || next.rank !== current.rank + 1) return undefined;
  const key = `${current.id}:${next.id}` as keyof typeof PROMOTION_REQUIREMENTS;
  return PROMOTION_REQUIREMENTS[key];
}

export function careerLevel(id: CareerLevelId): CareerLevelDefinition {
  const level = CAREER_LEVELS.find((candidate) => candidate.id === id);
  if (!level) throw new Error(`Unknown career level ${id}.`);
  return level;
}

export function initialCareerLevel(employment: EmploymentRecord): CareerLevelDefinition {
  const mapped = INITIAL_LEVEL_BY_VACANCY[employment.vacancyId];
  if (!mapped) throw new Error(`Employment vacancy ${employment.vacancyId} has no explicit career-level mapping.`);
  const level = careerLevel(mapped);
  if (level.trackId !== employment.trackId) throw new Error(`Career-level mapping for ${employment.vacancyId} does not match its track.`);
  return level;
}

export function nextCareerLevel(current: CareerLevelDefinition): CareerLevelDefinition | undefined {
  return CAREER_LEVELS.find((candidate) => candidate.trackId === current.trackId && candidate.rank === current.rank + 1);
}

export function initialSalaryForEmployment(employment: EmploymentRecord): number {
  return Number.isInteger(employment.monthlySalarySen) && employment.monthlySalarySen! >= 0
    ? employment.monthlySalarySen!
    : salaryForVacancy(employment.vacancyId, employment.trackId);
}

export function salaryForLevel(initialSalarySen: number, level: CareerLevelDefinition): number {
  return Math.round((initialSalarySen * level.salaryMultiplierBps) / 10_000);
}

export function nextMonthStartDayIndex(dayIndex: number): number {
  const current = gameDateFromIndex(dayIndex);
  return dayIndex + (DAYS_PER_MONTH - current.day + 1);
}

export function salaryAtDay(initialSalarySen: number, changes: SalaryChangeSchedule[], employmentId: string, dayIndex: number): number {
  const effective = changes.filter((item) => item.employmentId === employmentId && item.effectiveDayIndex <= dayIndex)
    .sort((a, b) => a.effectiveDayIndex - b.effectiveDayIndex);
  return effective.at(-1)?.newSalarySen ?? initialSalarySen;
}
