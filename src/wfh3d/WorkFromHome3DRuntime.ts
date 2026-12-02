import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PointerEventTypes,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { TechLifeUiCoordinator } from '../gameplay/coordinator/TechLifeUiCoordinator';
import type { OfficeUiBridge } from '../gameplay/techos/TechOSContract';
import { Wfh3dWorkstationController, type Wfh3dCharacterAnimation } from './Wfh3dWorkstationController';

interface CharacterRig {
  root: TransformNode;
  torso: Mesh;
  head: Mesh;
  leftArm: Mesh;
  rightArm: Mesh;
}

export class WorkFromHome3DRuntime {
  private canvas?: HTMLCanvasElement;
  private controls?: HTMLDivElement;
  private engine?: Engine;
  private scene?: Scene;
  private rig?: CharacterRig;
  private animation: Wfh3dCharacterAnimation = 'seated-idle';
  private elapsed = 0;
  private inputEnabled = true;
  private unregisterBridge?: () => void;
  private unsubscribeController?: () => void;
  private destroyed = false;
  readonly workstation: Wfh3dWorkstationController;

  constructor(private readonly coordinator: TechLifeUiCoordinator) {
    this.workstation = new Wfh3dWorkstationController((command) => coordinator.dispatch(command));
  }

  mount(parent: HTMLElement): void {
    if (this.canvas || this.destroyed) return;
    const canvas = document.createElement('canvas');
    canvas.id = 'wfh3d-canvas';
    canvas.dataset.testid = 'wfh3d-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '3D work from home room. Click the laptop to open TechOS.');
    parent.replaceChildren(canvas);
    this.canvas = canvas;
    this.createControls();

    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, adaptToDeviceRatio: true });
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.035, 0.06, 0.095, 1);
    this.engine = engine;
    this.scene = scene;
    this.buildRoom(scene, canvas);
    this.rig = this.buildCharacter(scene);
    this.bindLaptopInteraction(scene);
    this.registerBridge();
    this.unsubscribeController = this.workstation.subscribe((snapshot) => {
      this.animation = snapshot.animation;
      this.updateStatus(snapshot.status === 'destroyed' ? 'Scene closed' : snapshot.animation === 'typing' ? 'Typing at laptop' : 'Seated and ready');
      this.controls?.setAttribute('data-animation', snapshot.animation);
      this.controls?.setAttribute('data-workstation-status', snapshot.status);
    });
    scene.onBeforeRenderObservable.add(() => this.animateCharacter(engine.getDeltaTime() / 1_000));
    engine.runRenderLoop(() => scene.render());
    window.addEventListener('resize', this.resize);
  }

  async destroy(): Promise<void> {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('resize', this.resize);
    this.unregisterBridge?.();
    this.unsubscribeController?.();
    await this.workstation.destroy();
    this.engine?.stopRenderLoop();
    this.scene?.dispose();
    this.engine?.dispose();
    this.controls?.remove();
    this.canvas?.remove();
    this.controls = undefined;
    this.canvas = undefined;
  }

  private buildRoom(scene: Scene, canvas: HTMLCanvasElement): void {
    const camera = new ArcRotateCamera('wfh3d-camera', -Math.PI / 3.8, Math.PI / 3.1, 9.2, new Vector3(0, 1.25, .35), scene);
    camera.lowerRadiusLimit = camera.upperRadiusLimit = 9.2;
    camera.lowerAlphaLimit = camera.upperAlphaLimit = camera.alpha;
    camera.lowerBetaLimit = camera.upperBetaLimit = camera.beta;
    camera.inputs.clear();
    camera.attachControl(canvas, false);
    new HemisphericLight('wfh3d-ambient', new Vector3(0, 1, 0), scene).intensity = .82;
    const key = new DirectionalLight('wfh3d-key', new Vector3(-.4, -1, -.55), scene);
    key.position = new Vector3(3, 7, 4);
    key.intensity = .72;

    const floor = MeshBuilder.CreateGround('wfh3d-floor', { width: 9, height: 7 }, scene);
    floor.material = material(scene, 'floor', '#24384d');
    const backWall = MeshBuilder.CreateBox('wfh3d-back-wall', { width: 9, height: 4.5, depth: .14 }, scene);
    backWall.position = new Vector3(0, 2.25, 3.5);
    backWall.material = material(scene, 'wall', '#31516b');
    const sideWall = MeshBuilder.CreateBox('wfh3d-side-wall', { width: .14, height: 4.5, depth: 7 }, scene);
    sideWall.position = new Vector3(-4.5, 2.25, 0);
    sideWall.material = backWall.material;
    const rug = MeshBuilder.CreateBox('wfh3d-rug', { width: 5.5, height: .025, depth: 4.5 }, scene);
    rug.position = new Vector3(0, .015, .35);
    rug.material = material(scene, 'rug', '#183047');

    const deskTop = MeshBuilder.CreateBox('wfh3d-desk-top', { width: 4.4, height: .16, depth: 1.3 }, scene);
    deskTop.position = new Vector3(0, 1.12, .2);
    deskTop.material = material(scene, 'desk', '#8a5b3d');
    for (const x of [-1.85, 1.85]) for (const z of [-.25, .65]) {
      const leg = MeshBuilder.CreateBox(`wfh3d-desk-leg-${x}-${z}`, { width: .16, height: 1.08, depth: .16 }, scene);
      leg.position = new Vector3(x, .54, z);
      leg.material = material(scene, `desk-leg-${x}-${z}`, '#503a32');
    }
    const chairSeat = MeshBuilder.CreateBox('wfh3d-chair-seat', { width: 1.1, height: .16, depth: 1 }, scene);
    chairSeat.position = new Vector3(0, .75, 1.8);
    chairSeat.material = material(scene, 'chair', '#182432');
    const chairBack = MeshBuilder.CreateBox('wfh3d-chair-back', { width: 1.1, height: 1.45, depth: .18 }, scene);
    chairBack.position = new Vector3(0, 1.38, 2.22);
    chairBack.material = chairSeat.material;
    const laptopBase = MeshBuilder.CreateBox('wfh3d-laptop-base', { width: 1.45, height: .08, depth: .92 }, scene);
    laptopBase.position = new Vector3(0, 1.25, .18);
    laptopBase.material = material(scene, 'laptop', '#172331');
    laptopBase.metadata = { wfh3dLaptop: true };
    const laptopScreen = MeshBuilder.CreateBox('wfh3d-laptop-screen', { width: 1.45, height: .92, depth: .07 }, scene);
    laptopScreen.position = new Vector3(0, 1.72, .61);
    laptopScreen.rotation.x = -.12;
    laptopScreen.material = laptopBase.material;
    laptopScreen.metadata = { wfh3dLaptop: true };
    const display = MeshBuilder.CreatePlane('wfh3d-laptop-display', { width: 1.25, height: .72 }, scene);
    display.position = new Vector3(0, 1.72, .57);
    display.rotation = new Vector3(.12, Math.PI, 0);
    display.material = material(scene, 'screen', '#53c8dc', .92);
    display.metadata = { wfh3dLaptop: true };

    const shelf = MeshBuilder.CreateBox('wfh3d-shelf', { width: 2.5, height: .12, depth: .45 }, scene);
    shelf.position = new Vector3(-2.6, 2.65, 3.3);
    shelf.material = material(scene, 'shelf', '#9b6c49');
    for (let index = 0; index < 5; index += 1) {
      const book = MeshBuilder.CreateBox(`wfh3d-book-${index}`, { width: .22, height: .65 + index % 2 * .12, depth: .32 }, scene);
      book.position = new Vector3(-3.25 + index * .32, 3.03, 3.18);
      book.material = material(scene, `book-${index}`, ['#d46464', '#5f91d9', '#d6a94f', '#66ad87', '#9a74ca'][index]!);
    }
  }

  private buildCharacter(scene: Scene): CharacterRig {
    const root = new TransformNode('wfh3d-character-root', scene);
    root.position = new Vector3(0, 0, 1.62);
    const torso = MeshBuilder.CreateCapsule('wfh3d-character-torso', { height: 1.25, radius: .38 }, scene);
    torso.parent = root; torso.position.y = 1.55; torso.material = material(scene, 'character-top', '#4f92d1');
    const head = MeshBuilder.CreateSphere('wfh3d-character-head', { diameter: .7, segments: 20 }, scene);
    head.parent = root; head.position.y = 2.36; head.material = material(scene, 'character-skin', '#c88763');
    const hair = MeshBuilder.CreateSphere('wfh3d-character-hair', { diameter: .73, segments: 20, slice: .55 }, scene);
    hair.parent = root; hair.position = new Vector3(0, 2.48, .02); hair.rotation.x = Math.PI; hair.material = material(scene, 'character-hair', '#34261f');
    const leftArm = limb(scene, root, 'left-arm', -.48, 1.65, -.28, '#c88763');
    const rightArm = limb(scene, root, 'right-arm', .48, 1.65, -.28, '#c88763');
    const hips = MeshBuilder.CreateBox('wfh3d-character-bottom', { width: .74, height: .36, depth: .55 }, scene);
    hips.parent = root; hips.position.y = .95; hips.material = material(scene, 'character-bottom', '#293b55');
    for (const x of [-.23, .23]) {
      const thigh = MeshBuilder.CreateCapsule(`wfh3d-character-thigh-${x}`, { height: .85, radius: .17 }, scene);
      thigh.parent = root; thigh.position = new Vector3(x, .74, -.25); thigh.rotation.x = Math.PI / 2; thigh.material = hips.material;
      const shin = MeshBuilder.CreateCapsule(`wfh3d-character-shin-${x}`, { height: .85, radius: .15 }, scene);
      shin.parent = root; shin.position = new Vector3(x, .36, -.62); shin.material = hips.material;
    }
    return { root, torso, head, leftArm, rightArm };
  }

  private bindLaptopInteraction(scene: Scene): void {
    scene.onPointerObservable.add((event) => {
      if (event.type !== PointerEventTypes.POINTERPICK || !this.inputEnabled) return;
      if ((event.pickInfo?.pickedMesh?.metadata as { wfh3dLaptop?: boolean } | undefined)?.wfh3dLaptop) {
        void this.workstation.activateLaptop();
      }
    });
  }

  private registerBridge(): void {
    const bridge: OfficeUiBridge = {
      setInputEnabled: (enabled) => { this.inputEnabled = enabled; this.workstation.setInputEnabled(enabled); },
      focusGame: () => this.canvas?.focus(),
      enterExternalInterview: () => undefined,
      leaveExternalInterview: () => undefined,
      setExternalInterviewPhase: () => undefined,
    };
    this.unregisterBridge = this.coordinator.registerOfficeBridge(bridge);
  }

  private createControls(): void {
    const controls = document.createElement('div');
    controls.id = 'wfh3d-controls';
    controls.innerHTML = '<strong>TECH LIFE · 3D WFH</strong><span data-role="status">Loading room…</span><button type="button" data-action="use-laptop">Use Laptop</button><a href="/">Return to 2D game</a><small>Click the 3D laptop or use the accessible control.</small>';
    document.body.appendChild(controls);
    controls.querySelector<HTMLButtonElement>('[data-action="use-laptop"]')?.addEventListener('click', () => void this.workstation.activateLaptop());
    this.controls = controls;
  }

  private animateCharacter(deltaSeconds: number): void {
    if (!this.rig) return;
    this.elapsed += deltaSeconds;
    const typing = this.animation === 'typing';
    const pulse = Math.sin(this.elapsed * (typing ? 11 : 2.1));
    this.rig.torso.scaling.y = 1 + (typing ? .003 : pulse * .008);
    this.rig.head.rotation.y = typing ? -.05 + Math.sin(this.elapsed * 2.6) * .025 : pulse * .035;
    this.rig.leftArm.rotation.x = typing ? -1.02 + pulse * .12 : -.32 + pulse * .025;
    this.rig.rightArm.rotation.x = typing ? -1.02 - pulse * .12 : -.32 - pulse * .025;
    this.rig.leftArm.rotation.z = -.18;
    this.rig.rightArm.rotation.z = .18;
  }

  private readonly resize = (): void => this.engine?.resize();
  private updateStatus(value: string): void {
    const status = this.controls?.querySelector<HTMLElement>('[data-role="status"]');
    if (status) status.textContent = value;
  }
}

function material(scene: Scene, name: string, hex: string, emissive = 0): StandardMaterial {
  const result = new StandardMaterial(`wfh3d-${name}-material`, scene);
  result.diffuseColor = Color3.FromHexString(hex);
  if (emissive) result.emissiveColor = result.diffuseColor.scale(emissive);
  result.specularColor = new Color3(.12, .14, .18);
  return result;
}

function limb(scene: Scene, parent: TransformNode, name: string, x: number, y: number, z: number, color: string): Mesh {
  const mesh = MeshBuilder.CreateCapsule(`wfh3d-character-${name}`, { height: .88, radius: .15 }, scene);
  mesh.parent = parent; mesh.position = new Vector3(x, y, z); mesh.rotation.x = -.32; mesh.material = material(scene, name, color);
  return mesh;
}
