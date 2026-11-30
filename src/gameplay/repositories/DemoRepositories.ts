import type {
  InboxItem,
  InboxItemStatus,
  NotificationActionStatus,
  NotificationRepository,
} from '../inbox/InboxTypes';
import type { PlayerCareerState } from '../state/PlayerCareerState';
import type {
  PlayerProgressRepository,
  UiPreferences,
  UiPreferencesRepository,
} from './RepositoryContracts';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function cloneItem(item: InboxItem): InboxItem {
  return {
    ...item,
    sender: { ...item.sender },
    relatedContent: item.relatedContent ? { ...item.relatedContent } : undefined,
    actions: item.actions.map((action) => ({
      ...action,
      route: { ...action.route },
      availableWhen: action.availableWhen ? {
        ...action.availableWhen,
        statuses: action.availableWhen.statuses ? [...action.availableWhen.statuses] : undefined,
      } : undefined,
    })),
  };
}

export class InMemoryNotificationRepository implements NotificationRepository {
  private readonly items = new Map<string, InboxItem>();

  constructor(
    seed: InboxItem[] = [],
    private readonly storage?: KeyValueStorage,
    private readonly storageKey = 'techlife.demo.notifications.v2',
  ) {
    const stored = this.readStored();
    for (const item of stored ?? seed) this.items.set(item.id, cloneItem(item));
  }

  async list(): Promise<InboxItem[]> {
    return [...this.items.values()].map(cloneItem);
  }

  async get(itemId: string): Promise<InboxItem | undefined> {
    const item = this.items.get(itemId);
    return item ? cloneItem(item) : undefined;
  }

  async add(item: InboxItem): Promise<InboxItem> {
    const existing = this.items.get(item.id);
    if (existing) return cloneItem(existing);
    this.items.set(item.id, cloneItem(item));
    this.persist();
    return cloneItem(item);
  }

  async updateStatus(itemId: string, status: InboxItemStatus, occurredAt: string): Promise<InboxItem> {
    const item = this.requireItem(itemId);
    item.status = status;
    if (status === 'read') item.readAt = occurredAt;
    if (status === 'unread') item.readAt = undefined;
    if (status === 'completed') item.completedAt = occurredAt;
    this.persist();
    return cloneItem(item);
  }

  async updateActionStatus(itemId: string, status: NotificationActionStatus): Promise<InboxItem> {
    const item = this.requireItem(itemId);
    item.actionStatus = status;
    this.persist();
    return cloneItem(item);
  }

  private requireItem(itemId: string): InboxItem {
    const item = this.items.get(itemId);
    if (!item) throw new Error(`Unknown notification ${itemId}.`);
    return item;
  }

  private readStored(): InboxItem[] | undefined {
    if (!this.storage) return undefined;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return undefined;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return undefined;

      // Phase 2 shipped a client-only interview placeholder. Retain every real
      // notification while removing that one obsolete seed during migration.
      return (parsed as InboxItem[]).filter((item) => item.id !== 'demo-interview-dotnet'
        && item.id !== 'assignment-net-work-b-001');
    } catch {
      return undefined;
    }
  }

  private persist(): void {
    this.storage?.setItem(this.storageKey, JSON.stringify([...this.items.values()]));
  }
}

export class DemoPlayerProgressRepository implements PlayerProgressRepository {
  constructor(
    private readonly storage?: KeyValueStorage,
    private readonly storageKey = 'techlife.demo.player-progress.v2',
  ) {}

  async load(playerId: string): Promise<PlayerCareerState | undefined> {
    if (!this.storage) return undefined;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return undefined;
      const state = JSON.parse(raw) as PlayerCareerState;
      return state.playerId === playerId ? structuredClone(state) : undefined;
    } catch {
      return undefined;
    }
  }

  async save(state: PlayerCareerState): Promise<void> {
    this.storage?.setItem(this.storageKey, JSON.stringify(state));
  }
}

export class DemoUiPreferencesRepository implements UiPreferencesRepository {
  private readonly defaults: UiPreferences = { inboxCategory: 'all', selectedTechOSApp: 'tasks' };

  constructor(
    private readonly storage?: KeyValueStorage,
    private readonly storageKey = 'techlife.demo.ui-preferences.v1',
  ) {}

  load(): UiPreferences {
    if (!this.storage) return { ...this.defaults };
    try {
      const raw = this.storage.getItem(this.storageKey);
      return raw ? { ...this.defaults, ...JSON.parse(raw) as Partial<UiPreferences> } : { ...this.defaults };
    } catch {
      return { ...this.defaults };
    }
  }

  save(preferences: UiPreferences): void {
    this.storage?.setItem(this.storageKey, JSON.stringify(preferences));
  }
}



