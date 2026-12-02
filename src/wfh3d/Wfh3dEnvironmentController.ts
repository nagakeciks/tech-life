export type Wfh3dLightingPreset = 'daytime' | 'working' | 'evening';

export interface Wfh3dLightingValues {
  ambientIntensity: number;
  keyIntensity: number;
  deskIntensity: number;
  screenEmission: number;
  clearRed: number;
  clearGreen: number;
  clearBlue: number;
}

const PRESETS: Readonly<Record<Wfh3dLightingPreset, Readonly<Wfh3dLightingValues>>> = {
  daytime: { ambientIntensity: .98, keyIntensity: .86, deskIntensity: .16, screenEmission: .54, clearRed: .045, clearGreen: .08, clearBlue: .12 },
  working: { ambientIntensity: .72, keyIntensity: .62, deskIntensity: .78, screenEmission: .92, clearRed: .03, clearGreen: .052, clearBlue: .085 },
  evening: { ambientIntensity: .4, keyIntensity: .3, deskIntensity: 1.18, screenEmission: .7, clearRed: .025, clearGreen: .03, clearBlue: .065 },
};

export function isWfh3dLightingPreset(value: unknown): value is Wfh3dLightingPreset {
  return value === 'daytime' || value === 'working' || value === 'evening';
}

export class Wfh3dEnvironmentController {
  private selectedValue: Wfh3dLightingPreset;
  private readonly currentValue: Wfh3dLightingValues;

  constructor(initial: Wfh3dLightingPreset = 'working') {
    this.selectedValue = isWfh3dLightingPreset(initial) ? initial : 'working';
    this.currentValue = { ...PRESETS[this.selectedValue] };
  }

  selected(): Wfh3dLightingPreset { return this.selectedValue; }

  values(): Readonly<Wfh3dLightingValues> { return this.currentValue; }

  select(value: unknown): boolean {
    if (!isWfh3dLightingPreset(value)) return false;
    this.selectedValue = value;
    return true;
  }

  update(deltaSeconds: number, reducedMotion = false): Readonly<Wfh3dLightingValues> {
    const target = PRESETS[this.selectedValue];
    const blend = reducedMotion ? 1 : Math.min(1, Math.max(0, deltaSeconds) / .55);
    for (const key of Object.keys(target) as Array<keyof Wfh3dLightingValues>) {
      this.currentValue[key] += (target[key] - this.currentValue[key]) * blend;
    }
    return this.currentValue;
  }
}
