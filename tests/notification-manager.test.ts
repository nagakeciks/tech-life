import { describe, expect, it } from 'vitest';
import { createDemoNotifications } from '../src/gameplay/inbox/DemoNotifications';
import { NotificationManager } from '../src/gameplay/inbox/NotificationManager';
import { InMemoryNotificationRepository, type KeyValueStorage } from '../src/gameplay/repositories/DemoRepositories';
import type { InboxItem } from '../src/gameplay/inbox/InboxTypes';

function workAssignment(): InboxItem {
  return {
    id: 'assignment-test', kind: 'work_assignment', status: 'unread',
    subject: 'New Beginner Assignment', preview: 'Fix the profile save.', body: 'Investigate and resolve the issue.',
    sender: { id: 'manager', displayName: 'Engineering Manager' }, receivedAt: '2026-11-18T04:00:00Z',
    relatedContent: { type: 'work_assignment', id: 'NET-WORK-B-001', title: 'Profile Save Fails for an Optional Display Name', category: 'C# and .NET', difficulty: 'beginner' },
    actionType: 'accept_assignment', actionStatus: 'available',
    actions: [{ id: 'accept', label: 'Accept', route: { appId: 'tasks', assignmentId: 'NET-WORK-B-001' } }],
  };
}

class MemoryStorage implements KeyValueStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

describe('NotificationManager', () => {
  it('adds notifications once and maintains unread state', async () => {
    const manager = new NotificationManager(new InMemoryNotificationRepository());
    const assignment = workAssignment();
    const events: string[] = [];
    manager.subscribe((event) => events.push(event.type));
    await manager.initialize();

    expect((await manager.add(assignment)).added).toBe(true);
    expect((await manager.add(assignment)).added).toBe(false);
    expect(manager.list()).toHaveLength(1);
    expect(manager.countUnread()).toBe(1);

    await manager.markRead(assignment.id);
    expect(manager.countUnread()).toBe(0);
    await manager.markUnread(assignment.id);
    expect(manager.countUnread()).toBe(1);
    expect(events).toEqual(['initialized', 'received', 'updated', 'updated']);
  });

  it('accepts an assignment idempotently and persists it', async () => {
    const storage = new MemoryStorage();
    const assignment = workAssignment();
    const first = new NotificationManager(new InMemoryNotificationRepository([], storage));
    await first.initialize();
    await first.add(assignment);
    await first.acceptAssignment(assignment.id);
    await first.acceptAssignment(assignment.id);

    const reloaded = new NotificationManager(new InMemoryNotificationRepository([], storage));
    await reloaded.initialize();
    expect(reloaded.get(assignment.id)?.status).toBe('accepted');
    expect(reloaded.get(assignment.id)?.actionStatus).toBe('accepted');
    expect(reloaded.countUnread()).toBe(0);
  });

  it('accepts and completes an interview invitation idempotently', async () => {
    const invitation: InboxItem = {
      id: 'invitation-notification-test',
      kind: 'interview_invitation',
      status: 'unread',
      subject: 'Technical Interview',
      preview: 'Interview invitation',
      body: 'Meet the interviewer.',
      sender: { id: 'hr', displayName: 'HR Department' },
      receivedAt: '2026-11-18T04:00:00Z',
      relatedContent: { type: 'interview_invitation', id: 'invitation-1', title: '.NET Interview' },
      actionType: 'accept_interview',
      actionStatus: 'available',
      actions: [{ id: 'accept', label: 'Accept', route: { appId: 'interview', sessionId: 'invitation-1' } }],
    };
    const manager = new NotificationManager(new InMemoryNotificationRepository([invitation]));
    await manager.initialize();
    await manager.acceptInterview(invitation.id);
    await manager.acceptInterview(invitation.id);
    expect(manager.get(invitation.id)).toMatchObject({ status: 'accepted', actionStatus: 'accepted' });
    await manager.markCompleted(invitation.id);
    expect(manager.get(invitation.id)).toMatchObject({ status: 'completed', actionStatus: 'completed' });
  });
});

