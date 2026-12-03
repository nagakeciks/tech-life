import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import '@babylonjs/core/Culling/ray.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.pure.js';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder.pure.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.pure.js';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder.pure.js';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.pure.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.pure.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.pure.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { TechLifeUiCoordinator } from '../gameplay/coordinator/TechLifeUiCoordinator';
import type { NotificationManager } from '../gameplay/inbox/NotificationManager';
import type { OfficeUiBridge } from '../gameplay/techos/TechOSContract';
import {
  CharacterAppearance3DRepository,
  CharacterAppearance3DSession,
  DEFAULT_CHARACTER_APPEARANCE_3D,
  appearanceOptionHex,
  type CharacterAppearance3D,
} from './CharacterAppearance3D';
import { CharacterCustomizer3D } from './CharacterCustomizer3D';
import { Wfh3dActivityController, type Wfh3dActivityState, type Wfh3dWorldInteraction } from './Wfh3dActivityController';
import { Wfh3dEnvironmentController } from './Wfh3dEnvironmentController';
import { Wfh3dStatusController, type Wfh3dTrustedStatusServices } from './Wfh3dStatusController';
import { Wfh3dWorkstationController } from './Wfh3dWorkstationController';

interface WorkFromHome3DServices extends Wfh3dTrustedStatusServices {
  notifications: Pick<NotificationManager, 'countUnread' | 'subscribe'>;
}

interface CharacterRig {
  root: TransformNode;
  torso: Mesh;
  head: Mesh;
  leftArm: Mesh;
  rightArm: Mesh;
  shortHair: TransformNode;
  bobHair: TransformNode;
  materials: { skin: StandardMaterial; hair: StandardMaterial; top: StandardMaterial; bottom: StandardMaterial };
}

type WorldInteractionMetadata = { wfh3dInteraction?: Wfh3dWorldInteraction };

export class WorkFromHome3DRuntime {
  private canvas?: HTMLCanvasElement;
  private controls?: HTMLDivElement;
  private statusPanel?: HTMLElement;
  private engine?: Engine;
  private scene?: Scene;
  private rig?: CharacterRig;
  private customizer?: CharacterCustomizer3D;
  private appearance: CharacterAppearance3D = { ...DEFAULT_CHARACTER_APPEARANCE_3D };
  private elapsed = 0;
  private inputEnabled = true;
  private reducedMotion = false;
  private unregisterBridge?: () => void;
  private unsubscribeWorkstation?: () => void;
  private unsubscribeActivity?: () => void;
  private unsubscribeCoordinator?: () => void;
  private unsubscribeNotifications?: () => void;
  private unsubscribeStatus?: () => void;
  private destroyed = false;
  private ambient?: HemisphericLight;
  private key?: DirectionalLight;
  private deskLight?: PointLight;
  private laptopDisplayMaterial?: StandardMaterial;
  private laptopIndicator?: Mesh;
  private phoneIndicator?: Mesh;
  private phoneScreenMaterial?: StandardMaterial;
  private mugRoot?: TransformNode;
  readonly workstation: Wfh3dWorkstationController;
  readonly activity = new Wfh3dActivityController();
  readonly environment = new Wfh3dEnvironmentController('working');
  readonly status: Wfh3dStatusController;

  constructor(
    private readonly coordinator: TechLifeUiCoordinator,
    private readonly services: WorkFromHome3DServices,
  ) {
    this.workstation = new Wfh3dWorkstationController((command) => coordinator.dispatch(command));
    this.status = new Wfh3dStatusController(services);
  }

  mount(parent: HTMLElement): void {
    if (this.canvas || this.destroyed) return;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const canvas = document.createElement('canvas');
    canvas.id = 'wfh3d-canvas';
    canvas.dataset.testid = 'wfh3d-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '3D work from home room. Use the laptop, phone, coffee mug, and room controls.');
    parent.replaceChildren(canvas);
    this.canvas = canvas;
    this.createControls();
    this.createStatusPanel();
    window.requestAnimationFrame(this.syncHudOffset);

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, adaptToDeviceRatio: true });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(.03, .052, .085, 1);
    this.engine = engine;
    this.scene = scene;
    this.buildRoom(scene, canvas);
    const appearanceRepository = new CharacterAppearance3DRepository(window.localStorage);
    this.appearance = appearanceRepository.load();
    this.rig = this.buildCharacter(scene);
    this.applyAppearance(this.appearance);
    this.customizer = new CharacterCustomizer3D(
      new CharacterAppearance3DSession(this.appearance),
      appearanceRepository,
      (appearance) => this.applyAppearance(appearance),
      { onOpen: () => this.activity.beginCustomization(), onClose: () => this.activity.finishCustomization() },
    );
    this.customizer.mount(document.body);
    this.bindWorldInteraction(scene);
    this.registerBridge();
    this.bindState();
    scene.onBeforeRenderObservable.add(() => this.update(engine.getDeltaTime() / 1_000));
    engine.runRenderLoop(() => scene.render());
    window.addEventListener('resize', this.resize);
    void this.status.refresh();
  }

  async destroy(): Promise<void> {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('resize', this.resize);
    document.documentElement.style.removeProperty('--tl-hud-top');
    this.unregisterBridge?.();
    this.unsubscribeWorkstation?.();
    this.unsubscribeActivity?.();
    this.unsubscribeCoordinator?.();
    this.unsubscribeNotifications?.();
    this.unsubscribeStatus?.();
    this.customizer?.destroy();
    this.activity.dispose();
    this.status.dispose();
    await this.workstation.destroy();
    this.engine?.stopRenderLoop();
    this.scene?.dispose();
    this.engine?.dispose();
    this.statusPanel?.remove();
    this.controls?.remove();
    this.canvas?.remove();
    this.statusPanel = undefined;
    this.controls = undefined;
    this.canvas = undefined;
  }

  private bindState(): void {
    this.unsubscribeWorkstation = this.workstation.subscribe((snapshot) => {
      this.controls?.setAttribute('data-workstation-status', snapshot.status);
      if (snapshot.status === 'opening') this.updateStatus('Opening TechOS…');
      this.updateInteractionAvailability();
    });
    this.unsubscribeActivity = this.activity.subscribe((snapshot) => {
      this.controls?.setAttribute('data-activity', snapshot.activity);
      this.controls?.setAttribute('data-world-input', String(snapshot.worldInputEnabled));
      this.updateActivityStatus(snapshot.activity);
      this.updateInteractionAvailability();
    });
    this.status.setCoordinatorState(this.coordinator.state());
    this.unsubscribeCoordinator = this.coordinator.subscribe((state, event) => {
      this.status.setCoordinatorState(state);
      if (event.type === 'TRUSTED_DATA_REFRESHED') void this.status.refresh();
    });
    this.status.setUnread(this.services.notifications.countUnread());
    this.unsubscribeNotifications = this.services.notifications.subscribe(() => {
      this.status.setUnread(this.services.notifications.countUnread());
      void this.status.refresh();
    });
    this.unsubscribeStatus = this.status.subscribe((snapshot) => this.renderStatus(snapshot));
  }

  private buildRoom(scene: Scene, canvas: HTMLCanvasElement): void {
    const camera = new ArcRotateCamera('wfh3d-camera', -Math.PI / 3.8, Math.PI / 3.1, 9.2, new Vector3(0, 1.25, .35), scene);
    camera.lowerRadiusLimit = camera.upperRadiusLimit = 9.2;
    camera.lowerAlphaLimit = camera.upperAlphaLimit = camera.alpha;
    camera.lowerBetaLimit = camera.upperBetaLimit = camera.beta;
    camera.inputs.clear();
    camera.attachControl(canvas, false);
    this.ambient = new HemisphericLight('wfh3d-ambient', new Vector3(0, 1, 0), scene);
    this.key = new DirectionalLight('wfh3d-key', new Vector3(-.4, -1, -.55), scene);
    this.key.position = new Vector3(3, 7, 4);
    this.deskLight = new PointLight('wfh3d-desk-light', new Vector3(-1.75, 2.2, .45), scene);
    this.deskLight.diffuse = Color3.FromHexString('#ffd5a3');
    this.deskLight.range = 4.4;

    const floor = CreateGround('wfh3d-floor', { width: 9, height: 7 }, scene);
    floor.material = material(scene, 'floor', '#24384d');
    const backWall = CreateBox('wfh3d-back-wall', { width: 9, height: 4.5, depth: .14 }, scene);
    backWall.position = new Vector3(0, 2.25, 3.5);
    backWall.material = material(scene, 'wall', '#31516b');
    const sideWall = CreateBox('wfh3d-side-wall', { width: .14, height: 4.5, depth: 7 }, scene);
    sideWall.position = new Vector3(-4.5, 2.25, 0);
    sideWall.material = backWall.material;
    const rug = CreateBox('wfh3d-rug', { width: 5.5, height: .025, depth: 4.5 }, scene);
    rug.position = new Vector3(0, .015, .35);
    rug.material = material(scene, 'rug', '#183047');

    const deskTop = CreateBox('wfh3d-desk-top', { width: 4.4, height: .16, depth: 1.3 }, scene);
    deskTop.position = new Vector3(0, 1.12, .2);
    deskTop.material = material(scene, 'desk', '#8a5b3d');
    for (const x of [-1.85, 1.85]) for (const z of [-.25, .65]) {
      const leg = CreateBox(`wfh3d-desk-leg-${x}-${z}`, { width: .16, height: 1.08, depth: .16 }, scene);
      leg.position = new Vector3(x, .54, z);
      leg.material = material(scene, `desk-leg-${x}-${z}`, '#503a32');
    }
    const chairSeat = CreateBox('wfh3d-chair-seat', { width: 1.1, height: .16, depth: 1 }, scene);
    chairSeat.position = new Vector3(0, .75, 1.8);
    chairSeat.material = material(scene, 'chair', '#182432');
    const chairBack = CreateBox('wfh3d-chair-back', { width: 1.1, height: 1.45, depth: .18 }, scene);
    chairBack.position = new Vector3(0, 1.38, 2.22);
    chairBack.material = chairSeat.material;
    this.buildLaptop(scene);
    this.buildCoffeeMug(scene);
    this.buildPhone(scene);
    this.buildDeskLamp(scene);

    const shelf = CreateBox('wfh3d-shelf', { width: 2.5, height: .12, depth: .45 }, scene);
    shelf.position = new Vector3(-2.6, 2.65, 3.3);
    shelf.material = material(scene, 'shelf', '#9b6c49');
    for (let index = 0; index < 5; index += 1) {
      const book = CreateBox(`wfh3d-book-${index}`, { width: .22, height: .65 + index % 2 * .12, depth: .32 }, scene);
      book.position = new Vector3(-3.25 + index * .32, 3.03, 3.18);
      book.material = material(scene, `book-${index}`, ['#d46464', '#5f91d9', '#d6a94f', '#66ad87', '#9a74ca'][index]!);
    }
  }

  private buildLaptop(scene: Scene): void {
    const laptopMaterial = material(scene, 'laptop', '#172331');
    const laptopBase = CreateBox('wfh3d-laptop-base', { width: 1.45, height: .08, depth: .92 }, scene);
    laptopBase.position = new Vector3(0, 1.25, .18); laptopBase.material = laptopMaterial; markInteraction(laptopBase, 'laptop');
    const laptopScreen = CreateBox('wfh3d-laptop-screen', { width: 1.45, height: .92, depth: .07 }, scene);
    laptopScreen.position = new Vector3(0, 1.72, .61); laptopScreen.rotation.x = -.12; laptopScreen.material = laptopMaterial; markInteraction(laptopScreen, 'laptop');
    const display = CreatePlane('wfh3d-laptop-display', { width: 1.25, height: .72 }, scene);
    display.position = new Vector3(0, 1.72, .57); display.rotation = new Vector3(.12, Math.PI, 0);
    this.laptopDisplayMaterial = material(scene, 'screen', '#53c8dc', .7); display.material = this.laptopDisplayMaterial; markInteraction(display, 'laptop');
    this.laptopIndicator = CreateSphere('wfh3d-laptop-notification', { diameter: .12, segments: 12 }, scene);
    this.laptopIndicator.position = new Vector3(.52, 1.98, .525); this.laptopIndicator.material = material(scene, 'laptop-notification', '#ff5f72', 1); markInteraction(this.laptopIndicator, 'laptop');
  }

  private buildCoffeeMug(scene: Scene): void {
    const root = new TransformNode('wfh3d-coffee-mug-root', scene);
    root.position = new Vector3(1.35, 1.22, .14);
    const mugMaterial = material(scene, 'coffee-mug', '#f0d8b5');
    const body = CreateCylinder('wfh3d-coffee-mug', { height: .36, diameterTop: .3, diameterBottom: .27, tessellation: 24 }, scene);
    body.parent = root; body.position.y = .18; body.material = mugMaterial; markInteraction(body, 'coffee');
    const coffee = CreateCylinder('wfh3d-coffee-surface', { height: .012, diameter: .24, tessellation: 24 }, scene);
    coffee.parent = root; coffee.position.y = .355; coffee.material = material(scene, 'coffee', '#3a1f16'); markInteraction(coffee, 'coffee');
    const handle = CreateTorus('wfh3d-coffee-handle', { diameter: .28, thickness: .055, tessellation: 20 }, scene);
    handle.parent = root; handle.position = new Vector3(.17, .19, 0); handle.rotation.z = Math.PI / 2; handle.scaling.y = .82; handle.material = mugMaterial; markInteraction(handle, 'coffee');
    this.mugRoot = root;
  }

  private buildPhone(scene: Scene): void {
    const body = CreateBox('wfh3d-phone', { width: .42, height: .065, depth: .72 }, scene);
    body.position = new Vector3(-1.3, 1.245, .14); body.rotation.y = -.14; body.material = material(scene, 'phone-body', '#111923'); markInteraction(body, 'phone');
    const screen = CreateBox('wfh3d-phone-screen', { width: .35, height: .02, depth: .61 }, scene);
    screen.position = new Vector3(-1.3, 1.286, .14); screen.rotation.y = -.14;
    this.phoneScreenMaterial = material(scene, 'phone-screen', '#284e63', .46); screen.material = this.phoneScreenMaterial; markInteraction(screen, 'phone');
    this.phoneIndicator = CreateSphere('wfh3d-phone-notification', { diameter: .11, segments: 12 }, scene);
    this.phoneIndicator.position = new Vector3(-1.16, 1.325, -.08); this.phoneIndicator.material = material(scene, 'phone-notification', '#ff5f72', 1); markInteraction(this.phoneIndicator, 'phone');
  }

  private buildDeskLamp(scene: Scene): void {
    const lampMaterial = material(scene, 'desk-lamp', '#344b5e');
    const base = CreateCylinder('wfh3d-lamp-base', { height: .07, diameter: .46, tessellation: 20 }, scene);
    base.position = new Vector3(-1.85, 1.24, .55); base.material = lampMaterial;
    const stem = CreateCylinder('wfh3d-lamp-stem', { height: .72, diameter: .07, tessellation: 16 }, scene);
    stem.position = new Vector3(-1.85, 1.61, .55); stem.material = lampMaterial;
    const shade = CreateCylinder('wfh3d-lamp-shade', { height: .34, diameterTop: .22, diameterBottom: .5, tessellation: 20 }, scene);
    shade.position = new Vector3(-1.85, 2.05, .55); shade.material = material(scene, 'desk-lamp-shade', '#d7b778', .18);
  }

  private buildCharacter(scene: Scene): CharacterRig {
    const root = new TransformNode('wfh3d-character-root', scene); root.position = new Vector3(0, 0, 1.62);
    const materials = {
      skin: material(scene, 'character-skin', '#c88763'), hair: material(scene, 'character-hair', '#34261f'),
      top: material(scene, 'character-top', '#4f92d1'), bottom: material(scene, 'character-bottom', '#293b55'),
    };
    const torso = CreateCapsule('wfh3d-character-torso', { height: 1.25, radius: .38 }, scene);
    torso.parent = root; torso.position.y = 1.55; torso.material = materials.top;
    const head = CreateSphere('wfh3d-character-head', { diameter: .7, segments: 20 }, scene);
    head.parent = root; head.position.y = 2.36; head.material = materials.skin;
    const shortHair = new TransformNode('wfh3d-character-hair-short', scene); shortHair.parent = root;
    const shortCap = CreateSphere('wfh3d-character-hair-short-cap', { diameter: .73, segments: 20 }, scene);
    shortCap.parent = shortHair; shortCap.position = new Vector3(0, 2.57, .02); shortCap.scaling.y = .46; shortCap.material = materials.hair;
    const bobHair = new TransformNode('wfh3d-character-hair-bob', scene); bobHair.parent = root;
    const bobCap = CreateSphere('wfh3d-character-hair-bob-cap', { diameter: .76, segments: 20 }, scene);
    bobCap.parent = bobHair; bobCap.position = new Vector3(0, 2.47, .12); bobCap.scaling = new Vector3(1.04, .82, 1); bobCap.material = materials.hair;
    for (const x of [-.31, .31]) {
      const side = CreateCapsule(`wfh3d-character-hair-bob-side-${x}`, { height: .58, radius: .13 }, scene);
      side.parent = bobHair; side.position = new Vector3(x, 2.25, .03); side.material = materials.hair;
    }
    const leftArm = limb(scene, root, 'left-arm', -.48, 1.65, -.28, materials.skin);
    const rightArm = limb(scene, root, 'right-arm', .48, 1.65, -.28, materials.skin);
    const hips = CreateBox('wfh3d-character-bottom', { width: .74, height: .36, depth: .55 }, scene);
    hips.parent = root; hips.position.y = .95; hips.material = materials.bottom;
    for (const x of [-.23, .23]) {
      const thigh = CreateCapsule(`wfh3d-character-thigh-${x}`, { height: .85, radius: .17 }, scene);
      thigh.parent = root; thigh.position = new Vector3(x, .74, -.25); thigh.rotation.x = Math.PI / 2; thigh.material = materials.bottom;
      const shin = CreateCapsule(`wfh3d-character-shin-${x}`, { height: .85, radius: .15 }, scene);
      shin.parent = root; shin.position = new Vector3(x, .36, -.62); shin.material = materials.bottom;
    }
    return { root, torso, head, leftArm, rightArm, shortHair, bobHair, materials };
  }

  private bindWorldInteraction(scene: Scene): void {
    scene.onPointerObservable.add((event) => {
      if (event.type !== PointerEventTypes.POINTERPICK || !this.inputEnabled) return;
      const interaction = (event.pickInfo?.pickedMesh?.metadata as WorldInteractionMetadata | undefined)?.wfh3dInteraction;
      if (interaction === 'laptop') void this.activateLaptop();
      if (interaction === 'phone') void this.openPhone();
      if (interaction === 'coffee') this.takeCoffeeBreak();
    });
  }

  private registerBridge(): void {
    const bridge: OfficeUiBridge = {
      setInputEnabled: (enabled) => {
        this.inputEnabled = enabled;
        this.workstation.setInputEnabled(enabled);
        this.activity.syncUi(this.coordinator.state().mode, enabled);
      },
      focusGame: () => this.canvas?.focus(), enterExternalInterview: () => undefined,
      leaveExternalInterview: () => undefined, setExternalInterviewPhase: () => undefined,
    };
    this.unregisterBridge = this.coordinator.registerOfficeBridge(bridge);
  }

  private createControls(): void {
    const controls = document.createElement('div');
    controls.id = 'wfh3d-controls';
    controls.innerHTML = `<strong>TECH LIFE · 3D WFH</strong><span data-role="status" aria-live="polite">Loading room…</span>
      <button type="button" data-action="open-planner">Daily Planner</button><button type="button" data-action="use-laptop">Use Laptop</button><button type="button" data-action="take-coffee">Take Coffee Break</button>
      <button type="button" data-action="check-phone">Check Phone <b data-role="phone-count" hidden></b></button>
      <button type="button" data-action="customize-character">Customize Character</button>
      <label class="wfh3d-lighting"><span>Lighting</span><select data-action="lighting" aria-label="Room lighting"><option value="daytime">Daytime</option><option value="working" selected>Working</option><option value="evening">Evening</option></select></label>
      <small>WFH room controls · trusted gameplay stays in TechOS</small>`;
    document.body.appendChild(controls);
    controls.querySelector<HTMLButtonElement>('[data-action="open-planner"]')?.addEventListener('click', () => void this.openPlanner());
    controls.querySelector<HTMLButtonElement>('[data-action="use-laptop"]')?.addEventListener('click', () => void this.activateLaptop());
    controls.querySelector<HTMLButtonElement>('[data-action="take-coffee"]')?.addEventListener('click', () => this.takeCoffeeBreak());
    controls.querySelector<HTMLButtonElement>('[data-action="check-phone"]')?.addEventListener('click', () => void this.openPhone());
    controls.querySelector<HTMLButtonElement>('[data-action="customize-character"]')?.addEventListener('click', () => this.customizer?.open());
    controls.querySelector<HTMLSelectElement>('[data-action="lighting"]')?.addEventListener('change', (event) => {
      const select = event.currentTarget as HTMLSelectElement;
      if (!this.activity.canInteract('lighting') || !this.environment.select(select.value)) select.value = this.environment.selected();
      controls.dataset.lighting = this.environment.selected();
    });
    controls.dataset.lighting = this.environment.selected();
    this.controls = controls;
  }

  private createStatusPanel(): void {
    const panel = document.createElement('aside');
    panel.id = 'wfh3d-status-panel'; panel.dataset.testid = 'wfh3d-status-panel'; panel.setAttribute('aria-label', 'Trusted workday status');
    panel.innerHTML = '<header><span>WFH WORKDAY</span><b data-role="load-state">LOADING</b></header><dl><div><dt>Date</dt><dd data-role="date">—</dd></div><div><dt>Career</dt><dd data-role="employment">—</dd></div><div><dt>Assignment</dt><dd data-role="assignment">—</dd></div><div><dt>Schedule</dt><dd data-role="workday">—</dd></div><div><dt>Inbox</dt><dd data-role="unread">0 unread</dd></div></dl>';
    document.body.appendChild(panel); this.statusPanel = panel;
  }

  private async activateLaptop(): Promise<void> {
    if (!this.activity.beginTyping()) return;
    const opened = await this.workstation.activateLaptop();
    if (!opened) this.activity.finishTyping();
  }

  private async openPlanner(): Promise<void> {
    if (!this.activity.beginTyping()) return;
    const opened = await this.workstation.activateLaptop('planner');
    if (!opened) this.activity.finishTyping();
  }

  private async openPhone(): Promise<void> {
    if (this.activity.canInteract('phone')) await this.coordinator.dispatch({ type: 'OPEN_INBOX' });
  }

  private takeCoffeeBreak(): void { this.activity.beginCoffee(this.reducedMotion); }

  private applyAppearance(appearance: Readonly<CharacterAppearance3D>): void {
    if (!this.rig) return;
    this.appearance = { ...appearance };
    this.rig.materials.skin.diffuseColor = Color3.FromHexString(appearanceOptionHex('skinTone', appearance.skinTone));
    this.rig.materials.hair.diffuseColor = Color3.FromHexString(appearanceOptionHex('hairColor', appearance.hairColor));
    this.rig.materials.top.diffuseColor = Color3.FromHexString(appearanceOptionHex('topColor', appearance.topColor));
    this.rig.materials.bottom.diffuseColor = Color3.FromHexString(appearanceOptionHex('bottomColor', appearance.bottomColor));
    this.rig.shortHair.setEnabled(appearance.hairStyle === 'short'); this.rig.bobHair.setEnabled(appearance.hairStyle === 'bob');
    if (this.controls) Object.assign(this.controls.dataset, {
      skinTone: appearance.skinTone, hairColor: appearance.hairColor, hairStyle: appearance.hairStyle,
      topColor: appearance.topColor, bottomColor: appearance.bottomColor,
    });
  }

  private update(deltaSeconds: number): void {
    if (!this.rig || !this.scene) return;
    this.elapsed += deltaSeconds; this.activity.update(deltaSeconds);
    const lighting = this.environment.update(deltaSeconds, this.reducedMotion);
    if (this.ambient) this.ambient.intensity = lighting.ambientIntensity;
    if (this.key) this.key.intensity = lighting.keyIntensity;
    if (this.deskLight) this.deskLight.intensity = lighting.deskIntensity * (this.reducedMotion ? 1 : 1 + Math.sin(this.elapsed * 1.4) * .012);
    this.scene.clearColor.r = lighting.clearRed; this.scene.clearColor.g = lighting.clearGreen; this.scene.clearColor.b = lighting.clearBlue;
    const activity = this.activity.state();
    const unread = this.services.notifications.countUnread();
    const notificationPulse = this.reducedMotion ? 1 : 1 + Math.sin(this.elapsed * 4.2) * .12;
    if (this.laptopDisplayMaterial) {
      const activeMultiplier = activity === 'typing' ? 1 : .58;
      this.laptopDisplayMaterial.emissiveColor.copyFrom(this.laptopDisplayMaterial.diffuseColor).scaleInPlace(lighting.screenEmission * activeMultiplier);
    }
    if (this.phoneScreenMaterial) this.phoneScreenMaterial.emissiveColor.copyFrom(this.phoneScreenMaterial.diffuseColor).scaleInPlace(unread > 0 ? .82 : .32);
    for (const indicator of [this.laptopIndicator, this.phoneIndicator]) {
      indicator?.setEnabled(unread > 0); if (indicator) indicator.scaling.setAll(notificationPulse);
    }
    this.animateCharacter(activity);
  }

  private animateCharacter(activity: Wfh3dActivityState): void {
    if (!this.rig) return;
    const typing = activity === 'typing';
    const pulse = this.reducedMotion ? 0 : Math.sin(this.elapsed * (typing ? 11 : 2.1));
    this.rig.torso.scaling.y = 1 + (typing ? .003 : pulse * .008);
    this.rig.head.rotation.y = typing ? -.05 + Math.sin(this.elapsed * 2.6) * .025 : pulse * .035;
    if (activity === 'coffee_break') { this.applyCoffeeAnimation(this.activity.coffeeProgress()); return; }
    this.resetMug();
    this.rig.leftArm.rotation.x = typing ? -1.02 + pulse * .12 : -.32 + pulse * .025;
    this.rig.rightArm.rotation.x = typing ? -1.02 - pulse * .12 : -.32 - pulse * .025;
    this.rig.leftArm.rotation.z = -.18; this.rig.rightArm.rotation.z = .18;
  }

  private applyCoffeeAnimation(progress: number): void {
    if (!this.rig || !this.mugRoot) return;
    const lift = progress < .32 ? smoothStep(progress / .32) : progress < .68 ? 1 : smoothStep((1 - progress) / .32);
    this.mugRoot.position.x = 1.35 + (.42 - 1.35) * lift;
    this.mugRoot.position.y = 1.22 + (2.08 - 1.22) * lift;
    this.mugRoot.position.z = .14 + (1.12 - .14) * lift;
    this.mugRoot.rotation.z = -.16 * lift;
    this.rig.rightArm.rotation.x = -.32 - 1.1 * lift; this.rig.rightArm.rotation.z = .18 - .5 * lift;
    this.rig.leftArm.rotation.x = -.32; this.rig.leftArm.rotation.z = -.18; this.rig.head.rotation.x = -.08 * lift;
  }

  private resetMug(): void {
    if (!this.mugRoot || !this.rig) return;
    this.mugRoot.position.set(1.35, 1.22, .14); this.mugRoot.rotation.set(0, 0, 0); this.rig.head.rotation.x = 0;
  }

  private updateActivityStatus(activity: Wfh3dActivityState): void {
    const labels: Record<Wfh3dActivityState, string> = {
      seated_idle: 'Seated and ready', typing: 'Working in TechOS', coffee_break: 'Taking a coffee break',
      customizing: 'Customizing character', disposed: 'Scene closed',
    };
    this.updateStatus(labels[activity]);
  }

  private updateInteractionAvailability(): void {
    const bindings: Array<[string, Wfh3dWorldInteraction]> = [
      ['open-planner', 'laptop'], ['use-laptop', 'laptop'], ['take-coffee', 'coffee'], ['check-phone', 'phone'], ['customize-character', 'customize'],
    ];
    for (const [action, interaction] of bindings) {
      const button = this.controls?.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
      if (button) button.disabled = !this.activity.canInteract(interaction);
    }
    const lighting = this.controls?.querySelector<HTMLSelectElement>('[data-action="lighting"]');
    if (lighting) lighting.disabled = !this.activity.canInteract('lighting');
    this.customizer?.setEnabled(this.activity.state() === 'customizing' || this.activity.canInteract('customize'));
  }

  private renderStatus(snapshot: ReturnType<Wfh3dStatusController['snapshot']>): void {
    const set = (role: string, value: string): void => {
      const node = this.statusPanel?.querySelector<HTMLElement>(`[data-role="${role}"]`); if (node) node.textContent = value;
    };
    set('load-state', snapshot.loadState.toUpperCase()); set('date', snapshot.dateLabel); set('employment', snapshot.employmentLabel);
    set('assignment', snapshot.assignmentLabel); set('workday', snapshot.workdayLabel); set('unread', `${snapshot.unreadCount} unread`);
    this.statusPanel?.setAttribute('data-load-state', snapshot.loadState); this.controls?.setAttribute('data-unread', String(snapshot.unreadCount));
    const count = this.controls?.querySelector<HTMLElement>('[data-role="phone-count"]');
    if (count) { count.textContent = String(snapshot.unreadCount); count.hidden = snapshot.unreadCount === 0; }
  }

  private readonly resize = (): void => { this.engine?.resize(); this.syncHudOffset(); };
  private readonly syncHudOffset = (): void => {
    if (this.controls) document.documentElement.style.setProperty('--tl-hud-top', `${Math.ceil(this.controls.getBoundingClientRect().bottom + 8)}px`);
  };
  private updateStatus(value: string): void {
    const status = this.controls?.querySelector<HTMLElement>('[data-role="status"]'); if (status) status.textContent = value;
  }
}

function material(scene: Scene, name: string, hex: string, emissive = 0): StandardMaterial {
  const result = new StandardMaterial(`wfh3d-${name}-material`, scene); result.diffuseColor = Color3.FromHexString(hex);
  if (emissive) result.emissiveColor = result.diffuseColor.scale(emissive); result.specularColor = new Color3(.12, .14, .18); return result;
}

function limb(scene: Scene, parent: TransformNode, name: string, x: number, y: number, z: number, skinMaterial: StandardMaterial): Mesh {
  const mesh = CreateCapsule(`wfh3d-character-${name}`, { height: .88, radius: .15 }, scene);
  mesh.parent = parent; mesh.position = new Vector3(x, y, z); mesh.rotation.x = -.32; mesh.material = skinMaterial; return mesh;
}

function markInteraction(mesh: Mesh, interaction: Wfh3dWorldInteraction): void {
  mesh.metadata = { wfh3dInteraction: interaction } satisfies WorldInteractionMetadata;
}

function smoothStep(value: number): number {
  const clamped = Math.min(1, Math.max(0, value)); return clamped * clamped * (3 - 2 * clamped);
}
