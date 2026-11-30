import type { CompanyVisualTheme, GameCompany } from './types';

export const GAME_COMPANIES: readonly GameCompany[] = [
  {
    id: 'nexa-technologies',
    name: 'Nexa Technologies',
    industry: 'Enterprise software',
    visualTheme: 'corporate',
    accentColor: '#55c4de',
    interviewerName: 'Maya Chen',
    interviewerCharacterId: 'female_05',
  },
  {
    id: 'pixelforge-labs',
    name: 'PixelForge Labs',
    industry: 'Technology products',
    visualTheme: 'startup',
    accentColor: '#f5a65b',
    interviewerName: 'Evan Cole',
    interviewerCharacterId: 'male_02',
  },
  {
    id: 'northstar-it-services',
    name: 'Northstar IT Services',
    industry: 'Managed IT services',
    visualTheme: 'it-services',
    accentColor: '#66d19e',
    interviewerName: 'Sara Malik',
    interviewerCharacterId: 'female_04',
  },
];

export const DEFAULT_COMPANY_ID = 'nexa-technologies';

export function getGameCompany(id: string): GameCompany | undefined {
  return GAME_COMPANIES.find((company) => company.id === id);
}

export function isCompanyVisualTheme(value: string): value is CompanyVisualTheme {
  return value === 'corporate' || value === 'startup' || value === 'it-services';
}

export function legacyCompanyId(trackId: string): string {
  return trackId === 'it-support' ? 'northstar-it-services' : DEFAULT_COMPANY_ID;
}
