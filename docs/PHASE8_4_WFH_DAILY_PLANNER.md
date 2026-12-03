# Phase 8.4 — WFH Daily Planner and Workday Progression

Status: **PASS**

Verified: 2026-12-03

Branch: `feature/phase8-3d-wfh-daily-planner`

Base checkpoint: `8780cf789088de4613444cf9937fd3aee4956d9e`

## Scope and recovered checkpoint

Phase 8.4 was resumed from uncommitted work on the expected feature branch. The branch still pointed directly to the completed Phase 8.3 checkpoint, all planner changes were intact, and no reimplementation or reset was needed. The recovered work already contained the planner controller, shared TechOS/WFH entry points, planner UI, responsive styling, and the first 12 planner tests.

The interrupted checkpoint was completed by:

- finishing actual browser journeys for assignment completion, unfinished work, payday, expenses, and WFH regressions;
- refreshing the 3D room status panel when trusted career/finance data changes;
- preventing the committed summary from becoming interactive before its post-advance refresh finishes;
- adding regression tests for both browser-discovered defects;
- removing the temporary browser fixture and isolated D1 database;
- completing the full validation, documentation, commit, and push checkpoint.

The milestone remains WFH-only. No office scene, office NPC, navigation, pathfinding, map, furniture, artwork, question bank, scenario content, Worker endpoint, migration, or remote D1 data was changed.

## Player flow

`3D WFH → Daily Planner or Laptop → TechOS → Assignment → End Workday → Career/Finance refresh`

The planner can be opened from the 3D room control or the TechOS desktop. Both paths select the same `planner` TechOS app, use the existing workstation/input lock, and render the same `Wfh3dDailyPlanner` instance.

Closing TechOS restores the WFH canvas focus and the laptop, phone, coffee, lighting, and character-customization controls.

## Planner architecture

`Wfh3dDailyPlanner` is a read-heavy projection and workday-action controller. It owns presentation state, a local reviewed-result set, and the one unresolved calendar request. It does not own career, assignment, reward, payroll, or calendar policy.

| Planner area | Existing authority |
| --- | --- |
| Date, workday, next payday, salary accrual, balance, expenses | `FinanceRepository.getOverview()` |
| Explicit calendar advancement | `FinanceRepository.advanceDay(expectedVersion, requestId)` |
| Employer, role, employment availability | Career profile API |
| Career XP, skill XP, performance, work progress | Career progress API |
| Promotion and effective salary state | Promotions API |
| Offered/accepted/in-progress assignment | Career assignment delivery API |
| Persisted scenario completion/result | Scenario sessions API |
| Inbox objective and assignment notification | Existing `NotificationManager` |
| Active assignment and TechOS mode | `TechLifeUiCoordinator` |

The controller loads those sources concurrently with explicit `loading`, `ready`, `partial`, and `unavailable` states. A failed secondary source does not replace available trusted values with fabricated data.

`TRUSTED_DATA_REFRESHED` is a coordinator event, not a gameplay mutation. A successful End Workday dispatches it after finance notifications and career data refresh. The 3D status controller responds by re-reading career and finance, keeping its date and employment card synchronized with the planner without adding polling.

## Today, objectives, assignment, and finance

The Today view shows the trusted game date, weekday, workday/non-workday state, employer, role, WFH status, assignment state, and next payday.

Daily objectives are projections only:

- Review Inbox from unread work-assignment notifications.
- Accept assignment from trusted delivery/coordinator state.
- Complete assignment from trusted assignment/session state.
- Review result as an explicitly local, temporary UI state.
- End Workday only after an explicit committed calendar action.

No objective grants XP or mutates a scenario.

The assignment projection preserves `offered`, `accepted`, `in_progress`, `completed`, `not_completed`, `unavailable`, `exhausted`, and no-assignment states. The planner navigates to the existing Inbox, My Tasks, or persisted result; it does not simplify scenario branching or start a duplicate session.

The financial outlook displays Worker-derived monthly salary, confirmed accrued salary, eligible workdays, expected payday amount, cash balance, and outstanding obligations. Estimates are labeled projections and are never presented as committed income.

## End Workday and exactly-once safety

End Workday is the only planner calendar mutation. Opening, refreshing, closing, or reviewing the planner never advances time.

1. The player explicitly requests End Workday.
2. A confirmation identifies the current trusted date and warns about offered, accepted, or in-progress work.
3. The controller captures the current calendar version and creates one request ID.
4. Rapid duplicate confirmation calls share one in-flight promise.
5. The existing Worker classifies and commits the day.
6. The controller refreshes finance, career, promotions, delivery, and scenario sessions while the action remains locked.
7. Only after that refresh completes is the committed summary exposed.
8. One Continue action returns to the refreshed planner and the 3D room status observes the same trusted date.

If the response is lost, the controller first re-reads finance. A moved calendar version is reconciled by replaying only the original idempotency key. A retry never creates a new request ID. A stale-version response clears the unresolved request, refreshes current state, and requires a new player confirmation.

The summary renders the actual Worker classification: `completed_assignment`, `continued_assignment`, `no_assignment_available`, `skipped_workday`, `weekend`, or `unemployed`. It displays returned accrual, Career XP, payrolls, transactions, expenses, notices, balance, and period transition without applying a second reward or finance mutation.

## Calendar and finance verification

The existing Worker policy remained unchanged:

- 28-day game month;
- Monday–Friday workdays and Saturday/Sunday non-working days;
- Day 26 payday;
- Day 28 recurring expenses;
- promotion salary history and effective salary remain Worker-owned.

Automated Worker regressions cover employed/unemployed days, every workday classification, continued work, no available assignment, salary accrual, payday, expenses, outstanding obligations, next-month transitions, promotion salary changes, and transaction/reward idempotency.

The browser journey independently observed:

- Day 2 `completed_assignment`: RM140 accrued and +100 recorded Career XP.
- Day 26: RM140 actually credited for one eligible workday; confirmed balance RM140.
- Day 28: RM140 paid toward rent; RM510 rent, RM350 food, RM120 transportation, and RM80 utilities remained outstanding (RM1,060 total).
- Month transition: Year 1 Month 1 Day 28 → Year 1 Month 2 Day 1.
- Finance notices appeared in the existing phone/Inbox flow exactly once for the committed events.

## Actual browser gameplay QA

Browser QA used the actual Vite application and local Worker with a separately migrated, disposable Wrangler persistence directory and disposable browser identity. The primary `.wrangler/state`, existing players, and remote D1 were not used. The temporary fixture and D1 directory were deleted after QA.

### Journey A — Daily Planner: PASS

- Opened from the 3D WFH control.
- Opened again from the TechOS desktop icon.
- Both views showed the same date, employer, role, assignment, objectives, and finance data.
- Closing TechOS restored canvas focus and all room controls.

### Journey B — Work Assignment: PASS

The disposable IT Support Technician accepted and completed the real branching assignment `IT-WORK-B-040 — Automated Log Analysis Produces Incorrect Results`.

- Result: Success / Excellent
- Scenario score: 42
- Time: 27 minutes
- Career XP: +100
- IT Operations & Automation XP: +60
- Employee performance: 100/100
- Career dashboard after completion: total XP 100, rewarded assignments 1, exactly-once career completions 1

The persisted result remained available from the planner after navigation/reload. Assignment completion did not advance the calendar.

### Journey C — End Workday: PASS

- Cancelled the Day 2 confirmation and verified the date remained Day 2.
- Confirmed once and observed one committed `completed_assignment` result.
- The summary showed RM140 accrual and +100 already-recorded Career XP without a second reward mutation.
- The planner and 3D status panel both refreshed to Day 3.

### Journey D — Unfinished Work: PASS

- Ended Day 1 with the real scenario in progress.
- Worker returned `continued_assignment`, zero salary accrual, and zero Career XP for that day.
- The calendar moved once to Day 2 and the same scenario resumed at its persisted decision node.

### Journey E — Payday and month end: PASS

- Advanced the same disposable identity through the real Worker calendar.
- Observed Day 26 payroll, committed salary transaction, notification, and balance.
- Observed Day 28 expense settlement, four outstanding obligations, finance notices, and Month 2 transition.
- The planner and room status agreed on Year 1 Month 2 Day 1 after Continue.

### Journey F — WFH regression: PASS

- Coffee locked conflicting input, completed, and restored idle controls.
- Phone opened the existing Inbox with payroll/expense notifications.
- Daytime/Working/Evening lighting remained selectable; Evening applied successfully after planner use.
- Character customization opened and cancelled without losing room input.
- Laptop opened the existing TechOS workspace and closed back to an enabled WFH room.
- Final browser console errors: 0.

## Responsive QA

Actual rendered layouts were inspected at **1280×720**, **640×800**, and **500×800**.

- Desktop uses the intended two-column planner layout.
- 640 px and 500 px stack Today, assignment, objectives, progress, finance, and calendar action cards.
- At 500×800, `documentElement.scrollWidth === clientWidth === 500`; there is no document-level horizontal overflow.
- The End Workday confirmation fits at 500 px and keeps both actions visible.
- The committed summary is internally scrollable when payday/expense detail exceeds the viewport.
- TechOS desktop icons remain horizontally navigable at narrow width.
- The tested viewport override was reset after QA.

## Automated validation

| Check | Result |
| --- | --- |
| `npm run validate:content` | PASS — 1,200 questions and 160 scenarios validated |
| `npm run backend:typecheck` | PASS |
| `npm run typecheck` | PASS |
| `npm run test` | PASS — 352 tests across 19 files |
| `npm run build` | PASS |
| Client-content boundary | PASS — no question banks or work-scenario graphs imported or emitted |

Phase 8.3 baseline was 338 tests across 18 files. Phase 8.4 adds 14 tests: 13 planner tests and one coordinator broadcast test. Existing daily-life integration coverage was strengthened for the trusted refresh boundary.

New coverage includes coherent/partial/unavailable projection, employment and non-working states, assignment lifecycle, local result review, confirmation/cancellation, duplicate coalescing, locked post-commit refresh, stable request IDs, lost-response reconciliation, stale versions, trusted summary data, responsive/integration boundaries, and 3D status refresh signaling.

The content validator still reports the established compatibility warnings for ten original .NET Beginner scenarios that omit `scenarioType` and `completionAssessment`. Phase 8.4 did not rewrite that content.

## Production measurements

- Vite: 514 modules transformed in 7.33 seconds.
- CSS: 79.39 kB minified / 15.52 kB gzip.
- Dynamic `WorkFromHome3DRuntime` chunk: 920.67 kB / 217.17 kB gzip.
- Main client chunk: 1,436.53 kB / 379.31 kB gzip.
- The existing greater-than-500 kB chunk warning remains.
- Babylon remains dynamically imported on the 3D WFH route.
- No UI framework, polling loop, model asset, or duplicate finance subscription was added.

## Files changed

- `src/gameplay/coordinator/TechLifeUiCoordinator.ts`
- `src/gameplay/inbox/InboxTypes.ts`
- `src/ui/TechLifeUi.ts`
- `src/ui/techlife-ui.css`
- `src/wfh3d/Wfh3dDailyPlanner.ts`
- `src/wfh3d/Wfh3dWorkstationController.ts`
- `src/wfh3d/WorkFromHome3DRuntime.ts`
- `tests/ui-coordinator.test.ts`
- `tests/wfh3d-daily-life.test.ts`
- `tests/wfh3d-daily-planner.test.ts`
- `docs/PHASE8_4_WFH_DAILY_PLANNER.md`

## Known limitations

- Reviewing a result is intentionally local UI state; it is not a trusted achievement and resets on reload.
- The 3D WFH route remains opt-in at `?scene=wfh-3d`; default-route retirement is a separate milestone.
- The existing assignment-delivery service may offer the next eligible assignment after a completion. The planner projects that state but does not add a new scheduler.
- Large production chunks and the original .NET scenario compatibility warnings are pre-existing follow-up work.
- Phase 8.4 adds no new backend migration or endpoint and does not change promotion/payroll policy.

## Remaining work and exact next action

No required Phase 8.4 implementation or QA item remains.

The exact next repository action is to preserve this verified checkpoint in commit `feat: add 3D WFH daily planner and workday flow` and push only `feature/phase8-3d-wfh-daily-planner`.

For the next development milestone, keep the WFH-only direction: make the 3D WFH route the normal entry path, remove remaining office wording/hard dependencies through compatibility-safe contracts, and keep TechOS career/interview/work/finance flows laptop-accessible. Do not begin the discussed technical-assessment product pivot unless a separate milestone explicitly authorizes it.
