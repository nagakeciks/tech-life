import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { CareerProfileView } from '../src/gameplay/careers/CareerApiClient';
import type { TechLifeUiState } from '../src/gameplay/coordinator/TechLifeUiCoordinator';
import type { FinanceOverviewView } from '../src/gameplay/finance/FinanceApiClient';
import { Wfh3dActivityController } from '../src/wfh3d/Wfh3dActivityController';
import { Wfh3dEnvironmentController } from '../src/wfh3d/Wfh3dEnvironmentController';
import { Wfh3dStatusController } from '../src/wfh3d/Wfh3dStatusController';

describe('3D WFH daily-life activity controller', () => {
  it('runs a repeat-safe coffee break and returns deterministically to idle', () => {
    const controller = new Wfh3dActivityController();
    expect(controller.beginCoffee()).toBe(true);
    expect(controller.beginCoffee()).toBe(false);
    expect(controller.snapshot()).toMatchObject({ activity: 'coffee_break', worldInputEnabled: false });
    controller.update(1.6);
    expect(controller.coffeeProgress()).toBeCloseTo(.5);
    controller.update(1.6);
    expect(controller.snapshot().activity).toBe('seated_idle');
    expect(controller.beginCoffee()).toBe(true);
  });

  it('enforces one activity source across laptop, TechOS, phone, coffee, and customization', () => {
    const controller = new Wfh3dActivityController();
    expect(controller.beginTyping()).toBe(true);
    expect(controller.canInteract('phone')).toBe(false);
    controller.syncUi('TECHOS', false);
    expect(controller.snapshot()).toEqual({ activity: 'typing', uiMode: 'TECHOS', worldInputEnabled: false });
    controller.syncUi('OFFICE', true);
    expect(controller.beginCustomization()).toBe(true);
    expect(controller.beginCoffee()).toBe(false);
    controller.finishCustomization();
    expect(controller.beginCoffee(true)).toBe(true);
    controller.syncUi('INBOX', false);
    expect(controller.snapshot()).toMatchObject({ activity: 'seated_idle', worldInputEnabled: false });
  });

  it('cancels safely and cannot restart after disposal', () => {
    const controller = new Wfh3dActivityController();
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.beginCoffee();
    controller.cancel();
    expect(controller.state()).toBe('seated_idle');
    controller.dispose();
    controller.dispose();
    expect(controller.state()).toBe('disposed');
    expect(controller.beginCoffee()).toBe(false);
  });
});

describe('3D WFH deterministic environment controller', () => {
  it('smoothly transitions among allow-listed presets and rejects invalid input', () => {
    const controller = new Wfh3dEnvironmentController('working');
    const initial = { ...controller.values() };
    expect(controller.select('evening')).toBe(true);
    const partial = { ...controller.update(.275) };
    expect(partial.ambientIntensity).toBeLessThan(initial.ambientIntensity);
    expect(partial.ambientIntensity).toBeGreaterThan(.4);
    controller.update(.55);
    expect(controller.values().ambientIntensity).toBeCloseTo(.4);
    expect(controller.select('trusted-calendar-night')).toBe(false);
    expect(controller.selected()).toBe('evening');
  });

  it('uses reduced-motion transitions without animation drift', () => {
    const controller = new Wfh3dEnvironmentController('daytime');
    controller.select('working');
    expect(controller.update(.001, true).ambientIntensity).toBe(.72);
  });
});

describe('3D WFH trusted status projection', () => {
  const profile = {
    employmentStatus: 'employed',
    currentEmployment: { positionTitle: 'IT Support Engineer' },
    employmentHistory: [], applications: [], completedInterviews: 1,
    workAvailability: { workScenariosAvailable: true, dotnetScenariosAvailable: false, message: 'Ready' },
  } as CareerProfileView;
  const finance = {
    calendar: {
      current: { label: 'Monday, 8 March 2027', isWorkday: true, isPayday: false },
    },
  } as FinanceOverviewView;

  it('combines existing career, finance, assignment, and unread sources without inventing state', async () => {
    const services = { careers: { getProfile: vi.fn(async () => profile) }, finance: { getOverview: vi.fn(async () => finance) } };
    const controller = new Wfh3dStatusController(services);
    controller.setUnread(4.9);
    controller.setCoordinatorState({
      mode: 'OFFICE', selectedTechOSApp: 'tasks', techOSMinimized: false,
      activeAssignment: { id: 'assignment-1', notificationId: 'notice-1', title: 'Restore VPN access', category: 'Networking', status: 'in_progress' },
    } as TechLifeUiState);
    await controller.refresh();
    expect(controller.snapshot()).toEqual({
      loadState: 'ready', dateLabel: 'Monday, 8 March 2027', employmentLabel: 'IT Support Engineer',
      assignmentLabel: 'Restore VPN access · in progress', workdayLabel: 'Workday', unreadCount: 4,
    });
    expect(services.careers.getProfile).toHaveBeenCalledTimes(1);
    expect(services.finance.getOverview).toHaveBeenCalledTimes(1);
  });

  it('fails safely when either or both trusted services are unavailable', async () => {
    const controller = new Wfh3dStatusController({
      careers: { getProfile: async () => { throw new Error('offline'); } },
      finance: { getOverview: async () => finance },
    });
    await controller.refresh();
    expect(controller.snapshot()).toMatchObject({ loadState: 'partial', employmentLabel: 'Employment unavailable', dateLabel: 'Monday, 8 March 2027' });
    controller.dispose();
  });

  it('starts in an explicit loading state and exposes no fabricated progress', () => {
    const controller = new Wfh3dStatusController({
      careers: { getProfile: async () => profile }, finance: { getOverview: async () => finance },
    });
    expect(controller.snapshot()).toEqual({
      loadState: 'loading', dateLabel: 'Loading trusted date…', employmentLabel: 'Loading employment…',
      assignmentLabel: 'No active assignment', workdayLabel: 'Loading workday…', unreadCount: 0,
    });
    controller.setUnread(Number.NaN);
    expect(controller.snapshot().unreadCount).toBe(0);
  });
});

describe('3D WFH daily-life integration boundaries', () => {
  it('keeps all Phase 8.3 objects procedural and routes phone/laptop through established coordinators', () => {
    const runtime = readFileSync('src/wfh3d/WorkFromHome3DRuntime.ts', 'utf8');
    expect(runtime).toContain("markInteraction(body, 'coffee')");
    expect(runtime).toContain("markInteraction(body, 'phone')");
    expect(runtime).toContain("this.coordinator.dispatch({ type: 'OPEN_INBOX' })");
    expect(runtime).toContain('this.workstation.activateLaptop()');
    expect(runtime).toContain("event.type === 'TRUSTED_DATA_REFRESHED'");
    expect(runtime).toContain('void this.status.refresh()');
    expect(runtime).not.toMatch(/\.glb|SceneLoader|ImportMesh/);
    expect(runtime).not.toMatch(/advanceDay\(|careerXp|skillXp|salary|balanceSen/);
  });

  it('declares the 3D WFH route as the application service consumer while retaining legacy compatibility only', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain('notifications: application.notifications');
    expect(main).toContain('careers: application.careers');
    expect(main).toContain('finance: application.finance');
    expect(main).toContain('new OfficeDemoScene');
  });
});
