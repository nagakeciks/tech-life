import Phaser from 'phaser';
import './ui/techlife-ui.css';
import { CharacterPreviewScene } from './scenes/CharacterPreviewScene';
import { OfficeDemoScene } from './scenes/OfficeDemoScene';
import { SeatingCalibrationScene } from './scenes/SeatingCalibrationScene';
import { WorkstationPerspectiveScene } from './scenes/WorkstationPerspectiveScene';
import { ExternalInterviewScene } from './scenes/ExternalInterviewScene';
import { WorkFromHomeScene } from './scenes/WorkFromHomeScene';
import { createTechLifeApplication } from './gameplay/TechLifeApplication';

const requestedScene = new URLSearchParams(window.location.search).get('scene');
const techLifeApplication = requestedScene ? undefined : await createTechLifeApplication();
const scenes = requestedScene === 'characters'
  ? [new CharacterPreviewScene()]
  : requestedScene === 'workstations'
    ? [new WorkstationPerspectiveScene()]
  : requestedScene === 'seating'
    ? [new SeatingCalibrationScene()]
    : import.meta.env.DEV && requestedScene === 'wfh-qa'
      ? [new WorkFromHomeScene(undefined, true)]
    : [new OfficeDemoScene(techLifeApplication?.coordinator), new WorkFromHomeScene(techLifeApplication?.coordinator), new ExternalInterviewScene()];

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'app',
  width: 1180,
  height: 760,
  backgroundColor: '#111827',
  pixelArt: true,
  roundPixels: true,
  render: {
    antialias: false,
    antialiasGL: false,
    pixelArt: true,
    roundPixels: true
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: scenes
};

new Phaser.Game(config);

window.addEventListener('pagehide', () => techLifeApplication?.destroy(), { once: true });
