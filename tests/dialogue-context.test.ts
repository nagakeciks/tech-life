import { describe, expect, it, vi } from 'vitest';
import { WorkerDialogueContextSource } from '../src/gameplay/dialogue/DialogueContextResolver';
import type { CareerRepository } from '../src/gameplay/careers/CareerApiClient';
import type { ScenarioRepository } from '../src/gameplay/scenarios/ScenarioApiClient';
import type { FinanceRepository } from '../src/gameplay/finance/FinanceApiClient';

describe('WorkerDialogueContextSource', () => {
  it('derives only safe career, assignment, promotion, and calendar context', async () => {
    const careers = {
      getProfile: vi.fn().mockResolvedValue({ employmentStatus: 'employed', currentEmployment: { trackId: 'it-support', positionTitle: 'IT Support Engineer', company: { name: 'Northstar IT Services' } } }),
      getProgress: vi.fn().mockResolvedValue({ completedAssignments: 4 }),
      getPromotions: vi.fn().mockResolvedValue({ eligibility: { status: 'eligible' }, history: [] }),
    } as unknown as CareerRepository;
    const scenarios = {
      getCareerAssignment: vi.fn().mockResolvedValue({ record: { status: 'in_progress' }, assignment: { title: 'Printer queue outage' } }),
    } as unknown as ScenarioRepository;
    const finance = {
      getOverview: vi.fn().mockResolvedValue({ calendar: { current: { label: 'Tuesday, Year 1 Month 1 Day 2', dayIndex: 2 } } }),
    } as unknown as FinanceRepository;
    const resolved = await new WorkerDialogueContextSource(careers, scenarios, finance).resolve();
    expect(resolved).toMatchObject({
      employmentStatus: 'employed', careerTrack: 'it-support', assignmentStatus: 'in_progress',
      assignmentTitle: 'Printer queue outage', completedAssignments: 4, promotionStatus: 'eligible',
      dayIndex: 2, source: 'authoritative',
    });
    expect(resolved).not.toHaveProperty('rootCause');
    expect(resolved).not.toHaveProperty('correctDecision');
    expect(resolved).not.toHaveProperty('scoreThreshold');
  });

  it('falls back safely when all trusted services are unavailable', async () => {
    const unavailable = new Proxy({}, { get: () => vi.fn().mockRejectedValue(new Error('offline')) });
    const resolved = await new WorkerDialogueContextSource(
      unavailable as CareerRepository,
      unavailable as ScenarioRepository,
      unavailable as FinanceRepository,
    ).resolve();
    expect(resolved).toEqual({
      employmentStatus: 'unknown', newlyEmployed: false, assignmentStatus: 'none',
      assignmentTitle: undefined, completedAssignments: 0, promotionStatus: 'unknown',
      currentDayLabel: undefined, dayIndex: undefined, source: 'fallback',
      careerTrack: undefined, positionTitle: undefined, companyName: undefined,
    });
  });
});
