import type { TechLifeUiCommand } from '../gameplay/coordinator/TechLifeUiCoordinator';
import type { TechOSAppId } from '../gameplay/techos/TechOSContract';

export type Wfh3dCharacterAnimation = 'seated-idle' | 'typing';
export type Wfh3dWorkstationStatus = 'ready' | 'opening' | 'active' | 'destroyed';

export interface Wfh3dWorkstationSnapshot {
  inputEnabled: boolean;
  animation: Wfh3dCharacterAnimation;
  status: Wfh3dWorkstationStatus;
}

type Dispatch = (command: TechLifeUiCommand) => Promise<boolean>;
type Listener = (snapshot: Readonly<Wfh3dWorkstationSnapshot>) => void;

export class Wfh3dWorkstationController {
  private snapshotValue: Wfh3dWorkstationSnapshot = {
    inputEnabled: true,
    animation: 'seated-idle',
    status: 'ready',
  };
  private activation?: Promise<boolean>;
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly dispatch: Dispatch,
    readonly workstationId = 'wfh3d_laptop',
  ) {}

  snapshot(): Readonly<Wfh3dWorkstationSnapshot> { return { ...this.snapshotValue }; }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  activateLaptop(appId?: TechOSAppId): Promise<boolean> {
    if (this.snapshotValue.status === 'destroyed' || !this.snapshotValue.inputEnabled) return Promise.resolve(false);
    if (this.activation) return this.activation;
    this.set({ animation: 'typing', status: 'opening' });
    const activation = (async () => {
      const ready = await this.dispatch({ type: 'WORKSTATION_READY', workstationId: this.workstationId });
      if (!ready) { this.set({ status: 'ready', animation: 'seated-idle' }); return false; }
      if (appId) await this.dispatch({ type: 'SELECT_TECHOS_APP', appId });
      const opened = await this.dispatch({ type: 'OPEN_TECHOS' });
      this.set({ status: opened ? 'active' : 'ready', animation: opened ? 'typing' : 'seated-idle' });
      return opened;
    })().finally(() => { this.activation = undefined; });
    this.activation = activation;
    return activation;
  }

  setInputEnabled(enabled: boolean): void {
    if (this.snapshotValue.status === 'destroyed') return;
    this.set({
      inputEnabled: enabled,
      status: enabled ? 'ready' : 'active',
      animation: enabled ? 'seated-idle' : 'typing',
    });
  }

  async destroy(): Promise<void> {
    if (this.snapshotValue.status === 'destroyed') return;
    this.set({ inputEnabled: false, animation: 'seated-idle', status: 'destroyed' });
    await this.dispatch({ type: 'WORKSTATION_LEFT', workstationId: this.workstationId });
    this.listeners.clear();
  }

  private set(update: Partial<Wfh3dWorkstationSnapshot>): void {
    this.snapshotValue = { ...this.snapshotValue, ...update };
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}
