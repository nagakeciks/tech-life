import type { TechLifeUiMode } from '../gameplay/techos/TechOSContract';

export type Wfh3dActivityState = 'seated_idle' | 'typing' | 'coffee_break' | 'customizing' | 'disposed';
export type Wfh3dWorldInteraction = 'laptop' | 'phone' | 'coffee' | 'customize' | 'lighting';

export interface Wfh3dActivitySnapshot {
  activity: Wfh3dActivityState;
  uiMode: TechLifeUiMode;
  worldInputEnabled: boolean;
}

type Listener = (snapshot: Readonly<Wfh3dActivitySnapshot>) => void;

/** Owns all mutually-exclusive activity and world-input state for the 3D WFH room. */
export class Wfh3dActivityController {
  private activityValue: Wfh3dActivityState = 'seated_idle';
  private uiModeValue: TechLifeUiMode = 'OFFICE';
  private inputEnabledValue = true;
  private coffeeElapsedSeconds = 0;
  private coffeeDurationSeconds = 3.2;
  private readonly listeners = new Set<Listener>();

  snapshot(): Readonly<Wfh3dActivitySnapshot> {
    return {
      activity: this.activityValue,
      uiMode: this.uiModeValue,
      worldInputEnabled: this.canUseWorld() && this.activityValue === 'seated_idle',
    };
  }

  state(): Wfh3dActivityState { return this.activityValue; }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  syncUi(mode: TechLifeUiMode, inputEnabled: boolean): void {
    if (this.activityValue === 'disposed') return;
    const previousMode = this.uiModeValue;
    const changed = this.uiModeValue !== mode || this.inputEnabledValue !== inputEnabled;
    this.uiModeValue = mode;
    this.inputEnabledValue = inputEnabled;
    if (mode === 'TECHOS') {
      if (this.activityValue === 'typing') {
        if (changed) this.emit();
      } else this.transition('typing');
    }
    else if (mode !== 'OFFICE' || !inputEnabled) {
      if (this.activityValue === 'coffee_break' || this.activityValue === 'customizing' || this.activityValue === 'typing') {
        this.resetCoffee();
        this.transition('seated_idle');
      } else if (changed) this.emit();
    } else if (previousMode === 'TECHOS' && this.activityValue === 'typing') this.transition('seated_idle');
    else if (changed) this.emit();
  }

  beginTyping(): boolean {
    if (!this.canInteract('laptop')) return false;
    this.transition('typing');
    return true;
  }

  finishTyping(): void {
    if (this.activityValue === 'typing' && this.uiModeValue === 'OFFICE') this.transition('seated_idle');
  }

  canInteract(target: Wfh3dWorldInteraction): boolean {
    if (!this.canUseWorld()) return false;
    if (target === 'lighting') return this.activityValue === 'seated_idle';
    return this.activityValue === 'seated_idle';
  }

  beginCoffee(reducedMotion = false): boolean {
    if (!this.canInteract('coffee')) return false;
    this.coffeeElapsedSeconds = 0;
    this.coffeeDurationSeconds = reducedMotion ? .8 : 3.2;
    this.transition('coffee_break');
    return true;
  }

  beginCustomization(): boolean {
    if (!this.canInteract('customize')) return false;
    this.transition('customizing');
    return true;
  }

  finishCustomization(): void {
    if (this.activityValue === 'customizing') this.transition('seated_idle');
  }

  update(deltaSeconds: number): void {
    if (this.activityValue !== 'coffee_break') return;
    this.coffeeElapsedSeconds += Math.max(0, deltaSeconds);
    if (this.coffeeElapsedSeconds >= this.coffeeDurationSeconds) {
      this.resetCoffee();
      this.transition('seated_idle');
    }
  }

  coffeeProgress(): number {
    if (this.activityValue !== 'coffee_break') return 0;
    return Math.min(1, this.coffeeElapsedSeconds / this.coffeeDurationSeconds);
  }

  cancel(): void {
    if (this.activityValue === 'disposed') return;
    this.resetCoffee();
    this.transition(this.uiModeValue === 'TECHOS' ? 'typing' : 'seated_idle');
  }

  dispose(): void {
    if (this.activityValue === 'disposed') return;
    this.resetCoffee();
    this.activityValue = 'disposed';
    this.inputEnabledValue = false;
    this.emit();
    this.listeners.clear();
  }

  private canUseWorld(): boolean {
    return this.activityValue !== 'disposed' && this.uiModeValue === 'OFFICE' && this.inputEnabledValue;
  }

  private resetCoffee(): void {
    this.coffeeElapsedSeconds = 0;
  }

  private transition(activity: Wfh3dActivityState): void {
    if (this.activityValue === activity) return;
    this.activityValue = activity;
    this.emit();
  }

  private emit(): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}
