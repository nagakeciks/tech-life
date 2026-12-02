import type { CareerRepository } from '../careers/CareerApiClient';
import type { FinanceRepository } from '../finance/FinanceApiClient';
import type { ScenarioRepository } from '../scenarios/ScenarioApiClient';
import type {
  DialogueAssignmentStatus,
  DialogueContext,
  DialogueContextSource,
} from './DialogueTypes';

export class WorkerDialogueContextSource implements DialogueContextSource {
  constructor(
    private readonly careers: CareerRepository,
    private readonly scenarios: ScenarioRepository,
    private readonly finance: FinanceRepository,
  ) {}

  async resolve(localAssignment?: { status: DialogueAssignmentStatus; title?: string }): Promise<DialogueContext> {
    const [profileResult, progressResult, promotionResult, assignmentResult, financeResult] = await Promise.allSettled([
      this.careers.getProfile(),
      this.careers.getProgress(),
      this.careers.getPromotions(),
      this.scenarios.getCareerAssignment(),
      this.finance.getOverview(),
    ]);
    const profile = profileResult.status === 'fulfilled' ? profileResult.value : undefined;
    const progress = progressResult.status === 'fulfilled' ? progressResult.value : undefined;
    const promotions = promotionResult.status === 'fulfilled' ? promotionResult.value : undefined;
    const assignment = assignmentResult.status === 'fulfilled' ? assignmentResult.value : undefined;
    const finance = financeResult.status === 'fulfilled' ? financeResult.value : undefined;
    const fulfilled = [profile, progress, promotions, assignment, finance].filter(Boolean).length;
    const serverAssignmentStatus = normalizeAssignmentStatus(assignment?.record?.status);
    const assignmentStatus = preferAssignmentStatus(localAssignment?.status, serverAssignmentStatus);
    const employment = profile?.currentEmployment;
    const completedAssignments = progress?.completedAssignments ?? 0;
    return {
      employmentStatus: profile ? profile.employmentStatus : 'unknown',
      careerTrack: employment?.trackId,
      positionTitle: employment?.positionTitle,
      companyName: employment?.company.name,
      newlyEmployed: Boolean(employment && progress && completedAssignments === 0 && recentlyStarted(employment.startedAt)),
      assignmentStatus,
      assignmentTitle: localAssignment?.title ?? assignment?.assignment?.title,
      completedAssignments,
      promotionStatus: promotions?.pending
        ? 'pending'
        : promotions?.eligibility.status === 'eligible'
          ? 'eligible'
          : promotions?.eligibility.status === 'complete'
            ? 'complete'
            : promotions?.history.length
              ? 'promoted'
              : promotions?.eligibility.status === 'not_eligible' || promotions?.eligibility.status === 'cooldown'
                ? 'not_eligible'
                : 'unknown',
      currentDayLabel: finance?.calendar.current.label,
      dayIndex: finance?.calendar.current.dayIndex,
      source: fulfilled === 5 ? 'authoritative' : fulfilled > 0 ? 'partial' : 'fallback',
    };
  }
}

export class FallbackDialogueContextSource implements DialogueContextSource {
  async resolve(localAssignment?: { status: DialogueAssignmentStatus; title?: string }): Promise<DialogueContext> {
    return {
      employmentStatus: 'unknown',
      newlyEmployed: false,
      assignmentStatus: localAssignment?.status ?? 'none',
      assignmentTitle: localAssignment?.title,
      completedAssignments: 0,
      promotionStatus: 'unknown',
      source: 'fallback',
    };
  }
}

function normalizeAssignmentStatus(status?: string): DialogueAssignmentStatus {
  if (status === 'offered' || status === 'accepted' || status === 'in_progress' || status === 'completed') return status;
  return 'none';
}

function preferAssignmentStatus(
  local: DialogueAssignmentStatus | undefined,
  server: DialogueAssignmentStatus,
): DialogueAssignmentStatus {
  const rank: Record<DialogueAssignmentStatus, number> = { none: 0, offered: 1, accepted: 2, in_progress: 3, completed: 4 };
  return local && rank[local] >= rank[server] ? local : server;
}

function recentlyStarted(value: string): boolean {
  const startedAt = Date.parse(value);
  if (!Number.isFinite(startedAt)) return false;
  const age = Date.now() - startedAt;
  return age >= 0 && age <= 72 * 60 * 60 * 1_000;
}
