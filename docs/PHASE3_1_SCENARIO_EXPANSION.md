# Phase 3.1 — Scenario Expansion and Regression Validation

Phase 3.1 proves that the trusted daily-work engine is data-driven. All ten existing beginner scenarios are loaded from the original `Work_Scenarios` content pack, validated at Worker startup, executed by the same engine, persisted in D1, and presented through the existing Inbox and TechOS flow. No scenario JSON or artwork was changed.

## Architecture

### Trusted content registry

`worker/src/catalog.ts` imports the content pack only into the Worker build. It validates every definition before registering it in an ID-keyed `ScenarioRegistry`. The registry exposes two different views:

- `getScenario(id)` returns the complete trusted definition inside the Worker.
- `listScenarios()` returns only assignment metadata: ID, title, category, difficulty, type, duration, description, assigner, environment, and availability.

The raw nodes, graph destinations, consequences, state changes, outcome rules, tiers, rewards, root cause, and future evidence are never returned by the metadata API. `scripts/verify-client-boundary.mjs` scans the production output for protected directories and content-derived markers from all ten scenarios.

Startup validation checks unique scenario/node/choice/outcome/tier IDs; supported node types; declared boolean state references; numeric consequences; valid start and destination nodes; outcome selection priority; tier references; graph reachability; acyclicity; and a path from every node to the sole terminal outcome node.

### Session execution

The client submits only a scenario ID to start and only `actionId`, `expectedVersion`, and `requestId` for a decision. The Worker:

1. Resolves the HttpOnly-cookie owner and trusted session.
2. Loads the trusted definition by the persisted scenario ID.
3. Confirms the action is on the current node and satisfies its state predicate.
4. Applies the authored boolean state mutations and score/time/stress/reputation consequences.
5. Follows the authored destination and reveals only the evidence on the newly reached node.
6. Resolves the first matching authored outcome and performance tier at the terminal node.
7. Persists with an optimistic version guard and returns a safe projection.

The engine does not assume a fixed path length, node sequence, best choice letter, score, duration, outcome, or number of investigation stages. `availableWhen` is supported generically for state-dependent actions and validated against declared state. The current ten definitions do not contain choice-level availability predicates; their state-dependent logic is expressed in outcome and tier `requiredState` conditions.

Evidence is associated with the reached authored node. The starting node evidence is visible at session creation; later evidence is appended only when a submitted action reaches that node. History includes player-visible action text and feedback, but excludes request IDs, choice scores, graph destinations, and future branches.

### Persistence and lifecycle

`scenario_sessions` keeps the full owner-scoped session envelope as trusted JSON plus indexed identity, scenario, status, version, and timestamps. Migration `worker/migrations/0002_multi_scenario_lifecycle.sql` preserves existing rows, adds the explicit `expired` status, and enforces at most one active scenario per owner.

Lifecycle behavior is:

- Starting the same active scenario resumes it.
- Starting another scenario while one is active returns `ACTIVE_ASSIGNMENT_CONFLICT`.
- Expired active rows are marked expired before a new session is created.
- Completed sessions remain independently retrievable and appear in My Tasks history.
- Repeated request IDs return the existing state without replaying consequences.
- Different requests with an old version return `STALE_SESSION`.
- Reopening TechOS or reloading the browser restores the authoritative Worker state.

Completion rewards are calculated and stored once with the attempt. Applying them to a career profile remains out of scope until the career system exists; reopening a result does not recalculate or reapply them.

### Assignment and TechOS integration

`GET /api/scenarios` returns the safe ten-item catalog. In local development, Scenario Lab requests an offer from `POST /api/dev/assignment-offers`; the Worker returns `404` unless `ENABLE_DEV_ASSIGNMENTS=true`. The UI's localhost check is only presentation—the server flag is the authorization boundary.

A generated offer enters the normal Notification Manager and Inbox flow. It must be accepted before appearing as the active My Tasks assignment. The one-active-assignment rule is enforced in both the coordinator for immediate feedback and the Worker for authority. Completed assignments remain viewable after a later assignment is accepted.

The generic TechOS task view renders the current authored prompt, visible actions, revealed evidence, history, and scenario-specific result. It uses scrollable responsive panels rather than a path-length percentage or scenario-specific component.

## Content compatibility audit

The single source file contains 10 scenarios, 92 nodes, and 246 decisions. All are beginner difficulty and use the same declared boolean state keys: `investigated`, `rootCauseIdentified`, `fixApplied`, `testsPassed`, `escalated`, `qualityChecksPassed`, and `handoffComplete`. Supported node types found in the pack are investigation, diagnosis, implementation, verification, communication, and outcome.

Each scenario has four authored outcomes selected with `firstMatchingRequiredState`, plus score/time/state-based completion tiers for the success outcome. Every choice has authored feedback, score, time cost, stress change, reputation change, state mutations, and destination. Evidence is an array of strings on nodes. No content file uses a separate evidence ID/reference table, choice-level condition, quality numeric metric, or risk numeric metric.

| Scenario | Category | Type | Start | Nodes | Decisions | Authored terminal sequences |
| --- | --- | --- | --- | --- | ---: | ---: |
| `NET-WORK-B-001` | C# and .NET | `bug_fix` | `ticket` | 10 | 27 | 183 |
| `NET-WORK-B-002` | C# and .NET | `build_failure` | `ticket` | 9 | 24 | 83 |
| `NET-WORK-B-003` | ASP.NET Core | `api_contract_bug` | `ticket` | 9 | 24 | 97 |
| `NET-WORK-B-004` | ASP.NET Core | `frontend_api_integration` | `ticket` | 8 | 21 | 69 |
| `NET-WORK-B-005` | Software Development Operations | `deployment_configuration` | `ticket` | 11 | 30 | 181 |
| `NET-WORK-B-006` | C# and .NET | `query_logic_bug` | `ticket` | 9 | 24 | 129 |
| `NET-WORK-B-007` | ASP.NET Core | `dependency_injection_failure` | `ticket` | 8 | 21 | 69 |
| `NET-WORK-B-008` | Database and EF Core | `input_validation_bug` | `ticket` | 9 | 24 | 97 |
| `NET-WORK-B-009` | Database and EF Core | `missing_resource_handling` | `ticket` | 9 | 24 | 97 |
| `NET-WORK-B-010` | Software Development Operations | `ci_dependency_restore` | `ticket` | 10 | 27 | 139 |

No schema incompatibility or content defect required a JSON correction. The existing schema has no `availableWhen` field, so conditional-choice coverage is not applicable to the supplied pack; the shared type, validator, safe-view filter, and decision validator support it for future definitions.

## Scenario verification matrix

All backend columns below were verified through the real engine, safe API projection, and persistence service. “Resume” includes a mid-session authoritative read and same-scenario start/resume for every scenario. Visual QA is marked only for scenarios actually inspected in the browser.

| Scenario ID | Category | Difficulty | Nodes | Decisions | Backend registration | Start | Branching | Evidence | Completion | Scoring | Resume | Security | Visual QA |
| --- | --- | --- | ---: | ---: | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `NET-WORK-B-001` | C# and .NET | Beginner | 10 | 27 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| `NET-WORK-B-002` | C# and .NET | Beginner | 9 | 24 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_VISUAL_REVIEW |
| `NET-WORK-B-003` | ASP.NET Core | Beginner | 9 | 24 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| `NET-WORK-B-004` | ASP.NET Core | Beginner | 8 | 21 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_VISUAL_REVIEW |
| `NET-WORK-B-005` | Software Development Operations | Beginner | 11 | 30 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| `NET-WORK-B-006` | C# and .NET | Beginner | 9 | 24 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_VISUAL_REVIEW |
| `NET-WORK-B-007` | ASP.NET Core | Beginner | 8 | 21 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_VISUAL_REVIEW |
| `NET-WORK-B-008` | Database and EF Core | Beginner | 9 | 24 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| `NET-WORK-B-009` | Database and EF Core | Beginner | 9 | 24 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_VISUAL_REVIEW |
| `NET-WORK-B-010` | Software Development Operations | Beginner | 10 | 27 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_VISUAL_REVIEW |

`NET-WORK-B-001` retains the Phase 3 browser regression and its deterministic mistake/recovery result of Excellent, 42 points, and 37 minutes. During Phase 3.1, its saved completed results were also displayed in the generic My Tasks history. Direct Phase 3.1 browser runs completed `NET-WORK-B-003` (Excellent, 45 points, 19 minutes), `NET-WORK-B-008` (Excellent, 44 points, 23 minutes), and `NET-WORK-B-005` (Excellent, 51 points, 29 minutes).

The other six scenarios were fully executed through all 586 of their authored terminal sequences by automated real-engine exploration, but their individual screens were not directly inspected; they are therefore not mislabeled as visual passes.

## Regression coverage

The scenario exploration test starts with `createSession`, obtains available actions from `toSafeView`, and advances only with `applyDecision`. It never assigns node destinations or state directly. Across all 10 acyclic graphs it executes every one of the 1,144 authored decision sequences to a terminal result. It verifies:

- Every authored outcome is reachable for every scenario.
- Success and failure paths exist.
- A successful recovery after at least one negative-score decision exists.
- Scores equal the sum of the actual authored choices.
- Completion tiers are one of the scenario's authored tiers.
- Reached-node evidence is revealed and current actions remain available.
- A single owner can sequentially start, resume, complete, and retain ten independent attempts.

The supplied pack has no choice-level state predicates, so “state-aware” and structural path counts are identical. The engine still evaluates availability predicates at both rendering and submission time.

API tests cover safe catalog metadata, server-disabled development offers, HttpOnly-cookie ownership, cross-owner isolation, invalid decisions, stale versions, duplicate requests, expiry, active-assignment conflicts, malformed JSON, authoritative refresh, completed-result resume, and absence of hidden graph/scoring/evidence data.

### Final validation results

| Check | Result |
| --- | --- |
| Baseline before Phase 3.1 | 18 tests passed |
| Final automated suite | 35 passed, 0 failed (17 tests added) |
| Worker suite | 29 passed, 0 failed |
| Exhaustive scenario suite | 12 passed, 0 failed; 1,144 terminal sequences |
| Security/API suite | 12 passed, 0 failed |
| Content validation | PASS — 10 scenarios, 92 nodes, 246 decisions |
| Frontend TypeScript | PASS |
| Worker TypeScript | PASS |
| Vite production build | PASS |
| Client-boundary scan | PASS — no question banks or scenario graphs emitted |
| Production dependency audit | PASS — 0 vulnerabilities |
| D1 migration | PASS — 3 pre-existing attempts preserved; repeat run reported no pending migrations |
| Browser category coverage | PASS — C#/.NET regression plus direct ASP.NET, Database/EF, and DevOps flows |

After browser QA, the same preserved local database contained seven attempts (five completed and two active test identities). No database reset or destructive test cleanup was performed.

## Browser QA

The browser was exercised through the actual Phaser and TechOS application on 18 November 2026:

`Office → Inbox → Scenario Lab → Offer → Accept → Workstation → TechOS → My Tasks → Evidence/decisions → Results`

Observed results:

- Office, player, NPCs, furniture, workstation pathfinding, and typing state still rendered and operated.
- Scenario Lab displayed all ten safe metadata cards and created ordinary Inbox notifications.
- A conflicting second offer remained unaccepted and displayed a clear finish/resume message.
- ASP.NET Core, Database/EF Core, and DevOps scenarios progressively revealed their own evidence, history, actions, results, technical explanations, milestones, and rewards.
- Completed assignments remained in My Tasks while a newer assignment became active.
- Long result content and the ten-card selector remained scrollable and readable at desktop and 640×800 viewports.
- TechOS could return to the office; the office HUD and workstation state remained functional.

## Adding a scenario

1. Add a definition to a backend-only scenario JSON pack using the existing schema. Do not place it in `public` or import it from `src`.
2. Declare its boolean initial state and use only supported node types and consequence fields.
3. Give every non-outcome node unique choices with valid destinations and every outcome/tier condition valid state keys.
4. Add the pack to the trusted registry import if it is a new file.
5. Run content validation and the scenario registry suite; add an expected terminal-sequence count after reviewing the exhaustive result.
6. Run API/security, Worker and frontend type checks, production build, and client-boundary validation.
7. Generate an offer through local Scenario Lab and visually inspect its longest content, evidence, recovery, and result paths.

Ordinary scenarios require no new TypeScript gameplay branch or TechOS component.

## Commands

```powershell
npm run validate:content
npm run test:scenarios
npm run test:security
npm run backend:test
npm run typecheck
npm run backend:typecheck
npm run backend:db:migrate
npm run build
```

For local browser testing, `npm run dev:all` enables the development offer endpoint for the local Worker. Production authentication, career reward application, replay rules, and new scenario content remain outside Phase 3.1.
