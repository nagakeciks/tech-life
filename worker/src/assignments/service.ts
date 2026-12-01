import { ApiError } from '../api';
import { getScenario, listScenarioMetadata } from '../catalog';
import type { CareerStore, EmploymentRecord } from '../careers/types';
import { skillForScenarioCategory } from '../progression/policy';
import type { ScenarioSessionStore } from '../types';
import type { CareerAssignmentDelivery, CareerAssignmentRecord, CareerAssignmentStatus, CareerAssignmentStore, WorkDifficultyProgress } from './types';

export const INTERMEDIATE_UNLOCK_BEGINNER_SUCCESSES = 10;
export const MIXED_DIFFICULTY_CYCLE = ['beginner', 'beginner', 'intermediate', 'beginner', 'beginner', 'beginner', 'intermediate', 'beginner', 'beginner', 'intermediate'] as const;

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function safeRecord(record: CareerAssignmentRecord): Omit<CareerAssignmentRecord, 'ownerSessionId'> {
  const { ownerSessionId: _owner, ...safe } = record;
  return safe;
}

export class CareerAssignmentService {
  constructor(
    private readonly assignments: CareerAssignmentStore,
    private readonly sessions: ScenarioSessionStore,
    private readonly careers: CareerStore,
    private readonly now: () => Date = () => new Date(),
    private readonly id: () => string = () => crypto.randomUUID(),
  ) {}

  private async facts(ownerSessionId: string) {
    const [assignments, sessions] = await Promise.all([
      this.assignments.list(ownerSessionId),
      this.sessions.listHistory(ownerSessionId),
    ]);
    return { assignments, sessions };
  }

  async progress(ownerSessionId: string): Promise<WorkDifficultyProgress> {
    const facts = await this.facts(ownerSessionId);
    const [employments, currentEmployment] = await Promise.all([
      this.careers.listEmployment(ownerSessionId),
      this.careers.getCurrentEmployment(ownerSessionId),
    ]);
    const careerTrack = currentEmployment?.trackId;
    const validEmploymentIds = new Set(employments.filter((employment) => employment.trackId === careerTrack)
      .map((employment) => employment.id));
    const metadata = listScenarioMetadata().filter((item) => item.careerTrack === careerTrack);
    const scenarioIds = new Set(metadata.map((item) => item.id));
    const careerSessions = facts.sessions.filter((session) => (session.source ?? 'legacy') === 'career'
      && !!session.employmentId && validEmploymentIds.has(session.employmentId) && scenarioIds.has(session.scenarioId));
    const attempted = new Set([
      ...facts.assignments.filter((item) => scenarioIds.has(item.scenarioId)).map((item) => item.scenarioId),
      ...careerSessions.map((session) => session.scenarioId),
    ]);
    const successful = new Set(careerSessions.filter((session) => session.status === 'completed'
      && session.completion?.outcomeType === 'success').map((session) => session.scenarioId));
    const beginnerIds = new Set(metadata.filter((item) => item.difficulty === 'beginner').map((item) => item.id));
    const intermediateIds = new Set(metadata.filter((item) => item.difficulty === 'intermediate').map((item) => item.id));
    const beginnerCompleted = [...successful].filter((id) => beginnerIds.has(id)).length;
    const intermediateCompleted = [...successful].filter((id) => intermediateIds.has(id)).length;
    const beginnerRemaining = [...beginnerIds].filter((id) => !attempted.has(id)).length;
    const intermediateRemaining = [...intermediateIds].filter((id) => !attempted.has(id)).length;
    const intermediateAvailable = intermediateIds.size > 0;
    const unlocked = intermediateAvailable && beginnerCompleted >= INTERMEDIATE_UNLOCK_BEGINNER_SUCCESSES;
    const current = facts.assignments.find((item) => item.employmentId === currentEmployment?.id
      && ['offered', 'accepted', 'in_progress'].includes(item.status));
    return {
      careerTrack,
      beginner: { completed: beginnerCompleted, total: beginnerIds.size, remaining: beginnerRemaining },
      intermediate: {
        completed: intermediateCompleted, total: intermediateIds.size, remaining: intermediateRemaining,
        unlocked, available: intermediateAvailable,
      },
      intermediateUnlock: { completed: Math.min(beginnerCompleted, INTERMEDIATE_UNLOCK_BEGINNER_SUCCESSES), required: INTERMEDIATE_UNLOCK_BEGINNER_SUCCESSES, unlocked },
      currentAssignmentDifficulty: current?.difficulty,
      remainingEligibleAssignments: beginnerRemaining + (unlocked ? intermediateRemaining : 0),
    };
  }

  async currentOrDeliver(ownerSessionId: string): Promise<CareerAssignmentDelivery> {
    const employment = await this.careers.getCurrentEmployment(ownerSessionId);
    const progress = await this.progress(ownerSessionId);
    if (!employment) return { state: 'unavailable', message: 'Normal work assignments require active employment.', progress };
    if (!listScenarioMetadata().some((item) => item.careerTrack === employment.trackId)) {
      return { state: 'unavailable', message: 'Dedicated work scenarios are not available for this career track yet.', progress };
    }
    const current = await this.assignments.getCurrent(ownerSessionId);
    if (current?.employmentId === employment.id) return this.delivery(current, progress);
    if (current) {
      const timestamp = this.now().toISOString();
      await this.assignments.update({ ...current, status: 'cancelled', updatedAt: timestamp }, current.status);
    }

    const facts = await this.facts(ownerSessionId);
    const trackScenarioIds = new Set(listScenarioMetadata()
      .filter((item) => item.careerTrack === employment.trackId).map((item) => item.id));
    const used = new Set([
      ...facts.assignments.filter((item) => trackScenarioIds.has(item.scenarioId)).map((item) => item.scenarioId),
      ...facts.sessions.filter((session) => (session.source ?? 'legacy') === 'career'
        && trackScenarioIds.has(session.scenarioId)).map((session) => session.scenarioId),
    ]);
    const candidates = listScenarioMetadata().filter((item) => item.careerTrack === employment.trackId
      && !used.has(item.id) && skillForScenarioCategory(item.category));
    const beginner = candidates.filter((item) => item.difficulty === 'beginner');
    const intermediate = progress.intermediate.unlocked ? candidates.filter((item) => item.difficulty === 'intermediate') : [];
    const sequence = facts.assignments.length;
    const rotationSequence = facts.assignments.filter((item) => trackScenarioIds.has(item.scenarioId)).length;
    const preferred = progress.intermediate.unlocked
      ? MIXED_DIFFICULTY_CYCLE[rotationSequence % MIXED_DIFFICULTY_CYCLE.length]
      : 'beginner';
    const pool = (preferred === 'intermediate' ? intermediate : beginner).length
      ? (preferred === 'intermediate' ? intermediate : beginner)
      : (preferred === 'intermediate' ? beginner : intermediate);
    if (!pool.length) {
      return { state: 'exhausted', message: "You've completed all currently available work assignments.", progress };
    }
    pool.sort((left, right) => stableHash(`${ownerSessionId}:${left.id}`) - stableHash(`${ownerSessionId}:${right.id}`));
    const selected = pool[0]!;
    const timestamp = this.now().toISOString();
    const record: CareerAssignmentRecord = {
      id: this.id(), ownerSessionId, employmentId: employment.id, companyId: employment.companyId,
      scenarioId: selected.id, careerTrack: selected.careerTrack,
      difficulty: selected.difficulty as 'beginner' | 'intermediate', category: selected.category,
      status: 'offered', sequence, offeredAt: timestamp, updatedAt: timestamp,
    };
    if (await this.assignments.create(record) === 'created') {
      return this.delivery(record, await this.progress(ownerSessionId));
    }
    const raced = await this.assignments.getCurrent(ownerSessionId);
    if (raced) return this.delivery(raced, await this.progress(ownerSessionId));
    throw new ApiError(409, 'Another assignment request changed the work queue. Try again.', 'ASSIGNMENT_DELIVERY_CONFLICT');
  }

  async accept(ownerSessionId: string, assignmentId: string): Promise<CareerAssignmentDelivery> {
    const record = await this.requireOwned(ownerSessionId, assignmentId);
    if (record.status !== 'offered') return this.delivery(record, await this.progress(ownerSessionId));
    const employment = await this.requireEmployment(ownerSessionId, record);
    const updated = { ...record, status: 'accepted' as const, acceptedAt: this.now().toISOString(), updatedAt: this.now().toISOString() };
    if (!await this.assignments.update(updated, 'offered')) {
      const raced = await this.requireOwned(ownerSessionId, assignmentId);
      return this.delivery(raced, await this.progress(ownerSessionId));
    }
    void employment;
    return this.delivery(updated, await this.progress(ownerSessionId));
  }

  async authorizeStart(ownerSessionId: string, scenarioId: string): Promise<CareerAssignmentRecord> {
    const record = await this.assignments.getCurrent(ownerSessionId);
    if (!record || record.scenarioId !== scenarioId || !['accepted', 'in_progress'].includes(record.status)) {
      throw new ApiError(403, 'Accept the assignment delivered by your employer before starting it.', 'ASSIGNMENT_NOT_ACCEPTED');
    }
    await this.requireEmployment(ownerSessionId, record);
    return record;
  }

  async linkSession(ownerSessionId: string, assignmentId: string, sessionId: string): Promise<void> {
    const record = await this.requireOwned(ownerSessionId, assignmentId);
    if (record.scenarioSessionId === sessionId && record.status === 'in_progress') return;
    if (record.status !== 'accepted') throw new ApiError(409, 'This assignment has already changed state.', 'ASSIGNMENT_STATE_CONFLICT');
    const updated = { ...record, status: 'in_progress' as const, scenarioSessionId: sessionId, startedAt: this.now().toISOString(), updatedAt: this.now().toISOString() };
    if (!await this.assignments.update(updated, 'accepted')) throw new ApiError(409, 'This assignment started in another request.', 'ASSIGNMENT_STATE_CONFLICT');
  }

  async completeSession(ownerSessionId: string, sessionId: string): Promise<void> {
    const [record, session] = await Promise.all([
      this.assignments.getBySession(ownerSessionId, sessionId),
      this.sessions.get(sessionId, ownerSessionId),
    ]);
    if (!record || !session?.completion || record.status !== 'in_progress') return;
    const status: CareerAssignmentStatus = session.completion.outcomeType === 'success' ? 'completed' : 'not_completed';
    const timestamp = this.now().toISOString();
    await this.assignments.update({ ...record, status, completedAt: timestamp, updatedAt: timestamp }, 'in_progress');
  }

  private async requireOwned(ownerSessionId: string, assignmentId: string) {
    const record = await this.assignments.get(assignmentId, ownerSessionId);
    if (!record) throw new ApiError(404, 'That career assignment was not found.', 'CAREER_ASSIGNMENT_NOT_FOUND');
    return record;
  }

  private async requireEmployment(ownerSessionId: string, record: CareerAssignmentRecord): Promise<EmploymentRecord> {
    const employment = await this.careers.getCurrentEmployment(ownerSessionId);
    const scenario = getScenario(record.scenarioId);
    if (!employment || employment.id !== record.employmentId || !scenario
      || scenario.careerTrack !== employment.trackId
      || (record.careerTrack !== undefined && record.careerTrack !== employment.trackId)) {
      throw new ApiError(403, 'This assignment does not belong to the active employment and career track.', 'ASSIGNMENT_EMPLOYMENT_MISMATCH');
    }
    return employment;
  }

  private delivery(record: CareerAssignmentRecord, progress: WorkDifficultyProgress): CareerAssignmentDelivery {
    const scenario = getScenario(record.scenarioId);
    if (!scenario) throw new ApiError(500, 'The persisted assignment is not registered.', 'ASSIGNMENT_CONTENT_MISSING');
    const assignment = listScenarioMetadata().find((item) => item.id === record.scenarioId)!;
    return {
      state: record.status === 'offered' ? 'offered' : record.status === 'accepted' ? 'accepted' : 'in_progress',
      message: record.status === 'offered' ? 'A new assignment is waiting in your Inbox.' : 'Resume the current assignment from My Tasks.',
      record: safeRecord(record), assignment, progress: { ...progress, currentAssignmentDifficulty: record.difficulty },
    };
  }
}
