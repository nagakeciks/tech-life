export type InboxItemKind = 'interview_invitation' | 'work_assignment' | 'job_application' | 'job_offer' | 'promotion' | 'finance_notice' | 'manager_message' | 'system_message';
export type InboxItemStatus = 'unread' | 'read' | 'accepted' | 'completed' | 'archived';
export type NotificationActionType = 'accept_assignment' | 'accept_interview' | 'view_invitation' | 'view_application' | 'view_offer' | 'open_career' | 'open_finance' | 'open_details' | 'none';
export type NotificationActionStatus = 'available' | 'accepted' | 'completed' | 'dismissed';
export type AssignmentDifficulty = 'beginner' | 'intermediate' | 'advanced';

export type TechOSRoute =
  | { appId: 'inbox'; itemId?: string }
  | { appId: 'interview'; sessionId: string }
  | { appId: 'tasks'; assignmentId?: string }
  | { appId: 'planner' }
  | { appId: 'jobs'; applicationId?: string; vacancyId?: string }
  | { appId: 'career' }
  | { appId: 'finance' }
  | { appId: 'terminal' | 'code_editor' | 'database' | 'logs' };

export interface InboxAction {
  id: string;
  label: string;
  route: TechOSRoute;
  availableWhen?: {
    statuses?: InboxItemStatus[];
    careerLevelAtLeast?: number;
  };
}

export interface InboxItem {
  id: string;
  kind: InboxItemKind;
  status: InboxItemStatus;
  subject: string;
  preview: string;
  body: string;
  sender: {
    id: string;
    displayName: string;
    role?: string;
  };
  receivedAt: string;
  relatedContent?: {
    type: 'interview_invitation' | 'work_assignment' | 'job_application' | 'job_offer' | 'promotion' | 'finance_notice';
    id: string;
    title: string;
    category?: string;
    difficulty?: AssignmentDifficulty;
    careerTrack?: 'dotnet-developer' | 'it-support';
    interviewTrackId?: 'dotnet-developer' | 'it-support';
    configurationId?: string;
    companyId?: string;
    companyName?: string;
    companyIndustry?: string;
    companyTheme?: 'corporate' | 'startup' | 'it-services';
    interviewMode?: 'onsite' | 'online';
    interviewerName?: string;
    location?: string;
    interviewerCharacterId?: string;
    applicationId?: string;
    vacancyId?: string;
    offerId?: string;
    careerAssignmentId?: string;
    developmentBypass?: boolean;
  };
  actionType: NotificationActionType;
  actionStatus: NotificationActionStatus;
  actions: InboxAction[];
  readAt?: string;
  completedAt?: string;
}

export interface NotificationItem {
  id: string;
  level: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  createdAt: string;
  route?: TechOSRoute;
  dismissedAt?: string;
}

export interface NotificationRepository {
  list(): Promise<InboxItem[]>;
  get(itemId: string): Promise<InboxItem | undefined>;
  add(item: InboxItem): Promise<InboxItem>;
  updateStatus(itemId: string, status: InboxItemStatus, occurredAt: string): Promise<InboxItem>;
  updateActionStatus(itemId: string, status: NotificationActionStatus): Promise<InboxItem>;
}

export type InboxRepository = NotificationRepository;

