import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { CareerProfileView, CareerProgressView, PromotionOverviewView } from '../src/gameplay/careers/CareerApiClient';
import type { TechLifeUiState } from '../src/gameplay/coordinator/TechLifeUiCoordinator';
import {
  FinanceApiError,
  type AdvanceDayResultView,
  type FinanceOverviewView,
  type GameDateView,
} from '../src/gameplay/finance/FinanceApiClient';
import type { InboxItem } from '../src/gameplay/inbox/InboxTypes';
import type { CareerAssignmentDelivery, SafeScenarioView } from '../src/gameplay/scenarios/ScenarioApiClient';
import { Wfh3dDailyPlanner, type DailyPlannerServices } from '../src/wfh3d/Wfh3dDailyPlanner';

function date(dayIndex = 0, overrides: Partial<GameDateView> = {}): GameDateView {
  const day = dayIndex % 28 + 1;
  const weekdayIndex = dayIndex % 7;
  const weekday = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][weekdayIndex]!;
  return {
    dayIndex, year: 1, month: 1, day, weekdayIndex, weekday,
    isWorkday: weekdayIndex < 5, isPayday: day === 26,
    label: `Year 1, Month 1, Day ${day} (${weekday})`,
    ...overrides,
  };
}

function finance(current = date(), overrides: Partial<FinanceOverviewView> = {}): FinanceOverviewView {
  return {
    calendar: { current, version: current.dayIndex + 1, initializedAt: '2027-01-01T00:00:00.000Z', nextPayday: date(25) },
    employment: { employmentId: 'employment-1', monthlySalarySen: 280_000, startGameDate: date() },
    accruedSalarySen: 14_000,
    eligiblePaidWorkdays: 1,
    expectedPaydayAmountSen: 14_000,
    balanceSen: 50_000,
    outstandingExpensesSen: 0,
    recurringExpensesSen: 120_000,
    lifetimeIncomeSen: 0,
    lifetimeExpensesPaidSen: 0,
    netSavingsSen: 50_000,
    transactions: [], obligations: [], monthlySummaries: [], notices: [],
    ...overrides,
  };
}

const career = {
  employmentStatus: 'employed',
  currentEmployment: {
    id: 'employment-1', applicationId: 'application-1', vacancyId: 'northstar-it-support-001',
    companyId: 'northstar', company: { id: 'northstar', name: 'Northstar IT Services' },
    positionTitle: 'Junior IT Support', trackId: 'it-support', careerTrack: 'IT Support',
    jobLevel: 'entry-level', status: 'active', startedAt: '2027-01-01T00:00:00.000Z', monthlySalarySen: 280_000,
  },
  employmentHistory: [], applications: [], completedInterviews: 1,
  workAvailability: { trackId: 'it-support', workScenariosAvailable: true, dotnetScenariosAvailable: false, message: 'Ready' },
} as CareerProfileView;

const progress = {
  totalXp: 100, overallLevel: 1, completedAssignments: 1, skills: [], careerRelevantSkillIds: [],
  lifetimePerformance: { completedAssignments: 1, successfulAssignments: 1, failedAssignments: 0, tierCounts: {} },
  employmentPerformance: [], recentRewards: [], rewardPolicyVersion: 'test', availability: { rewardableTrack: 'it-support', message: 'Ready' },
  workProgress: {
    careerTrack: 'it-support', beginner: { completed: 1, total: 60, remaining: 59 },
    intermediate: { completed: 0, total: 40, remaining: 40, unlocked: false, available: true },
    intermediateUnlock: { completed: 1, required: 10, unlocked: false }, remainingEligibleAssignments: 59,
  },
} as CareerProgressView;

const promotions = {
  policyVersion: 'test',
  career: {
    employmentId: 'employment-1', companyId: 'northstar', trackId: 'it-support',
    level: { id: 'it-support-junior', trackId: 'it-support', rank: 1, title: 'Junior IT Support', salaryMultiplierBps: 10_000, promotionEnabled: true },
    positionTitle: 'Junior IT Support', currentSalarySen: 280_000, initialSalarySen: 280_000,
  },
  eligibility: { status: 'not_eligible', eligible: false, message: 'Keep working.', requirements: [] },
  history: [], salaryHistory: [], reviews: [], notifications: [],
} as PromotionOverviewView;

function delivery(state: CareerAssignmentDelivery['state'] = 'offered'): CareerAssignmentDelivery {
  const active = state === 'offered' || state === 'accepted' || state === 'in_progress';
  return {
    state,
    message: state === 'exhausted' ? "You've completed all currently available work assignments." : 'Assignment ready.',
    record: active ? {
      id: 'assignment-record-1', employmentId: 'employment-1', companyId: 'northstar', scenarioId: 'IT-WORK-B-001',
      careerTrack: 'it-support', difficulty: 'beginner', category: 'Hardware & Endpoints', status: state,
      sequence: 0, offeredAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z',
      ...(state === 'accepted' ? { acceptedAt: '2027-01-01T00:01:00.000Z' } : {}),
      ...(state === 'in_progress' ? { acceptedAt: '2027-01-01T00:01:00.000Z', startedAt: '2027-01-01T00:02:00.000Z', scenarioSessionId: 'session-1' } : {}),
    } : undefined,
    assignment: active ? {
      id: 'IT-WORK-B-001', careerTrack: 'it-support', title: 'Laptop will not boot', difficulty: 'beginner',
      category: 'Hardware & Endpoints', scenarioType: 'incident', estimatedDurationMinutes: 20,
      description: 'Restore the endpoint.', assignedBy: { role: 'Support Lead', message: 'Please investigate.' },
      environment: {}, availabilityStatus: 'available',
    } : undefined,
    progress: {
      careerTrack: 'it-support', beginner: { completed: 0, total: 60, remaining: 59 },
      intermediate: { completed: 0, total: 40, remaining: 40, unlocked: false, available: true },
      intermediateUnlock: { completed: 0, required: 10, unlocked: false },
      currentAssignmentDifficulty: active ? 'beginner' : undefined, remainingEligibleAssignments: state === 'exhausted' ? 0 : 59,
    },
  };
}

function completedSession(): SafeScenarioView {
  return {
    assignment: delivery('offered').assignment!,
    session: { id: 'session-complete', status: 'completed', version: 4, decisionsTaken: 3, updatedAt: '2027-01-01T00:10:00.000Z', expiresAt: '2027-01-02T00:00:00.000Z' },
    currentObjective: null, revealedEvidence: [], history: [],
    completion: {
      outcomeId: 'restored', outcomeType: 'success', outcomeDescription: 'Restored', tierId: 'excellent', tierDescription: 'Excellent',
      rewards: {}, rootCause: 'Power issue', technicalExplanation: 'Reseated power.',
      performance: { totalScore: 100, totalTimeMinutes: 18, stressChange: 0, reputationChange: 1 }, achievedMilestones: [],
      careerReward: {
        id: 'reward-1', scenarioSessionId: 'session-complete', scenarioId: 'IT-WORK-B-001', scenarioTitle: 'Laptop will not boot',
        employmentId: 'employment-1', careerXp: 100, skillId: 'hardware-endpoints', skillName: 'Hardware & Endpoints',
        skillXp: 60, performanceRating: 100, tierId: 'excellent', policyVersion: 'test', createdAt: '2027-01-01T00:10:00.000Z',
      },
    },
  };
}

function result(from = date(), current = date(1), overrides: Partial<AdvanceDayResultView> = {}): AdvanceDayResultView {
  return {
    requestId: 'planner-request-001', from, current, calendarVersion: current.dayIndex + 1,
    daySummary: { classification: 'completed_assignment', paidEligible: true, accruedSalarySen: 14_000, careerXp: 100 },
    payrolls: [], transactions: [], expensesCreated: [], balanceSen: 50_000, notices: [],
    ...overrides,
  };
}

function inbox(status: InboxItem['status'] = 'unread'): InboxItem[] {
  return [{
    id: 'notice-1', kind: 'work_assignment', status, subject: 'New assignment', preview: 'Laptop', body: 'Investigate',
    sender: { id: 'lead', displayName: 'Support Lead' }, receivedAt: '2027-01-01T00:00:00.000Z',
    relatedContent: { type: 'work_assignment', id: 'IT-WORK-B-001', title: 'Laptop will not boot', careerAssignmentId: 'assignment-record-1' },
    actionType: 'accept_assignment', actionStatus: status === 'accepted' ? 'accepted' : 'available', actions: [],
  }];
}

function harness(options: {
  overview?: FinanceOverviewView;
  assignment?: CareerAssignmentDelivery;
  sessions?: SafeScenarioView[];
  notifications?: InboxItem[];
  uiState?: Partial<TechLifeUiState>;
} = {}) {
  let notificationItems = options.notifications ?? inbox();
  const financeRepository = {
    getOverview: vi.fn(async () => options.overview ?? finance()),
    advanceDay: vi.fn(async () => result()),
  };
  const services: DailyPlannerServices = {
    finance: financeRepository,
    careers: {
      getProfile: vi.fn(async () => career), getProgress: vi.fn(async () => progress), getPromotions: vi.fn(async () => promotions),
    },
    scenarios: {
      getCareerAssignment: vi.fn(async () => options.assignment ?? delivery()),
      listSessions: vi.fn(async () => options.sessions ?? []),
    },
    notifications: () => notificationItems,
    uiState: () => ({ mode: 'TECHOS', selectedTechOSApp: 'planner', techOSMinimized: false, ...options.uiState }),
  };
  let id = 0;
  const planner = new Wfh3dDailyPlanner(services, () => `planner-request-${String(++id).padStart(3, '0')}`);
  return { planner, services, financeRepository, setNotifications: (items: InboxItem[]) => { notificationItems = items; } };
}

describe('WFH Daily Planner trusted projection', () => {
  it('loads one coherent workday view from calendar, career, assignment, Inbox, and finance facts', async () => {
    const { planner } = harness();
    await planner.refresh();
    expect(planner.snapshot()).toMatchObject({
      loadState: 'ready', unreadCount: 1,
      finance: { employment: { monthlySalarySen: 280_000 }, accruedSalarySen: 14_000, expectedPaydayAmountSen: 14_000 },
      career: { currentEmployment: { positionTitle: 'Junior IT Support' } },
      assignment: { status: 'offered', title: 'Laptop will not boot', notificationId: 'notice-1' },
    });
    expect(planner.snapshot().objectives.map((item) => [item.id, item.status])).toEqual([
      ['review_inbox', 'current'], ['accept_assignment', 'current'], ['complete_assignment', 'pending'],
      ['review_result', 'pending'], ['end_workday', 'pending'],
    ]);
  });

  it('distinguishes unavailable, exhausted, unemployed, and non-working-day facts without inventing paid work', async () => {
    const saturday = date(5);
    const overview = finance(saturday, { employment: undefined, accruedSalarySen: 0, expectedPaydayAmountSen: 0 });
    const { planner, services } = harness({ overview, assignment: delivery('exhausted'), notifications: [] });
    vi.mocked(services.careers.getProfile).mockResolvedValue({ ...career, employmentStatus: 'unemployed', currentEmployment: undefined });
    await planner.refresh();
    expect(planner.snapshot()).toMatchObject({
      finance: { calendar: { current: { isWorkday: false } }, employment: undefined },
      career: { employmentStatus: 'unemployed' }, assignment: { status: 'exhausted' },
    });
    expect(planner.snapshot().objectives.find((item) => item.id === 'accept_assignment')?.status).toBe('not_applicable');
    expect(planner.snapshot().objectives.find((item) => item.id === 'end_workday')?.status).toBe('current');
  });

  it('keeps partial trusted data usable and reports unavailable sources', async () => {
    const { planner, services } = harness();
    vi.mocked(services.careers.getProgress).mockRejectedValue(new Error('progress offline'));
    vi.mocked(services.scenarios.listSessions).mockRejectedValue(new Error('history offline'));
    await planner.refresh();
    expect(planner.snapshot().loadState).toBe('partial');
    expect(planner.snapshot().finance?.calendar.current.day).toBe(1);
    expect(planner.snapshot().errors).toEqual(expect.arrayContaining([
      expect.stringContaining('Career progress'), expect.stringContaining('Assignment history'),
    ]));
  });

  it('maps accepted and in-progress assignment lifecycle without starting another assignment', async () => {
    const { planner, services } = harness({ assignment: delivery('in_progress'), notifications: inbox('accepted') });
    await planner.refresh();
    expect(planner.snapshot().assignment).toMatchObject({ status: 'in_progress', sessionId: 'session-1' });
    expect(planner.snapshot().objectives.find((item) => item.id === 'accept_assignment')?.status).toBe('complete');
    expect(planner.snapshot().objectives.find((item) => item.id === 'complete_assignment')?.status).toBe('current');
    expect(services.scenarios.getCareerAssignment).toHaveBeenCalledTimes(1);
  });

  it('treats result review as local UI activity while preserving the persisted scenario result', async () => {
    const session = completedSession();
    const { planner } = harness({ sessions: [session], notifications: inbox('completed'), uiState: {
      activeAssignment: { id: session.assignment.id, notificationId: 'notice-1', title: session.assignment.title, category: session.assignment.category, status: 'completed' },
    } });
    await planner.refresh();
    expect(planner.snapshot().objectives.find((item) => item.id === 'review_result')).toMatchObject({ status: 'current', authority: 'local' });
    planner.markResultReviewed(session.session.id);
    expect(planner.snapshot().objectives.find((item) => item.id === 'review_result')).toMatchObject({ status: 'complete', authority: 'local' });
  });
});

describe('WFH Daily Planner End Workday safety', () => {
  it('requires confirmation and cancel never calls the calendar mutation', async () => {
    const { planner, financeRepository } = harness();
    await planner.refresh();
    expect(planner.requestEndWorkday()).toBe(true);
    expect(planner.snapshot().endDay.phase).toBe('confirm');
    planner.cancelEndWorkday();
    expect(planner.snapshot().endDay.phase).toBe('idle');
    expect(financeRepository.advanceDay).not.toHaveBeenCalled();
  });

  it('coalesces rapid confirms into exactly one versioned advancement', async () => {
    const { planner, financeRepository } = harness();
    let release: ((value: AdvanceDayResultView) => void) | undefined;
    financeRepository.advanceDay.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    await planner.refresh();
    planner.requestEndWorkday();
    const first = planner.confirmEndWorkday();
    const duplicate = planner.confirmEndWorkday();
    expect(financeRepository.advanceDay).toHaveBeenCalledTimes(1);
    expect(financeRepository.advanceDay).toHaveBeenCalledWith(1, 'planner-request-001');
    release?.(result());
    await expect(Promise.all([first, duplicate])).resolves.toEqual([result(), result()]);
    expect(planner.snapshot().endDay.phase).toBe('summary');
  });

  it('keeps the calendar action locked until the committed refresh is complete', async () => {
    const { planner, financeRepository } = harness();
    await planner.refresh();
    let releaseOverview: ((value: FinanceOverviewView) => void) | undefined;
    financeRepository.getOverview.mockImplementationOnce(() => new Promise((resolve) => { releaseOverview = resolve; }));
    planner.requestEndWorkday();

    const advancement = planner.confirmEndWorkday();
    await Promise.resolve();
    await Promise.resolve();
    expect(planner.snapshot().endDay.phase).toBe('advancing');
    planner.cancelEndWorkday();
    expect(planner.snapshot().endDay.phase).toBe('advancing');

    releaseOverview?.(finance(date(1)));
    await advancement;
    expect(planner.snapshot().endDay.phase).toBe('summary');
    planner.cancelEndWorkday();
    expect(planner.snapshot().endDay.phase).toBe('idle');
  });

  it('retains and reuses the original request ID after a network interruption', async () => {
    const { planner, financeRepository } = harness();
    financeRepository.advanceDay
      .mockRejectedValueOnce(new FinanceApiError('NETWORK_ERROR', 0, 'response lost'))
      .mockResolvedValueOnce(result());
    await planner.refresh();
    planner.requestEndWorkday();
    await planner.confirmEndWorkday();
    expect(planner.snapshot().endDay).toMatchObject({ phase: 'retry', requestId: 'planner-request-001' });
    await planner.confirmEndWorkday();
    expect(financeRepository.advanceDay.mock.calls).toEqual([
      [1, 'planner-request-001'], [1, 'planner-request-001'],
    ]);
    expect(planner.snapshot().endDay.phase).toBe('summary');
  });

  it('recovers a lost successful response by replaying only the original idempotency key', async () => {
    const { planner, financeRepository } = harness();
    const nextOverview = finance(date(1));
    financeRepository.getOverview
      .mockResolvedValueOnce(finance())
      .mockResolvedValueOnce(nextOverview)
      .mockResolvedValue(nextOverview);
    financeRepository.advanceDay
      .mockRejectedValueOnce(new FinanceApiError('NETWORK_ERROR', 0, 'response lost'))
      .mockResolvedValueOnce(result());
    await planner.refresh();
    planner.requestEndWorkday();
    await planner.confirmEndWorkday();
    expect(financeRepository.advanceDay.mock.calls).toEqual([
      [1, 'planner-request-001'], [1, 'planner-request-001'],
    ]);
    expect(planner.snapshot().endDay.phase).toBe('summary');
    expect(planner.snapshot().finance?.calendar.current.dayIndex).toBe(1);
  });

  it('clears a stale request only after trusted refresh and requires a new confirmation request', async () => {
    const { planner, financeRepository } = harness();
    financeRepository.advanceDay
      .mockRejectedValueOnce(new FinanceApiError('STALE_CALENDAR_VERSION', 409, 'calendar changed'))
      .mockResolvedValueOnce(result(date(1), date(2)));
    financeRepository.getOverview.mockResolvedValue(finance(date(1)));
    await planner.refresh();
    planner.requestEndWorkday();
    await planner.confirmEndWorkday();
    expect(planner.snapshot().endDay).toMatchObject({ phase: 'confirm', error: 'calendar changed' });
    await planner.confirmEndWorkday();
    expect(financeRepository.advanceDay.mock.calls).toEqual([
      [2, 'planner-request-001'], [2, 'planner-request-002'],
    ]);
  });

  it('keeps the actual payday, month-end expense, transition, XP, and ledger facts in the summary', async () => {
    const from = date(27, { day: 28, weekday: 'Sunday', weekdayIndex: 6, isWorkday: false, label: 'Year 1, Month 1, Day 28 (Sunday)' });
    const current = date(28, { month: 2, day: 1, weekday: 'Monday', weekdayIndex: 0, isWorkday: true, label: 'Year 1, Month 2, Day 1 (Monday)' });
    const committed = result(from, current, {
      daySummary: { classification: 'weekend', paidEligible: false, accruedSalarySen: 0, careerXp: 0 },
      payrolls: [{ id: 'payroll-1', employmentId: 'employment-1', year: 1, month: 1, accruedSalarySen: 280_000, eligiblePaidWorkdays: 20, paidSalarySen: 280_000, createdAt: '2027-01-01T00:00:00.000Z' }],
      transactions: [{ id: 'salary-1', type: 'salary', category: 'salary', amountSen: 280_000, balanceAfterSen: 280_000, year: 1, month: 1, day: 26, description: 'Salary paid.', createdAt: '2027-01-01T00:00:00.000Z' }],
      expensesCreated: [{ id: 'rent-1', year: 1, month: 1, category: 'rent', originalAmountSen: 65_000, paidAmountSen: 65_000, remainingAmountSen: 0, updatedAt: '2027-01-01T00:00:00.000Z' }],
      balanceSen: 215_000,
      notices: [{ id: 'notice-pay', kind: 'salary_received', title: 'Salary received', message: 'RM2,800.00 credited.', createdAt: '2027-01-01T00:00:00.000Z' }],
    });
    const { planner, financeRepository } = harness({ overview: finance(from) });
    financeRepository.advanceDay.mockResolvedValue(committed);
    financeRepository.getOverview.mockResolvedValueOnce(finance(from)).mockResolvedValue(finance(current, { balanceSen: 215_000 }));
    await planner.refresh();
    planner.requestEndWorkday();
    await planner.confirmEndWorkday();
    expect(planner.snapshot().endDay).toEqual({ phase: 'summary', result: committed });
  });
});

describe('WFH Daily Planner integration boundaries', () => {
  it('uses one TechOS planner app and one existing calendar mutation without adding a scheduler or reward engine', () => {
    const ui = readFileSync('src/ui/TechLifeUi.ts', 'utf8');
    const planner = readFileSync('src/wfh3d/Wfh3dDailyPlanner.ts', 'utf8');
    const runtime = readFileSync('src/wfh3d/WorkFromHome3DRuntime.ts', 'utf8');
    expect(ui).toContain("planner: { title: 'Daily Planner'");
    expect(ui).toContain("appId === 'planner'");
    expect(runtime).toContain('data-action="open-planner"');
    expect(runtime).toContain("this.workstation.activateLaptop('planner')");
    expect((planner.match(/\.advanceDay\(/g) ?? [])).toHaveLength(2);
    expect(planner).not.toMatch(/localStorage|careerXp\s*\+=|balanceSen\s*[+\-]=|salaryForWorkday/);
  });
});
