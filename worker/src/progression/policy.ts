import type { ScenarioDefinition, ScenarioSessionRecord } from '../types';
import type { ScenarioCareerTrack } from '../types';
import type { TechnicalSkillId, TechnicalSkillView } from './types';

export const CAREER_REWARD_POLICY_VERSION = 'career-rewards-v1';
export const MAX_SKILL_LEVEL = 20;

export const TECHNICAL_SKILLS: Record<TechnicalSkillId, { name: string }> = {
  'csharp-dotnet': { name: 'C# / .NET' },
  'aspnet-core': { name: 'ASP.NET Core' },
  'database-ef-core': { name: 'Database / EF Core' },
  devops: { name: 'DevOps' },
  'hardware-endpoints': { name: 'Hardware & Endpoints' },
  'operating-systems-troubleshooting': { name: 'Operating Systems & Troubleshooting' },
  networking: { name: 'Networking' },
  'identity-access': { name: 'Identity & Access' },
  'microsoft-365-collaboration': { name: 'Microsoft 365 & Collaboration' },
  'security-incident-response': { name: 'Security & Incident Response' },
  'it-operations-automation': { name: 'IT Operations & Automation' },
};

export const SCENARIO_CATEGORY_SKILLS: Record<string, TechnicalSkillId> = {
  'C# and .NET': 'csharp-dotnet',
  'Async and Concurrency': 'csharp-dotnet',
  'Performance and Memory': 'csharp-dotnet',
  Testing: 'csharp-dotnet',
  'ASP.NET Core': 'aspnet-core',
  'API Integration': 'aspnet-core',
  'Background Services': 'aspnet-core',
  'Caching and Performance': 'aspnet-core',
  Resilience: 'aspnet-core',
  Security: 'aspnet-core',
  'Security and Authentication': 'aspnet-core',
  'Database and EF Core': 'database-ef-core',
  'Entity Framework Core': 'database-ef-core',
  'SQL Server and Data Access': 'database-ef-core',
  'Software Development Operations': 'devops',
  'Deployment and Configuration': 'devops',
  Observability: 'devops',
  'Hardware & Peripherals': 'hardware-endpoints',
  'Operating Systems & Troubleshooting': 'operating-systems-troubleshooting',
  'Networking & Connectivity': 'networking',
  'Identity & Access Management': 'identity-access',
  'Microsoft 365 & Collaboration': 'microsoft-365-collaboration',
  'Security & Incident Response': 'security-incident-response',
  'IT Service Management & Troubleshooting': 'it-operations-automation',
  'Servers, Virtualization & Storage': 'it-operations-automation',
  'Cloud & Endpoint Management': 'hardware-endpoints',
  'Scripting, Monitoring & Automation': 'it-operations-automation',
};

export const CAREER_TRACK_SKILLS: Record<ScenarioCareerTrack, readonly TechnicalSkillId[]> = {
  'dotnet-developer': ['csharp-dotnet', 'aspnet-core', 'database-ef-core', 'devops'],
  'it-support': [
    'hardware-endpoints', 'operating-systems-troubleshooting', 'networking', 'identity-access',
    'microsoft-365-collaboration', 'security-incident-response', 'it-operations-automation',
  ],
};

export function skillIdsForCareerTrack(track: ScenarioCareerTrack | undefined): readonly TechnicalSkillId[] {
  return track ? CAREER_TRACK_SKILLS[track] : [];
}

export function skillForScenarioCategory(category: string): TechnicalSkillId | undefined {
  return SCENARIO_CATEGORY_SKILLS[category];
}

const TIER_POLICY: Record<string, { careerXp: number; skillXp: number; performance: number }> = {
  excellent: { careerXp: 100, skillXp: 60, performance: 100 },
  efficient: { careerXp: 75, skillXp: 45, performance: 85 },
  completed: { careerXp: 50, skillXp: 30, performance: 70 },
  not_completed: { careerXp: 15, skillXp: 8, performance: 25 },
};

const DIFFICULTY_MULTIPLIERS: Record<string, number> = {
  beginner: 1,
  intermediate: 1.5,
  advanced: 2,
};

export function calculateCareerReward(scenario: ScenarioDefinition, session: ScenarioSessionRecord) {
  if (!session.completion) throw new Error('Career rewards require a completed scenario session.');
  const tier = TIER_POLICY[session.completion.tierId] ?? TIER_POLICY.not_completed!;
  const multiplier = DIFFICULTY_MULTIPLIERS[scenario.difficulty.toLowerCase()] ?? 1;
  const skillId = SCENARIO_CATEGORY_SKILLS[scenario.category];
  if (!skillId) throw new Error(`Scenario category ${scenario.category} has no career skill mapping.`);
  return {
    careerXp: Math.round(tier.careerXp * multiplier),
    skillId,
    skillName: TECHNICAL_SKILLS[skillId].name,
    skillXp: Math.round(tier.skillXp * multiplier),
    performanceRating: tier.performance,
  };
}

export function overallCareerLevel(totalXp: number): number {
  return Math.min(50, Math.floor(Math.max(0, totalXp) / 250) + 1);
}

function skillDesignation(level: number): string {
  if (level >= 20) return 'Expert';
  if (level >= 15) return 'Advanced';
  if (level >= 10) return 'Proficient';
  if (level >= 5) return 'Developing';
  return 'Beginner';
}

export function skillProgress(skillId: TechnicalSkillId, xp: number): TechnicalSkillView {
  const safeXp = Math.max(0, xp);
  const level = Math.min(MAX_SKILL_LEVEL, Math.floor(safeXp / 100) + 1);
  const levelFloor = (level - 1) * 100;
  const nextLevelXp = level >= MAX_SKILL_LEVEL ? null : level * 100;
  return {
    id: skillId,
    name: TECHNICAL_SKILLS[skillId].name,
    xp: safeXp,
    level,
    designation: skillDesignation(level),
    currentLevelXp: safeXp - levelFloor,
    nextLevelXp,
    progressPercent: nextLevelXp === null ? 100 : Math.min(100, Math.round(((safeXp - levelFloor) / 100) * 100)),
  };
}
