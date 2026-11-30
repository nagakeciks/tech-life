import type { InboxItem } from './InboxTypes';

export function createDemoNotifications(now = new Date()): InboxItem[] {
  const timestamp = (minutesAgo: number): string => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  return [
    {
      id: 'demo-manager-welcome',
      kind: 'manager_message',
      status: 'unread',
      subject: 'Welcome to the engineering floor',
      preview: 'Check your Inbox and use an available workstation for assigned tasks.',
      body: 'Welcome to the team. Check your Inbox for new work and use any compatible office workstation when you are ready to begin.',
      sender: { id: 'engineering-manager', displayName: 'Engineering Manager', role: 'Team Lead' },
      receivedAt: timestamp(20),
      actionType: 'open_details',
      actionStatus: 'available',
      actions: [],
    },
    {
      id: 'demo-system-ready',
      kind: 'system_message',
      status: 'read',
      subject: 'TechOS account ready',
      preview: 'Your workstation profile is available on supported computers.',
      body: 'Your local TechOS demonstration profile is ready. This browser stores UI preferences only; task scoring and hidden content are not stored here.',
      sender: { id: 'techos', displayName: 'TechOS', role: 'System' },
      receivedAt: timestamp(35),
      actionType: 'none',
      actionStatus: 'available',
      actions: [],
      readAt: timestamp(30),
    },
  ];
}

