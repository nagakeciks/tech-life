import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/catalog';
import { InMemoryCareerStore } from '../src/careers/store';
import type { EmploymentRecord } from '../src/careers/types';
import { applyDecision, createSession } from '../src/engine';
import { InMemoryInterviewStore } from '../src/interviews/store';
import { handleRequest } from '../src/index';
import { calculateCareerReward, MAX_SKILL_LEVEL, skillProgress } from '../src/progression/policy';
import { CareerProgressionService } from '../src/progression/service';
import { InMemoryCareerRewardStore } from '../src/progression/store';
import { InMemoryScenarioSessionStore } from '../src/store';
import type { ScenarioDefinition, ScenarioSessionRecord } from '../src/types';
import { InMemoryCareerAssignmentStore } from '../src/assignments/store';

const OWNER = 'progression-owner-00000001';

function employment(id = 'employment-one', ownerSessionId = OWNER, trackId: 'dotnet-developer' | 'it-support' = 'dotnet-developer'): EmploymentRecord {
  return {
    id, ownerSessionId, applicationId: `application-${id}`, vacancyId: `vacancy-${id}`,
    companyId: 'nexa-technologies', positionTitle: trackId === 'dotnet-developer' ? 'Junior .NET Developer' : 'IT Support Technician',
    trackId, careerTrack: trackId === 'dotnet-developer' ? '.NET Developer' : 'IT Support',
    jobLevel: 'entry-level', status: 'active', startedAt: '2026-11-20T00:00:00.000Z',
  };
}

function findCompletion(scenario: ScenarioDefinition, tierId: string): ScenarioSessionRecord {
  const pending = [createSession(scenario, OWNER, `explore-${scenario.id}`, new Date('2026-11-20T00:00:00Z'))];
  let request = 0;
  while (pending.length) {
    const session = pending.pop()!;
    if (session.status === 'completed') {
      if (session.completion?.tierId === tierId) return session;
      continue;
    }
    const node = scenario.nodes.find((item) => item.id === session.currentNodeId)!;
    for (const choice of node.options ?? []) {
      if (Object.entries(choice.availableWhen ?? {}).every(([key, value]) => session.state[key] === value)) {
        pending.push(applyDecision(scenario, session, choice.id, `explore-${++request}`, new Date('2026-11-20T00:00:00Z')));
      }
    }
  }
  throw new Error(`No ${tierId} path found for ${scenario.id}`);
}

async function fixture(trackId: 'dotnet-developer' | 'it-support' = 'dotnet-developer') {
  const scenarios = new InMemoryScenarioSessionStore();
  const interviews = new InMemoryInterviewStore();
  const careers = new InMemoryCareerStore(interviews);
  const rewards = new InMemoryCareerRewardStore();
  const currentEmployment = employment(trackId === 'dotnet-developer' ? 'employment-one' : 'employment-support', OWNER, trackId);
  await careers.createEmployment(currentEmployment);
  let id = 0;
  const progression = new CareerProgressionService(rewards, scenarios, careers,
    () => new Date(`2026-11-20T00:00:${String(id).padStart(2, '0')}.000Z`), () => `reward-${++id}`);
  return { scenarios, careers, rewards, progression, currentEmployment };
}

async function addCompleted(
  context: Awaited<ReturnType<typeof fixture>>,
  scenarioId: string,
  tierId: string,
  employmentId = context.currentEmployment.id,
  source: 'career' | 'development' | 'legacy' = 'career',
) {
  const completed = findCompletion(getScenario(scenarioId)!, tierId);
  const session = {
    ...completed,
    id: `session-${scenarioId}-${tierId}-${employmentId}-${source}`,
    ownerSessionId: OWNER,
    source,
    employmentId,
  };
  await context.scenarios.create(session);
  return session;
}

describe('Phase 6.1 career reward policy', () => {
  it('keeps scenario score separate and applies centralized tier and difficulty rewards', () => {
    const scenario = getScenario('NET-WORK-B-001')!;
    const excellent = findCompletion(scenario, 'excellent');
    const failed = findCompletion(scenario, 'not_completed');
    expect(excellent.totalScore).not.toBe(100);
    expect(calculateCareerReward(scenario, excellent)).toMatchObject({ careerXp: 100, skillXp: 60, performanceRating: 100 });
    expect(calculateCareerReward(scenario, failed)).toMatchObject({ careerXp: 15, skillXp: 8, performanceRating: 25 });
    expect(calculateCareerReward({ ...scenario, difficulty: 'intermediate' }, excellent).careerXp).toBe(150);
    const intermediate = getScenario('NET-WORK-I-001')!;
    expect(calculateCareerReward(intermediate, findCompletion(intermediate, 'excellent'))).toMatchObject({
      careerXp: 150, skillXp: 90, performanceRating: 100,
    });
    const supportIntermediate = getScenario('IT-WORK-I-001')!;
    expect(calculateCareerReward(supportIntermediate, findCompletion(supportIntermediate, 'excellent'))).toMatchObject({
      careerXp: 150, skillId: 'hardware-endpoints', skillXp: 90, performanceRating: 100,
    });
    expect(calculateCareerReward({ ...scenario, difficulty: 'advanced' }, excellent).careerXp).toBe(200);
  });

  it('uses consistent skill thresholds and caps the configured maximum level', () => {
    expect(skillProgress('csharp-dotnet', 0)).toMatchObject({ level: 1, designation: 'Beginner', progressPercent: 0 });
    expect(skillProgress('csharp-dotnet', 400)).toMatchObject({ level: 5, designation: 'Developing' });
    expect(skillProgress('csharp-dotnet', 900)).toMatchObject({ level: 10, designation: 'Proficient' });
    expect(skillProgress('csharp-dotnet', 1400)).toMatchObject({ level: 15, designation: 'Advanced' });
    expect(skillProgress('csharp-dotnet', 99999)).toMatchObject({ level: MAX_SKILL_LEVEL, designation: 'Expert', nextLevelXp: null });
  });
});

describe('authoritative reward processing', () => {
  it('awards each actual scenario category only to its mapped technical skill', async () => {
    const context = await fixture();
    for (const scenarioId of ['NET-WORK-B-001', 'NET-WORK-B-003', 'NET-WORK-B-008', 'NET-WORK-B-005']) {
      const session = await addCompleted(context, scenarioId, 'excellent');
      expect(await context.progression.processCompletedSession(OWNER, session.id)).toBeDefined();
    }
    const dashboard = await context.progression.dashboard(OWNER);
    expect(dashboard.totalXp).toBe(400);
    expect(dashboard.careerRelevantSkillIds).toEqual(['csharp-dotnet', 'aspnet-core', 'database-ef-core', 'devops']);
    expect(dashboard.skills.filter((skill) => dashboard.careerRelevantSkillIds.includes(skill.id))
      .map((skill) => [skill.id, skill.xp])).toEqual([
      ['csharp-dotnet', 60], ['aspnet-core', 60], ['database-ef-core', 60], ['devops', 60],
    ]);
  });

  it('awards all IT Support categories to the seven support skills and keeps .NET skills intact', async () => {
    const context = await fixture('it-support');
    const supportScenarios = Array.from({ length: 10 }, (_, index) => `IT-WORK-B-${String(index + 1).padStart(3, '0')}`);
    for (const scenarioId of supportScenarios) {
      const session = await addCompleted(context, scenarioId, 'excellent');
      expect(await context.progression.processCompletedSession(OWNER, session.id)).toMatchObject({ careerXp: 100 });
    }
    const dashboard = await context.progression.dashboard(OWNER);
    expect(dashboard).toMatchObject({ totalXp: 1000, completedAssignments: 10 });
    expect(dashboard.careerRelevantSkillIds).toEqual([
      'hardware-endpoints', 'operating-systems-troubleshooting', 'networking', 'identity-access',
      'microsoft-365-collaboration', 'security-incident-response', 'it-operations-automation',
    ]);
    expect(Object.fromEntries(dashboard.skills.map((skill) => [skill.id, skill.xp]))).toMatchObject({
      'csharp-dotnet': 0,
      'hardware-endpoints': 120,
      'operating-systems-troubleshooting': 60,
      networking: 60,
      'identity-access': 60,
      'microsoft-365-collaboration': 60,
      'security-incident-response': 60,
      'it-operations-automation': 180,
    });
  });

  it('maps representative Phase 7.2 scenarios across all ten categories without creating new skills', async () => {
    const context = await fixture('it-support');
    const expansionByCategory = [
      'IT-WORK-B-011', 'IT-WORK-B-014', 'IT-WORK-B-017', 'IT-WORK-B-020', 'IT-WORK-B-023',
      'IT-WORK-B-026', 'IT-WORK-B-029', 'IT-WORK-B-032', 'IT-WORK-B-035', 'IT-WORK-B-038',
    ];
    for (const scenarioId of expansionByCategory) {
      const session = await addCompleted(context, scenarioId, 'excellent');
      expect(await context.progression.processCompletedSession(OWNER, session.id)).toMatchObject({ careerXp: 100, skillXp: 60 });
    }
    const dashboard = await context.progression.dashboard(OWNER);
    expect(dashboard).toMatchObject({ totalXp: 1000, completedAssignments: 10 });
    expect(Object.fromEntries(dashboard.skills.map((skill) => [skill.id, skill.xp]))).toMatchObject({
      'hardware-endpoints': 120,
      'operating-systems-troubleshooting': 60,
      networking: 60,
      'identity-access': 60,
      'microsoft-365-collaboration': 60,
      'security-incident-response': 60,
      'it-operations-automation': 180,
    });
  });

  it('awards the configured 1.5x multiplier and existing skills across all Intermediate IT Support categories', async () => {
    const context = await fixture('it-support');
    const intermediateByCategory = [
      'IT-WORK-I-001', 'IT-WORK-I-005', 'IT-WORK-I-009', 'IT-WORK-I-013', 'IT-WORK-I-017',
      'IT-WORK-I-021', 'IT-WORK-I-025', 'IT-WORK-I-029', 'IT-WORK-I-033', 'IT-WORK-I-037',
    ];
    for (const scenarioId of intermediateByCategory) {
      const session = await addCompleted(context, scenarioId, 'excellent');
      expect(await context.progression.processCompletedSession(OWNER, session.id)).toMatchObject({ careerXp: 150, skillXp: 90, performanceRating: 100 });
    }
    const dashboard = await context.progression.dashboard(OWNER);
    expect(dashboard).toMatchObject({ totalXp: 1500, completedAssignments: 10 });
    expect(Object.fromEntries(dashboard.skills.map((skill) => [skill.id, skill.xp]))).toMatchObject({
      'hardware-endpoints': 180,
      'operating-systems-troubleshooting': 90,
      networking: 90,
      'identity-access': 90,
      'microsoft-365-collaboration': 90,
      'security-incident-response': 90,
      'it-operations-automation': 270,
    });
  });

  it('applies one reward exactly once across duplicate, concurrent, reopen, and replay requests', async () => {
    const context = await fixture();
    const session = await addCompleted(context, 'NET-WORK-B-001', 'efficient');
    const [first, second] = await Promise.all([
      context.progression.processCompletedSession(OWNER, session.id),
      context.progression.processCompletedSession(OWNER, session.id),
    ]);
    expect(first?.id).toBe(second?.id);
    expect((await context.progression.enrich(OWNER, await import('../src/engine').then(({ toSafeView }) => toSafeView(getScenario(session.scenarioId)!, session)))).completion?.careerReward?.id).toBe(first?.id);
    const replay = await addCompleted(context, 'NET-WORK-B-001', 'excellent', context.currentEmployment.id, 'career');
    expect(await context.progression.processCompletedSession(OWNER, replay.id)).toBeUndefined();
    expect((await context.progression.dashboard(OWNER))).toMatchObject({ totalXp: 75, completedAssignments: 1 });
  });

  it('keeps IT Support rewards exactly-once and excludes Scenario Lab sessions', async () => {
    const context = await fixture('it-support');
    const session = await addCompleted(context, 'IT-WORK-B-001', 'excellent');
    const [first, second] = await Promise.all([
      context.progression.processCompletedSession(OWNER, session.id),
      context.progression.processCompletedSession(OWNER, session.id),
    ]);
    expect(first).toMatchObject({ skillId: 'hardware-endpoints', careerXp: 100, skillXp: 60, performanceRating: 100 });
    expect(second?.id).toBe(first?.id);
    const replay = await addCompleted(context, 'IT-WORK-B-001', 'not_completed');
    expect(await context.progression.processCompletedSession(OWNER, replay.id)).toBeUndefined();
    const lab = await addCompleted(context, 'IT-WORK-B-002', 'excellent', context.currentEmployment.id, 'development');
    expect(await context.progression.processCompletedSession(OWNER, lab.id)).toBeUndefined();
    expect(await context.rewards.list(OWNER)).toHaveLength(1);
  });

  it('keeps a Phase 7.2 completion exactly-once across concurrent processing and reopen', async () => {
    const context = await fixture('it-support');
    const session = await addCompleted(context, 'IT-WORK-B-040', 'excellent');
    const [first, second] = await Promise.all([
      context.progression.processCompletedSession(OWNER, session.id),
      context.progression.processCompletedSession(OWNER, session.id),
    ]);
    expect(first).toMatchObject({ skillId: 'it-operations-automation', careerXp: 100, skillXp: 60 });
    expect(second?.id).toBe(first?.id);
    const reopened = await context.progression.enrich(OWNER, await import('../src/engine')
      .then(({ toSafeView }) => toSafeView(getScenario(session.scenarioId)!, session)));
    expect(reopened.completion?.careerReward?.id).toBe(first?.id);
    expect(await context.rewards.list(OWNER)).toHaveLength(1);
  });

  it('excludes Scenario Lab, legacy, unemployed, wrong-track, and cross-owner sessions', async () => {
    const context = await fixture();
    const lab = await addCompleted(context, 'NET-WORK-B-003', 'excellent', context.currentEmployment.id, 'development');
    const legacy = await addCompleted(context, 'NET-WORK-B-005', 'excellent', context.currentEmployment.id, 'legacy');
    const missingEmployment = await addCompleted(context, 'NET-WORK-B-008', 'excellent', 'missing-employment');
    const support = employment('support-employment', OWNER, 'it-support');
    await context.careers.updateEmployment({ ...context.currentEmployment, status: 'ended', endedAt: '2026-11-20T00:01:00Z' });
    await context.careers.createEmployment(support);
    const wrongTrack = await addCompleted(context, 'NET-WORK-B-006', 'excellent', support.id);
    for (const session of [lab, legacy, missingEmployment, wrongTrack]) {
      expect(await context.progression.processCompletedSession(OWNER, session.id)).toBeUndefined();
      expect(await context.progression.processCompletedSession('other-owner-00000000001', session.id)).toBeUndefined();
    }
    expect((await context.progression.dashboard(OWNER)).totalXp).toBe(0);
  });

  it('derives recent and lifetime performance separately from XP and preserves employer contexts', async () => {
    const context = await fixture();
    const excellent = await addCompleted(context, 'NET-WORK-B-001', 'excellent');
    const failed = await addCompleted(context, 'NET-WORK-B-003', 'not_completed');
    await context.progression.processCompletedSession(OWNER, excellent.id);
    await context.progression.processCompletedSession(OWNER, failed.id);
    const secondEmployment = employment('employment-two');
    await context.careers.updateEmployment({ ...context.currentEmployment, status: 'ended', endedAt: '2026-11-20T01:00:00Z' });
    await context.careers.createEmployment(secondEmployment);
    const completed = await addCompleted(context, 'NET-WORK-B-005', 'completed', secondEmployment.id);
    await context.progression.processCompletedSession(OWNER, completed.id);
    const dashboard = await context.progression.dashboard(OWNER);
    expect(dashboard.totalXp).toBe(165);
    expect(dashboard.lifetimePerformance).toMatchObject({ completedAssignments: 3, successfulAssignments: 2, failedAssignments: 1 });
    expect(dashboard.employmentPerformance).toHaveLength(2);
    expect(dashboard.currentEmploymentPerformance).toMatchObject({ employmentId: secondEmployment.id, overallRating: 70 });
    expect(dashboard.skills.find((skill) => skill.id === 'devops')?.xp).toBe(30);
  });
});

describe('Phase 6.1 HTTP integration', () => {
  it('returns the Worker-calculated reward on completion and preserves one ledger row on reopen', async () => {
    const scenarios = new InMemoryScenarioSessionStore();
    const interviews = new InMemoryInterviewStore();
    const careers = new InMemoryCareerStore(interviews);
    const rewards = new InMemoryCareerRewardStore();
    const assignments = new InMemoryCareerAssignmentStore();
    await careers.createEmployment(employment());
    await assignments.create({
      id: 'assignment-http-reward', ownerSessionId: OWNER, employmentId: 'employment-one', companyId: 'nexa-technologies',
      scenarioId: 'NET-WORK-B-001', difficulty: 'beginner', category: 'C# and .NET', status: 'offered', sequence: 0,
      offeredAt: '2026-11-20T00:00:00.000Z', updatedAt: '2026-11-20T00:00:00.000Z',
    });
    const cookie = `techlife_dev_session=${OWNER}`;
    const call = (path: string, method = 'GET', data?: unknown) => handleRequest(new Request(`http://local.test${path}`, {
      method,
      headers: { Cookie: cookie, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: data === undefined ? undefined : JSON.stringify(data),
    }), scenarios, { enforceEmployment: true }, interviews, careers, rewards, assignments);
    await call('/api/career-assignments/assignment-http-reward/accept', 'POST', {});
    let response = await call('/api/scenario-sessions', 'POST', { scenarioId: 'NET-WORK-B-001' });
    let view = (await response.json() as any).data;
    for (const [index, actionId] of ['B', 'A', 'B', 'A'].entries()) {
      response = await call(`/api/scenario-sessions/${view.session.id}/decisions`, 'POST', {
        actionId, expectedVersion: view.session.version, requestId: `http-reward-${index}`,
      });
      view = (await response.json() as any).data;
    }
    expect(view.completion.careerReward).toMatchObject({ careerXp: 75, skillId: 'csharp-dotnet', skillXp: 45, performanceRating: 85 });
    const reopened = (await (await call(`/api/scenario-sessions/${view.session.id}`)).json() as any).data;
    expect(reopened.completion.careerReward.id).toBe(view.completion.careerReward.id);
    const dashboard = (await (await call('/api/career-progress')).json() as any).data;
    const history = (await (await call('/api/career-rewards')).json() as any).data;
    expect(dashboard).toMatchObject({ totalXp: 75, completedAssignments: 1, overallLevel: 1 });
    expect(history).toHaveLength(1);
    expect(JSON.stringify(dashboard)).not.toContain(OWNER);
  });
});
