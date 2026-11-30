import type { InterviewConfiguration, InterviewTrack, InterviewTrackId, SafeInterviewCatalog } from './types';
import { DEFAULT_COMPANY_ID, GAME_COMPANIES } from './companies';

export const INTERVIEW_CONFIGURATIONS: readonly InterviewConfiguration[] = [
  {
    id: 'entry-level',
    label: 'Entry Level',
    totalQuestions: 10,
    difficultyDistribution: { beginner: 7, intermediate: 3, advanced: 0 },
    pointsPerCorrectAnswer: 1,
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    totalQuestions: 10,
    difficultyDistribution: { beginner: 3, intermediate: 7, advanced: 0 },
    pointsPerCorrectAnswer: 1,
  },
  {
    id: 'advanced',
    label: 'Advanced',
    totalQuestions: 10,
    difficultyDistribution: { beginner: 0, intermediate: 3, advanced: 7 },
    pointsPerCorrectAnswer: 1,
  },
];

export const INTERVIEW_TRACKS: readonly InterviewTrack[] = [
  {
    id: 'dotnet-developer',
    bankId: 'dotnet',
    title: '.NET Developer Technical Interview',
    positionTitle: 'Junior .NET Developer',
    careerTrack: '.NET Developer',
    interviewerRole: 'Technical Interviewer',
    description: 'A broad technical assessment covering all ten verified .NET question categories.',
  },
  {
    id: 'it-support',
    bankId: 'it-support',
    title: 'IT Support Technical Interview',
    positionTitle: 'IT Support Technician',
    careerTrack: 'IT Support',
    interviewerRole: 'Technical Interviewer',
    description: 'A broad technical assessment covering all ten verified IT Support question categories.',
  },
];

export const DEFAULT_INTERVIEW_CONFIGURATION_ID = 'entry-level';

export function getInterviewTrack(id: string): InterviewTrack | undefined {
  return INTERVIEW_TRACKS.find((track) => track.id === id);
}

export function requireTrackId(value: string): InterviewTrackId | undefined {
  return getInterviewTrack(value)?.id;
}

export function getInterviewConfiguration(id: string): InterviewConfiguration | undefined {
  return INTERVIEW_CONFIGURATIONS.find((configuration) => configuration.id === id);
}

export function safeInterviewCatalog(): SafeInterviewCatalog {
  return {
    tracks: INTERVIEW_TRACKS.map(({ bankId: _bankId, ...track }) => ({ ...track })),
    companies: GAME_COMPANIES.map((company) => ({ ...company })),
    configurations: INTERVIEW_CONFIGURATIONS.map((configuration) => ({
      ...configuration,
      difficultyDistribution: { ...configuration.difficultyDistribution },
    })),
    defaultCompanyId: DEFAULT_COMPANY_ID,
    defaultConfigurationId: DEFAULT_INTERVIEW_CONFIGURATION_ID,
  };
}
