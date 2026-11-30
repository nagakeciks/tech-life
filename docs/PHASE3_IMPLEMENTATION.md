# Phase 3 — Trusted Daily Work Scenario Engine

Phase 3 integrates the existing `NET-WORK-B-001` scenario, **Profile Save Fails for an Optional Display Name**, without rewriting its content or flattening its branches.

## Implemented scope

- Cloudflare Worker TypeScript scenario engine in `worker/src`.
- Local Cloudflare D1 persistence with optimistic version checks.
- HttpOnly local development identity cookie; API requests never accept a player ID as authorization.
- Safe start/resume, current-session and decision endpoints.
- Idempotent decision request IDs and stale-session rejection.
- Current-node validation, explicit state mutation, evidence reveal, branch traversal, terminal outcome selection and completion-tier evaluation.
- TechOS investigation workspace with current objective, arbitrary action count, evidence locker, selected-action feedback and action history.
- Server-calculated completion results, performance, milestones, consequences, rewards and technical feedback.
- Mid-task close/reopen, browser reload, active-session resume and completed-result resume.

The interview engine and full career progression remain out of scope.

## Local startup

Requirements: a current Node.js release supported by Wrangler and npm.

```powershell
cd D:\kerja\Games\TechLife
npm install
npm run backend:db:migrate
npm run dev:all
```

Open `http://127.0.0.1:5173/`. Vite proxies `/api` to the local Worker at `http://127.0.0.1:8787`.

The local database is stored under `worker/.wrangler/state`. Re-run `npm run backend:db:migrate` whenever a new migration is added. Wrangler's local development uses the local Workers runtime and local D1 data; see the official [Workers local development](https://developers.cloudflare.com/workers/local-development/local-data/) and [D1 local development](https://developers.cloudflare.com/d1/best-practices/local-development/) documentation.

The zero UUID in `worker/wrangler.jsonc` is intentionally a local placeholder. Create a real D1 database and replace it before any deployment. The `techlife_dev_session` cookie is a local anonymous session mechanism, not production authentication.

Useful commands:

```powershell
npm run backend:dev
npm run backend:test
npm run backend:typecheck
npm run validate:content
npm run typecheck
npm run build
```

## API

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Local service health |
| `GET` | `/api/scenarios/:id/assignment` | Safe assignment metadata |
| `POST` | `/api/scenario-sessions` | Start or resume the latest non-expired session |
| `GET` | `/api/scenario-sessions/:sessionId` | Restore authoritative session state |
| `POST` | `/api/scenario-sessions/:sessionId/decisions` | Submit one current-node action |

Decision input contains only `actionId`, `expectedVersion` and `requestId`. The API does not accept state flags, scores, rewards, completion tiers or destination nodes.

Before completion, responses contain only:

- Safe ticket and environment metadata.
- Current objective type, prompt and evidence.
- Current action IDs and text.
- Previously revealed evidence.
- Selected action text and feedback.
- Safe session status/version metadata.

They do not contain future nodes, graph links, choice consequences, state changes, accumulated scoring, outcome rules, rewards, root cause or completion thresholds. Root cause, technical explanation, rewards and performance appear only in a terminal result.

## Persistence and concurrency

`scenario_sessions` stores an owner-scoped session envelope with schema version `1`, current node, state, revealed evidence, decision history, accumulated metrics, outcome, version and expiry. Phase 3.1 migration `0002_multi_scenario_lifecycle.sql` preserves existing rows, adds the explicit expired status, and uses a partial unique index to permit at most one active session per owner across scenarios.

Decision writes use a single `UPDATE ... WHERE version = ?` guard. A repeated `requestId` returns the existing authoritative view without applying progress or rewards twice. A different request against an old version receives `409 STALE_SESSION`.

Completed sessions remain resumable until expiry, so reopening My Tasks or reloading the browser restores the result rather than silently creating a second playthrough.

## Actual content semantics

The engine uses the original JSON in `Work_Scenarios/tech_life_dotnet_work_scenarios_beginner_001_010.json` as trusted server input. For `NET-WORK-B-001` it preserves:

- 10 nodes and 27 authored decisions.
- Investigation, diagnosis, implementation, verification, communication and outcome node types.
- Explicit per-choice state changes, score, time, stress and reputation effects.
- `firstMatchingRequiredState` outcome priority.
- Existing success, partial success, escalated and failure outcomes.
- Existing excellent, efficient and completed performance tiers.

The current content schema has no per-choice requirement field. The engine therefore validates choices by current-node membership and does not invent requirements. Outcome and tier `requiredState` checks use the authored schema exactly.

## Test coverage

The automated suite covers:

- Scenario start and safe initial visibility.
- Valid and invalid decisions.
- Explicit state mutation and evidence reveal.
- Direct and recovery branches.
- A deliberate mistake followed by successful recovery.
- Outcome and excellent/efficient performance calculation.
- Active and completed session resume.
- Expired-session rejection.
- Duplicate request idempotency and stale-write rejection.
- Cookie identity isolation and friendly API errors.
- Absence of hidden active-scenario fields and future evidence.
- All retained Phase 2 notification/coordinator tests.
- Production client-bundle boundary scanning.

## Visual QA performed

The actual browser flow was exercised on 18 November 2026:

`Office → Inbox → Accept Assignment → Workstation → TechOS → My Tasks → Investigate → Mistake → Recover → Fix → Verify → Handoff → Excellent Results → Office`

Verified observations:

- The copied office, player and workstation interaction still render and operate.
- Clicking a workstation still pathfinds and enters the typing state.
- TechOS opens only from a ready workstation and returns to the same office state.
- Initial UI shows only ticket evidence and the three authored current actions.
- The incorrect IIS restart reveals only its authored feedback and the recovery node evidence.
- Closing and reopening TechOS preserves the recovery step and history.
- Debugging, diagnosis, implementation, regression verification and handoff reveal evidence progressively.
- Recovery completion produces the authored success outcome and `excellent` tier at score `42`, time `37`, reputation change `+6`, stress change `+2`.
- The efficient path produces score `41`, time `18` and the authored `efficient` tier.
- A full browser reload followed by reopening the workstation restores completed results from D1.
- The final Return to Office path leaves workstation access and the office scene functional.

The reload test exposed and led to a fix for completed sessions being restarted; a dedicated regression test now covers that case.

## Known build notes

- Production dependency audit: `0` vulnerabilities.
- npm currently reports five high-severity **development-only** findings through the latest Vite/Vitest dependency on `picomatch@4.0.7` (GHSA-fc5q-39xc-vjpf). npm's offered remediation is a major downgrade of both tools, so it was not force-applied. This does not enter the production dependency tree, but should be rechecked when upstream packages publish a patched dependency.
- Vite reports the existing Phaser client chunk-size warning. It does not block the build; Phaser/code splitting can be handled as a later loading-performance task.

## Extension order

Phase 3.1 completed the first two items for all ten scenarios with startup schema/graph validation and exhaustive real-engine path coverage. See `docs/PHASE3_1_SCENARIO_EXPANSION.md`.

1. Add production authentication and owner mapping before remote deployment.
2. Move career reward application into one authoritative backend transaction once career progression is in scope.
3. Implement interviews as a separate trusted engine using the audited question-bank schema.
