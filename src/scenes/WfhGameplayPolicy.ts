export function canApplyWfhKeyboardMovement(
  worldInputEnabled: boolean,
  moving: boolean,
  seated: boolean,
  hasCursorInput: boolean,
): boolean {
  return worldInputEnabled && !moving && !seated && hasCursorInput;
}

export function wfhQaEnabled(development: boolean, directQaMode: boolean, queryFlag: string | null): boolean {
  return development && (directQaMode || queryFlag === '1');
}

export function initialWfhTransientState(): { moving: false; worldInputEnabled: true } {
  return { moving: false, worldInputEnabled: true };
}

export function wfhHudTop(controlsBottom: number): number {
  return Math.max(86, Math.ceil(controlsBottom + 8));
}
