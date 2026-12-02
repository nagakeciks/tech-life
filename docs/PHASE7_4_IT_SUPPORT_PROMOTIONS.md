# Tech Life Phase 7.4 — IT Support Career Promotions

Status: **PASS** — implementation, isolated browser journeys, full regression, production build and local migration verification are complete.

Branch: `feature/it-support-promotions`

Base commit: `5736822affce35c4370b3105647ef5c4c626f02c` (`feature/it-support-intermediate` Phase 7.3)

Commit message: `feat: enable IT Support career promotions`

No files in the independent Sprite project were changed. The primary `.wrangler/state`, primary development identity, artwork and remote Cloudflare resources were not modified.

## Career ladder and final requirements

The existing promotion engine now supports the existing IT Support levels. No level IDs or multipliers were added or renamed.

| Transition | Successful work | Career XP | Relevant skills | Current-employer performance | Intermediate work | Prior salary |
|---|---:|---:|---:|---:|---:|---|
| Junior IT Support → IT Support Engineer | 10 distinct successful IT Support scenarios | 600 | 2 IT Support skills at Level 2+ | 70/100 | None | Any prior promotion salary must be effective |
| IT Support Engineer → Senior IT Support Engineer | 25 distinct successful IT Support scenarios | 1,800 | 2 IT Support skills at Level 3+ | 80/100 | 3 distinct successful Intermediate IT Support scenarios | Engineer salary must be effective |

Active employment, same-track career metadata and a configured one-rank transition are mandatory. Senior is the highest implemented IT Support level.

## Feasibility and balance

The requirements are achievable with the registered 40 Beginner and 40 Intermediate IT Support scenarios and the existing `career-rewards-v1` policy:

- Beginner Excellent/Efficient/Completed awards 100/75/50 Career XP, 60/45/30 Skill XP and 100/85/70 performance.
- Intermediate applies the existing 1.5× XP multiplier.
- Ten uniformly Efficient Beginner results produce 750 Career XP and 85 performance. A realistic five Completed plus five Efficient mix produces 625 Career XP and 77.5 average performance.
- Twenty-two Efficient Beginner plus three Efficient Intermediate results produce 1,989 Career XP after integer reward rounding and 85 performance, clearing the Senior XP/performance requirements without requiring Excellent results.
- The catalog spans all seven existing IT Support skills. Level 2 begins at 100 Skill XP and Level 3 at 200 Skill XP, so two appropriately distributed skills remain achievable well before catalog exhaustion.

The approved thresholds therefore required no adjustment. Existing .NET thresholds were not changed.

## Trusted eligibility and cross-track security

`PromotionService` derives eligibility only from persisted employment, scenario catalog and career reward records. A reward contributes only when:

- its employment belongs to the player and the same career track;
- its scenario is registered for the active track;
- stored and catalog difficulty agree;
- the scenario category maps to the stored, track-relevant skill ID;
- successful-assignment counts use distinct scenario IDs;
- current-employer performance uses only trusted relevant rewards from the active employer.

Valid prior IT Support employment contributes lifetime IT Support XP, skills and successes. Prior-employer performance cannot replace current-employer performance. .NET work, Scenario Lab/development completions, malformed skill/category records, invalid employment references, duplicates, failed work and cross-track Intermediate work are excluded.

The former empty-requirements eligibility risk is closed. Unsupported, missing, mismatched, skipped or cross-track transitions have no policy object and fail closed. Pending proposals must also match the active employment, company, track and exact next level.

## Proposal, acceptance, decline and concurrency

The implementation reuses the existing persisted `PromotionService` lifecycle:

1. A trusted eligibility review creates one pending proposal.
2. Refresh/reopen returns the same proposal rather than duplicating it.
3. Accept and decline revalidate ownership, active employment, transition, current requirements, proposal version and request ID.
4. Accepted decisions atomically update career state and append immutable role history and one salary schedule.
5. Decline preserves role, salary, XP, skills and employment history, then starts the existing 28-game-day cooldown.
6. An eligible replacement proposal may be created at the exact cooldown boundary, not before it.

Automated coverage verifies repeated request IDs, stale versions, parallel decisions, accept/decline conflicts, wrong owners, changed employers, cross-track records and old proposals. These paths do not duplicate reviews, decisions, role history or salary schedules.

## Salary and effective dates

Salary continues to use integer sen, the trusted initial employment salary and existing basis-point multipliers:

| Level | Multiplier | RM2,800 example |
|---|---:|---:|
| Junior IT Support | 1.00× | RM2,800 |
| IT Support Engineer | 1.25× | RM3,500 |
| Senior IT Support Engineer | 1.55× | RM4,340 |

Senior salary is `280000 × 15500 / 10000 = 434000` sen; it is not compounded from RM3,500. `nextMonthStartDayIndex()` schedules each accepted salary for the first day of the next fictional month. Browser journeys verified RM2,800 remains active immediately after Engineer acceptance, RM3,500 becomes active on Day 28, remains active immediately after Senior acceptance, and RM4,340 becomes active on Day 56.

The finance service resolves salary by effective game day. Existing accrual, Day 26 payroll, Day 28 expenses, prior payroll, balances, obligations and transaction history are not rewritten or paid retroactively. The second promotion is unavailable while the first salary schedule is still future-effective.

## Database migration and policy versioning

`worker/migrations/0012_it_support_promotions.sql` is additive. It updates only the three existing IT Support rows in `career_level_definitions`, setting `promotion_enabled = 1` and `policy_version = 'career-promotions-v2'`. It does not rebuild tables or modify reviews, decisions, role history, salary schedules or .NET rows.

Runtime transition definitions remain code-authoritative, while migration 0012 keeps persisted level metadata consistent. All twelve migrations applied successfully, in order, to a newly created temporary D1 directory. No primary or remote D1 was opened or reset.

New IT Support reviews, role history and salary schedules record `career-promotions-v2`. New and historical .NET behavior retains `career-promotions-v1`; historical records are not rewritten.

## TechOS and Inbox integration

The existing Career Dashboard now renders trusted IT Support promotion data without calculating eligibility in the browser:

- current position, canonical career level and current monthly salary;
- next level and eligibility state;
- current/required progress for each requirement;
- pending role, prospective salary, effective date and v2 policy label;
- Accept/Decline controls and immutable accepted history.

The existing Inbox consumes stable Worker notice IDs for proposal, accepted, declined and salary-effective events. Reloads and repeated overview calls do not duplicate notifications. Office and WFH use the same repositories, services and TechOS components.

## Browser QA

Browser automation used a fresh Playwright-launched Chrome process, separate browser contexts and direct URL assertions against `http://127.0.0.1:5174/`. The Worker health endpoint at `127.0.0.1:8787` returned the expected Tech Life service identity before QA began. Every identity used a newly migrated temporary D1 under `%TEMP%`; no existing browser tab, cookie or primary game identity was reused.

| Journey | Result | Evidence |
|---|---|---|
| Initial Junior state | PASS | Career Dashboard showed Junior IT Support, RM2,800 and 0/10, 0/600, 0/2 and 0/70 unmet progress. |
| Junior → Engineer proposal | PASS | Ten distinct trusted Beginner outcomes produced one v2 proposal with all 6 requirements satisfied and RM3,500 prospective salary. |
| Inbox and accept | PASS | Proposal notification rendered, UI acceptance created one role-history row and one salary schedule, and reload preserved Engineer. |
| Engineer salary | PASS | UI-driven calendar advancement reached Day 28; Career and WFH Finance displayed RM3,500 without retroactive accrual. |
| Engineer → Senior | PASS | Trusted fixture produced 25 successes including 3 Intermediate, effective prior salary, Senior proposal, two total history/salary rows and no compounding. |
| Senior salary | PASS | Reload preserved Senior; UI-driven advancement reached Day 56 and displayed RM4,340 plus the stable salary-effective notification. |
| Decline/cooldown | PASS | Decline preserved Junior/RM2,800. Day 27 remained cooldown with no proposal; Day 28 created one new proposal with a different ID. |
| Duplicate replay | PASS | Browser-context accept and decline replays returned the persisted result with no duplicate history or schedule. |
| Office/WFH | PASS | Career and proposal flows rendered in Office; the real WFH desk interaction activated TechOS Career/Finance and preserved role/salary across scene transitions. |

### Responsive visual inspection

The real Career proposal was rendered and visually inspected at 1280×720, 640×800 and 500×800. Requirement rows remained readable, proposal salary text wrapped correctly, both decision controls were reachable, and internal Career/proposal scroll widths equaled their client widths at each size. Document scroll width also equaled viewport width at all three sizes.

Playwright captured twelve screenshots in the disposable QA directory, including initial eligibility, all three responsive sizes, Inbox, accepted roles, WFH Finance, Senior and cooldown boundaries. The only browser console entry was the known harmless missing-favicon 404; there were no JavaScript exceptions, failed gameplay/API requests or unexpected warning/error entries.

## Automated regression

| Command | Result |
|---|---|
| `npm run validate:content` | PASS — 1,200 questions, 160 scenarios and copied office assets valid; 20 documented legacy .NET compatibility warnings remain visible |
| `npm run backend:typecheck` | PASS |
| `npm run typecheck` | PASS |
| `npm run test` | PASS — 318/318 tests across 15 files |
| `npm run build` | PASS — production Vite bundle and client-boundary verification complete |

Phase 7.4 adds 22 tests over the Phase 7.3 baseline. The expanded suite covers independent eligibility failures, trusted-record filtering, fail-closed policy selection, both IT Support transitions, exact salary schedules, decline boundaries, employment changes, concurrency and guarded browser-fixture preparation while preserving .NET, finance, payroll, calendar, scenario-engine and Office/WFH regression coverage.

## Remaining limitations

- Senior IT Support Engineer is the highest implemented support level; no Advanced support content or additional promotion is introduced.
- The promotion fixtures and query flags are development-only, require the explicit Worker flag and a pristine disposable identity, and are not production player features.
- The pre-existing missing favicon produces a harmless development-console 404.
- The 20 pre-existing .NET compatibility warnings remain intentionally unsuppressed and were not rewritten in this phase.
