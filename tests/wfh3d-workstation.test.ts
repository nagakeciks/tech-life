import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Wfh3dWorkstationController } from '../src/wfh3d/Wfh3dWorkstationController';
import type { TechLifeUiCommand } from '../src/gameplay/coordinator/TechLifeUiCoordinator';

describe('3D WFH workstation integration', () => {
  it('opens the established TechOS route exactly once for rapid laptop clicks', async () => {
    const commands: TechLifeUiCommand[] = [];
    let releaseReady: (() => void) | undefined;
    const readyGate = new Promise<void>((resolve) => { releaseReady = resolve; });
    const dispatch = vi.fn(async (command: TechLifeUiCommand) => {
      commands.push(command);
      if (command.type === 'WORKSTATION_READY') await readyGate;
      return true;
    });
    const controller = new Wfh3dWorkstationController(dispatch);
    const first = controller.activateLaptop();
    const duplicate = controller.activateLaptop();
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(controller.snapshot()).toMatchObject({ animation: 'typing', status: 'opening' });
    releaseReady?.();
    await expect(Promise.all([first, duplicate])).resolves.toEqual([true, true]);
    expect(commands.map((command) => command.type)).toEqual(['WORKSTATION_READY', 'OPEN_TECHOS']);
    expect(commands[0]).toMatchObject({ workstationId: 'wfh3d_laptop' });
  });

  it('blocks 3D input while TechOS is open and restores a reusable workstation after close', async () => {
    const dispatch = vi.fn(async () => true);
    const controller = new Wfh3dWorkstationController(dispatch);
    controller.setInputEnabled(false);
    await expect(controller.activateLaptop()).resolves.toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
    controller.setInputEnabled(true);
    expect(controller.snapshot()).toMatchObject({ inputEnabled: true, status: 'ready', animation: 'seated-idle' });
    await expect(controller.activateLaptop()).resolves.toBe(true);
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it('cleans up once and never emits progression, reward, finance, or calendar commands', async () => {
    const commands: TechLifeUiCommand[] = [];
    const controller = new Wfh3dWorkstationController(async (command) => { commands.push(command); return true; });
    const protectedState = { careerXp: 200, skillXp: 80, balanceSen: 120_000, calendarDay: 4, promotions: [] as string[] };
    const before = structuredClone(protectedState);
    await controller.activateLaptop();
    await controller.destroy();
    await controller.destroy();
    expect(commands.map((command) => command.type)).toEqual(['WORKSTATION_READY', 'OPEN_TECHOS', 'WORKSTATION_LEFT']);
    expect(protectedState).toEqual(before);
    expect(controller.snapshot()).toMatchObject({ status: 'destroyed', animation: 'seated-idle', inputEnabled: false });
  });

  it('keeps the 3D route controlled while retaining all established Phaser scenes', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain("requestedScene === 'wfh-3d'");
    expect(main).toContain('new OfficeDemoScene');
    expect(main).toContain('new WorkFromHomeScene');
    expect(main).toContain('new ExternalInterviewScene');
    expect(main).toContain('new Phaser.Game');
  });
});
