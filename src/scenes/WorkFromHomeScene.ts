import Phaser from 'phaser';
import { createCharacter, getCharacterController, type CharacterSprite } from '../characters/CharacterFactory';
import { loadAllCharacters } from '../characters/CharacterRegistry';
import { CHARACTER_IDS, type CharacterId } from '../characters/CharacterTypes';
import type { TechLifeUiCoordinator } from '../gameplay/coordinator/TechLifeUiCoordinator';
import type { InterviewSummary } from '../gameplay/repositories/RepositoryContracts';
import type { InterviewPresentationPhase, OfficeUiBridge } from '../gameplay/techos/TechOSContract';
import { getOfficeManifest, loadOfficeAssets } from '../office/OfficeAssetRegistry';
import { OfficeCollisionManager } from '../office/OfficeCollisionManager';
import { worldToGrid } from '../office/OfficeCoordinates';
import { createOfficeObjects } from '../office/OfficeFurnitureFactory';
import { OfficeInteractionManager } from '../office/OfficeInteractionManager';
import { createOfficeFloor } from '../office/OfficeMapLoader';
import type { OfficeMapData, OfficeObjectSprite } from '../office/OfficeTypes';
import { ExternalInterviewScene } from './ExternalInterviewScene';
import { getWorkFromHomeMap } from './WorkFromHomeMap';
import { canApplyWfhKeyboardMovement, initialWfhTransientState, wfhHudTop, wfhQaEnabled } from './WfhGameplayPolicy';

export class WorkFromHomeScene extends Phaser.Scene {
  private map!: OfficeMapData;
  private objects: OfficeObjectSprite[] = [];
  private player!: CharacterSprite;
  private collisions!: OfficeCollisionManager;
  private interactions!: OfficeInteractionManager;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private moving = false;
  private worldInputEnabled = true;
  private controls?: HTMLDivElement;
  private status?: HTMLElement;
  private deskPrompt?: Phaser.GameObjects.Text;
  private coffeePrompt?: Phaser.GameObjects.Text;
  private unregisterUiBridge?: () => void;
  private readonly qaEnabled: boolean;
  private readonly syncHudOffset = (): void => {
    if (!this.controls?.isConnected) return;
    document.documentElement.style.setProperty('--tl-hud-top', `${wfhHudTop(this.controls.getBoundingClientRect().bottom)}px`);
  };

  constructor(private readonly uiCoordinator?: TechLifeUiCoordinator, qaMode = false) {
    super('WorkFromHomeScene');
    this.qaEnabled = wfhQaEnabled(import.meta.env.DEV, qaMode, new URLSearchParams(window.location.search).get('wfhQa'));
  }

  preload(): void { loadOfficeAssets(this); loadAllCharacters(this); }

  create(): void {
    const launchState = initialWfhTransientState();
    this.moving = launchState.moving;
    this.worldInputEnabled = launchState.worldInputEnabled;
    this.controls?.remove();
    this.controls = undefined;
    this.status = undefined;
    this.map = getWorkFromHomeMap();
    const manifest = getOfficeManifest(this);
    createOfficeFloor(this, this.map);
    this.drawHomeArchitecture();
    this.objects = createOfficeObjects(this, this.map);
    this.collisions = new OfficeCollisionManager(this.map, manifest);
    this.interactions = new OfficeInteractionManager(this, this.map, manifest, this.collisions, (state, detail) => {
      this.setStatus(detail ? `${state} · ${detail}` : state);
      if (state === 'Typing' && detail) void this.uiCoordinator?.dispatch({ type: 'WORKSTATION_READY', workstationId: detail });
      if (state === 'Leaving workstation') void this.uiCoordinator?.dispatch({ type: 'WORKSTATION_LEFT', workstationId: detail });
    });
    const requestedCharacter = new URLSearchParams(window.location.search).get('character') as CharacterId | null;
    const playerId = requestedCharacter && CHARACTER_IDS.includes(requestedCharacter) ? requestedCharacter : this.map.spawn.characterId;
    this.player = createCharacter(this, playerId, this.map.spawn.x, this.map.spawn.y);
    this.player.setScale(.92).setDepth(this.player.y + 1);
    this.objects.forEach((sprite) => sprite.on(Phaser.Input.Events.POINTER_DOWN, (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation(); void this.selectObject(sprite);
    }));
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (!this.worldInputEnabled || over.length || pointer.y < 74) return;
      const world = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
      void this.walkTo(world.x, world.y);
    });
    this.cursors = this.input.keyboard?.createCursorKeys();
    this.input.enabled = true;
    if (this.input.keyboard) this.input.keyboard.enabled = true;
    this.createInteractionPrompts();
    this.createControls();
    const camera = this.cameras.main;
    camera.setBackgroundColor('#0f1729').setBounds(0, 0, this.map.worldWidth, this.map.worldHeight).startFollow(this.player, true, .12, .12).setRoundPixels(true).setZoom(1);
    this.game.canvas.tabIndex = 0;
    this.activateUiBridge();
    this.events.on(Phaser.Scenes.Events.RESUME, this.onResume, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.clearHudOffset();
      this.controls?.remove(); this.controls = undefined; this.status = undefined;
      this.unregisterUiBridge?.(); this.unregisterUiBridge = undefined;
      const shutdownState = initialWfhTransientState();
      this.moving = shutdownState.moving;
      this.worldInputEnabled = shutdownState.worldInputEnabled;
      this.events.off(Phaser.Scenes.Events.RESUME, this.onResume, this);
    });
  }

  update(): void {
    this.updatePrompts();
    if (!canApplyWfhKeyboardMovement(this.worldInputEnabled, this.moving, getCharacterController(this.player).seated, Boolean(this.cursors)) || !this.cursors) return;
    const speed = 2.2;
    let dx = 0; let dy = 0;
    if (this.cursors.left.isDown) dx = -speed;
    if (this.cursors.right.isDown) dx = speed;
    if (this.cursors.up.isDown) dy = -speed;
    if (this.cursors.down.isDown) dy = speed;
    if (!dx && !dy) return;
    const nx = this.player.x + dx; const ny = this.player.y + dy;
    const cell = worldToGrid(this.map, { x: nx, y: ny });
    if (!this.collisions.isBlocked(cell.x, cell.y, this.player.characterId)) {
      this.player.x = nx; this.player.y = ny; this.player.setDepth(ny + 1);
      getCharacterController(this.player).playWalk(dy < 0 ? (dx >= 0 ? 'ne' : 'nw') : (dx >= 0 ? 'se' : 'sw'));
    }
  }

  private async walkTo(x: number, y: number): Promise<void> {
    if (!this.worldInputEnabled || this.moving) return;
    this.setMoving(true); this.setStatus('Finding route…');
    const ok = await this.interactions.moveTo(this.player, x, y);
    this.setStatus(ok ? 'Destination reached' : 'No walkable route'); this.setMoving(false);
  }

  private async selectObject(sprite: OfficeObjectSprite): Promise<void> {
    if (!this.worldInputEnabled || this.moving) return;
    this.setMoving(true);
    const result = await this.interactions.interact(this.player, sprite);
    this.setStatus(result); this.setMoving(false);
  }

  private createInteractionPrompts(): void {
    const desk = this.objects.find((item) => item.officeObject.id === 'wfh_desk')!;
    const coffee = this.objects.find((item) => item.officeObject.id === 'wfh_coffee')!;
    const style: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: 'monospace', fontSize: '11px', color: '#f8fafc', backgroundColor: '#07111fe6',
      padding: { x: 7, y: 4 }, stroke: '#2b6f8e', strokeThickness: 1,
    };
    this.deskPrompt = this.add.text(desk.x, desk.y - 74, 'INTERACT · Home Workstation', style).setOrigin(.5, 1).setDepth(30_000).setVisible(false);
    this.coffeePrompt = this.add.text(coffee.x, coffee.y - 58, 'INTERACT · Make Coffee', style).setOrigin(.5, 1).setDepth(30_000).setVisible(false);
  }

  private updatePrompts(): void {
    const desk = this.objects.find((item) => item.officeObject.id === 'wfh_desk');
    const coffee = this.objects.find((item) => item.officeObject.id === 'wfh_coffee');
    if (desk && this.deskPrompt) this.deskPrompt.setVisible(Phaser.Math.Distance.Between(this.player.x, this.player.y, desk.x, desk.y) < 150);
    if (coffee && this.coffeePrompt) this.coffeePrompt.setVisible(Phaser.Math.Distance.Between(this.player.x, this.player.y, coffee.x, coffee.y) < 145);
  }

  private drawHomeArchitecture(): void {
    const graphics = this.add.graphics().setDepth(9_000);
    graphics.fillStyle(0x27384b, 1);
    for (const wall of this.map.structural.wallRects) graphics.fillRect(wall.x * 32, wall.y * 32, wall.width * 32, wall.height * 32);
    graphics.lineStyle(3, 0x7b91a8, 1);
    for (const wall of this.map.structural.wallRects) graphics.strokeRect(wall.x * 32, wall.y * 32, wall.width * 32, wall.height * 32);
    const door = this.map.structural.doors[0]!;
    graphics.fillStyle(0x78c5cf, 1).fillRect(door.x * 32, door.y * 32, 32, 32);
    graphics.lineStyle(2, 0x152034, 1).strokeRect(door.x * 32 + 2, door.y * 32 + 2, 28, 28);
    this.add.text(36, 52, 'HOME OFFICE', { fontFamily: 'monospace', fontSize: '16px', color: '#bce8ef' }).setDepth(9_100);
    this.add.text(590, 52, 'COFFEE CORNER', { fontFamily: 'monospace', fontSize: '13px', color: '#f1d2aa' }).setDepth(9_100);
    this.add.text(540, 365, 'RELAXATION AREA', { fontFamily: 'monospace', fontSize: '13px', color: '#c6d3ec' }).setDepth(9_100);
  }

  private createControls(): void {
    const element = document.createElement('div');
    element.id = 'wfh-controls';
    const qaControls = this.qaEnabled ? `<span class="wfh-qa-badge">DEV QA</span><label>Character <select data-role="qa-character">${CHARACTER_IDS.map((id) => `<option value="${id}">${id}</option>`).join('')}</select></label><button type="button" data-role="qa-desk">Seat + Type</button><button type="button" data-role="qa-coffee">Drink Coffee</button><button type="button" data-role="qa-reset">Reset</button>${this.uiCoordinator ? '<button type="button" data-role="qa-fixture">Create Isolated Assignment Fixture</button>' : ''}` : '';
    element.innerHTML = `<strong>TECH LIFE · WORK FROM HOME</strong><span>Arrow keys or click to move</span>${this.qaEnabled && !this.uiCoordinator ? '' : '<button type="button" data-role="office">Return to Office</button>'}<button type="button" data-role="capture">Capture PNG</button>${qaControls}<span data-role="status">Home entrance</span>`;
    document.body.appendChild(element); this.controls = element; this.status = element.querySelector('[data-role="status"]') ?? undefined;
    window.removeEventListener('resize', this.syncHudOffset);
    window.addEventListener('resize', this.syncHudOffset);
    window.requestAnimationFrame(this.syncHudOffset);
    element.querySelector<HTMLButtonElement>('[data-role="office"]')?.addEventListener('click', () => void this.returnToOffice());
    element.querySelector<HTMLButtonElement>('[data-role="capture"]')?.addEventListener('click', () => this.capturePreview());
    const selector = element.querySelector<HTMLSelectElement>('[data-role="qa-character"]');
    if (selector) {
      selector.value = this.player.characterId;
      selector.addEventListener('change', () => void this.changeQaCharacter(selector));
    }
    element.querySelector<HTMLButtonElement>('[data-role="qa-desk"]')?.addEventListener('click', () => void this.runQaInteraction('wfh_desk'));
    element.querySelector<HTMLButtonElement>('[data-role="qa-coffee"]')?.addEventListener('click', () => void this.runQaInteraction('wfh_coffee'));
    element.querySelector<HTMLButtonElement>('[data-role="qa-reset"]')?.addEventListener('click', () => void this.walkTo(this.map.spawn.x, this.map.spawn.y));
    element.querySelector<HTMLButtonElement>('[data-role="qa-fixture"]')?.addEventListener('click', () => void this.createQaFixture());
  }

  private async changeQaCharacter(selector: HTMLSelectElement): Promise<void> {
    if (!this.qaEnabled || this.moving) { selector.value = this.player.characterId; return; }
    const characterId = selector.value as CharacterId;
    if (!CHARACTER_IDS.includes(characterId) || characterId === this.player.characterId) return;
    this.setMoving(true);
    await this.interactions.moveTo(this.player, this.player.x, this.player.y);
    this.player.destroy();
    this.player = createCharacter(this, characterId, this.map.spawn.x, this.map.spawn.y);
    this.player.setScale(.92).setDepth(this.player.y + 1);
    this.cameras.main.startFollow(this.player, true, .12, .12);
    this.setStatus(`QA character ready · ${characterId}`);
    this.setMoving(false);
  }

  private async runQaInteraction(objectId: 'wfh_desk' | 'wfh_coffee'): Promise<void> {
    if (!this.qaEnabled || this.moving) return;
    const target = this.objects.find((item) => item.officeObject.id === objectId);
    if (target) await this.selectObject(target);
  }

  private async createQaFixture(): Promise<void> {
    if (!this.qaEnabled || !this.uiCoordinator || this.moving) return;
    this.setMoving(true); this.setStatus('Creating isolated Worker fixture…');
    try {
      const query = new URLSearchParams(window.location.search);
      const supportFixture = query.get('wfhQaTrack') === 'it-support';
      const intermediateFixture = supportFixture && query.get('wfhQaProgress') === 'intermediate';
      const targetedScenarioId = intermediateFixture ? query.get('wfhQaScenario') : null;
      const promotionFixture = supportFixture ? query.get('wfhQaPromotion') : null;
      const fixtureUrl = supportFixture
        ? `/api/dev/wfh-qa-fixture?vacancyId=northstar-it-support-001${intermediateFixture ? '&progress=intermediate' : ''}${targetedScenarioId ? `&scenarioId=${encodeURIComponent(targetedScenarioId)}` : ''}${promotionFixture ? `&promotion=${encodeURIComponent(promotionFixture)}` : ''}`
        : '/api/dev/wfh-qa-fixture';
      const response = await fetch(fixtureUrl, { method: 'POST', credentials: 'same-origin' });
      const envelope = await response.json() as { data?: { fixtureOwnerSessionId: string; assignment?: { assignment?: { title?: string } } }; error?: { message?: string } };
      if (!response.ok || !envelope.data) throw new Error(envelope.error?.message ?? 'Fixture creation failed.');
      this.setStatus(`Isolated fixture ready · ${envelope.data.fixtureOwnerSessionId} · ${envelope.data.assignment?.assignment?.title ?? 'assignment offered'} · reload once`);
    } catch (error) { this.setStatus(error instanceof Error ? error.message : 'Fixture creation failed.'); }
    finally { this.setMoving(false); }
  }

  private async returnToOffice(): Promise<void> {
    if (this.moving || !this.worldInputEnabled) return;
    this.setMoving(true);
    await this.interactions.moveTo(this.player, this.player.x, this.player.y);
    await this.uiCoordinator?.dispatch({ type: 'WORKSTATION_LEFT' });
    this.clearHudOffset();
    this.controls?.remove();
    const office = this.game.scene.getScene('OfficeDemoScene') as Phaser.Scene & { resumeFromWorkFromHome?: () => void };
    office.resumeFromWorkFromHome?.();
    this.setMoving(false);
    this.game.scene.stop('WorkFromHomeScene');
  }

  private capturePreview(): void {
    this.game.renderer.snapshot((image) => {
      if (!(image instanceof HTMLImageElement)) return;
      void fetch(image.src).then((response) => response.blob()).then((blob) => {
        const url = URL.createObjectURL(blob); const link = document.createElement('a');
        const animation = getCharacterController(this.player).currentAnimation.replace(/[^a-z0-9_-]/gi, '-');
        link.href = url; link.download = `tech-life-wfh-${this.player.characterId}-${animation}-${Date.now()}.png`; link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      });
    });
  }

  private activateUiBridge(): void {
    if (!this.uiCoordinator) return;
    this.unregisterUiBridge?.();
    const bridge: OfficeUiBridge = {
      setInputEnabled: (enabled) => this.setWorldInputEnabled(enabled),
      focusGame: () => this.game.canvas.focus(),
      cancelConversation: () => undefined,
      enterExternalInterview: (interview) => this.enterExternalInterview(interview),
      leaveExternalInterview: () => this.leaveExternalInterview(),
      setExternalInterviewPhase: (phase) => this.setExternalInterviewPhase(phase),
    };
    this.unregisterUiBridge = this.uiCoordinator.registerOfficeBridge(bridge);
  }

  private onResume(): void { if (this.controls) this.controls.style.display = ''; this.activateUiBridge(); }

  private enterExternalInterview(interview: InterviewSummary): void {
    if (this.game.scene.isActive('ExternalInterviewScene')) this.game.scene.stop('ExternalInterviewScene');
    if (this.controls) this.controls.style.display = 'none';
    this.game.scene.start('ExternalInterviewScene', { interview, playerCharacterId: this.player.characterId });
    this.game.scene.pause('WorkFromHomeScene');
  }

  private leaveExternalInterview(): void {
    this.game.scene.stop('ExternalInterviewScene'); this.game.scene.resume('WorkFromHomeScene');
  }

  private setExternalInterviewPhase(phase: InterviewPresentationPhase): void {
    const scene = this.game.scene.getScene('ExternalInterviewScene');
    if (scene instanceof ExternalInterviewScene && this.game.scene.isActive('ExternalInterviewScene')) scene.setPresentationPhase(phase);
  }

  private setWorldInputEnabled(enabled: boolean): void {
    if (this.worldInputEnabled === enabled) return;
    this.worldInputEnabled = enabled; this.input.enabled = enabled;
    if (this.input.keyboard) this.input.keyboard.enabled = enabled;
    if (enabled) {
      this.tweens.resumeAll();
      for (const key of [this.cursors?.left, this.cursors?.right, this.cursors?.up, this.cursors?.down]) key?.reset();
    } else this.tweens.pauseAll();
  }

  private setStatus(value: string): void { if (this.status) this.status.textContent = value; }
  private clearHudOffset(): void {
    window.removeEventListener('resize', this.syncHudOffset);
    document.documentElement.style.removeProperty('--tl-hud-top');
  }
  private setMoving(value: boolean): void {
    this.moving = value;
    this.controls?.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('[data-role^="qa-"]').forEach((control) => { control.disabled = value; });
  }
}
