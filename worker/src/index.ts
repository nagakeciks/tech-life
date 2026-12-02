import { ApiError, ScenarioApiService } from './api';
import { CareerAssignmentService } from './assignments/service';
import { D1CareerAssignmentStore, InMemoryCareerAssignmentStore } from './assignments/store';
import type { CareerAssignmentRecord, CareerAssignmentStore } from './assignments/types';
import { CareerApiService } from './careers/api';
import { D1CareerStore, InMemoryCareerStore } from './careers/store';
import type { CareerStore } from './careers/types';
import { InterviewApiService } from './interviews/api';
import { D1InterviewStore, InMemoryInterviewStore } from './interviews/store';
import type { InterviewStore } from './interviews/types';
import { CareerProgressionService } from './progression/service';
import { skillForScenarioCategory } from './progression/policy';
import { D1CareerRewardStore, InMemoryCareerRewardStore } from './progression/store';
import type { CareerRewardStore } from './progression/types';
import { D1ScenarioSessionStore } from './store';
import { FinanceService } from './finance/service';
import { D1FinanceStore, InMemoryFinanceStore } from './finance/store';
import type { FinanceStore } from './finance/types';
import { PromotionService } from './promotions/service';
import { D1PromotionStore, InMemoryPromotionStore } from './promotions/store';
import type { PromotionStore } from './promotions/types';
import { getScenario, listScenarioMetadata } from './catalog';
import { applyDecision, createSession } from './engine';
import type { ScenarioSessionRecord } from './types';

export interface Env {
  DB: D1Database;
  ENABLE_DEV_ASSIGNMENTS?: string;
  ENABLE_DEV_INTERVIEWS?: string;
  ENABLE_WFH_QA_FIXTURES?: string;
}

export interface RuntimeConfig {
  enableDevelopmentAssignments?: boolean;
  enableDevelopmentInterviews?: boolean;
  enableWfhQaFixtures?: boolean;
  enforceEmployment?: boolean;
}

const COOKIE_NAME = 'techlife_dev_session';

function cookieValue(request: Request): string | undefined {
  const cookie = request.headers.get('Cookie') ?? '';
  return cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
}

function json(body: unknown, status = 200, sessionCookie?: string, secure = false): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (sessionCookie) {
    headers.set('Set-Cookie', `${COOKIE_NAME}=${sessionCookie}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure ? '; Secure' : ''}`);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'Send this request as JSON.', 'UNSUPPORTED_MEDIA_TYPE');
  }
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
    return value as Record<string, unknown>;
  } catch {
    throw new ApiError(400, 'The request body is not valid JSON.', 'INVALID_JSON');
  }
}

function successfulQaSession(
  scenarioId: string,
  ownerSessionId: string,
  employmentId: string,
  sessionId: string,
  now: Date,
  requiredTierId?: string,
): ScenarioSessionRecord {
  const scenario = getScenario(scenarioId);
  if (!scenario) throw new Error(`QA fixture scenario ${scenarioId} is not registered.`);
  const pending = [createSession(scenario, ownerSessionId, sessionId, now, { source: 'career', employmentId })];
  let request = 0;
  while (pending.length) {
    const session = pending.pop()!;
    if (session.status === 'completed') {
      if (session.completion?.outcomeType === 'success'
        && (!requiredTierId || session.completion.tierId === requiredTierId)) return session;
      continue;
    }
    const node = scenario.nodes.find((item) => item.id === session.currentNodeId);
    if (!node) throw new Error(`QA fixture reached missing node ${session.currentNodeId}.`);
    for (const choice of node.options ?? []) {
      if (!Object.entries(choice.availableWhen ?? {}).every(([key, value]) => session.state[key] === value)) continue;
      pending.push(applyDecision(scenario, session, choice.id, `${sessionId}-decision-${++request}`, now));
    }
  }
  throw new Error(`QA fixture could not find a successful path for ${scenarioId}.`);
}

export async function handleRequest(
  request: Request,
  store: D1ScenarioSessionStore | import('./types').ScenarioSessionStore,
  config: RuntimeConfig = {},
  interviewStore: InterviewStore = new InMemoryInterviewStore(),
  careerStore: CareerStore = new InMemoryCareerStore(interviewStore),
  rewardStore: CareerRewardStore = new InMemoryCareerRewardStore(),
  assignmentStore: CareerAssignmentStore = new InMemoryCareerAssignmentStore(),
  financeStore: FinanceStore = new InMemoryFinanceStore(),
  promotionStore: PromotionStore = new InMemoryPromotionStore(),
): Promise<Response> {
  const url = new URL(request.url);
  const suppliedCookie = cookieValue(request);
  const ownerSessionId = suppliedCookie && /^[A-Za-z0-9-]{20,100}$/.test(suppliedCookie)
    ? suppliedCookie
    : crypto.randomUUID();
  const service = new ScenarioApiService(store);
  const careers = new CareerApiService(careerStore, interviewStore);
  const interviews = new InterviewApiService(interviewStore, undefined, undefined, undefined, careers);
  const progression = new CareerProgressionService(rewardStore, store, careerStore);
  const assignments = new CareerAssignmentService(assignmentStore, store, careerStore);
  const finance = new FinanceService(financeStore, careerStore, assignmentStore, store, rewardStore, undefined, undefined, promotionStore);
  const promotions = new PromotionService(promotionStore, careerStore, rewardStore, financeStore);
  let result: unknown;
  let status = 200;

  try {
    if (request.method === 'GET' && url.pathname === '/api/health') {
      result = { status: 'ok', service: 'techlife-scenario-engine' };
    } else {
      const assignmentMatch = /^\/api\/scenarios\/([^/]+)\/assignment$/.exec(url.pathname);
      const sessionMatch = /^\/api\/scenario-sessions\/([^/]+)$/.exec(url.pathname);
      const decisionMatch = /^\/api\/scenario-sessions\/([^/]+)\/decisions$/.exec(url.pathname);
      const invitationAcceptMatch = /^\/api\/interview-invitations\/([^/]+)\/accept$/.exec(url.pathname);
      const interviewAttemptMatch = /^\/api\/interview-attempts\/([^/]+)$/.exec(url.pathname);
      const interviewAnswerMatch = /^\/api\/interview-attempts\/([^/]+)\/answers$/.exec(url.pathname);
      const applicationMatch = /^\/api\/job-applications\/([^/]+)$/.exec(url.pathname);
      const applicationWithdrawMatch = /^\/api\/job-applications\/([^/]+)\/withdraw$/.exec(url.pathname);
      const applicationDecisionMatch = /^\/api\/job-applications\/([^/]+)\/process-decision$/.exec(url.pathname);
      const offerMatch = /^\/api\/job-offers\/([^/]+)$/.exec(url.pathname);
      const offerAcceptMatch = /^\/api\/job-offers\/([^/]+)\/accept$/.exec(url.pathname);
      const offerDeclineMatch = /^\/api\/job-offers\/([^/]+)\/decline$/.exec(url.pathname);
      const careerAssignmentAcceptMatch = /^\/api\/career-assignments\/([^/]+)\/accept$/.exec(url.pathname);
      const promotionAcceptMatch = /^\/api\/promotions\/([^/]+)\/accept$/.exec(url.pathname);
      const promotionDeclineMatch = /^\/api\/promotions\/([^/]+)\/decline$/.exec(url.pathname);
      if (request.method === 'GET' && url.pathname === '/api/scenarios') {
        result = service.assignments();
      } else if (request.method === 'POST' && url.pathname === '/api/dev/wfh-qa-fixture') {
        if (!config.enableWfhQaFixtures) throw new ApiError(404, 'API route not found.', 'ROUTE_NOT_FOUND');
        const progressFixture = url.searchParams.get('progress');
        const promotionFixture = url.searchParams.get('promotion');
        if (progressFixture && progressFixture !== 'intermediate') {
          throw new ApiError(400, 'Unknown QA progress fixture.', 'INVALID_QA_FIXTURE');
        }
        if (promotionFixture && !['junior-to-engineer', 'engineer-to-senior'].includes(promotionFixture)) {
          throw new ApiError(400, 'Unknown QA promotion fixture.', 'INVALID_QA_FIXTURE');
        }
        const vacancyId = url.searchParams.get('vacancyId') ?? 'nexa-junior-dotnet-001';
        const targetedScenarioId = url.searchParams.get('scenarioId');
        if (progressFixture === 'intermediate' && vacancyId !== 'northstar-it-support-001') {
          throw new ApiError(400, 'Intermediate QA progress is available only for the disposable IT Support fixture.', 'INVALID_QA_FIXTURE');
        }
        const targetedScenario = targetedScenarioId ? getScenario(targetedScenarioId) : undefined;
        if (targetedScenarioId && (progressFixture !== 'intermediate' || targetedScenario?.careerTrack !== 'it-support'
          || targetedScenario.difficulty !== 'intermediate')) {
          throw new ApiError(400, 'The targeted QA scenario must be a registered Intermediate IT Support assignment.', 'INVALID_QA_FIXTURE');
        }
        if (promotionFixture && (vacancyId !== 'northstar-it-support-001' || progressFixture || targetedScenarioId)) {
          throw new ApiError(400, 'Promotion QA is available only as an isolated IT Support fixture.', 'INVALID_QA_FIXTURE');
        }
        const [employment, applications, rewards, assignmentRecords, sessions, calendar] = await Promise.all([
          careerStore.getCurrentEmployment(ownerSessionId), careerStore.listApplications(ownerSessionId),
          rewardStore.list(ownerSessionId), assignmentStore.list(ownerSessionId), store.listHistory(ownerSessionId),
          financeStore.getCalendar(ownerSessionId),
        ]);
        if (employment || applications.length || rewards.length || assignmentRecords.length || sessions.length || (calendar?.dayIndex ?? 0) !== 0) {
          throw new ApiError(409, 'WFH QA fixtures require a pristine disposable identity. Existing player progress was not changed.', 'QA_FIXTURE_NOT_PRISTINE');
        }
        const profile = await careers.createDevelopmentEmployment(
          ownerSessionId,
          vacancyId,
        );
        let seededProgress: {
          successfulBeginnerAssignments: number;
          successfulIntermediateAssignments?: number;
          cancelledRotationRecords: number;
          targetedScenarioId?: string;
          promotionFixture?: string;
        } | undefined;
        if (progressFixture === 'intermediate') {
          const activeEmployment = await careerStore.getCurrentEmployment(ownerSessionId);
          if (!activeEmployment || activeEmployment.trackId !== 'it-support') {
            throw new Error('The disposable Intermediate QA fixture did not create IT Support employment.');
          }
          const beginnerScenarios = listScenarioMetadata()
            .filter((item) => item.careerTrack === 'it-support' && item.difficulty === 'beginner')
            .sort((left, right) => left.id.localeCompare(right.id));
          const fixtureNow = new Date();
          for (const [index, scenario] of beginnerScenarios.slice(0, 10).entries()) {
            const timestamp = new Date(fixtureNow.getTime() + index * 1_000);
            const sessionId = `qa-progress-session-${ownerSessionId}-${scenario.id.toLowerCase()}`;
            const completed = successfulQaSession(scenario.id, ownerSessionId, activeEmployment.id, sessionId, timestamp);
            if (await store.create(completed) !== 'created') throw new Error(`QA fixture could not persist ${sessionId}.`);
            const assignment: CareerAssignmentRecord = {
              id: `qa-progress-assignment-${ownerSessionId}-${scenario.id.toLowerCase()}`,
              ownerSessionId,
              employmentId: activeEmployment.id,
              companyId: activeEmployment.companyId,
              scenarioId: scenario.id,
              careerTrack: 'it-support',
              difficulty: 'beginner',
              category: scenario.category,
              status: 'completed',
              sequence: index,
              scenarioSessionId: sessionId,
              offeredAt: timestamp.toISOString(),
              acceptedAt: timestamp.toISOString(),
              startedAt: timestamp.toISOString(),
              completedAt: timestamp.toISOString(),
              updatedAt: timestamp.toISOString(),
            };
            if (await assignmentStore.create(assignment) !== 'created') throw new Error(`QA fixture could not persist ${assignment.id}.`);
            await progression.processCompletedSession(ownerSessionId, sessionId);
          }
          for (const [offset, scenario] of beginnerScenarios.slice(10, 12).entries()) {
            const timestamp = new Date(fixtureNow.getTime() + (10 + offset) * 1_000).toISOString();
            const cancelled: CareerAssignmentRecord = {
              id: `qa-progress-cancelled-${ownerSessionId}-${scenario.id.toLowerCase()}`,
              ownerSessionId,
              employmentId: activeEmployment.id,
              companyId: activeEmployment.companyId,
              scenarioId: scenario.id,
              careerTrack: 'it-support',
              difficulty: 'beginner',
              category: scenario.category,
              status: 'cancelled',
              sequence: 10 + offset,
              offeredAt: timestamp,
              updatedAt: timestamp,
            };
            if (await assignmentStore.create(cancelled) !== 'created') throw new Error(`QA fixture could not persist ${cancelled.id}.`);
          }
          if (targetedScenario) {
            const timestamp = new Date(fixtureNow.getTime() + 12_000).toISOString();
            const targetedAssignment: CareerAssignmentRecord = {
              id: `qa-progress-targeted-${ownerSessionId}-${targetedScenario.id.toLowerCase()}`,
              ownerSessionId,
              employmentId: activeEmployment.id,
              companyId: activeEmployment.companyId,
              scenarioId: targetedScenario.id,
              careerTrack: 'it-support',
              difficulty: 'intermediate',
              category: targetedScenario.category,
              status: 'offered',
              sequence: 12,
              offeredAt: timestamp,
              updatedAt: timestamp,
            };
            if (await assignmentStore.create(targetedAssignment) !== 'created') {
              throw new Error(`QA fixture could not persist ${targetedAssignment.id}.`);
            }
          }
          seededProgress = {
            successfulBeginnerAssignments: 10,
            cancelledRotationRecords: 2,
            targetedScenarioId: targetedScenario?.id,
          };
        }
        let promotion;
        if (promotionFixture) {
          const activeEmployment = await careerStore.getCurrentEmployment(ownerSessionId);
          if (!activeEmployment || activeEmployment.trackId !== 'it-support') {
            throw new Error('The disposable promotion QA fixture did not create IT Support employment.');
          }
          const supportScenarios = listScenarioMetadata()
            .filter((item) => item.careerTrack === 'it-support')
            .sort((left, right) => left.id.localeCompare(right.id));
          const juniorScenarios = [
            ...supportScenarios.filter((item) => item.difficulty === 'beginner'
              && skillForScenarioCategory(item.category) === 'hardware-endpoints').slice(0, 6),
            ...supportScenarios.filter((item) => item.difficulty === 'beginner'
              && skillForScenarioCategory(item.category) === 'networking').slice(0, 4),
          ];
          if (juniorScenarios.length !== 10 || new Set(juniorScenarios.map((item) => item.id)).size !== 10) {
            throw new Error('The promotion QA fixture could not select ten distinct trusted Junior requirements.');
          }
          const fixtureNow = new Date();
          const seedCompleted = async (scenario: typeof supportScenarios[number], sequence: number) => {
            if (scenario.difficulty !== 'beginner' && scenario.difficulty !== 'intermediate') {
              throw new Error(`Promotion QA does not support ${scenario.difficulty} scenarios.`);
            }
            const timestamp = new Date(fixtureNow.getTime() + sequence * 1_000);
            const sessionId = `qa-promotion-session-${ownerSessionId}-${scenario.id.toLowerCase()}`;
            const completed = successfulQaSession(
              scenario.id, ownerSessionId, activeEmployment.id, sessionId, timestamp, 'excellent',
            );
            if (await store.create(completed) !== 'created') throw new Error(`QA fixture could not persist ${sessionId}.`);
            const assignment: CareerAssignmentRecord = {
              id: `qa-promotion-assignment-${ownerSessionId}-${scenario.id.toLowerCase()}`,
              ownerSessionId, employmentId: activeEmployment.id, companyId: activeEmployment.companyId,
              scenarioId: scenario.id, careerTrack: 'it-support', difficulty: scenario.difficulty,
              category: scenario.category, status: 'completed', sequence, scenarioSessionId: sessionId,
              offeredAt: timestamp.toISOString(), acceptedAt: timestamp.toISOString(),
              startedAt: timestamp.toISOString(), completedAt: timestamp.toISOString(), updatedAt: timestamp.toISOString(),
            };
            if (await assignmentStore.create(assignment) !== 'created') throw new Error(`QA fixture could not persist ${assignment.id}.`);
            await progression.processCompletedSession(ownerSessionId, sessionId);
          };
          for (const [index, scenario] of juniorScenarios.entries()) await seedCompleted(scenario, index);
          promotion = await promotions.overview(ownerSessionId);
          if (!promotion.pending || promotion.pending.toLevel.id !== 'it-support-engineer') {
            throw new Error('The trusted Junior-to-Engineer QA proposal was not generated.');
          }

          let successfulIntermediateAssignments = 0;
          if (promotionFixture === 'engineer-to-senior') {
            promotion = await promotions.accept(ownerSessionId, promotion.pending.id, {
              expectedVersion: promotion.pending.version,
              requestId: `qa-promote-engineer-${ownerSessionId}`,
            });
            let calendarVersion = (await finance.overview(ownerSessionId)).calendar.version;
            for (let offset = 0; offset < 28; offset += 1) {
              const advanced = await finance.advance(ownerSessionId, {
                expectedVersion: calendarVersion,
                requestId: `qa-promotion-day-${String(offset + 1).padStart(2, '0')}-${ownerSessionId}`,
              });
              calendarVersion = advanced.calendarVersion;
            }
            const usedIds = new Set(juniorScenarios.map((item) => item.id));
            const remainingBeginner = supportScenarios
              .filter((item) => item.difficulty === 'beginner' && !usedIds.has(item.id)).slice(0, 12);
            const intermediate = supportScenarios.filter((item) => item.difficulty === 'intermediate').slice(0, 3);
            const seniorScenarios = [...remainingBeginner, ...intermediate];
            if (seniorScenarios.length !== 15 || new Set([...usedIds, ...seniorScenarios.map((item) => item.id)]).size !== 25) {
              throw new Error('The promotion QA fixture could not select twenty-five distinct trusted Senior requirements.');
            }
            for (const [index, scenario] of seniorScenarios.entries()) await seedCompleted(scenario, 10 + index);
            successfulIntermediateAssignments = intermediate.length;
            promotion = await promotions.overview(ownerSessionId);
            if (!promotion.pending || promotion.pending.toLevel.id !== 'it-support-senior') {
              throw new Error('The trusted Engineer-to-Senior QA proposal was not generated.');
            }
          }
          seededProgress = {
            successfulBeginnerAssignments: promotionFixture === 'engineer-to-senior' ? 22 : 10,
            successfulIntermediateAssignments,
            cancelledRotationRecords: 0,
            promotionFixture,
          };
        }
        result = {
          fixtureOwnerSessionId: ownerSessionId,
          profile,
          seededProgress,
          promotion,
          assignment: await assignments.currentOrDeliver(ownerSessionId),
        };
        status = 201;
      } else if (request.method === 'POST' && url.pathname === '/api/dev/assignment-offers') {
        if (!config.enableDevelopmentAssignments) {
          throw new ApiError(404, 'API route not found.', 'ROUTE_NOT_FOUND');
        }
        const input = await readJson(request);
        result = service.developmentOffer(String(input.scenarioId ?? ''));
        status = 201;
      } else if (request.method === 'GET' && url.pathname === '/api/interview-catalog') {
        result = interviews.catalog();
      } else if (request.method === 'GET' && url.pathname === '/api/jobs') {
        result = careers.vacancies();
      } else if (request.method === 'GET' && url.pathname === '/api/job-applications') {
        result = await careers.applications(ownerSessionId);
      } else if (request.method === 'POST' && url.pathname === '/api/job-applications') {
        const input = await readJson(request);
        result = await careers.apply(ownerSessionId, input.vacancyId);
        status = 201;
      } else if (request.method === 'GET' && applicationMatch) {
        result = await careers.application(ownerSessionId, decodeURIComponent(applicationMatch[1]!));
      } else if (request.method === 'POST' && applicationWithdrawMatch) {
        result = await careers.withdraw(ownerSessionId, decodeURIComponent(applicationWithdrawMatch[1]!));
      } else if (request.method === 'POST' && applicationDecisionMatch) {
        result = await careers.processDecision(ownerSessionId, decodeURIComponent(applicationDecisionMatch[1]!));
      } else if (request.method === 'GET' && offerMatch) {
        result = await careers.offer(ownerSessionId, decodeURIComponent(offerMatch[1]!));
      } else if (request.method === 'POST' && offerAcceptMatch) {
        result = await careers.acceptOffer(ownerSessionId, decodeURIComponent(offerAcceptMatch[1]!));
      } else if (request.method === 'POST' && offerDeclineMatch) {
        result = await careers.declineOffer(ownerSessionId, decodeURIComponent(offerDeclineMatch[1]!));
      } else if (request.method === 'GET' && url.pathname === '/api/career-profile') {
        const [profile, finances] = await Promise.all([careers.profile(ownerSessionId), finance.overview(ownerSessionId)]);
        result = { ...profile, finance: {
          currentMonthlySalarySen: finances.employment?.monthlySalarySen,
          employmentStartGameDate: finances.employment?.startGameDate.label,
          nextPayday: finances.calendar.nextPayday.label,
        } };
      } else if (request.method === 'GET' && (url.pathname === '/api/calendar' || url.pathname === '/api/calendar/summary')) {
        result = (await finance.overview(ownerSessionId)).calendar;
      } else if (request.method === 'POST' && url.pathname === '/api/calendar/advance') {
        const input = await readJson(request);
        result = await finance.advance(ownerSessionId, { expectedVersion: input.expectedVersion, requestId: input.requestId });
      } else if (request.method === 'GET' && url.pathname === '/api/finance') {
        result = await finance.overview(ownerSessionId);
      } else if (request.method === 'GET' && url.pathname === '/api/finance/transactions') {
        result = (await finance.overview(ownerSessionId)).transactions;
      } else if (request.method === 'GET' && url.pathname === '/api/finance/monthly') {
        result = (await finance.overview(ownerSessionId)).monthlySummaries;
      } else if (request.method === 'GET' && url.pathname === '/api/finance/outstanding-expenses') {
        result = (await finance.overview(ownerSessionId)).obligations.filter((item) => item.remainingAmountSen > 0);
      } else if (request.method === 'GET' && url.pathname === '/api/payroll') {
        result = await financeStore.listPayroll(ownerSessionId);
      } else if (request.method === 'GET' && url.pathname === '/api/career-progress') {
        result = { ...await progression.dashboard(ownerSessionId), workProgress: await assignments.progress(ownerSessionId) };
      } else if (request.method === 'GET' && url.pathname === '/api/career-levels') {
        result = promotions.levels();
      } else if (request.method === 'GET' && (url.pathname === '/api/promotions'
        || url.pathname === '/api/promotion-eligibility' || url.pathname === '/api/promotion-requirements')) {
        result = await promotions.overview(ownerSessionId);
      } else if (request.method === 'GET' && url.pathname === '/api/promotions/pending') {
        result = await promotions.pending(ownerSessionId);
      } else if (request.method === 'GET' && url.pathname === '/api/promotions/history') {
        result = await promotions.history(ownerSessionId);
      } else if (request.method === 'POST' && promotionAcceptMatch) {
        const input = await readJson(request);
        result = await promotions.accept(ownerSessionId, decodeURIComponent(promotionAcceptMatch[1]!), {
          expectedVersion: input.expectedVersion, requestId: input.requestId,
        });
      } else if (request.method === 'POST' && promotionDeclineMatch) {
        const input = await readJson(request);
        result = await promotions.decline(ownerSessionId, decodeURIComponent(promotionDeclineMatch[1]!), {
          expectedVersion: input.expectedVersion, requestId: input.requestId,
        });
      } else if (request.method === 'GET' && url.pathname === '/api/career-rewards') {
        result = await progression.history(ownerSessionId);
      } else if (request.method === 'GET' && url.pathname === '/api/career-assignment') {
        result = await assignments.currentOrDeliver(ownerSessionId);
      } else if (request.method === 'POST' && careerAssignmentAcceptMatch) {
        result = await assignments.accept(ownerSessionId, decodeURIComponent(careerAssignmentAcceptMatch[1]!));
      } else if (request.method === 'GET' && url.pathname === '/api/employment') {
        result = (await careers.profile(ownerSessionId)).currentEmployment ?? null;
      } else if (request.method === 'GET' && url.pathname === '/api/employment/history') {
        result = (await careers.profile(ownerSessionId)).employmentHistory;
      } else if (request.method === 'POST' && url.pathname === '/api/dev/interview-invitations') {
        if (!config.enableDevelopmentInterviews) {
          throw new ApiError(404, 'API route not found.', 'ROUTE_NOT_FOUND');
        }
        const input = await readJson(request);
        result = await interviews.createDevelopmentInvitation(ownerSessionId, input.trackId, input.configurationId, input.companyId);
        status = 201;
      } else if (request.method === 'GET' && url.pathname === '/api/interview-invitations') {
        result = await interviews.invitations(ownerSessionId);
      } else if (request.method === 'POST' && invitationAcceptMatch) {
        result = await interviews.acceptInvitation(ownerSessionId, decodeURIComponent(invitationAcceptMatch[1]!));
      } else if (request.method === 'GET' && url.pathname === '/api/interview-attempts') {
        result = await interviews.attempts(ownerSessionId);
      } else if (request.method === 'POST' && url.pathname === '/api/interview-attempts') {
        const input = await readJson(request);
        result = await interviews.start(ownerSessionId, String(input.invitationId ?? ''));
        status = 201;
      } else if (request.method === 'GET' && interviewAttemptMatch) {
        result = await interviews.current(ownerSessionId, decodeURIComponent(interviewAttemptMatch[1]!));
      } else if (request.method === 'POST' && interviewAnswerMatch) {
        const input = await readJson(request);
        result = await interviews.answer(ownerSessionId, decodeURIComponent(interviewAnswerMatch[1]!), {
          questionKey: input.questionKey,
          choiceId: input.choiceId,
          expectedVersion: input.expectedVersion,
          requestId: input.requestId,
        });
      } else if (request.method === 'GET' && assignmentMatch) {
        result = service.assignment(decodeURIComponent(assignmentMatch[1]!));
      } else if (request.method === 'GET' && url.pathname === '/api/scenario-sessions') {
        result = await Promise.all((await service.sessions(ownerSessionId)).map((view) => progression.enrich(ownerSessionId, view)));
      } else if (request.method === 'POST' && url.pathname === '/api/scenario-sessions') {
        const input = await readJson(request);
        const developmentBypass = input.development === true && config.enableDevelopmentAssignments === true;
        let employment: Awaited<ReturnType<CareerStore['getCurrentEmployment']>> = undefined;
        if (config.enforceEmployment && !developmentBypass) {
          employment = await careerStore.getCurrentEmployment(ownerSessionId);
          if (!employment) throw new ApiError(403, 'Accept an eligible job offer before starting normal daily-work assignments.', 'EMPLOYMENT_REQUIRED');
        }
        employment ??= developmentBypass ? undefined : await careerStore.getCurrentEmployment(ownerSessionId);
        const careerAssignment = config.enforceEmployment && !developmentBypass
          ? await assignments.authorizeStart(ownerSessionId, String(input.scenarioId ?? ''))
          : undefined;
        const view = await service.start(ownerSessionId, String(input.scenarioId ?? ''), developmentBypass
          ? { source: 'development' }
          : { source: 'career', employmentId: employment?.id });
        if (careerAssignment) await assignments.linkSession(ownerSessionId, careerAssignment.id, view.session.id);
        result = await progression.enrich(ownerSessionId, view);
        status = 201;
      } else if (request.method === 'GET' && sessionMatch) {
        result = await progression.enrich(ownerSessionId, await service.current(ownerSessionId, decodeURIComponent(sessionMatch[1]!)));
      } else if (request.method === 'POST' && decisionMatch) {
        const input = await readJson(request);
        const view = await service.decide(ownerSessionId, decodeURIComponent(decisionMatch[1]!), {
          actionId: input.actionId,
          expectedVersion: input.expectedVersion,
          requestId: input.requestId,
        });
        result = await progression.enrich(ownerSessionId, view);
        if (view.completion) await assignments.completeSession(ownerSessionId, view.session.id);
      } else {
        throw new ApiError(404, 'API route not found.', 'ROUTE_NOT_FOUND');
      }
    }
    return json({ data: result }, status, suppliedCookie ? undefined : ownerSessionId, url.protocol === 'https:');
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: { code: error.code, message: error.message } }, error.status, suppliedCookie ? undefined : ownerSessionId, url.protocol === 'https:');
    }
    console.error('Scenario API error', error);
    return json({ error: { code: 'INTERNAL_ERROR', message: 'The scenario service is temporarily unavailable.' } }, 500, suppliedCookie ? undefined : ownerSessionId, url.protocol === 'https:');
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const interviewStore = new D1InterviewStore(env.DB);
    const promotionStore = new D1PromotionStore(env.DB);
    return handleRequest(request, new D1ScenarioSessionStore(env.DB), {
      enableDevelopmentAssignments: env.ENABLE_DEV_ASSIGNMENTS === 'true',
      enableDevelopmentInterviews: env.ENABLE_DEV_INTERVIEWS === 'true',
      enableWfhQaFixtures: env.ENABLE_WFH_QA_FIXTURES === 'true',
      enforceEmployment: true,
    }, interviewStore, new D1CareerStore(env.DB), new D1CareerRewardStore(env.DB), new D1CareerAssignmentStore(env.DB), new D1FinanceStore(env.DB), promotionStore);
  },
};
