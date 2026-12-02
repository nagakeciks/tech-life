import { describe, expect, it, vi } from 'vitest';
import { TechLifeUiCoordinator } from '../src/gameplay/coordinator/TechLifeUiCoordinator';
import {
  DemoPlayerProgressRepository,
  DemoUiPreferencesRepository,
  type KeyValueStorage,
} from '../src/gameplay/repositories/DemoRepositories';
import type { InboxItem } from '../src/gameplay/inbox/InboxTypes';
import { OFFICE_NPC_ROSTER } from '../src/gameplay/dialogue/OfficeNpcRoster';
import type { DialogueContextSource } from '../src/gameplay/dialogue/DialogueTypes';

class MemoryStorage implements KeyValueStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

function interviewInvitation(): InboxItem {
  return {
    id: 'interview-invitation-test',
    kind: 'interview_invitation',
    status: 'accepted',
    subject: 'Technical Interview — Junior .NET Developer',
    preview: 'Interview invitation',
    body: 'Attend an external interview at Nexa Technologies.',
    sender: { id: 'hr', displayName: 'HR Department — Nexa Technologies' },
    receivedAt: '2026-11-18T04:00:00Z',
    relatedContent: {
      type: 'interview_invitation',
      id: 'invitation-test',
      title: '.NET Developer Technical Interview',
      category: 'Junior .NET Developer',
      difficulty: 'beginner',
      interviewTrackId: 'dotnet-developer',
      configurationId: 'entry-level',
      companyId: 'nexa-technologies',
      companyName: 'Nexa Technologies',
      companyIndustry: 'Enterprise software',
      companyTheme: 'corporate',
      interviewMode: 'onsite',
      interviewerName: 'Maya Chen',
      location: 'Nexa Technologies — Interview Room',
      interviewerCharacterId: 'female_05',
    },
    actionType: 'accept_interview',
    actionStatus: 'accepted',
    actions: [{ id: 'accept', label: 'Accept Interview', route: { appId: 'interview', sessionId: 'invitation-test' } }],
  };
}

function workAssignment(): InboxItem {
  return {
    id: 'assignment-test', kind: 'work_assignment', status: 'accepted',
    subject: 'New Beginner Assignment', preview: 'Fix the profile save.', body: 'Investigate and resolve the issue.',
    sender: { id: 'manager', displayName: 'Engineering Manager' }, receivedAt: '2026-11-18T04:00:00Z',
    relatedContent: { type: 'work_assignment', id: 'NET-WORK-B-001', title: 'Profile Save Fails for an Optional Display Name', category: 'C# and .NET', difficulty: 'beginner', companyName: 'Nexa Technologies' },
    actionType: 'accept_assignment', actionStatus: 'accepted',
    actions: [{ id: 'accept', label: 'Accept', route: { appId: 'tasks', assignmentId: 'NET-WORK-B-001' } }],
  };
}

describe('TechLifeUiCoordinator', () => {
  it('locks office input for Inbox and TechOS without losing workstation state', async () => {
    const storage = new MemoryStorage();
    const coordinator = new TechLifeUiCoordinator(
      new DemoPlayerProgressRepository(storage),
      new DemoUiPreferencesRepository(storage),
    );
    await coordinator.initialize([]);
    const inputStates: boolean[] = [];
    let focusCount = 0;
    coordinator.registerOfficeBridge({
      setInputEnabled: (enabled) => inputStates.push(enabled),
      focusGame: () => { focusCount += 1; },
      cancelConversation: () => undefined,
      enterExternalInterview: () => undefined,
      leaveExternalInterview: () => undefined,
      setExternalInterviewPhase: () => undefined,
    });

    await coordinator.dispatch({ type: 'OPEN_INBOX' });
    expect(coordinator.state().mode).toBe('INBOX');
    await coordinator.dispatch({ type: 'CLOSE_INBOX' });
    await Promise.resolve();
    expect(coordinator.state().mode).toBe('OFFICE');
    expect(focusCount).toBe(1);

    await coordinator.dispatch({ type: 'WORKSTATION_READY', workstationId: 'dev_ws_3' });
    expect(await coordinator.dispatch({ type: 'OPEN_TECHOS' })).toBe(true);
    expect(coordinator.state()).toMatchObject({ mode: 'TECHOS', workstationId: 'dev_ws_3' });
    await coordinator.dispatch({ type: 'CLOSE_TECHOS' });
    expect(coordinator.state()).toMatchObject({ mode: 'OFFICE', workstationId: 'dev_ws_3' });
    expect(inputStates).toEqual([true, false, true, false, true]);
  });

  it('persists an accepted assignment and restores it on reload', async () => {
    const storage = new MemoryStorage();
    const progress = new DemoPlayerProgressRepository(storage);
    const preferences = new DemoUiPreferencesRepository(storage);
    const assignment = workAssignment();
    const first = new TechLifeUiCoordinator(progress, preferences);
    await first.initialize([]);
    await first.dispatch({ type: 'ASSIGNMENT_ACCEPTED', item: assignment });
    expect(first.state().activeAssignment?.title).toBe('Profile Save Fails for an Optional Display Name');

    const reloaded = new TechLifeUiCoordinator(progress, preferences);
    await reloaded.initialize([assignment]);
    expect(reloaded.state().activeAssignment).toMatchObject({ id: 'NET-WORK-B-001', status: 'accepted' });
  });

  it('rejects opening TechOS until a workstation reports ready', async () => {
    const coordinator = new TechLifeUiCoordinator(
      new DemoPlayerProgressRepository(),
      new DemoUiPreferencesRepository(),
    );
    await coordinator.initialize([]);
    expect(await coordinator.dispatch({ type: 'OPEN_TECHOS' })).toBe(false);
    expect(coordinator.state().mode).toBe('OFFICE');
  });

  it('prevents replacing an unfinished assignment but permits a new one after completion', async () => {
    const coordinator = new TechLifeUiCoordinator(
      new DemoPlayerProgressRepository(),
      new DemoUiPreferencesRepository(),
    );
    await coordinator.initialize([]);
    const first = workAssignment();
    const second = {
      ...first,
      id: 'assignment-net-work-b-002',
      relatedContent: {
        type: 'work_assignment' as const,
        id: 'NET-WORK-B-002',
        title: 'Invoice Build Breaks After a Variable Rename',
        category: 'C# and .NET',
        difficulty: 'beginner' as const,
      },
    };

    expect(await coordinator.dispatch({ type: 'ASSIGNMENT_ACCEPTED', item: first })).toBe(true);
    expect(await coordinator.dispatch({ type: 'ASSIGNMENT_ACCEPTED', item: second })).toBe(false);
    expect(coordinator.state().activeAssignment?.id).toBe('NET-WORK-B-001');
    await coordinator.dispatch({ type: 'SCENARIO_SESSION_STARTED', sessionId: 'session-001' });
    await coordinator.dispatch({
      type: 'SCENARIO_COMPLETED',
      sessionId: 'session-001',
      outcomeId: 'success',
      tierId: 'completed',
      totalScore: 30,
      totalTimeMinutes: 20,
    });
    expect(await coordinator.dispatch({ type: 'ASSIGNMENT_ACCEPTED', item: second })).toBe(true);
    expect(coordinator.state().activeAssignment?.id).toBe('NET-WORK-B-002');
  });

  it('persists interview state and locks office input only while the interview overlay is open', async () => {
    const storage = new MemoryStorage();
    const progress = new DemoPlayerProgressRepository(storage);
    const preferences = new DemoUiPreferencesRepository(storage);
    const first = new TechLifeUiCoordinator(progress, preferences);
    await first.initialize([]);
    const invitation = interviewInvitation();
    expect(await first.dispatch({ type: 'INTERVIEW_ACCEPTED', item: invitation })).toBe(true);
    expect(first.state().activeInterview).toMatchObject({ id: 'invitation-test', status: 'accepted', companyName: 'Nexa Technologies' });

    const input: boolean[] = [];
    let entered = 0;
    let left = 0;
    first.registerOfficeBridge({
      setInputEnabled: (enabled) => input.push(enabled),
      focusGame: () => undefined,
      cancelConversation: () => undefined,
      enterExternalInterview: () => { entered += 1; },
      leaveExternalInterview: () => { left += 1; },
      setExternalInterviewPhase: () => undefined,
    });
    expect(await first.dispatch({ type: 'ATTEND_INTERVIEW' })).toBe(true);
    expect(first.state().mode).toBe('INTERVIEW_TRANSITION');
    expect(await first.dispatch({ type: 'INTERVIEW_ARRIVED' })).toBe(true);
    expect(first.state().mode).toBe('INTERVIEW');
    await first.dispatch({ type: 'INTERVIEW_STARTED', attemptId: 'attempt-interview-test' });
    await first.dispatch({ type: 'CLOSE_INTERVIEW' });
    expect(first.state()).toMatchObject({ mode: 'OFFICE', activeInterview: { attemptId: 'attempt-interview-test', status: 'in_progress' } });
    expect(input).toEqual([true, false, true]);
    expect({ entered, left }).toEqual({ entered: 1, left: 1 });

    const reloaded = new TechLifeUiCoordinator(progress, preferences);
    await reloaded.initialize([invitation]);
    expect(reloaded.state().activeInterview).toMatchObject({ attemptId: 'attempt-interview-test', status: 'in_progress' });
  });

  it('owns a cancellable dialogue session without persisting rewards or career state', async () => {
    const storage = new MemoryStorage();
    const contextSource: DialogueContextSource = {
      resolve: async () => ({
        employmentStatus: 'employed', careerTrack: 'dotnet-developer', positionTitle: 'Junior .NET Developer',
        companyName: 'Nexa Technologies', newlyEmployed: false, assignmentStatus: 'in_progress',
        assignmentTitle: 'Safe API investigation', completedAssignments: 3, promotionStatus: 'not_eligible',
        currentDayLabel: 'Monday, Year 1 Month 1 Day 1', dayIndex: 1, source: 'authoritative',
      }),
    };
    const coordinator = new TechLifeUiCoordinator(
      new DemoPlayerProgressRepository(storage), new DemoUiPreferencesRepository(storage), contextSource,
    );
    await coordinator.initialize([]);
    const input: boolean[] = [];
    const cancelMovement = vi.fn();
    coordinator.registerOfficeBridge({
      setInputEnabled: (enabled) => input.push(enabled), focusGame: () => undefined,
      cancelConversation: cancelMovement, enterExternalInterview: () => undefined,
      leaveExternalInterview: () => undefined, setExternalInterviewPhase: () => undefined,
    });
    const manager = OFFICE_NPC_ROSTER.find((npc) => npc.role === 'manager')!;
    const completion = coordinator.beginNpcDialogue(manager);
    expect(await coordinator.beginNpcDialogue(manager)).toBe('unavailable');
    await vi.waitFor(() => expect(coordinator.state().dialogue?.status).toBe('active'));
    expect(coordinator.state()).toMatchObject({ mode: 'DIALOGUE', dialogue: { status: 'active' } });
    expect(cancelMovement).not.toHaveBeenCalled();
    expect(await coordinator.dispatch({ type: 'DIALOGUE_CHOICE', choiceId: 'started' })).toBe(true);
    expect(await coordinator.dispatch({ type: 'CLOSE_DIALOGUE' })).toBe(true);
    await expect(completion).resolves.toBe('cancelled');
    expect(coordinator.state().mode).toBe('OFFICE');
    expect(input).toEqual([true, false, true]);
    expect(storage.getItem('techlife.demo.player-progress.v2')).toBeNull();
  });

  it('asks the office bridge to cancel conversation movement before another UI opens', async () => {
    const coordinator = new TechLifeUiCoordinator(new DemoPlayerProgressRepository(), new DemoUiPreferencesRepository());
    await coordinator.initialize([]);
    const cancelMovement = vi.fn();
    coordinator.registerOfficeBridge({
      setInputEnabled: () => undefined, focusGame: () => undefined, cancelConversation: cancelMovement,
      enterExternalInterview: () => undefined, leaveExternalInterview: () => undefined,
      setExternalInterviewPhase: () => undefined,
    });
    await coordinator.dispatch({ type: 'OPEN_INBOX' });
    expect(cancelMovement).toHaveBeenCalledOnce();
  });
});

