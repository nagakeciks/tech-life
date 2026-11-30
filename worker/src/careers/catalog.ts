import { getGameCompany } from '../interviews/companies';
import type { JobVacancy, SafeJobVacancy } from './types';

export const JOB_VACANCIES: readonly JobVacancy[] = [
  {
    id: 'nexa-junior-dotnet-001', companyId: 'nexa-technologies', positionTitle: 'Junior .NET Developer',
    trackId: 'dotnet-developer', careerTrack: '.NET Developer', jobLevel: 'entry-level',
    description: 'Build and maintain dependable web APIs and internal services with an experienced product engineering team.',
    requiredSkills: ['C# fundamentals', 'ASP.NET Core', 'SQL basics', 'Debugging'],
    interviewConfigurationId: 'entry-level', hiringThreshold: 70, screeningRule: 'auto_invite', status: 'open', monthlySalarySen: 320_000,
  },
  {
    id: 'nexa-graduate-software-001', companyId: 'nexa-technologies', positionTitle: 'Graduate Software Developer',
    trackId: 'dotnet-developer', careerTrack: '.NET Developer', jobLevel: 'entry-level',
    description: 'Join a structured graduate team delivering tested business software and learning production engineering practices.',
    requiredSkills: ['C#', 'Object-oriented programming', 'Git', 'Testing fundamentals'],
    interviewConfigurationId: 'entry-level', hiringThreshold: 80, screeningRule: 'auto_invite', status: 'open', monthlySalarySen: 300_000,
  },
  {
    id: 'pixelforge-junior-backend-001', companyId: 'pixelforge-labs', positionTitle: 'Junior Backend Developer',
    trackId: 'dotnet-developer', careerTrack: '.NET Developer', jobLevel: 'entry-level',
    description: 'Develop product APIs for a small technology team where careful investigation and pragmatic delivery matter.',
    requiredSkills: ['C# fundamentals', 'REST APIs', 'Databases', 'Problem solving'],
    interviewConfigurationId: 'entry-level', hiringThreshold: 70, screeningRule: 'auto_invite', status: 'open', monthlySalarySen: 330_000,
  },
  {
    id: 'northstar-it-support-001', companyId: 'northstar-it-services', positionTitle: 'IT Support Technician',
    trackId: 'it-support', careerTrack: 'IT Support', jobLevel: 'entry-level',
    description: 'Resolve endpoint, identity, connectivity, and Microsoft 365 incidents for managed-service customers.',
    requiredSkills: ['Windows support', 'Networking basics', 'Microsoft 365', 'Ticket communication'],
    interviewConfigurationId: 'entry-level', hiringThreshold: 70, screeningRule: 'auto_invite', status: 'open', monthlySalarySen: 280_000,
  },
  {
    id: 'northstar-junior-support-001', companyId: 'northstar-it-services', positionTitle: 'Junior IT Support Engineer',
    trackId: 'it-support', careerTrack: 'IT Support', jobLevel: 'entry-level',
    description: 'Investigate escalated user and infrastructure issues with clear evidence, documentation, and safe changes.',
    requiredSkills: ['Troubleshooting', 'Active Directory basics', 'Endpoint management', 'Documentation'],
    interviewConfigurationId: 'entry-level', hiringThreshold: 80, screeningRule: 'auto_invite', status: 'open', monthlySalarySen: 300_000,
  },
  {
    id: 'pixelforge-helpdesk-001', companyId: 'pixelforge-labs', positionTitle: 'Helpdesk Analyst',
    trackId: 'it-support', careerTrack: 'IT Support', jobLevel: 'entry-level',
    description: 'Support a growing product studio through responsive triage, device setup, access administration, and follow-up.',
    requiredSkills: ['Helpdesk triage', 'Hardware basics', 'Identity support', 'Customer communication'],
    interviewConfigurationId: 'entry-level', hiringThreshold: 70, screeningRule: 'auto_invite', status: 'open', monthlySalarySen: 290_000,
  },
];

export function getJobVacancy(id: string): JobVacancy | undefined {
  return JOB_VACANCIES.find((vacancy) => vacancy.id === id);
}

export function safeJobVacancy(vacancy: JobVacancy): SafeJobVacancy {
  const company = getGameCompany(vacancy.companyId);
  if (!company) throw new Error(`Vacancy ${vacancy.id} references unknown company ${vacancy.companyId}.`);
  return { ...vacancy, requiredSkills: [...vacancy.requiredSkills], company: { ...company } };
}

export function safeJobCatalog(): SafeJobVacancy[] {
  return JOB_VACANCIES.map(safeJobVacancy);
}

