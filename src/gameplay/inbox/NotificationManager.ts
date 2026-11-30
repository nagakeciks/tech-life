import type {
  InboxItem,
  InboxItemStatus,
  NotificationActionStatus,
  NotificationRepository,
} from './InboxTypes';

export type NotificationManagerEvent =
  | { type: 'initialized'; items: readonly InboxItem[] }
  | { type: 'received'; item: InboxItem; items: readonly InboxItem[] }
  | { type: 'updated'; item: InboxItem; items: readonly InboxItem[] };

export class NotificationManager {
  private items: InboxItem[] = [];
  private initialized = false;
  private readonly listeners = new Set<(event: NotificationManagerEvent) => void>();

  constructor(private readonly repository: NotificationRepository) {}

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.items = this.sort(await this.repository.list());
    this.initialized = true;
    this.emit({ type: 'initialized', items: this.list() });
  }

  list(): readonly InboxItem[] {
    return this.items.map((item) => ({ ...item, sender: { ...item.sender }, actions: [...item.actions] }));
  }

  get(itemId: string): InboxItem | undefined {
    return this.list().find((item) => item.id === itemId);
  }

  countUnread(): number {
    return this.items.filter((item) => item.status === 'unread').length;
  }

  async add(item: InboxItem): Promise<{ item: InboxItem; added: boolean }> {
    const existing = this.items.find((candidate) => candidate.id === item.id);
    if (existing) return { item: { ...existing }, added: false };
    const stored = await this.repository.add(item);
    this.items = this.sort([...this.items, stored]);
    this.emit({ type: 'received', item: stored, items: this.list() });
    return { item: stored, added: true };
  }

  async markRead(itemId: string): Promise<InboxItem> {
    const current = this.requireItem(itemId);
    if (current.status !== 'unread') return current;
    return this.updateStatus(itemId, 'read');
  }

  async markUnread(itemId: string): Promise<InboxItem> {
    const current = this.requireItem(itemId);
    if (current.status === 'accepted' || current.status === 'completed' || current.status === 'archived') return current;
    return this.updateStatus(itemId, 'unread');
  }

  async acceptAssignment(itemId: string): Promise<InboxItem> {
    const current = this.requireItem(itemId);
    if (current.kind !== 'work_assignment' || current.actionType !== 'accept_assignment') {
      throw new Error(`Notification ${itemId} is not an assignable work item.`);
    }
    if (current.actionStatus === 'accepted') return current;
    await this.repository.updateActionStatus(itemId, 'accepted');
    const updated = await this.repository.updateStatus(itemId, 'accepted', new Date().toISOString());
    updated.actionStatus = 'accepted';
    this.replace(updated);
    return updated;
  }

  async acceptInterview(itemId: string): Promise<InboxItem> {
    const current = this.requireItem(itemId);
    if (current.kind !== 'interview_invitation' || current.actionType !== 'accept_interview') {
      throw new Error(`Notification ${itemId} is not an interview invitation.`);
    }
    if (current.actionStatus === 'accepted') return current;
    await this.repository.updateActionStatus(itemId, 'accepted');
    const updated = await this.repository.updateStatus(itemId, 'accepted', new Date().toISOString());
    updated.actionStatus = 'accepted';
    this.replace(updated);
    return updated;
  }

  async setActionStatus(itemId: string, status: NotificationActionStatus): Promise<InboxItem> {
    const updated = await this.repository.updateActionStatus(itemId, status);
    this.replace(updated);
    return updated;
  }

  async markCompleted(itemId: string): Promise<InboxItem> {
    await this.repository.updateActionStatus(itemId, 'completed');
    const updated = await this.repository.updateStatus(itemId, 'completed', new Date().toISOString());
    updated.actionStatus = 'completed';
    this.replace(updated);
    return updated;
  }

  subscribe(listener: (event: NotificationManagerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async updateStatus(itemId: string, status: InboxItemStatus): Promise<InboxItem> {
    const updated = await this.repository.updateStatus(itemId, status, new Date().toISOString());
    this.replace(updated);
    return updated;
  }

  private replace(updated: InboxItem): void {
    this.items = this.sort(this.items.map((item) => item.id === updated.id ? updated : item));
    this.emit({ type: 'updated', item: updated, items: this.list() });
  }

  private requireItem(itemId: string): InboxItem {
    const item = this.items.find((candidate) => candidate.id === itemId);
    if (!item) throw new Error(`Unknown notification ${itemId}.`);
    return { ...item };
  }

  private sort(items: InboxItem[]): InboxItem[] {
    return [...items].sort((left, right) => right.receivedAt.localeCompare(left.receivedAt));
  }

  private emit(event: NotificationManagerEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}

