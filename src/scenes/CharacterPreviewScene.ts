import Phaser from 'phaser';
import { createCharacter, getCharacterController } from '../characters/CharacterFactory';
import { createAllCharacterAnimations, loadAllCharacters } from '../characters/CharacterRegistry';
import {
  CHARACTER_ANIMATION_NAMES,
  CHARACTER_IDS
} from '../characters/CharacterTypes';
import type {
  CharacterAnimationName,
  CharacterId
} from '../characters/CharacterTypes';
import type { CharacterSprite } from '../characters/CharacterFactory';

const STANDING_REPAIR_IDS = new Set<CharacterId>(['female_01', 'female_02', 'female_03', 'female_04']);

export class CharacterPreviewScene extends Phaser.Scene {
  private sprites = new Map<CharacterId, CharacterSprite>();
  private labels = new Map<CharacterId, Phaser.GameObjects.Text>();
  private selectedId: CharacterId = 'male_01';
  private selectedAnimation: CharacterAnimationName = 'idle_se';
  private paused = false;
  private showBounds = true;
  private showOrigins = true;
  private showAll = true;
  private showCheckerboard = false;
  private compareRepair = false;
  private compareStandingRepair = false;
  private overlay?: Phaser.GameObjects.Graphics;
  private checkerboard?: Phaser.GameObjects.Graphics;
  private comparisonContainer?: Phaser.GameObjects.Container;
  private comparisonOriginal?: Phaser.GameObjects.Sprite;
  private comparisonCandidate?: Phaser.GameObjects.Sprite;
  private comparisonOriginalLabel?: Phaser.GameObjects.Text;
  private comparisonCandidateLabel?: Phaser.GameObjects.Text;
  private comparisonFurniture: Phaser.GameObjects.Graphics[] = [];
  private status?: HTMLSpanElement;
  private controls?: HTMLDivElement;

  constructor() {
    super('CharacterPreviewScene');
  }

  preload(): void {
    loadAllCharacters(this);
    CHARACTER_IDS.forEach((characterId) => {
      this.load.spritesheet(`original_${characterId}`, `/repair-previews/${characterId}/spritesheet-original.png`, {
        frameWidth: 64,
        frameHeight: 64
      });
    });
    STANDING_REPAIR_IDS.forEach((characterId) => {
      this.load.spritesheet(`preaudit_${characterId}`, `/animation-audit/${characterId}/spritesheet-pre-audit.png`, {
        frameWidth: 64,
        frameHeight: 64
      });
      this.load.spritesheet(`standing_candidate_${characterId}`, `/animation-audit/${characterId}/spritesheet-candidate.png`, {
        frameWidth: 64,
        frameHeight: 64
      });
    });
  }

  create(): void {
    createAllCharacterAnimations(this);
    this.createOriginalAnimations();
    this.createStandingRepairAnimations();
    this.drawOfficeBackdrop();
    this.createCheckerboard();
    this.overlay = this.add.graphics().setDepth(10000);

    CHARACTER_IDS.forEach((characterId, index) => {
      const column = index % 5;
      const row = Math.floor(index / 5);
      const x = 145 + column * 220;
      const y = 330 + row * 270;
      const sprite = createCharacter(this, characterId, x, y).setScale(1.7);
      sprite.setInteractive({ useHandCursor: true });
      sprite.on(Phaser.Input.Events.POINTER_DOWN, () => this.selectCharacter(characterId));
      const label = this.add.text(x, y + 26, characterId, {
        fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
        fontSize: '15px',
        color: '#e2e8f0',
        backgroundColor: '#172033',
        padding: { x: 7, y: 4 }
      }).setOrigin(0.5, 0).setDepth(9000);
      this.sprites.set(characterId, sprite);
      this.labels.set(characterId, label);
    });

    this.createRepairComparison();

    this.createControls();
    this.selectCharacter(this.selectedId);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.controls?.remove());
  }

  update(): void {
    this.drawOverlays();
    const comparing = this.compareRepair || this.compareStandingRepair;
    const selected = comparing ? this.comparisonCandidate : this.sprites.get(this.selectedId);
    const frame = selected?.anims.currentFrame?.textureFrame ?? '-';
    if (this.status) {
      const prefix = comparing ? 'comparison' : this.selectedId;
      this.status.textContent = `${prefix} · ${this.selectedAnimation} · frame ${String(frame)}`;
    }
    if (!comparing) {
      this.labels.forEach((label, id) => {
        const sprite = this.sprites.get(id);
        const currentFrame = sprite?.anims.currentFrame?.textureFrame ?? '-';
        label.setText(`${id}\n${this.selectedAnimation} · f${String(currentFrame)} · PASS`);
      });
    }
  }

  private drawOfficeBackdrop(): void {
    this.cameras.main.setBackgroundColor('#111827');
    const floor = this.add.graphics().setDepth(-100);
    floor.fillStyle(0x293548, 1).fillRoundedRect(45, 116, 1090, 615, 18);
    floor.lineStyle(1, 0x3c4a60, 0.65);
    for (let x = 45; x <= 1135; x += 48) floor.lineBetween(x, 116, x, 731);
    for (let y = 116; y <= 731; y += 48) floor.lineBetween(45, y, 1135, y);
    floor.fillStyle(0x203047, 1).fillRoundedRect(70, 148, 1040, 74, 10);
    floor.fillStyle(0x475569, 1);
    for (let index = 0; index < 5; index += 1) {
      floor.fillRoundedRect(88 + index * 220, 178, 114, 20, 6);
      floor.fillRoundedRect(88 + index * 220, 448, 114, 20, 6);
    }
    this.add.text(590, 129, 'TECH LIFE · CHARACTER ANIMATION QA', {
      fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
      fontSize: '18px',
      color: '#93c5fd'
    }).setOrigin(0.5, 0).setDepth(9000);
  }

  private createCheckerboard(): void {
    const checkerboard = this.add.graphics().setDepth(-95).setVisible(false);
    const size = 24;
    for (let y = 116; y < 731; y += size) {
      for (let x = 45; x < 1135; x += size) {
        const light = ((x - 45) / size + (y - 116) / size) % 2 === 0;
        checkerboard.fillStyle(light ? 0x344155 : 0x263246, 1);
        checkerboard.fillRect(x, y, size, size);
      }
    }
    this.checkerboard = checkerboard;
  }

  private createOriginalAnimations(): void {
    const definitions: Array<{ key: 'sit_down' | 'typing'; start: number; end: number; frameRate: number; repeat: number }> = [
      { key: 'sit_down', start: 48, end: 55, frameRate: 8, repeat: 0 },
      { key: 'typing', start: 56, end: 63, frameRate: 6, repeat: -1 }
    ];
    CHARACTER_IDS.forEach((characterId) => {
      definitions.forEach((definition) => {
        const key = `original_${characterId}_${definition.key}`;
        if (this.anims.exists(key)) return;
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(`original_${characterId}`, {
            start: definition.start,
            end: definition.end
          }),
          frameRate: definition.frameRate,
          repeat: definition.repeat
        });
      });
    });
  }

  private createStandingRepairAnimations(): void {
    const definitions = [
      { key: 'talking', start: 64, end: 71, frameRate: 6, repeat: -1 },
      { key: 'drink_coffee', start: 72, end: 79, frameRate: 6, repeat: 0 }
    ] as const;
    STANDING_REPAIR_IDS.forEach((characterId) => {
      definitions.forEach((definition) => {
        ['preaudit', 'standing_candidate'].forEach((prefix) => {
          const key = `${prefix}_${characterId}_${definition.key}`;
          if (this.anims.exists(key)) return;
          this.anims.create({
            key,
            frames: this.anims.generateFrameNumbers(`${prefix}_${characterId}`, {
              start: definition.start,
              end: definition.end
            }),
            frameRate: definition.frameRate,
            repeat: definition.repeat
          });
        });
      });
    });
  }

  private createRepairComparison(): void {
    const root = this.add.container(0, 0).setDepth(9500).setVisible(false);
    const original = this.createWorkstationPreview(360, 555, 'ORIGINAL · FLOOR-SITTING', 'original_male_01', false);
    const candidate = this.createWorkstationPreview(820, 555, 'CORRECTED · CHAIR-SEATED', 'character_male_01', true);
    root.add([original.container, candidate.container]);
    this.comparisonContainer = root;
    this.comparisonOriginal = original.sprite;
    this.comparisonCandidate = candidate.sprite;
    this.comparisonOriginalLabel = original.label;
    this.comparisonCandidateLabel = candidate.label;
    this.comparisonFurniture = [...original.furniture, ...candidate.furniture];
  }

  private createWorkstationPreview(
    x: number,
    y: number,
    label: string,
    texture: string,
    corrected: boolean
  ): { container: Phaser.GameObjects.Container; sprite: Phaser.GameObjects.Sprite; label: Phaser.GameObjects.Text; furniture: Phaser.GameObjects.Graphics[] } {
    const container = this.add.container(x, y);
    const back = this.add.graphics();
    back.fillStyle(0x334155, 1).fillRoundedRect(-40, -125, 80, 83, 12);
    back.fillStyle(0x475569, 1).fillRoundedRect(-48, -50, 96, 18, 7);
    back.lineStyle(4, 0x1e293b, 1).lineBetween(0, -35, 0, 7);
    back.lineBetween(-36, 7, 36, 7).lineBetween(-25, 7, -38, 20).lineBetween(25, 7, 38, 20);
    const monitor = this.add.graphics();
    monitor.fillStyle(0x0f172a, 1).fillRoundedRect(50, -174, 92, 64, 6);
    monitor.fillStyle(0x60a5fa, 0.32).fillRoundedRect(57, -167, 78, 49, 3);
    monitor.fillStyle(0x334155, 1).fillRect(93, -110, 8, 24).fillRect(76, -88, 42, 6);
    const sprite = this.add.sprite(0, 0, texture, 48).setOrigin(0.5, 1).setScale(3);
    const baseline = this.add.graphics();
    baseline.lineStyle(3, 0x64748b, 0.9).lineBetween(-92, 1, 92, 1);
    const desk = this.add.graphics();
    desk.fillStyle(0x8b5e3c, 1).fillRoundedRect(-132, -92, 264, 22, 5);
    desk.fillStyle(0x5c3b28, 1).fillRect(-118, -70, 15, 91).fillRect(103, -70, 15, 91);
    desk.lineStyle(4, 0x3f2a1e, 1).strokeRoundedRect(-132, -92, 264, 22, 5);
    const labelText = this.add.text(0, 40, label, {
      fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
      fontSize: '17px',
      color: corrected ? '#86efac' : '#fca5a5',
      backgroundColor: '#111827',
      padding: { x: 8, y: 5 }
    }).setOrigin(0.5, 0);
    container.add([back, monitor, baseline, sprite, desk, labelText]);
    return { container, sprite, label: labelText, furniture: [back, monitor, desk] };
  }

  private createControls(): void {
    const controls = document.createElement('div');
    controls.id = 'qa-controls';
    controls.innerHTML = `
      <label>Character <select data-role="character"></select></label>
      <label>Animation <select data-role="animation"></select></label>
      <button type="button" data-role="play">Play</button>
      <button type="button" data-role="pause">Pause</button>
      <label>Speed <input data-role="speed" type="range" min="0.25" max="3" step="0.25" value="1" /> <output data-role="speed-output">1×</output></label>
      <label><input data-role="bounds" type="checkbox" checked /> Frame boundary</label>
      <label><input data-role="origin" type="checkbox" checked /> Origin</label>
      <label><input data-role="all" type="checkbox" checked /> Show all 10</label>
      <label><input data-role="checkerboard" type="checkbox" /> Checkerboard</label>
      <label><input data-role="compare" type="checkbox" /> Compare seated repair</label>
      <label><input data-role="compare-standing" type="checkbox" /> Compare standing-action repair</label>
      <span id="qa-status"></span>
    `;
    document.body.appendChild(controls);
    this.controls = controls;
    this.status = controls.querySelector('#qa-status') ?? undefined;

    const characterSelect = controls.querySelector<HTMLSelectElement>('[data-role="character"]');
    const animationSelect = controls.querySelector<HTMLSelectElement>('[data-role="animation"]');
    const speed = controls.querySelector<HTMLInputElement>('[data-role="speed"]');
    const speedOutput = controls.querySelector<HTMLOutputElement>('[data-role="speed-output"]');
    if (!characterSelect || !animationSelect || !speed || !speedOutput) return;

    CHARACTER_IDS.forEach((characterId) => characterSelect.add(new Option(characterId, characterId)));
    CHARACTER_ANIMATION_NAMES.forEach((animation) => animationSelect.add(new Option(animation, animation)));
    characterSelect.value = this.selectedId;
    animationSelect.value = this.selectedAnimation;
    characterSelect.addEventListener('change', () => this.selectCharacter(characterSelect.value as CharacterId));
    animationSelect.addEventListener('change', () => {
      this.selectedAnimation = animationSelect.value as CharacterAnimationName;
      this.playSelectedAnimation();
    });
    controls.querySelector<HTMLButtonElement>('[data-role="play"]')?.addEventListener('click', () => {
      this.paused = false;
      this.playSelectedAnimation();
    });
    controls.querySelector<HTMLButtonElement>('[data-role="pause"]')?.addEventListener('click', () => {
      this.paused = !this.paused;
      if (this.compareRepair || this.compareStandingRepair) {
        if (this.paused) {
          this.comparisonOriginal?.anims.pause();
          this.comparisonCandidate?.anims.pause();
        } else {
          this.comparisonOriginal?.anims.resume();
          this.comparisonCandidate?.anims.resume();
        }
        return;
      }
      const selected = this.sprites.get(this.selectedId);
      if (selected) getCharacterController(selected).setPaused(this.paused);
    });
    speed.addEventListener('input', () => {
      const multiplier = Number(speed.value);
      speedOutput.value = `${multiplier}×`;
      if (this.compareRepair || this.compareStandingRepair) {
        if (this.comparisonOriginal) this.comparisonOriginal.anims.timeScale = multiplier;
        if (this.comparisonCandidate) this.comparisonCandidate.anims.timeScale = multiplier;
        return;
      }
      const selected = this.sprites.get(this.selectedId);
      if (selected) getCharacterController(selected).setPlaybackSpeed(multiplier);
    });
    controls.querySelector<HTMLInputElement>('[data-role="bounds"]')?.addEventListener('change', (event) => {
      this.showBounds = (event.currentTarget as HTMLInputElement).checked;
    });
    controls.querySelector<HTMLInputElement>('[data-role="origin"]')?.addEventListener('change', (event) => {
      this.showOrigins = (event.currentTarget as HTMLInputElement).checked;
    });
    controls.querySelector<HTMLInputElement>('[data-role="all"]')?.addEventListener('change', (event) => {
      this.showAll = (event.currentTarget as HTMLInputElement).checked;
      this.updateVisibility();
    });
    controls.querySelector<HTMLInputElement>('[data-role="checkerboard"]')?.addEventListener('change', (event) => {
      this.showCheckerboard = (event.currentTarget as HTMLInputElement).checked;
      this.checkerboard?.setVisible(this.showCheckerboard);
    });
    controls.querySelector<HTMLInputElement>('[data-role="compare"]')?.addEventListener('change', (event) => {
      this.compareRepair = (event.currentTarget as HTMLInputElement).checked;
      if (this.compareRepair) {
        this.compareStandingRepair = false;
        const standingCompare = controls.querySelector<HTMLInputElement>('[data-role="compare-standing"]');
        if (standingCompare) standingCompare.checked = false;
        if (this.selectedAnimation !== 'sit_down' && this.selectedAnimation !== 'typing') {
          this.selectedAnimation = 'sit_down';
          animationSelect.value = this.selectedAnimation;
        }
      }
      this.updateVisibility();
      this.playSelectedAnimation();
    });
    controls.querySelector<HTMLInputElement>('[data-role="compare-standing"]')?.addEventListener('change', (event) => {
      this.compareStandingRepair = (event.currentTarget as HTMLInputElement).checked;
      if (this.compareStandingRepair) {
        this.compareRepair = false;
        const seatedCompare = controls.querySelector<HTMLInputElement>('[data-role="compare"]');
        if (seatedCompare) seatedCompare.checked = false;
        if (!STANDING_REPAIR_IDS.has(this.selectedId)) {
          this.selectedId = 'female_01';
          characterSelect.value = this.selectedId;
        }
        if (this.selectedAnimation !== 'talking' && this.selectedAnimation !== 'drink_coffee') {
          this.selectedAnimation = 'talking';
          animationSelect.value = this.selectedAnimation;
        }
      }
      this.updateVisibility();
      this.playSelectedAnimation();
    });
  }

  private selectCharacter(characterId: CharacterId): void {
    this.selectedId = characterId;
    const characterSelect = this.controls?.querySelector<HTMLSelectElement>('[data-role="character"]');
    if (characterSelect) characterSelect.value = characterId;
    this.labels.forEach((label, id) => label.setColor(id === characterId ? '#38bdf8' : '#e2e8f0'));
    this.updateVisibility();
    this.playSelectedAnimation();
  }

  private playSelectedAnimation(): void {
    if (this.compareRepair || this.compareStandingRepair) {
      this.playComparisonAnimation();
      return;
    }
    const selected = this.sprites.get(this.selectedId);
    if (!selected) return;
    const controller = getCharacterController(selected);
    if (controller.seated && this.selectedAnimation !== 'typing' && this.selectedAnimation !== 'sit_down') {
      void controller.standUp().then(() => controller.play(this.selectedAnimation, true));
    } else {
      controller.play(this.selectedAnimation, true);
    }
    controller.setPaused(this.paused);
  }

  private updateVisibility(): void {
    const comparing = this.compareRepair || this.compareStandingRepair;
    this.sprites.forEach((sprite, id) => sprite.setVisible(!comparing && (this.showAll || id === this.selectedId)));
    this.labels.forEach((label, id) => label.setVisible(!comparing && (this.showAll || id === this.selectedId)));
    this.comparisonContainer?.setVisible(comparing);
  }

  private playComparisonAnimation(): void {
    if (!this.comparisonOriginal || !this.comparisonCandidate) return;
    if (this.compareStandingRepair) {
      const animation = this.selectedAnimation === 'drink_coffee' ? 'drink_coffee' : 'talking';
      const changed = STANDING_REPAIR_IDS.has(this.selectedId);
      this.comparisonFurniture.forEach((object) => object.setVisible(false));
      this.comparisonOriginal.setTexture(changed ? `preaudit_${this.selectedId}` : `character_${this.selectedId}`);
      this.comparisonCandidate.setTexture(changed ? `standing_candidate_${this.selectedId}` : `character_${this.selectedId}`);
      this.comparisonOriginalLabel?.setText(`ORIGINAL ${this.selectedId} · ${changed ? 'FLOOR-POSE' : 'PRESERVED'}`);
      this.comparisonCandidateLabel?.setText(`CANDIDATE ${this.selectedId} · ${changed ? 'STANDING' : 'PRESERVED'}`);
      this.comparisonOriginal.play(changed ? `preaudit_${this.selectedId}_${animation}` : `${this.selectedId}_${animation}`, true);
      this.comparisonCandidate.play(changed ? `standing_candidate_${this.selectedId}_${animation}` : `${this.selectedId}_${animation}`, true);
      this.syncComparisonPlayback();
      return;
    }
    const animation = this.selectedAnimation === 'typing' ? 'typing' : 'sit_down';
    this.comparisonFurniture.forEach((object) => object.setVisible(true));
    this.comparisonOriginal.setTexture(`original_${this.selectedId}`);
    this.comparisonCandidate.setTexture(`character_${this.selectedId}`);
    this.comparisonOriginalLabel?.setText(`ORIGINAL ${this.selectedId} · FLOOR-SITTING`);
    this.comparisonCandidateLabel?.setText(`CORRECTED ${this.selectedId} · CHAIR-SEATED`);
    this.comparisonOriginal.play(`original_${this.selectedId}_${animation}`, true);
    this.comparisonCandidate.play(`${this.selectedId}_${animation}`, true);
    this.syncComparisonPlayback();
  }

  private syncComparisonPlayback(): void {
    if (!this.comparisonOriginal || !this.comparisonCandidate) return;
    this.comparisonOriginal.anims.timeScale = this.sprites.get(this.selectedId)?.anims.timeScale ?? 1;
    this.comparisonCandidate.anims.timeScale = this.comparisonOriginal.anims.timeScale;
    if (this.paused) {
      this.comparisonOriginal.anims.pause();
      this.comparisonCandidate.anims.pause();
    }
  }

  private drawOverlays(): void {
    if (!this.overlay) return;
    this.overlay.clear();
    this.sprites.forEach((sprite, id) => {
      if (!sprite.visible || this.compareRepair || this.compareStandingRepair) return;
      const selected = id === this.selectedId;
      if (this.showBounds) {
        this.overlay?.lineStyle(selected ? 2 : 1, selected ? 0x38bdf8 : 0x94a3b8, selected ? 1 : 0.5);
        this.overlay?.strokeRect(
          sprite.x - 32 * sprite.scaleX,
          sprite.y - 64 * sprite.scaleY,
          64 * sprite.scaleX,
          64 * sprite.scaleY
        );
      }
      if (this.showOrigins) {
        this.overlay?.lineStyle(1, selected ? 0xfbbf24 : 0xf59e0b, 1);
        this.overlay?.lineBetween(sprite.x - 6, sprite.y, sprite.x + 6, sprite.y);
        this.overlay?.lineBetween(sprite.x, sprite.y - 6, sprite.x, sprite.y + 6);
      }
    });
  }
}
