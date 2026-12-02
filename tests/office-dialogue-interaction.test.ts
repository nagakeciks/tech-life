import { beforeEach, describe, expect, it, vi } from 'vitest';

const phaser = vi.hoisted(() => ({
  GameObjects: { Events: { DESTROY: 'destroy' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Geom: { Rectangle: class Rectangle {} },
}));
vi.mock('phaser', () => ({ default: phaser }));

import { OfficeConversationManager } from '../src/office/OfficeConversationManager';
import type { CharacterSprite } from '../src/characters/CharacterFactory';
import type { OfficeMapData } from '../src/office/OfficeTypes';

interface FakeController { facing: 'se' | 'sw' | 'ne' | 'nw'; played: string[]; play(name: string): boolean }

function character(characterId: CharacterSprite['characterId'], x: number, y: number): CharacterSprite & { controller: FakeController } {
  const listeners = new Map<string, Set<() => void>>();
  const controller: FakeController = {
    facing: 'se', played: [],
    play(name: string) { this.played.push(name); return true; },
  };
  return {
    characterId, x, y, active: true, controller,
    once(event: string, listener: () => void) { listeners.set(event, new Set([listener])); return this; },
    off(event: string, listener: () => void) { listeners.get(event)?.delete(listener); return this; },
    getData() { return controller; },
    setDepth() { return this; },
  } as unknown as CharacterSprite & { controller: FakeController };
}

function harness(moveResult: boolean | ((signal?: AbortSignal) => Promise<boolean>) = true) {
  const player = character('female_01', 48, 64);
  const target = character('male_01', 176, 192);
  const reservations = new Map<string, string>();
  const collisions = {
    reserve: vi.fn((x: number, y: number, agent: string) => {
      const key = `${x},${y}`;
      if (reservations.has(key) && reservations.get(key) !== agent) return false;
      reservations.set(key, agent); return true;
    }),
    release: vi.fn((agent: string) => {
      for (const [key, owner] of reservations) if (owner === agent) reservations.delete(key);
    }),
    isBlocked: vi.fn((x: number, y: number, agent?: string) => {
      const owner = reservations.get(`${x},${y}`);
      return Boolean(owner && owner !== agent);
    }),
  };
  const interactions = {
    reservationAgentId: vi.fn(() => 'player-agent'),
    moveTo: vi.fn(async (sprite: CharacterSprite, x: number, y: number, _facing?: string, signal?: AbortSignal) => {
      const result = typeof moveResult === 'function' ? await moveResult(signal) : moveResult;
      if (result) { sprite.x = x; sprite.y = y; }
      return result;
    }),
  };
  let resolveDialogue: ((value: 'completed' | 'cancelled') => void) | undefined;
  const lifecycle = {
    open: vi.fn(() => new Promise<'completed' | 'cancelled'>((resolve) => { resolveDialogue = resolve; })),
    cancel: vi.fn(() => resolveDialogue?.('cancelled')),
    complete: () => resolveDialogue?.('completed'),
  };
  const map = { tileWidth: 32, tileHeight: 32 } as OfficeMapData;
  const scene = { events: { once: vi.fn() } };
  const manager = new OfficeConversationManager(
    scene as never, map, collisions as never, interactions as never, () => [player, target], lifecycle, vi.fn(),
  );
  return { manager, player, target, reservations, collisions, interactions, lifecycle };
}

describe('OfficeConversationManager dialogue lifecycle', () => {
  beforeEach(() => vi.clearAllMocks());

  it('approaches successfully and holds both collision reservations until the dialogue ends', async () => {
    const test = harness();
    const interaction = test.manager.interact(test.player, test.target);
    await vi.waitFor(() => expect(test.lifecycle.open).toHaveBeenCalledOnce());
    expect(test.manager.isActive()).toBe(true);
    expect(test.reservations.size).toBe(2);
    test.lifecycle.complete();
    await expect(interaction).resolves.toBe('Idle · Conversation complete');
    expect(test.manager.isActive()).toBe(false);
    expect(test.reservations.size).toBe(0);
    expect(test.player.controller.played.at(-1)).toMatch(/^idle_/);
    expect(test.target.controller.played.at(-1)).toMatch(/^idle_/);
  });

  it('reports an unreachable NPC without opening dialogue or stranding reservations', async () => {
    const test = harness(false);
    await expect(test.manager.interact(test.player, test.target)).resolves.toMatch(/No reachable conversation position/);
    expect(test.lifecycle.open).not.toHaveBeenCalled();
    expect(test.reservations.size).toBe(0);
    expect(test.manager.isActive()).toBe(false);
  });

  it('cancels movement through AbortSignal and cleans up reservations', async () => {
    const test = harness((signal) => new Promise<boolean>((resolve) => {
      signal?.addEventListener('abort', () => resolve(false), { once: true });
    }));
    const interaction = test.manager.interact(test.player, test.target);
    await vi.waitFor(() => expect(test.interactions.moveTo).toHaveBeenCalledOnce());
    expect(test.manager.cancelActive('Cancelled for another interface.')).toBe(true);
    await expect(interaction).resolves.toContain('Cancelled for another interface');
    expect(test.lifecycle.cancel).toHaveBeenCalledOnce();
    expect(test.reservations.size).toBe(0);
  });

  it('rejects rapid duplicate interactions and supports a clean early dialogue close', async () => {
    const test = harness();
    const first = test.manager.interact(test.player, test.target);
    await vi.waitFor(() => expect(test.lifecycle.open).toHaveBeenCalledOnce());
    await expect(test.manager.interact(test.player, test.target)).resolves.toBe('Conversation already in progress');
    expect(test.manager.cancelActive('Player closed dialogue early.')).toBe(true);
    await expect(first).resolves.toContain('Player closed dialogue early');
    expect(test.reservations.size).toBe(0);
    expect(test.manager.isActive()).toBe(false);
  });
});
