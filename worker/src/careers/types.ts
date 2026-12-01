import type { GameCompany, InterviewInvitationRecord, InterviewTrackId, SafeInterviewAttemptSummary, SafeInterviewInvitation } from '../interviews/types';

export type JobLevel = 'entry-level';
export type ApplicationStatus =
  | 'submitted'
  | 'under_review'
  | 'interview_invited'
  | 'interview_accepted'
  | 'interview_in_progress'
  | 'interview_completed'
  | 'offer_issued'
  | 'hired'
  | 'rejected'
  | 'withdrawn'
  | 'offer_declined';
export type OfferStatus = 'offered' | 'accepted' | 'declined';
export type HiringOutcome = 'offer' | 'rejected';

export interface JobVacancy {
  id: string;
  companyId: string;
  positionTitle: string;
  trackId: InterviewTrackId;
  careerTrack: string;
  jobLevel: JobLevel;
  description: string;
  requiredSkills: string[];
  interviewConfigurationId: string;
  hiringThreshold: number;
  screeningRule: 'auto_invite';
  status: 'open';
  monthlySalarySen: number;
}

export interface SafeJobVacancy extends JobVacancy {
  company: GameCompany;
}

export interface JobApplicationRecord {
  id: string;
  ownerSessionId: string;
  vacancyId: string;
  companyId: string;
  trackId: InterviewTrackId;
  status: ApplicationStatus;
  interviewInvitationId: string;
  interviewAttemptId?: string;
  hiringDecisionId?: string;
  offerId?: string;
  version: number;
  submittedAt: string;
  updatedAt: string;
}

export interface HiringDecisionRecord {
  id: string;
  ownerSessionId: string;
  applicationId: string;
  vacancyId: string;
  interviewAttemptId: string;
  outcome: HiringOutcome;
  interviewPercentage: number;
  requiredPercentage: number;
  reason: string;
  createdAt: string;
}

export interface JobOfferRecord {
  id: string;
  ownerSessionId: string;
  applicationId: string;
  vacancyId: string;
  companyId: string;
  positionTitle: string;
  trackId: InterviewTrackId;
  jobLevel: JobLevel;
  status: OfferStatus;
  version: number;
  issuedAt: string;
  updatedAt: string;
  monthlySalarySen?: number;
}

export interface EmploymentRecord {
  id: string;
  ownerSessionId: string;
  applicationId: string;
  vacancyId: string;
  companyId: string;
  positionTitle: string;
  trackId: InterviewTrackId;
  careerTrack: string;
  jobLevel: JobLevel;
  status: 'active' | 'ended';
  startedAt: string;
  endedAt?: string;
  monthlySalarySen?: number;
}

export interface SafeJobApplication extends Omit<JobApplicationRecord, 'ownerSessionId'> {
  vacancy: SafeJobVacancy;
  invitation?: SafeInterviewInvitation;
  interview?: SafeInterviewAttemptSummary;
  decision?: Omit<HiringDecisionRecord, 'ownerSessionId'>;
  offer?: Omit<JobOfferRecord, 'ownerSessionId'>;
  nextAction: 'accept_interview' | 'attend_interview' | 'resume_interview' | 'process_decision' | 'view_offer' | 'none';
}

export interface CareerProfileView {
  employmentStatus: 'unemployed' | 'employed';
  currentEmployment?: Omit<EmploymentRecord, 'ownerSessionId'> & { company: GameCompany };
  employmentHistory: Array<Omit<EmploymentRecord, 'ownerSessionId'> & { company: GameCompany }>;
  applications: SafeJobApplication[];
  completedInterviews: number;
  workAvailability: {
    trackId?: InterviewTrackId;
    workScenariosAvailable: boolean;
    dotnetScenariosAvailable: boolean;
    message: string;
  };
  finance?: {
    currentMonthlySalarySen?: number;
    employmentStartGameDate?: string;
    nextPayday: string;
  };
}

export interface CareerStore {
  listApplications(ownerSessionId: string): Promise<JobApplicationRecord[]>;
  getApplication(id: string, ownerSessionId: string): Promise<JobApplicationRecord | undefined>;
  findApplicationByVacancy(ownerSessionId: string, vacancyId: string): Promise<JobApplicationRecord | undefined>;
  createApplicationWithInvitation(application: JobApplicationRecord, invitation: InterviewInvitationRecord): Promise<'created' | 'conflict'>;
  updateApplication(application: JobApplicationRecord, expectedVersion: number): Promise<boolean>;
  getDecisionByApplication(applicationId: string, ownerSessionId: string): Promise<HiringDecisionRecord | undefined>;
  createDecision(decision: HiringDecisionRecord): Promise<'created' | 'conflict'>;
  getOffer(id: string, ownerSessionId: string): Promise<JobOfferRecord | undefined>;
  getOfferByApplication(applicationId: string, ownerSessionId: string): Promise<JobOfferRecord | undefined>;
  createOffer(offer: JobOfferRecord): Promise<'created' | 'conflict'>;
  updateOffer(offer: JobOfferRecord, expectedVersion: number): Promise<boolean>;
  getCurrentEmployment(ownerSessionId: string): Promise<EmploymentRecord | undefined>;
  getEmployment(id: string, ownerSessionId: string): Promise<EmploymentRecord | undefined>;
  listEmployment(ownerSessionId: string): Promise<EmploymentRecord[]>;
  createEmployment(record: EmploymentRecord): Promise<'created' | 'conflict'>;
  updateEmployment(record: EmploymentRecord): Promise<boolean>;
}

