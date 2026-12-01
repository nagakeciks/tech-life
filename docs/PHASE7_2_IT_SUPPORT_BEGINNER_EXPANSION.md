# Phase 7.2 — IT Support Beginner Work Scenario Expansion

Status: PASS — implementation, representative browser QA, aggregate verification and production build complete.

Branch: `feature/it-support-beginner-expansion`

Base dependency: this branch contains Phase 7.1 commit `3228e96a95fbf134e9cc858800f5ab81571096db`. Phase 7.1 must be merged before this branch, or this branch must be reviewed as a continuation of `feature/it-support-daily-work`.

## Scope and content totals

- Added all 30 requested Beginner IT Support scenarios: `IT-WORK-B-011` through `IT-WORK-B-040`.
- Missing IDs: none.
- Duplicate IDs: none.
- New pack: 30 scenarios, 190 nodes, 480 decisions.
- IT Support catalog after integration: 40 Beginner, 0 Intermediate, 40 total.
- Complete trusted catalog after integration: 80 Beginner, 40 Intermediate, 120 total.
- Existing .NET scenarios and original IT Support scenarios `001`–`010` were not edited.
- No artwork, Office layout, WFH layout, migrations, finance data, or local D1 databases were modified.

## Scenario inventory

| ID | Title | Category | Nodes | Decisions | Graph |
|---|---|---|---:|---:|---|
| IT-WORK-B-011 | External Monitors Not Detected Through Docking Station | Hardware & Peripherals | 6 | 15 | PASS |
| IT-WORK-B-012 | Shared Office Printer Stuck with Pending Jobs | Hardware & Peripherals | 7 | 18 | PASS |
| IT-WORK-B-013 | Laptop Not Charging Through USB-C | Hardware & Peripherals | 6 | 15 | PASS |
| IT-WORK-B-014 | Windows Update Leaves Workstation Unable to Start Normally | Operating Systems & Troubleshooting | 6 | 15 | PASS |
| IT-WORK-B-015 | Employee Laptop Becomes Extremely Slow | Operating Systems & Troubleshooting | 7 | 18 | PASS |
| IT-WORK-B-016 | Windows User Profile Fails to Load Correctly | Operating Systems & Troubleshooting | 6 | 15 | PASS |
| IT-WORK-B-017 | Internal Application Fails Due to DNS Resolution | Networking & Connectivity | 6 | 15 | PASS |
| IT-WORK-B-018 | Corporate Wi-Fi Authentication Keeps Failing | Networking & Connectivity | 7 | 18 | PASS |
| IT-WORK-B-019 | VPN Connects but Internal Resources Remain Unreachable | Networking & Connectivity | 6 | 15 | PASS |
| IT-WORK-B-020 | Repeated Account Lockouts After Password Change | Identity & Access Management | 6 | 15 | PASS |
| IT-WORK-B-021 | Employee Cannot Complete MFA Registration | Identity & Access Management | 7 | 18 | PASS |
| IT-WORK-B-022 | Conditional Access Blocks an Authorized Employee | Identity & Access Management | 6 | 15 | PASS |
| IT-WORK-B-023 | Employee Cannot Access a Shared Mailbox | Microsoft 365 & Collaboration | 6 | 15 | PASS |
| IT-WORK-B-024 | OneDrive Documents Are Not Synchronizing | Microsoft 365 & Collaboration | 7 | 18 | PASS |
| IT-WORK-B-025 | Outlook Messages Are Delayed or Remain in Outbox | Microsoft 365 & Collaboration | 6 | 15 | PASS |
| IT-WORK-B-026 | Endpoint Security Detects Suspicious Activity | Security & Incident Response | 6 | 15 | PASS |
| IT-WORK-B-027 | Employee Reports a Lost Company Laptop | Security & Incident Response | 7 | 18 | PASS |
| IT-WORK-B-028 | Unrecognized Application Requests Microsoft 365 Permissions | Security & Incident Response | 6 | 15 | PASS |
| IT-WORK-B-029 | Multiple Incidents Compete for Priority | IT Service Management & Troubleshooting | 6 | 15 | PASS |
| IT-WORK-B-030 | Recurring Support Incident Needs Root Cause Investigation | IT Service Management & Troubleshooting | 7 | 18 | PASS |
| IT-WORK-B-031 | Urgent Change Request Has Incomplete Approval | IT Service Management & Troubleshooting | 6 | 15 | PASS |
| IT-WORK-B-032 | Users Cannot Save Files to Shared Storage | Servers, Virtualization & Storage | 6 | 15 | PASS |
| IT-WORK-B-033 | Virtual Machine Reports Low Available Disk Space | Servers, Virtualization & Storage | 7 | 18 | PASS |
| IT-WORK-B-034 | Scheduled Backup Job Fails Overnight | Servers, Virtualization & Storage | 6 | 15 | PASS |
| IT-WORK-B-035 | Managed Laptop Fails Device Enrollment | Cloud & Endpoint Management | 6 | 15 | PASS |
| IT-WORK-B-036 | Endpoint Receives Incorrect Configuration Policy | Cloud & Endpoint Management | 7 | 18 | PASS |
| IT-WORK-B-037 | Automated Device Provisioning Stops During Setup | Cloud & Endpoint Management | 6 | 15 | PASS |
| IT-WORK-B-038 | Scheduled PowerShell Maintenance Script Stops Running | Scripting, Monitoring & Automation | 6 | 15 | PASS |
| IT-WORK-B-039 | Monitoring Alert Repeatedly Fires Despite Healthy Service | Scripting, Monitoring & Automation | 7 | 18 | PASS |
| IT-WORK-B-040 | Automated Log Analysis Produces Incorrect Results | Scripting, Monitoring & Automation | 6 | 15 | PASS |

Each official category contains exactly three new scenarios. Twenty scenarios use six nodes and fifteen decisions. The middle scenario in each category (`012`, `015`, `018`, `021`, `024`, `027`, `030`, `033`, `036`, `039`) adds a safety or authorization checkpoint for seven nodes and eighteen decisions.

## Scenario design and validation

Every scenario preserves the trusted branching model rather than reducing the incident to an ordinary multiple-choice question. Graphs include investigation, diagnosis, remediation, verification, closure and terminal resolution. Safety-checkpoint scenarios add an explicit authorization, containment or rollback decision.

The content includes delayed evidence, explicit state changes, success/escalated/partial/failure outcomes, completion tiers, time costs, stress and reputation changes, technical explanations, root causes and scenario reward metadata. Correct options are deliberately rotated and are not consistently option A. Alternate plausible paths and unsuccessful paths remain reachable.

`npm run validate:content` passes the entire catalog. The only validator output is the pre-existing set of 20 warnings for legacy .NET scenarios `NET-WORK-B-011` through `NET-WORK-B-040` that do not declare `scenarioType` or `completionAssessment`; Phase 7.2 adds no new warnings.

## Registry and assignment integration

The new pack is imported by `worker/src/catalog.ts` and registered through the existing trusted scenario registry. Tests assert:

- 120 total registered scenarios.
- 80 Beginner and 40 Intermediate scenarios globally.
- 40 IT Support Beginner and zero IT Support Intermediate scenarios.
- all 120 scenarios persist through safe scenario-session serialization.
- .NET employees receive only .NET work and IT Support employees receive only IT Support work.
- original `IT-WORK-B-001` through `IT-WORK-B-010` history remains consumed.
- the next eligible ticket after consumed Phase 7.1 history is from `011`–`040`.
- one current assignment is stable across repeated and concurrent delivery.
- IT Support exhausts after all 40 tickets without inventing Intermediate work.

## Career, finance and promotion regressions

Focused regression suites pass for scenario registry/graphs, assignment delivery, career progression and finance. They cover representative skill mapping across all ten categories, exact-once reward behavior for `IT-WORK-B-040`, result reopening, track/employment authorization, and completed-work classification for both Phase 7.1 and Phase 7.2 IT Support tickets.

Existing career reward policy is unchanged. Phase 7.2 uses the immutable `career-rewards-v1` ledger. IT Support promotions remain disabled because no Intermediate IT Support content exists. No calendar, salary, payroll, expense, finance-ledger or promotion policy code changed.

## Browser gameplay QA

Browser QA used host-isolated disposable identities against the real Vite proxy, local Worker and local D1. The primary development identity on `127.0.0.1` was not used or changed.

| Scenario | Surface | Result | Rewards observed | Next assignment |
|---|---|---|---|---|
| `IT-WORK-B-014` Windows Update Leaves Workstation Unable to Start Normally | Office workstation `it_ws_2` | Excellent success, score 42, 27 min, performance 100/100 | +100 career XP, +60 Operating Systems & Troubleshooting XP | Delivered |
| `IT-WORK-B-028` Unrecognized Application Requests Microsoft 365 Permissions | WFH workstation `wfh_ws_1` | Excellent success, score 42, 27 min, performance 100/100 | +100 career XP, +60 Security & Incident Response XP | Delivered |
| `IT-WORK-B-037` Automated Device Provisioning Stops During Setup | Started at WFH, resumed at Office workstation `it_ws_2` after one decision | Excellent success, score 42, 27 min, performance 100/100 | +100 career XP, +60 mapped skill XP | Delivered |

For `IT-WORK-B-014`, the completed result was reloaded once and the Career Profile still showed exactly one rewarded assignment, 100 total career XP and one recent reward entry. `IT-WORK-B-037` visibly resumed at the diagnosis node in Office with the WFH investigation decision and four revealed evidence items preserved.

Responsive TechOS QA was performed on the active `IT-WORK-B-028` decision screen at 1280×720, 640×800 and 500×800. All controls remained reachable by scrolling. At 640 and 500 pixels, `documentElement.scrollWidth` equalled `clientWidth`, so no document-level horizontal overflow was present. The viewport override was reset afterward.

## Files changed

- `Work_Scenarios/tech_life_it_support_work_scenarios_beginner_011_040.json`
- `worker/src/catalog.ts`
- `worker/tests/api.test.ts`
- `worker/tests/career-assignment-rotation.test.ts`
- `worker/tests/career-progression.test.ts`
- `worker/tests/finance.test.ts`
- `worker/tests/scenario-registry.test.ts`
- `docs/PHASE7_2_IT_SUPPORT_BEGINNER_EXPANSION.md`

## Final verification

Completed focused checks:

- `npm run validate:content` — PASS
- `npm run backend:typecheck` — PASS
- `npm run typecheck` — PASS
- `npm run test:scenarios` — PASS (123 tests)
- `npm run test:assignments` — PASS (13 tests)
- `npm run test:progression` — PASS (11 tests)
- `npm run test:finance` — PASS (12 tests)
- Browser gameplay QA — PASS for three representative Phase 7.2 scenarios

Completed aggregate checks:

- `npm run validate:content` — PASS; 30 Phase 7.2 scenarios, 190 nodes, 480 decisions.
- `npm run backend:typecheck` — PASS.
- `npm run typecheck` — PASS.
- `npm run test` — PASS; 246 tests across 15 files.
- `npm run build` — PASS; production Vite bundle generated and client boundary verified.

The expanded 120-scenario persistence test exceeded Vitest's default five-second timeout under the aggregate suite. Its assertions and execution coverage are unchanged; the test alone now has a 20-second timeout proportional to the larger catalog. It passes 123/123 in isolation and as part of the 246-test aggregate suite.

Known non-blocking output:

- The validator reports the existing 20 compatibility warnings for ten legacy .NET Beginner scenarios missing `scenarioType` and `completionAssessment`.
- Vite reports the existing large JavaScript chunk warning (`1,415.54 kB`, `373.17 kB` gzip). Phase 7.2 does not add client scenario graphs; `verify:client-boundary` passes.

## Git completion

- Final staged diff inspection — PASS.
- Secret-pattern scan — PASS; no credentials or private keys found.
- Generated output and local D1 exclusion — PASS; no `dist`, `.wrangler`, SQLite or database files were staged.
- Repository-local identity — `nagakeciks <nagakeciks@gmail.com>` for both author and committer.
- Implementation commit — `ca9d738` (`feat: expand IT Support beginner scenarios to 40`).
- Remote branch — `origin/feature/it-support-beginner-expansion`.
