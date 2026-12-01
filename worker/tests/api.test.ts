import { describe, expect, it } from 'vitest';
import { ScenarioApiService } from '../src/api';
import { getScenario } from '../src/catalog';
import { createSession } from '../src/engine';
import { handleRequest } from '../src/index';
import { InMemoryScenarioSessionStore } from '../src/store';

const scenarioId = 'NET-WORK-B-001';

function post(path: string, body: unknown, cookie?: string): Request {
  return new Request(`http://local.test${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function body(response: Response): Promise<any> {
  return response.json();
}

describe('scenario service persistence and concurrency', () => {
  it('resumes one active session for the same local identity', async () => {
    const store = new InMemoryScenarioSessionStore();
    let idCounter = 0;
    const service = new ScenarioApiService(store, () => new Date('2026-11-18T00:00:00Z'), () => `session-${++idCounter}`);
    const first = await service.start('owner-identity-00000001', scenarioId);
    const resumed = await service.start('owner-identity-00000001', scenarioId);

    expect(resumed.session.id).toBe(first.session.id);
    expect(idCounter).toBe(1);
  });

  it('resumes completed results instead of silently starting the assignment again', async () => {
    const store = new InMemoryScenarioSessionStore();
    let idCounter = 0;
    const service = new ScenarioApiService(store, () => new Date('2026-11-18T00:00:00Z'), () => `completed-session-${++idCounter}`);
    let view = await service.start('owner-identity-00000001', scenarioId);
    for (const [index, actionId] of ['B', 'A', 'B', 'A'].entries()) {
      view = await service.decide('owner-identity-00000001', view.session.id, {
        actionId,
        expectedVersion: view.session.version,
        requestId: `complete-${index}`,
      });
    }

    const resumed = await service.start('owner-identity-00000001', scenarioId);
    expect(resumed.session.id).toBe(view.session.id);
    expect(resumed.session.status).toBe('completed');
    expect(resumed.completion?.tierId).toBe('efficient');
    expect(idCounter).toBe(1);
  });

  it('makes a repeated decision request idempotent and rejects a stale different request', async () => {
    const store = new InMemoryScenarioSessionStore();
    const service = new ScenarioApiService(store, () => new Date('2026-11-18T00:00:00Z'), () => 'session-idempotent');
    const started = await service.start('owner-identity-00000001', scenarioId);
    const first = await service.decide('owner-identity-00000001', started.session.id, {
      actionId: 'B', expectedVersion: 1, requestId: 'request-same',
    });
    const repeated = await service.decide('owner-identity-00000001', started.session.id, {
      actionId: 'B', expectedVersion: 1, requestId: 'request-same',
    });

    expect(repeated.session.version).toBe(first.session.version);
    expect(repeated.history).toHaveLength(1);
    await expect(service.decide('owner-identity-00000001', started.session.id, {
      actionId: 'A', expectedVersion: 1, requestId: 'request-stale',
    })).rejects.toMatchObject({ status: 409, code: 'STALE_SESSION' });
  });

  it('rejects access to an expired persisted session', async () => {
    const store = new InMemoryScenarioSessionStore();
    const expired = createSession(getScenario(scenarioId)!, 'owner-identity-00000001', 'expired-session', new Date('2026-10-01T00:00:00Z'));
    await store.create(expired);
    const service = new ScenarioApiService(store, () => new Date('2026-11-18T00:00:00Z'));

    await expect(service.current('owner-identity-00000001', expired.id))
      .rejects.toMatchObject({ status: 410, code: 'SESSION_EXPIRED' });
  });
});

describe('scenario HTTP API', () => {
  it('lists safe metadata for all scenarios without graph or scoring internals', async () => {
    const response = await handleRequest(new Request('http://local.test/api/scenarios'), new InMemoryScenarioSessionStore());
    const payload = await body(response);
    expect(response.status).toBe(200);
    expect(payload.data).toHaveLength(160);
    expect(payload.data.map((item: any) => item.id)).toEqual(expect.arrayContaining([
      'NET-WORK-B-040', 'NET-WORK-I-040', 'IT-WORK-B-001', 'IT-WORK-B-040', 'IT-WORK-I-001', 'IT-WORK-I-040',
    ]));
    for (const hidden of ['nodes', 'outcomes', 'stateChanges', 'nextNodeId', 'rootCause', 'minTotalScore']) {
      expect(payload.data.every((item: Record<string, unknown>) => !Object.prototype.hasOwnProperty.call(item, hidden))).toBe(true);
    }
  });

  it('enforces the development assignment selector on the server', async () => {
    const store = new InMemoryScenarioSessionStore();
    const request = () => post('/api/dev/assignment-offers', { scenarioId: 'NET-WORK-B-010' });
    const disabled = await handleRequest(request(), store);
    expect(disabled.status).toBe(404);

    const enabled = await handleRequest(request(), store, { enableDevelopmentAssignments: true });
    const payload = await body(enabled);
    expect(enabled.status).toBe(201);
    expect(payload.data.assignment).toMatchObject({ id: 'NET-WORK-B-010', availabilityStatus: 'available' });
    expect(JSON.stringify(payload)).not.toContain('completionAssessment');
  });

  it('creates an HttpOnly development identity cookie and never accepts a player id', async () => {
    const store = new InMemoryScenarioSessionStore();
    const response = await handleRequest(post('/api/scenario-sessions', { scenarioId, playerId: 'spoofed' }), store);
    const payload = await body(response);
    const cookie = response.headers.get('Set-Cookie');

    expect(response.status).toBe(201);
    expect(cookie).toContain('techlife_dev_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(JSON.stringify(payload)).not.toContain('spoofed');
  });

  it('does not leak the graph, scoring, state transitions, root cause, or future evidence', async () => {
    const store = new InMemoryScenarioSessionStore();
    const response = await handleRequest(post('/api/scenario-sessions', { scenarioId }), store);
    const serialized = JSON.stringify(await body(response));

    for (const hidden of ['nextNodeId', 'stateChanges', 'totalScore', 'rootCause', 'technicalExplanation', 'minTotalScore', 'rewards']) {
      expect(serialized).not.toContain(hidden);
    }
    expect(serialized).not.toContain('Exception: NullReferenceException');
  });

  it('returns friendly errors for invalid decisions and isolates sessions by cookie identity', async () => {
    const store = new InMemoryScenarioSessionStore();
    const startedResponse = await handleRequest(post('/api/scenario-sessions', { scenarioId }), store);
    const started = await body(startedResponse);
    const cookie = startedResponse.headers.get('Set-Cookie')!.split(';')[0]!;

    const invalid = await handleRequest(post(
      `/api/scenario-sessions/${started.data.session.id}/decisions`,
      { actionId: 'Z', expectedVersion: 1, requestId: 'invalid-action' },
      cookie,
    ), store);
    expect(invalid.status).toBe(422);
    expect(await body(invalid)).toEqual({ error: { code: 'INVALID_DECISION', message: 'That action is not available for the current objective.' } });

    const otherIdentity = await handleRequest(new Request(
      `http://local.test/api/scenario-sessions/${started.data.session.id}`,
      { headers: { Cookie: 'techlife_dev_session=other-owner-identity-0000001' } },
    ), store);
    expect(otherIdentity.status).toBe(404);
  });

  it('returns the current authoritative state after refresh', async () => {
    const store = new InMemoryScenarioSessionStore();
    const startedResponse = await handleRequest(post('/api/scenario-sessions', { scenarioId }), store);
    const started = await body(startedResponse);
    const cookie = startedResponse.headers.get('Set-Cookie')!.split(';')[0]!;
    await handleRequest(post(
      `/api/scenario-sessions/${started.data.session.id}/decisions`,
      { actionId: 'B', expectedVersion: 1, requestId: 'first-decision' },
      cookie,
    ), store);

    const resumed = await handleRequest(new Request(
      `http://local.test/api/scenario-sessions/${started.data.session.id}`,
      { headers: { Cookie: cookie } },
    ), store);
    const payload = await body(resumed);
    expect(payload.data.currentObjective.nodeId).toBe('trace');
    expect(payload.data.session.version).toBe(2);
    expect(payload.data.history).toHaveLength(1);
  });

  it('prevents a second scenario from starting while another assignment is active', async () => {
    const store = new InMemoryScenarioSessionStore();
    const startedResponse = await handleRequest(post('/api/scenario-sessions', { scenarioId }), store);
    const cookie = startedResponse.headers.get('Set-Cookie')!.split(';')[0]!;
    const conflict = await handleRequest(post(
      '/api/scenario-sessions',
      { scenarioId: 'NET-WORK-B-002' },
      cookie,
    ), store);
    expect(conflict.status).toBe(409);
    expect(await body(conflict)).toMatchObject({ error: { code: 'ACTIVE_ASSIGNMENT_CONFLICT' } });
  });

  it('rejects malformed JSON without exposing implementation details', async () => {
    const response = await handleRequest(new Request('http://local.test/api/scenario-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    }), new InMemoryScenarioSessionStore());
    expect(response.status).toBe(400);
    expect(await body(response)).toEqual({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
  });
});
