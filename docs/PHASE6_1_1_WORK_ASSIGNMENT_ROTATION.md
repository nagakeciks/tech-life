# Phase 6.1.1 + 6.1.2 — Work Assignment Rotation

## Scope and outcome

Phase 6.1.1/6.1.2 registers all supplied Beginner and Intermediate .NET work content in the existing trusted scenario engine. It adds persistent, Worker-selected career assignments, a ten-success Intermediate unlock, deterministic mixed-difficulty scheduling, and a compact Work Progress view. It does not add another scenario, XP, performance, or notification engine.

The separate Sprite workspace and all artwork remain unchanged.

## Registered content

| Pack | Difficulty | Scenarios | Nodes | Choices | IDs |
|---|---:|---:|---:|---:|---|
| `tech_life_dotnet_work_scenarios_beginner_001_010.json` | Beginner | 10 | 92 | 246 | `NET-WORK-B-001`–`010` |
| `tech_life_dotnet_work_scenarios_beginner_011_040.json` | Beginner | 30 | 245 | 645 | `NET-WORK-B-011`–`040` |
| `tech_life_dotnet_work_scenarios_intermediate_001_040.json` | Intermediate | 40 | 430 | 1,170 | `NET-WORK-I-001`–`040` |
| **Total** |  | **80** | **767** | **2,061** |  |

The Worker catalog imports packs, not individual scenario IDs. Duplicate IDs are rejected across files. Safe catalog responses include only assignment metadata; nodes, choices, state changes, scoring, solutions, root causes, and outcome graphs remain Worker-only.

## Schema validation and compatibility

Validation covers JSON syntax, stable/unique IDs, supported difficulty and category metadata, start nodes, node and decision destinations, reachable outcomes, state mutation conditions, evidence, completion selection, scoring, explicit skill mapping, and safe serialization. Automated branch execution completes every authored path for all 80 scenarios.

One source incompatibility was found: `NET-WORK-B-011`–`NET-WORK-B-020` omit both `scenarioType` and `completionAssessment`. Their authored nodes, decisions, state transitions, and outcomes are otherwise compatible. The JSON narratives were not rewritten. Catalog normalization and the validator apply these backward-compatible values and emit explicit warnings:

- `scenarioType`: `general_maintenance`
- Excellent: minimum score 36
- Efficient: minimum score 27 and no more than `estimatedDurationMinutes + 4`
- Completed: success fallback
- Not completed: non-success fallback

No scenario branch, evidence, decision, consequence, or outcome was simplified.

## Scenario category to skill mapping

The Phase 6.1 four-skill model is retained. Every registered category has an explicit mapping:

| Skill | Scenario categories |
|---|---|
| C# / .NET | C# and .NET; Async and Concurrency; Performance and Memory; Testing |
| ASP.NET Core | ASP.NET Core; API Integration; Background Services; Caching and Performance; Resilience; Security; Security and Authentication |
| Database / EF Core | Database and EF Core; Entity Framework Core; SQL Server and Data Access |
| DevOps | Software Development Operations; Deployment and Configuration; Observability |

Unknown categories are not silently mapped to C#; they fail validation and are excluded from selection until deliberately mapped.

## Trusted assignment lifecycle

`GET /api/career-assignment` is the idempotent delivery trigger. The Worker:

1. Resolves the HttpOnly local identity and active employment.
2. Rejects unemployed and IT Support profiles from .NET rotation.
3. Reuses an existing offered, accepted, or in-progress assignment.
4. Derives trusted progress from career scenario sessions and .NET employment history.
5. Excludes every scenario already assigned or attempted in the career rotation.
6. Selects a deterministic candidate and persists it before returning safe metadata.

`POST /api/career-assignments/:id/accept` accepts only an assignment owned by the current identity and current .NET employment. A normal `POST /api/scenario-sessions` is then authorized only when its scenario is the accepted assignment. Arbitrary or locked scenario IDs are rejected. Scenario Lab continues through its existing development-only bypass and never affects normal rotation, unlocks, or rewards.

The lifecycle is `offered → accepted → in_progress → completed | not_completed`; `cancelled` is used for a stale offer when employment changes. D1 constraints enforce one current assignment per owner, unique owner/scenario rotation history, unique sequence numbers, and a unique linked scenario session.

An unsuccessful terminal result is a consumed career attempt and is not issued again as brand-new work. Practice remains available through Scenario Lab, without career rewards or unlock credit.

## Difficulty progression and rotation

`INTERMEDIATE_UNLOCK_BEGINNER_SUCCESSES` is the single configurable threshold and is currently 10. Intermediate unlock requires ten distinct Beginner scenario IDs with:

- `source = career`
- a completed session
- a successful trusted outcome
- an employment ID belonging to the identity's valid .NET Developer employment history

Failures, Lab/legacy sessions, duplicate scenario IDs, missing employment, and unrelated career tracks do not count. The unlock persists across employer changes because it is derived across valid .NET employment history; Phase 6.1 rewards remain employment-scoped.

Before unlock, only remaining Beginner work is scheduled. After unlock, the bounded deterministic cycle is:

`Beginner, Beginner, Intermediate, Beginner, Beginner, Beginner, Intermediate, Beginner, Beginner, Intermediate`

This is exactly 70/30 over each complete ten-assignment cycle. Selection falls back to the other pool when the preferred pool is empty, so Intermediate work is not starved and an exhausted Beginner pool does not block progress. When both pools are exhausted, the API returns: `You've completed all currently available work assignments.`

Stable owner/scenario hashing balances ordering without nondeterministic random selection. Repeated and concurrent delivery requests resolve to the same persisted current record.

## Phase 6.1 reward integration

Completion continues through `CareerProgressionService` and the immutable reward ledger. No reward is issued by assignment delivery, acceptance, or difficulty unlock. Exactly-once processing, Scenario Lab exclusion, employment checks, replay protection, and scenario-per-employment uniqueness remain intact.

The configured Intermediate multiplier is 1.5. Browser gameplay confirmed an Excellent Intermediate result produced 150 Career XP and 90 skill XP from the existing 100/60 Excellent bases. Performance remained a separate 100/100 evaluation.

## APIs and UI

- `GET /api/career-assignment`: get or atomically deliver the one current career assignment.
- `POST /api/career-assignments/:id/accept`: accept the owned offered assignment.
- `GET /api/career-progress`: existing dashboard response plus trusted `workProgress`.
- Existing scenario-session and decision routes continue to execute all difficulties.

Inbox derives one stable local notification ID from the persisted assignment ID, includes company/category/difficulty metadata, and synchronizes accepted or in-progress Worker state after reload. My Tasks displays company, category, difficulty, status, completion history, and existing reward results. Career adds a compact Work Progress section with Beginner/Intermediate totals, unlock progress, current assignment difficulty, and remaining eligible work.

## D1 migration

Migration `0008_career_assignment_rotation.sql` adds `career_assignments` and its uniqueness/index constraints. It is additive and non-destructive. Progress and unlock state are derived from trusted history rather than duplicated in a mutable counter.

The migration was applied locally without resetting `.wrangler/state`. Existing sessions, employment records, and reward-ledger rows remained present.

## Automated verification

- Content validator: PASS, with the 20 intentional compatibility warnings described above.
- Vitest: 11 files, 158 tests, all passing.
- All 80 scenarios execute through the generic engine; 82 registry/content cases pass.
- Rotation suite covers 0/9/10 unlock boundaries, exclusions, prior employment, concurrency, stable pending work, 70/30 fairness, pool fallback, exhaustion, category mappings, ownership, and arbitrary-ID blocking.
- Frontend TypeScript: PASS.
- Worker TypeScript: PASS.
- Production Vite build: PASS.
- Client-boundary scan: PASS; no question bank or scenario graph enters the bundle.

## Browser gameplay QA

QA used two disposable local identities and server/D1-side fixtures; no frontend unlock flag was fabricated and the user's existing gameplay history was not reset. The exact fixture identities and their dependent rows were removed afterward.

- Beginner: accepted `NET-WORK-B-011` from Inbox, walked to a development workstation, opened TechOS, completed all decisions with evidence, received Excellent, 100 Career XP, 60 C#/.NET skill XP, and 100/100 performance. The next eligible Beginner notification arrived, and reload restored server state.
- Intermediate: ten distinct successful Beginner career sessions produced `Intermediate unlocked`; deterministic sequence position delivered `NET-WORK-I-040`. The full investigation/diagnosis/implementation/verification/handoff branch completed with Excellent, 150 Career XP, 90 DevOps skill XP, and 100/100 performance. The next weighted assignment was Beginner and the completed Intermediate did not repeat.
- Layout: visually inspected at 1280×720, 640×800, and 500×800. Inbox, titles, badges, result cards, and stacked Work Progress cards remained readable and usable with internal vertical scrolling and no horizontal page overflow.

Browser QA found and fixed two real compatibility issues: a request-ID fallback for browsers without `crypto.randomUUID`, and a guard preventing repeated task-history reloads after a history API error.

## Remaining limitations

- Career failures are consumed attempts; a dedicated manager-approved retry workflow is not part of this phase.
- Assignment notification bodies persist in the existing browser-local Inbox repository while canonical assignment state persists in D1. Stable IDs and Worker resynchronization prevent duplicates for one local identity, but account-level cross-device Inbox storage is a later concern.
- The Vite build retains its existing large Phaser bundle warning; this is unrelated to scenario security or rotation behavior.
- Advanced .NET and IT Support work scenarios remain intentionally unavailable.

