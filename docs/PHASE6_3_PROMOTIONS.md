# Phase 6.3 — Career Promotions and Salary Progression

## Architecture

Phase 6.3 extends the existing employment, career reward, calendar, finance, TechOS, and Inbox systems. The Cloudflare Worker is authoritative for career level, eligibility, promotion reviews, decisions, and salary schedules. The browser receives a read model and may submit only a promotion ID, optimistic version, and idempotency request ID.

The implementation does not accept client-supplied XP, skill levels, performance, target career level, salary, effective date, or employer. Scenario Lab and Interview Lab activity remain outside career progression.

Policy is centralized in `worker/src/promotions/policy.ts` under version `career-promotions-v1`.

## Career levels

| Track | Rank | Level | Salary multiplier | Promotion enabled |
|---|---:|---|---:|---|
| .NET Developer | 1 | Junior .NET Developer | 1.00× | Yes |
| .NET Developer | 2 | Mid-Level .NET Developer | 1.25× | Yes |
| .NET Developer | 3 | Senior .NET Developer | 1.55× | Yes |
| IT Support | 1 | Junior IT Support | 1.00× | No |
| IT Support | 2 | IT Support Engineer | 1.25× | No |
| IT Support | 3 | Senior IT Support Engineer | 1.55× | No |

Existing vacancies are mapped explicitly to an initial level. Position-name parsing is not used. IT Support levels are persisted for future use, but their promotions are disabled because the project does not yet contain trusted IT Support work scenarios.

## Eligibility

### Junior to Mid-Level

- Active owned employment.
- 10 distinct successful normal-work assignments.
- 600 lifetime career XP.
- At least one relevant technical skill at Level 2.
- Current-employer performance of at least 70.
- No pending promotion and no unapplied earlier salary schedule.

### Mid-Level to Senior

- Active owned employment.
- 25 distinct successful normal-work assignments.
- 1,800 lifetime career XP.
- At least two relevant technical skills at Level 3.
- Current-employer performance of at least 80.
- At least one successful Intermediate assignment.
- No pending promotion and no unapplied earlier salary schedule.

Distinct scenario IDs prevent replay inflation. Relevant .NET achievements remain valid across .NET employers, while performance is calculated for the current employer only. Failed assignments continue to affect the established performance calculation but do not count as successes. Calendar-only paid days and no-assignment-available days do not count as achievements.

The current authored pool contains 40 Beginner and 40 Intermediate .NET scenarios, so both configured thresholds are achievable after the existing Beginner-to-Intermediate unlock rule (10 Beginner successes).

## Promotion review and decisions

Eligibility creates at most one pending review per employment. A proposal contains the trusted current and proposed role, level, salary, requirement evidence, and financial effective date. Promotion is never automatic.

Acceptance verifies session ownership, active employment, the expected review version, pending status, and a one-rank transition. It atomically records the decision, updates the career state, creates role history, and schedules the salary change. The promotion ID and request ID constraints make retries idempotent and prevent duplicate salary claims.

Declining preserves role, salary, and employment. The decision remains auditable and the same transition may be reviewed again after a 28-game-day cooldown rather than on every reload.

Stable promotion notice IDs feed the existing Inbox for eligibility/proposal, acceptance, decline, and salary-effective events.

## Prospective salary policy

The employment's agreed initial monthly salary is retained as the baseline. Level multipliers are integer basis points: 10,000, 12,500, and 15,500. Calculations use integer sen.

An accepted promotion changes the role immediately but schedules its salary for Day 1 of the next fictional month. `FinanceService` resolves the most recent effective schedule for each workday. Workdays before the effective index retain their original salary snapshot; prior accrual, payroll, and ledger transactions are not rewritten.

The schedule records employment, promotion, previous and new salary, accepted game date, effective game date, and policy version. A second promotion is held until the preceding salary schedule is financially effective, avoiding ambiguous same-date schedules.

## Persistence

Non-destructive migration `0010_career_promotions.sql` adds:

- `career_level_definitions`
- `employment_career_states`
- `promotion_reviews`
- `promotion_decisions`
- `employment_role_history`
- `salary_change_schedules`
- Ownership, transition, pending-review, promotion, request, and effective-date constraints
- `validate_promotion_decision`, which rejects stale or foreign review mutations

Migration 0010 was applied to the existing local D1 database without deleting or resetting `worker/.wrangler/state`.

## Worker API

All routes use the existing HttpOnly development session identity and response envelope.

- `GET /api/career-levels`
- `GET /api/promotions`
- `GET /api/promotion-eligibility`
- `GET /api/promotion-requirements`
- `GET /api/promotions/pending`
- `GET /api/promotions/history`
- `POST /api/promotions/:promotionId/accept`
- `POST /api/promotions/:promotionId/decline`

Decision bodies contain `expectedVersion` and `requestId`. Extra client fields cannot override the trusted transition, performance, or salary.

## Career dashboard

The existing TechOS Career application now includes promotion progress rather than adding another app. It displays current level and trusted salary, next level, requirement checklist, eligibility state, pending proposal, accept/decline actions, and promotion/salary history. Existing XP, skills, performance, company, and employment details remain in the same profile.

The dashboard is responsive at the existing narrow TechOS breakpoints. The unemployed state was browser-verified in the local Worker-backed game; accepted/pending decision states are covered by service and HTTP tests.

## Validation

Baseline before Phase 6.3 was 12 test files and 168 passing tests. Phase 6.3 added 10 promotion tests covering explicit mappings, Junior and Senior thresholds, lab/replay exclusion, cross-employer achievements, current-employer performance, disabled IT Support promotions, accept idempotency, decline cooldown, prospective salary, prior-payroll immutability, forged transitions, and session ownership.

After Phase 6.3 and the WFH prototype the complete suite is 14 files and 186 passing tests. Frontend and Worker TypeScript checks pass. The production build passes.

Finance regression preserves the existing Day 26 payroll, Day 28 expenses, integer-sen allocation, immutable ledger, outstanding obligations, retry/idempotency behavior, and calendar persistence. Promotion-specific tests confirm that salary changes affect future workdays only and do not rewrite prior payroll.

## Browser QA

The local Career application was opened against the live Worker/D1 stack. The new promotion panel rendered inside the existing Career profile, including the trusted unemployed state, with no browser warnings or errors. A locally eligible/pending employment was not available in the browser identity, so decision buttons were not mutated through that particular UI session; their complete trusted path is covered by automated service and HTTP tests.

## Known limitations

- IT Support promotions intentionally remain disabled until dedicated trusted work scenarios exist.
- Lead Developer is an anticipated future rank, not implemented.
- Production authentication and Cloudflare deployment are outside this phase.
- Promotion balancing is fictional game design, not a real-world compensation benchmark.
- Browser QA covered the current local identity's unemployed dashboard; a seeded pending proposal is still useful for future screenshot regression coverage.
