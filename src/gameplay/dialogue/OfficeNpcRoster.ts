import type { OfficeNpcDefinition } from './DialogueTypes';

export const OFFICE_NPC_ROSTER: readonly OfficeNpcDefinition[] = [
  {
    id: 'marcus-lee', displayName: 'Marcus Lee', role: 'manager', roleLabel: 'Engineering Manager',
    characterId: 'male_01', gridX: 10, gridY: 16,
    careerRelevance: 'Assignments, workplace expectations, performance, and career development.',
  },
  {
    id: 'priya-nair', displayName: 'Priya Nair', role: 'mentor', roleLabel: 'Senior Technical Mentor',
    characterId: 'female_03', gridX: 20, gridY: 17,
    careerRelevance: 'Technical investigation, learning, escalation, and professional growth.',
  },
  {
    id: 'daniel-wong', displayName: 'Daniel Wong', role: 'colleague', roleLabel: 'Colleague',
    characterId: 'male_04', gridX: 31, gridY: 17,
    careerRelevance: 'Team collaboration and day-to-day workplace conversation.',
  },
  {
    id: 'aisha-rahman', displayName: 'Aisha Rahman', role: 'colleague', roleLabel: 'Colleague',
    characterId: 'female_05', gridX: 20, gridY: 6,
    careerRelevance: 'Team collaboration and day-to-day workplace conversation.',
  },
  {
    id: 'jon-tan', displayName: 'Jon Tan', role: 'colleague', roleLabel: 'Colleague',
    characterId: 'male_03', gridX: 30, gridY: 27,
    careerRelevance: 'Team collaboration and day-to-day workplace conversation.',
  },
] as const;

export function officeNpcById(id: string): OfficeNpcDefinition | undefined {
  return OFFICE_NPC_ROSTER.find((npc) => npc.id === id);
}
