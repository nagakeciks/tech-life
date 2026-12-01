import type { AssignmentDifficulty, InboxItem } from '../inbox/InboxTypes';
import type { TechOSAppId } from '../techos/TechOSContract';

export type { PlayerProgressRepository } from '../state/PlayerCareerState';

export interface InterviewSummary {
  id: string;
  notificationId: string;
  title: string;
  positionTitle: string;
  careerTrack: string;
  trackId: 'dotnet-developer' | 'it-support';
  configurationId: string;
  difficulty: string;
  companyId: string;
  companyName: string;
  companyIndustry: string;
  companyTheme: 'corporate' | 'startup' | 'it-services';
  interviewMode: 'onsite' | 'online';
  interviewerName: string;
  location: string;
  interviewerCharacterId: string;
  status: 'accepted' | 'in_progress' | 'completed';
  attemptId?: string;
}

export interface AssignmentSummary {
  id: string;
  notificationId: string;
  title: string;
  category: string;
  difficulty?: AssignmentDifficulty;
  careerTrack?: 'dotnet-developer' | 'it-support';
  companyName?: string;
  status: 'accepted' | 'ready' | 'in_progress' | 'completed';
  developmentBypass?: boolean;
}

export type { ScenarioRepository } from '../scenarios/ScenarioApiClient';

export interface UiPreferences {
  inboxCategory: InboxItem['kind'] | 'all';
  selectedTechOSApp: TechOSAppId;
}

export interface UiPreferencesRepository {
  load(): UiPreferences;
  save(preferences: UiPreferences): void;
}

