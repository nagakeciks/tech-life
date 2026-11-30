import Phaser from 'phaser';
import type { CharacterAnimationManager } from '../characters/CharacterAnimationManager';
import { createCharacter, getCharacterController, type CharacterSprite } from '../characters/CharacterFactory';
import { loadAllCharacters } from '../characters/CharacterRegistry';
import { CHARACTER_IDS, type CharacterId } from '../characters/CharacterTypes';
import type { InterviewSummary } from '../gameplay/repositories/RepositoryContracts';
import type { InterviewPresentationPhase } from '../gameplay/techos/TechOSContract';
import {
  getInterviewRoomTheme,
  INTERVIEW_SCENE_LAYOUT,
  type InterviewSceneSeatLayout,
  type InterviewSceneLayout,
} from '../gameplay/interview/InterviewRoomThemes';
import { getOfficeManifest, loadOfficeAssets, officeTextureKey } from '../office/OfficeAssetRegistry';

const CONFERENCE_TABLE_TEXTURE = 'techlife-interview-conference-table';
const CONFERENCE_TABLE_URL = '/assets/interview/conference_table.png';

interface ExternalInterviewSceneData {
  interview: InterviewSummary;
  playerCharacterId: CharacterId;
}

export class ExternalInterviewScene extends Phaser.Scene {
  private interview?: InterviewSummary;
  private playerCharacterId: CharacterId = 'female_01';
  private interviewerController?: CharacterAnimationManager;
  private playerController?: CharacterAnimationManager;
  private presentationTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super('ExternalInterviewScene');
  }

  init(data: ExternalInterviewSceneData): void {
    this.interview = data.interview;
    this.playerCharacterId = CHARACTER_IDS.includes(data.playerCharacterId) ? data.playerCharacterId : 'female_01';
  }

  preload(): void {
    loadOfficeAssets(this);
    loadAllCharacters(this);
    if (INTERVIEW_SCENE_LAYOUT.table.assetId === 'conference_table') {
      this.load.image(CONFERENCE_TABLE_TEXTURE, CONFERENCE_TABLE_URL);
    }
  }

  create(): void {
    const interview = this.interview;
    if (!interview) throw new Error('External interview scene requires interview metadata.');
    const theme = getInterviewRoomTheme(interview.companyTheme);
    const layout: InterviewSceneLayout = structuredClone(INTERVIEW_SCENE_LAYOUT);
    const graphics = this.add.graphics();

    graphics.fillStyle(theme.wallColor, 1).fillRect(0, 0, 1180, 760);
    graphics.fillStyle(theme.floorColor, 1).fillRect(0, 252, 1180, 508);
    graphics.fillStyle(theme.panelColor, .15).fillRoundedRect(42, 68, 676, 142, 8);
    graphics.lineStyle(3, theme.panelColor, .62).strokeRoundedRect(42, 68, 676, 142, 8);
    graphics.lineStyle(2, theme.panelColor, .22);
    for (let y = 268; y < 760; y += 32) graphics.lineBetween(0, y, 1180, y);
    for (let x = -320; x < 1420; x += 64) graphics.lineBetween(x, 760, x + 390, 252);

    this.add.text(layout.focus.x, 102, interview.companyName.toUpperCase(), {
      fontFamily: 'Inter, sans-serif', fontSize: '25px', fontStyle: 'bold', color: interview.companyTheme === 'startup' ? '#ffd8a8' : '#dff8ff',
      letterSpacing: 4,
    }).setOrigin(.5, 0).setDepth(190);
    this.add.text(layout.focus.x, 148, `${theme.label} · ${interview.positionTitle}`, {
      fontFamily: 'Inter, sans-serif', fontSize: '14px', color: '#b9cbd7',
    }).setOrigin(.5, 0).setDepth(190);

    for (const decor of theme.decor) this.addAsset(decor.assetId, decor.x, decor.y, decor.depth, decor.scale ?? 1);

    // The supplied conference-table PNG already includes all its chairs.
    // Creating layered office chairs as well would result in duplicate furniture.
    const integratedChairs = layout.table.integratedChairs === true;
    const interviewerChair = integratedChairs ? [] : this.createInterviewChair(layout.interviewer);
    const playerChair = integratedChairs ? [] : this.createInterviewChair(layout.player);

    const interviewer = this.createSeatedCharacter(
      interview.interviewerCharacterId,
      layout.interviewer.character.x,
      layout.interviewer.character.y,
      layout.interviewer.character.flipX,
      layout.interviewer.character.depth,
      layout.interviewer.character.scale,
    );
    // A dedicated texture is independent of the 128x128 office atlas frames.
    // Do not apply office-manifest width/108 scaling to this image.
    const table: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite =
      layout.table.assetId === 'conference_table'
        ? this.add.image(layout.table.x, layout.table.y, CONFERENCE_TABLE_TEXTURE)
            .setOrigin(0.5, 0.5)
            .setScale(layout.table.scale)
            .setDepth(layout.table.depth)
        : this.addAsset(layout.table.assetId, layout.table.x, layout.table.y, layout.table.depth, layout.table.scale);
    const player = this.createSeatedCharacter(
      this.playerCharacterId,
      layout.player.character.x,
      layout.player.character.y,
      layout.player.character.flipX,
      layout.player.character.depth,
      layout.player.character.scale,
    );
    this.interviewerController = getCharacterController(interviewer);
    this.playerController = getCharacterController(player);

    this.cameras.main.setBackgroundColor(theme.wallColor);
    this.setPresentationPhase('intro');
    if (import.meta.env.DEV && new URLSearchParams(location.search).get('interviewDebug') === '1') {
      this.installCompositionCalibration(layout, interviewer, player, table, interviewerChair, playerChair);
    }
  }

  setPresentationPhase(phase: InterviewPresentationPhase): void {
    if (!this.interviewerController || !this.playerController) return;
    this.presentationTimer?.remove(false);
    this.playerController.play('typing', true);
    this.playerController.setPaused(true);
    this.interviewerController.play('typing', true);
    this.interviewerController.setPaused(phase === 'idle');
    if (phase !== 'idle') {
      const duration = phase === 'submitting' ? 420 : phase === 'question' ? 720 : 980;
      this.presentationTimer = this.time.delayedCall(duration, () => this.interviewerController?.setPaused(true));
    }
  }

  private addAsset(assetId: string, x: number, y: number, depth: number, scaleMultiplier: number): Phaser.GameObjects.Sprite {
    const manifest = getOfficeManifest(this);
    const asset = manifest.assets.find((candidate) => candidate.assetId === assetId);
    if (!asset) throw new Error(`Interview room references unknown office asset ${assetId}.`);
    return this.add.sprite(x, y, officeTextureKey(asset), asset.frame)
      .setOrigin(asset.origin.x, asset.origin.y)
      .setScale((asset.width / 108) * scaleMultiplier, (asset.height / 108) * scaleMultiplier)
      .setDepth(depth);
  }

  private createInterviewChair(layout: InterviewSceneSeatLayout): Phaser.GameObjects.Sprite[] {
    const { chair } = layout;
    return ([
      ['chair_back', chair.depths.back],
      ['chair_seat', chair.depths.seat],
      ['chair_front', chair.depths.front],
    ] as const).map(([assetId, depth]) => this.addAsset(assetId, chair.x, chair.y, depth, chair.scale)
      .setFlipX(chair.flipX));
  }

  private createSeatedCharacter(
    characterId: string,
    x: number,
    y: number,
    flipX: boolean,
    depth: number,
    scale: number,
  ): CharacterSprite {
    const resolved = CHARACTER_IDS.includes(characterId as CharacterId) ? characterId as CharacterId : 'female_05';
    const sprite = createCharacter(this, resolved, x, y).setScale(scale).setFlipX(flipX).setDepth(depth);
    const controller = getCharacterController(sprite);
    controller.seated = true;
    controller.play('typing', true);
    controller.setPlaybackSpeed(.78);
    return sprite;
  }

  /**
   * Development-only visual calibration. No Codex reruns required: move the
   * table, or move each seated character and its layered chair as one unit.
   * ?interviewDebug=1 enables these controls in a local development build.
   */
  private installCompositionCalibration(
    layout: InterviewSceneLayout,
    interviewer: CharacterSprite,
    player: CharacterSprite,
    table: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite,
    interviewerChair: Phaser.GameObjects.Sprite[],
    playerChair: Phaser.GameObjects.Sprite[],
  ): void {
    type Target = 'table' | 'player' | 'interviewer';
    let target: Target = 'table';
    const marker = this.add.graphics().setDepth(20_000);
    const legend = this.add.text(18, 550, '', {
      fontFamily: 'Consolas, monospace',
      fontSize: '13px',
      color: '#ffffff',
      backgroundColor: '#07131fea',
      padding: { x: 10, y: 8 },
    }).setDepth(20_001);
    const asset = layout.table.assetId === 'conference_table'
      ? undefined
      : getOfficeManifest(this).assets.find((entry) => entry.assetId === layout.table.assetId);
    if (layout.table.assetId !== 'conference_table' && !asset) return;
    // Office sprites use 128px atlas cells and manifest origins; the new table
    // uses a standalone 436x238 texture and centre origin.
    const sourceOriginX = asset ? asset.origin.x * 128 : table.width / 2;
    const sourceOriginY = asset ? asset.origin.y * 128 : table.height / 2;

    const updateTabletop = (): Array<{ x: number; y: number }> => {
      const points = layout.table.tabletop.sourcePolygon.map((p) => ({
        x: table.x + (p.x - sourceOriginX) * table.scaleX,
        y: table.y + (p.y - sourceOriginY) * table.scaleY,
      }));
      const midpoint = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      });
      const [first, second, third, fourth] = points;
      if (!first || !second || !third || !fourth) return points;
      const center = midpoint(midpoint(first, third), midpoint(second, fourth));
      layout.table.tabletop.center = center;
      layout.table.tabletop.playerEdge = midpoint(fourth, first);
      layout.table.tabletop.interviewerEdge = midpoint(second, third);
      return points;
    };

    const redraw = (): void => {
      const tabletop = updateTabletop();
      marker.clear();
      marker.lineStyle(2, 0x38bdf8, 1).strokePoints(tabletop, true);
      marker.lineStyle(2, 0x55e4d4, 1).strokeCircle(table.x, table.y, 6);
      marker.lineStyle(2, 0xfbbf24, 1)
        .strokeCircle(layout.player.chair.seatSurface.x, layout.player.chair.seatSurface.y, 7)
        .strokeCircle(layout.interviewer.chair.seatSurface.x, layout.interviewer.chair.seatSurface.y, 7);
      marker.lineStyle(2, 0x67e8a4, 1)
        .strokeCircle(layout.table.tabletop.playerEdge.x, layout.table.tabletop.playerEdge.y, 5)
        .strokeCircle(layout.table.tabletop.interviewerEdge.x, layout.table.tabletop.interviewerEdge.y, 5);
      legend.setText([
        `INTERVIEW CALIBRATION | Selected: ${target.toUpperCase()}`,
        `1 Table   2 Player (and chair anchor)   3 Interviewer (and chair anchor)`,
        `Arrows move (Shift: 8px) | [ / ] resize table | C export JSON`,
        `Table x:${Math.round(table.x)} y:${Math.round(table.y)} scale:${layout.table.scale.toFixed(2)}`,
        `Player chair x:${layout.player.chair.x} y:${layout.player.chair.y}`,
        `Interviewer chair x:${layout.interviewer.chair.x} y:${layout.interviewer.chair.y}`,
      ].join('\n'));
    };

    const moveGroup = (who: 'player' | 'interviewer', dx: number, dy: number): void => {
      const seat = layout[who];
      const char = who === 'player' ? player : interviewer;
      const chairSprites = who === 'player' ? playerChair : interviewerChair;
      seat.chair.x += dx;
      seat.chair.y += dy;
      seat.chair.seatSurface.x += dx;
      seat.chair.seatSurface.y += dy;
      seat.character.x += dx;
      seat.character.y += dy;
      seat.character.seatedBodyAnchor.x += dx;
      seat.character.seatedBodyAnchor.y += dy;
      char.setPosition(seat.character.x, seat.character.y);
      for (const piece of chairSprites) piece.setPosition(seat.chair.x, seat.chair.y);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      const source = event.target as HTMLElement | null;
      if (source?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const key = event.key.toLowerCase();
      if (key === '1') target = 'table';
      else if (key === '2') target = 'player';
      else if (key === '3') target = 'interviewer';
      else if (key === 'c') {
        console.log('[Tech Life interview calibration - copy these values into InterviewRoomThemes.ts]', JSON.stringify({
          table: layout.table,
          player: layout.player,
          interviewer: layout.interviewer,
        }, null, 2));
      } else if (key === '[' || key === ']') {
        if (target === 'table') {
          layout.table.scale = Math.round(Math.max(.7, Math.min(2.2,
            layout.table.scale + (key === ']' ? .05 : -.05))) * 100) / 100;
          if (asset) {
            table.setScale((asset.width / 108) * layout.table.scale, (asset.height / 108) * layout.table.scale);
          } else {
            table.setScale(layout.table.scale);
          }
        }
      } else if (key.startsWith('arrow')) {
        const step = event.shiftKey ? 8 : 2;
        const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
        const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
        if (dx === 0 && dy === 0) return;
        if (target === 'table') {
          layout.table.x += dx;
          layout.table.y += dy;
          table.setPosition(layout.table.x, layout.table.y);
        } else moveGroup(target, dx, dy);
      } else return;
      event.preventDefault();
      redraw();
    };

    this.input.keyboard?.on('keydown', onKeyDown);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown', onKeyDown);
    });
    redraw();
  }
}
