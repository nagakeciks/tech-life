# Phase 7.3 — IT Support Intermediate Scenarios

## Status and resumable checkpoint

Phase 7.3 implementation, full regression and live gameplay QA are complete. The remaining checkpoint action is to review the final Git diff/security boundary and commit/push `feature/it-support-intermediate`.

- Branch: `feature/it-support-intermediate`
- Phase 7.2 base: `421aa30a01d0cb9099bf7173be2c40485e40e244`
- New content: 40/40 scenarios, `IT-WORK-I-001` through `IT-WORK-I-040`
- Missing or duplicate IDs: none
- New pack totals: 420 nodes, 1,240 decision options, 160 outcome definitions
- Final registry: 160 scenarios (80 .NET Developer, 80 IT Support; 80 Beginner, 80 Intermediate)
- Content, backend and frontend validation: PASS
- Automated regression: 296 tests in 15 files PASS
- Production build and client-boundary verification: PASS

No existing scenario pack, migration, artwork, Office/WFH scene, primary D1 database, or Sprite workspace was modified.

## Scenario inventory

| ID | Title | Category | Nodes | Decisions | Outcomes | Validation |
|---|---|---|---:|---:|---:|---|
| IT-WORK-I-001 | Intermittent Workstation Shutdowns Under Heavy Load | Hardware & Peripherals | 9 | 24 | 4 | PASS |
| IT-WORK-I-002 | Docking Station Causes Intermittent USB and Display Failures | Hardware & Peripherals | 10 | 28 | 4 | PASS |
| IT-WORK-I-003 | Shared Printer Fails After Print Server Migration | Hardware & Peripherals | 10 | 28 | 4 | PASS |
| IT-WORK-I-004 | Multiple Laptops Report Battery Swelling and Charging Problems | Hardware & Peripherals | 10 | 29 | 4 | PASS |
| IT-WORK-I-005 | Windows Update Causes Repeated Boot Failures | Operating Systems & Troubleshooting | 11 | 31 | 4 | PASS |
| IT-WORK-I-006 | Group Policy Configuration Produces Unexpected Workstation Behavior | Operating Systems & Troubleshooting | 11 | 32 | 4 | PASS |
| IT-WORK-I-007 | Persistent High CPU and Memory Use Affects Multiple Employees | Operating Systems & Troubleshooting | 11 | 32 | 4 | PASS |
| IT-WORK-I-008 | User Profile Migration Causes Application and Permission Errors | Operating Systems & Troubleshooting | 12 | 36 | 4 | PASS |
| IT-WORK-I-009 | Intermittent Packet Loss Affects One Office Department | Networking & Connectivity | 9 | 25 | 4 | PASS |
| IT-WORK-I-010 | DNS Configuration Causes Internal Services to Resolve Incorrectly | Networking & Connectivity | 10 | 29 | 4 | PASS |
| IT-WORK-I-011 | VPN Users Experience Inconsistent Access to Internal Resources | Networking & Connectivity | 10 | 29 | 4 | PASS |
| IT-WORK-I-012 | VLAN Misconfiguration Interrupts Access to a Departmental Service | Networking & Connectivity | 10 | 30 | 4 | PASS |
| IT-WORK-I-013 | Conditional Access Blocks Approved Remote Employees | Identity & Access Management | 11 | 32 | 4 | PASS |
| IT-WORK-I-014 | Privileged Account Access Fails During an Authorized Maintenance Window | Identity & Access Management | 11 | 33 | 4 | PASS |
| IT-WORK-I-015 | Hybrid Identity Synchronization Causes Incorrect User Attributes | Identity & Access Management | 11 | 33 | 4 | PASS |
| IT-WORK-I-016 | Employee Access Persists After a Role Change | Identity & Access Management | 12 | 37 | 4 | PASS |
| IT-WORK-I-017 | Exchange Online Mail Flow Becomes Delayed for One Department | Microsoft 365 & Collaboration | 9 | 25 | 4 | PASS |
| IT-WORK-I-018 | Teams Meetings Fail for Users on a Specific Network | Microsoft 365 & Collaboration | 10 | 29 | 4 | PASS |
| IT-WORK-I-019 | SharePoint Permissions Produce Unexpected Document Access | Microsoft 365 & Collaboration | 10 | 29 | 4 | PASS |
| IT-WORK-I-020 | OneDrive Migration Produces Duplicate and Conflicting Files | Microsoft 365 & Collaboration | 10 | 30 | 4 | PASS |
| IT-WORK-I-021 | Suspicious PowerShell Activity Triggers Endpoint Alerts | Security & Incident Response | 11 | 32 | 4 | PASS |
| IT-WORK-I-022 | Multiple Users Report a Coordinated Phishing Campaign | Security & Incident Response | 11 | 33 | 4 | PASS |
| IT-WORK-I-023 | Compromised Account Shows Unusual Sign-In and Mail Activity | Security & Incident Response | 11 | 33 | 4 | PASS |
| IT-WORK-I-024 | Security Policy Change Unexpectedly Blocks Business Applications | Security & Incident Response | 12 | 37 | 4 | PASS |
| IT-WORK-I-025 | Critical Business Service Incident Requires Major-Incident Coordination | IT Service Management & Troubleshooting | 9 | 26 | 4 | PASS |
| IT-WORK-I-026 | Repeated Incidents Reveal an Unresolved Infrastructure Problem | IT Service Management & Troubleshooting | 10 | 30 | 4 | PASS |
| IT-WORK-I-027 | Emergency Change Introduces Unexpected Service Degradation | IT Service Management & Troubleshooting | 10 | 30 | 4 | PASS |
| IT-WORK-I-028 | Multiple Support Teams Disagree on Incident Ownership | IT Service Management & Troubleshooting | 10 | 31 | 4 | PASS |
| IT-WORK-I-029 | Virtual Machine Performance Drops After Resource Reallocation | Servers, Virtualization & Storage | 11 | 33 | 4 | PASS |
| IT-WORK-I-030 | Shared Storage Reports Capacity but Applications Cannot Write | Servers, Virtualization & Storage | 11 | 34 | 4 | PASS |
| IT-WORK-I-031 | Backup Jobs Report Success but Restore Validation Fails | Servers, Virtualization & Storage | 11 | 34 | 4 | PASS |
| IT-WORK-I-032 | Internal Service Fails Following Certificate Renewal | Servers, Virtualization & Storage | 12 | 38 | 4 | PASS |
| IT-WORK-I-033 | Endpoint Compliance Policy Conflicts Across Device Groups | Cloud & Endpoint Management | 9 | 25 | 4 | PASS |
| IT-WORK-I-034 | Automated Provisioning Fails for a Batch of Corporate Laptops | Cloud & Endpoint Management | 10 | 29 | 4 | PASS |
| IT-WORK-I-035 | Cloud-Managed Device Reports Incorrect Encryption Compliance | Cloud & Endpoint Management | 10 | 29 | 4 | PASS |
| IT-WORK-I-036 | Managed Application Deployment Fails on a Subset of Devices | Cloud & Endpoint Management | 10 | 30 | 4 | PASS |
| IT-WORK-I-037 | PowerShell Automation Fails Under Scheduled Service Identity | Scripting, Monitoring & Automation | 11 | 32 | 4 | PASS |
| IT-WORK-I-038 | Monitoring Dashboard Reports False Capacity Alerts | Scripting, Monitoring & Automation | 11 | 33 | 4 | PASS |
| IT-WORK-I-039 | Log Collection Pipeline Misses Critical Events | Scripting, Monitoring & Automation | 11 | 33 | 4 | PASS |
| IT-WORK-I-040 | Automated Maintenance Script Makes Incorrect Configuration Changes | Scripting, Monitoring & Automation | 12 | 37 | 4 | PASS |
| **Total** | **40 scenarios** | **4 per category** | **420** | **1,240** | **160** | **PASS** |

## Content and graph validation

- JSON and accepted `trusted-work-scenario-v1` schema validation pass.
- All scenarios use `career: it-support` and `difficulty: intermediate`.
- Every start node, decision reference, state mutation and terminal outcome reference validates.
- All decision sequences for the complete 160-scenario registry are executed by regression tests; no unintended cycles or unreachable references were found.
- Every new scenario has reachable Excellent, partial-success, escalated and failure behavior through trusted server evaluation.
- Delayed evidence is attached to justified investigation/diagnosis/remediation stages. Investigation, remediation and verification remain distinct state transitions.
- All 40 graph signatures are structurally distinct. The pack ranges from 9–12 nodes and 24–38 decisions per scenario rather than repeating one fixed graph.
- Completion thresholds were calibrated against actual achievable score/time paths. Each scenario has a legitimate Excellent path and lower-tier or unsuccessful alternatives.
- Client serialization continues to exclude hidden graph, scoring and correct-decision data.
- `validate:content` retains 20 pre-existing warnings for the older .NET Beginner 011–020 files that lack `scenarioType`/`completionAssessment`; Phase 7.3 introduces no new warning.

## Unlocking, rotation and track isolation

The existing `CareerAssignmentService` already derives progression from trusted history, so no second progression or scheduling engine was added.

- Intermediate unlock requires 10 distinct successful Beginner IT Support career sessions.
- Scenario Lab sessions, failed sessions, duplicates, .NET work, invalid employment and cross-track history are excluded.
- Valid progress survives an IT Support employer change and is restored after switching away from and back to the IT Support track.
- An active Beginner assignment is not cancelled when the tenth qualifying success unlocks Intermediate.
- Post-unlock delivery uses the existing deterministic cycle: `B, B, I, B, B, B, I, B, B, I`.
- Rotation counters are track-specific; pool exhaustion falls back to the other eligible difficulty without replaying consumed assignments.
- The Worker continues to enforce one active assignment, ownership, accepted-assignment, employment and optimistic-concurrency rules.

## Rewards, performance, finance and promotions

- Intermediate uses the existing 1.5× `career-rewards-v1` multiplier.
- Excellent IT Support Intermediate completion was verified at +150 Career XP and +90 Skill XP.
- All ten content categories map to the existing seven IT Support skill IDs.
- Reward issuance remains immutable and exactly once; reopening a persisted result does not issue another reward.
- Employee Performance uses completion quality, not XP, and updates independently.
- Intermediate completions remain ordinary completed paid-work days. They do not add salary, a bonus, an extra workday, or an extra finance transaction.
- Existing calendar, payroll, obligations, salary snapshots, .NET promotion behavior and finance-ledger logic are unchanged.
- IT Support promotion policy intentionally remains disabled until Phase 7.4; the dashboard now states this boundary explicitly.

## TechOS, Career Dashboard and guarded QA support

- The Career Dashboard displays Beginner 40, Intermediate 40, unlock progress/status, current difficulty, remaining work, rewards, performance and relevant skills from trusted responses.
- My Tasks, Inbox notifications and persisted results handle Intermediate assignments without a parallel UI.
- The development-only WFH fixture can seed ten trusted Beginner IT Support successes with `wfhQaProgress=intermediate`.
- An optional `wfhQaScenario=IT-WORK-I-xxx` targets one registered IT Support Intermediate scenario for repeatable QA. Invalid targets are rejected before mutation.
- The fixture remains behind Worker runtime configuration, requires a pristine disposable identity, and still uses the trusted scenario engine, assignment lifecycle and reward persistence.

## Browser gameplay QA

All browser QA used an isolated temporary D1 directory and disposable loopback-host identities. The primary `.wrangler/state` and development character were not touched.

| Coverage | Result | Evidence |
|---|---|---|
| Locked → trusted unlock | PASS | Disposable IT Support history showed Beginner 10/40, Intermediate 0/40 and Intermediate unlocked; inbox then delivered an Intermediate ticket. |
| Hardware/endpoint | PASS | `IT-WORK-I-002` completed from WFH through evidence-gated investigation; Excellent, score 69, 40 min, +150 Career XP, +90 Hardware & Endpoints XP, Performance 100/100. |
| Networking alternate/failure | PASS | `IT-WORK-I-009` used an unsafe broad workaround and premature closure; Not Completed, score -18, 7 min, +23 Career XP, +12 Networking XP, Performance 25/100. |
| Security in Office | PASS | `IT-WORK-I-021` was accepted and completed at a real Office workstation; Excellent, score 78, 47 min, +150 Career XP, +90 Security & Incident Response XP, Performance 100/100. |
| Scripting/operations | PASS | `IT-WORK-I-037` completed from WFH with service-identity evidence, approval, least privilege, verification and handoff; Excellent, score 74, 43 min, +150 Career XP, +90 IT Operations & Automation XP, Performance 100/100. |
| Result persistence/idempotency | PASS | After reload, the result reopened unchanged; Career Profile remained 725 XP and 11 rewarded assignments with one `IT-WORK-I-037` reward record. |
| Office/WFH continuity | PASS | Office → WFH and WFH → Office transitions restored the correct scene; Office and WFH workstations both launched TechOS. |
| Responsive TechOS | PASS | Actual result UI inspected at 1280×720, 640×800 and 500×800. Text wrapped, controls remained reachable and document scroll width equaled viewport width at 640 and 500. |
| Browser console | PASS | Zero warning/error entries across the four representative QA identities after gameplay, reload and navigation. |

## Automated coverage

Phase 7.2 baseline: 246 tests.

Phase 7.3 adds coverage for:

- exact 160-scenario registry/category/difficulty counts;
- full graph execution and structural-duplication checks;
- all four terminal behavior families for the new pack;
- 9/10 and 10/10 unlock boundaries and all exclusion cases;
- same-track employer changes and cross-track switch/return;
- deterministic 70/30 rotation, exhaustion, fallback and concurrency;
- Intermediate 1.5× rewards and all IT Support skill mappings;
- finance/workday classification and no extra salary;
- guarded Intermediate QA seeding, invalid-target rejection and valid targeted delivery.

| Command | Status |
|---|---|
| `npm run validate:content` | PASS (only 20 documented pre-existing compatibility warnings) |
| `npm run backend:typecheck` | PASS |
| `npm run typecheck` | PASS |
| `npm run test` | PASS — 296/296 tests in 15 files |
| `npm run build` | PASS — production bundle built and client boundary verified |

## Files changed

- `Work_Scenarios/tech_life_it_support_work_scenarios_intermediate_001_040.json`
- `worker/src/catalog.ts`
- `worker/src/index.ts`
- `worker/src/promotions/service.ts`
- `src/scenes/WorkFromHomeScene.ts`
- `worker/tests/api.test.ts`
- `worker/tests/career-assignment-rotation.test.ts`
- `worker/tests/career-progression.test.ts`
- `worker/tests/finance.test.ts`
- `worker/tests/scenario-registry.test.ts`
- `worker/tests/wfh-stabilization.test.ts`
- `docs/PHASE7_3_IT_SUPPORT_INTERMEDIATE.md`

## Known limitations and Phase 7.4 readiness

- Advanced IT Support content is not part of Phase 7.3.
- IT Support promotions remain intentionally disabled until Phase 7.4 defines requirements and salary progression.
- The targeted scenario selector is a guarded development QA facility, not production player functionality.
- No data migration is required for this content-only registry expansion.

Phase 7.4 can build on the now-verified 80-scenario IT Support catalog, trusted Intermediate progression, mixed-difficulty rotation, reward/performance ledger, and existing IT Support career levels without changing Phase 7.3 content.
