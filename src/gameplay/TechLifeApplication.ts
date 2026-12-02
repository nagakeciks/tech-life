import { TechLifeUiCoordinator } from './coordinator/TechLifeUiCoordinator';
import { createDemoNotifications } from './inbox/DemoNotifications';
import { NotificationManager } from './inbox/NotificationManager';
import {
  DemoPlayerProgressRepository,
  DemoUiPreferencesRepository,
  InMemoryNotificationRepository,
} from './repositories/DemoRepositories';
import { TechLifeUi } from '../ui/TechLifeUi';
import { WorkerScenarioRepository } from './scenarios/ScenarioApiClient';
import { WorkerInterviewRepository } from './interview/InterviewApiClient';
import { WorkerCareerRepository } from './careers/CareerApiClient';
import { WorkerFinanceRepository } from './finance/FinanceApiClient';
import type { CareerRepository } from './careers/CareerApiClient';
import type { FinanceRepository } from './finance/FinanceApiClient';

export interface TechLifeApplication {
  coordinator: TechLifeUiCoordinator;
  notifications: NotificationManager;
  careers: CareerRepository;
  finance: FinanceRepository;
  ui: TechLifeUi;
  destroy(): void;
}

export async function createTechLifeApplication(): Promise<TechLifeApplication> {
  const demo = createDemoNotifications();
  const notificationRepository = new InMemoryNotificationRepository(demo, window.localStorage);
  const progressRepository = new DemoPlayerProgressRepository(window.localStorage);
  const preferencesRepository = new DemoUiPreferencesRepository(window.localStorage);
  const notifications = new NotificationManager(notificationRepository);
  await notifications.initialize();
  const coordinator = new TechLifeUiCoordinator(progressRepository, preferencesRepository);
  await coordinator.initialize(notifications.list());
  const scenarioRepository = new WorkerScenarioRepository();
  const interviewRepository = new WorkerInterviewRepository();
  const careerRepository = new WorkerCareerRepository();
  const financeRepository = new WorkerFinanceRepository();
  const ui = new TechLifeUi(notifications, coordinator, preferencesRepository, scenarioRepository, interviewRepository, careerRepository, financeRepository);
  ui.mount();
  return {
    coordinator,
    notifications,
    careers: careerRepository,
    finance: financeRepository,
    ui,
    destroy: () => ui.destroy(),
  };
}

