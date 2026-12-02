import type { TechOSRoute } from '../inbox/InboxTypes';
import type { InterviewSummary } from '../repositories/RepositoryContracts';

export type TechLifeUiMode = 'OFFICE' | 'DIALOGUE' | 'INBOX' | 'CAREER' | 'TECHOS' | 'INTERVIEW_TRANSITION' | 'INTERVIEW';
export type TechOSAppId = TechOSRoute['appId'];
export type InterviewPresentationPhase = 'idle' | 'intro' | 'question' | 'submitting' | 'result';

export interface TechOSAppDefinition {
  id: TechOSRoute['appId'];
  title: string;
  icon: string;
  badgeCount?: number;
}

export interface TechOSWindowState {
  id: string;
  route: TechOSRoute;
  title: string;
  status: 'opening' | 'active' | 'minimized' | 'closed';
  zIndex: number;
}

export interface TechOSBridge {
  open(route: TechOSRoute): void;
  close(windowId: string): void;
  minimize(windowId: string): void;
  focus(windowId: string): void;
  subscribe(listener: (windows: readonly TechOSWindowState[]) => void): () => void;
}

export interface OfficeComputerGateway {
  enterTechOS(workstationId: string): void;
  leaveTechOS(): void;
  isOpen(): boolean;
}

export interface OfficeUiBridge {
  setInputEnabled(enabled: boolean): void;
  focusGame(): void;
  cancelConversation(): void;
  enterExternalInterview(interview: InterviewSummary): void;
  leaveExternalInterview(): void;
  setExternalInterviewPhase(phase: InterviewPresentationPhase): void;
}

