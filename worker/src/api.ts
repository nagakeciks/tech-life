import { getScenario, listScenarioMetadata } from './catalog';
import { applyDecision, createSession, getSafeAssignment, InvalidDecisionError, toSafeView } from './engine';
import type { ScenarioSessionRecord, ScenarioSessionStore } from './types';

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code: string) {
    super(message);
  }
}

function requireScenario(scenarioId: string) {
  const scenario = getScenario(scenarioId);
  if (!scenario) throw new ApiError(404, 'That assignment is not available.', 'SCENARIO_NOT_FOUND');
  return scenario;
}

function validateIdentifier(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 100 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new ApiError(400, `${label} is invalid.`, 'INVALID_REQUEST');
  }
  return value;
}

export class ScenarioApiService {
  constructor(
    private readonly store: ScenarioSessionStore,
    private readonly now: () => Date = () => new Date(),
    private readonly id: () => string = () => crypto.randomUUID(),
  ) {}

  assignment(scenarioId: string) {
    return getSafeAssignment(requireScenario(scenarioId));
  }

  assignments() {
    return listScenarioMetadata();
  }

  developmentOffer(scenarioId: string) {
    return {
      offerId: this.id(),
      offeredAt: this.now().toISOString(),
      assignment: getSafeAssignment(requireScenario(scenarioId)),
    };
  }

  async sessions(ownerSessionId: string) {
    const now = this.now().toISOString();
    await this.store.expireActive(ownerSessionId, now);
    const sessions = await this.store.list(ownerSessionId, now);
    return sessions
      .filter((session) => session.status !== 'expired')
      .map((session) => toSafeView(requireScenario(session.scenarioId), session));
  }

  async start(
    ownerSessionId: string,
    scenarioId: string,
    context: { source: 'career' | 'development'; employmentId?: string } = { source: 'development' },
  ) {
    const scenario = requireScenario(scenarioId);
    const now = this.now();
    await this.store.expireActive(ownerSessionId, now.toISOString());
    const existing = await this.store.findLatest(ownerSessionId, scenarioId, now.toISOString());
    if (existing) return toSafeView(scenario, existing);

    const active = await this.store.findActive(ownerSessionId, now.toISOString());
    if (active) {
      const activeScenario = requireScenario(active.scenarioId);
      throw new ApiError(
        409,
        `Finish or resume “${activeScenario.title}” before starting another assignment.`,
        'ACTIVE_ASSIGNMENT_CONFLICT',
      );
    }

    const session = createSession(scenario, ownerSessionId, this.id(), now, context);
    const created = await this.store.create(session);
    if (created === 'created') return toSafeView(scenario, session);
    const raced = await this.store.findLatest(ownerSessionId, scenarioId, now.toISOString());
    if (raced) return toSafeView(scenario, raced);
    const racedActive = await this.store.findActive(ownerSessionId, now.toISOString());
    if (racedActive) throw new ApiError(409, 'Another assignment started first. Resume it from My Tasks.', 'ACTIVE_ASSIGNMENT_CONFLICT');
    throw new ApiError(409, 'The assignment could not be started. Please try again.', 'START_CONFLICT');
  }

  async current(ownerSessionId: string, sessionId: string) {
    const session = await this.requireSession(ownerSessionId, sessionId);
    return toSafeView(requireScenario(session.scenarioId), session);
  }

  async decide(
    ownerSessionId: string,
    sessionId: string,
    input: { actionId: unknown; expectedVersion: unknown; requestId: unknown },
  ) {
    const actionId = validateIdentifier(input.actionId, 'Action');
    const requestId = validateIdentifier(input.requestId, 'Request');
    if (!Number.isInteger(input.expectedVersion) || (input.expectedVersion as number) < 1) {
      throw new ApiError(400, 'Expected version is invalid.', 'INVALID_REQUEST');
    }

    const session = await this.requireSession(ownerSessionId, sessionId);
    const scenario = requireScenario(session.scenarioId);
    if (session.history.some((entry) => entry.requestId === requestId)) return toSafeView(scenario, session);
    if (session.version !== input.expectedVersion) {
      throw new ApiError(409, 'This task changed in another request. Refreshing will restore the latest step.', 'STALE_SESSION');
    }

    let updated: ScenarioSessionRecord;
    try {
      updated = applyDecision(scenario, session, actionId, requestId, this.now());
    } catch (error) {
      if (error instanceof InvalidDecisionError) throw new ApiError(422, error.message, 'INVALID_DECISION');
      throw error;
    }
    if (await this.store.update(updated, session.version)) return toSafeView(scenario, updated);

    const latest = await this.requireSession(ownerSessionId, sessionId);
    if (latest.history.some((entry) => entry.requestId === requestId)) return toSafeView(scenario, latest);
    throw new ApiError(409, 'This task changed in another request. Refreshing will restore the latest step.', 'STALE_SESSION');
  }

  private async requireSession(ownerSessionId: string, sessionId: string): Promise<ScenarioSessionRecord> {
    validateIdentifier(sessionId, 'Session');
    const session = await this.store.get(sessionId, ownerSessionId);
    if (!session) throw new ApiError(404, 'This task session was not found.', 'SESSION_NOT_FOUND');
    if (session.status === 'expired' || session.expiresAt <= this.now().toISOString()) {
      throw new ApiError(410, 'This task session expired. Start the assignment again.', 'SESSION_EXPIRED');
    }
    return session;
  }
}
