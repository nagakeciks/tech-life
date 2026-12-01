# Phase 7.1 IT Support Daily Work Scenarios

Date: 2026-12-01

## Status

Phase 7.1 is complete on `feature/it-support-daily-work`. The trusted daily-work runtime now supports both `.NET Developer` and `IT Support` employment, the new support content is registered and isolated by career track, and the required automated and browser checks pass.

No character art, furniture art, or files in the independent Sprite project were changed. The primary development identity and its local data were not reset. Browser testing used a disposable identity on the isolated `127.0.0.1:5174` origin.

## Authored content

The registry contains 90 work scenarios:

- 80 `.NET Developer` scenarios: 40 Beginner and 40 Intermediate.
- 10 `IT Support` scenarios: 10 Beginner and no fictional Intermediate content.

`Work_Scenarios/tech_life_it_support_work_scenarios_beginner_001_010.json` contains 10 scenarios, 63 nodes, and 159 authored decisions. All IDs are unique and span `IT-WORK-B-001` through `IT-WORK-B-010`.

| ID | Scenario | Category | Nodes | Decisions |
| --- | --- | --- | ---: | ---: |
| IT-WORK-B-001 | Desktop Fails to Power On After a Desk Move | Hardware & Peripherals | 6 | 15 |
| IT-WORK-B-002 | Windows Loads a Temporary Profile at Sign-In | Operating Systems & Troubleshooting | 7 | 18 |
| IT-WORK-B-003 | Employee Cannot Reach the Internal Network | Networking & Connectivity | 6 | 15 |
| IT-WORK-B-004 | Authorized User Cannot Open the Expenses Application | Identity & Access Management | 7 | 18 |
| IT-WORK-B-005 | Teams Desktop App Is Stuck in a Sign-In Loop | Microsoft 365 & Collaboration | 6 | 15 |
| IT-WORK-B-006 | Employee Reports a Suspicious Payroll Email | Security & Incident Response | 7 | 18 |
| IT-WORK-B-007 | Prioritize a Busy Service Desk Queue | IT Service Management & Troubleshooting | 6 | 15 |
| IT-WORK-B-008 | Finance Shared Folder Opens an Obsolete Server Path | Servers, Virtualization & Storage | 6 | 15 |
| IT-WORK-B-009 | Managed Laptop Is Marked Noncompliant After TPM Service | Cloud & Endpoint Management | 6 | 15 |
| IT-WORK-B-010 | Nightly Maintenance Automation Stops Running | Scripting, Monitoring & Automation | 6 | 15 |

Content validation exhaustively checks references, state keys, availability gates, outcome reachability, completion assessments, environment metadata, category membership, pack difficulty, IDs, and career-track metadata. Evidence remains delayed until the authored investigation paths reveal it. Success, escalation/partial, and failure outcomes remain distinct branching results rather than ordinary multiple-choice answers.

## Runtime integration and isolation

- Scenario definitions, safe assignments, assignment records, Inbox content, and UI views carry a trusted `careerTrack`.
- The Worker derives the track from registered content and employment. It does not trust a client-supplied track or scenario ownership claim.
- `.NET Developer` employment receives only `.NET Developer` assignments; `IT Support` employment receives only `IT Support` assignments.
- Cross-track starts and stale assignments after an employer/track switch are rejected.
- One current employer assignment is retained across Office/WFH transitions, TechOS close/reopen, and reload.
- Scenario Lab remains a development-only path and cannot generate normal career rewards.
- Protected graph data, scores, state changes, outcome rules, and explanations remain Worker-side. The production client-boundary check confirms that scenario graphs are not bundled.

## Assignment rotation and exhaustion

The existing deterministic `.NET Developer` rotation and 10-success Intermediate unlock policy remain unchanged. Rotation progress is calculated for the current career track while the D1 assignment sequence remains globally unique for the owner.

IT Support has exactly ten Beginner assignments. A consumed ticket is not reissued as fresh work, `.NET` content is never used as a substitute, and Intermediate reports `0/0`, unavailable, and locked. After all ten tickets are attempted, delivery returns the existing exhausted-content state instead of repeating content or inventing an assignment.

## Technical skills and rewards

The seven IT Support skills are:

- Hardware & Endpoints
- Operating Systems & Troubleshooting
- Networking
- Identity & Access
- Microsoft 365 & Collaboration
- Security & Incident Response
- IT Operations & Automation

The ten categories map only to those skills. Prior `.NET` skills remain in lifetime history, while the Career dashboard highlights skills relevant to the current employment track.

The existing `career-rewards-v1` policy is unchanged: Excellent 100/60 Career/Skill XP, Efficient 75/45, Completed 50/30, and Not Completed 15/8 before the existing difficulty multiplier. Rewards require a completed career session, its linked employment, and a matching trusted scenario track. Scenario Lab sessions, wrong-owner sessions, wrong-employment sessions, and cross-track sessions receive no normal career reward.

Browser verification completed `IT-WORK-B-008` with Success/Excellent, score 42, 26 minutes, `+100` Career XP, `+60` IT Operations & Automation XP, and employee performance `100/100`. Reopening the result and fetching My Tasks repeatedly retained exactly one immutable reward record.

### D1 compatibility fix

Real-browser QA found that the Phase 6.1 D1 table still constrained `skill_id` to the four original `.NET` skills. Migration `0011_it_support_career_skills.sql` rebuilds the reward ledger with all eleven approved skills while copying every existing row and preserving both uniqueness constraints. The local migration completed successfully without resetting D1.

`D1CareerRewardStore` now treats only an actual `UNIQUE constraint failed` error as an idempotent race. CHECK and foreign-key failures remain visible instead of silently appearing as duplicate rewards.

## Finance, calendar, and promotions

- Completed IT Support work is classified as legitimate `completed_assignment` career work.
- An eligible pending support ticket produces `skipped_workday`; it does not claim that no work exists.
- Exhausted support content can use the documented paid `no_assignment_available` policy.
- Completion, calendar advancement, salary accrual, payroll, financial transactions, and career rewards retain their existing idempotency guarantees.
- The finance and promotion regression suites preserve `.NET` promotion thresholds, cooldowns, next-month salary changes, payroll history, and ledger contracts.
- IT Support levels remain configured, but IT Support promotions remain disabled until Intermediate content and dedicated promotion requirements are approved.

## Office and WFH browser QA

The final journey used the real local Worker and Vite proxy, not frontend mock state.

Office verification:

1. Created a guarded disposable Northstar IT Services / IT Support Technician identity.
2. Received and accepted `IT-WORK-B-008` from the Office Inbox.
3. Completed the representative ticket through TechOS and confirmed the next support ticket was issued.
4. Transitioned from WFH back to the Office with `IT-WORK-B-009` active.
5. Walked to `it_ws_2`, sat and typed, opened TechOS from that physical office workstation, and resumed the same investigation/evidence state.

WFH verification:

1. Entered the existing WFH scene and used the real `Seat + Type` workstation path.
2. Opened TechOS and My Tasks, investigated the ticket, revealed evidence, diagnosed the root cause, applied remediation, verified service restoration, and completed closure.
3. Confirmed the technical evaluation, next-ticket rotation, persisted career/skill XP, employee performance, and exactly-once reward behavior after reload/reopen.
4. Confirmed Office/WFH transitions did not advance the calendar or create salary/payroll entries.

Responsive UI was visually inspected in the in-app browser:

| Viewport | Inspected surfaces | Horizontal overflow | Status |
| --- | --- | --- | --- |
| 1280×720 | Office/WFH, TechOS, Career, completed result | None observed | PASS |
| 640×800 | Career dashboard and completed support result | None observed | PASS |
| 500×800 | Inbox, support queue, scenario evidence, completed result | None observed | PASS |

The final Worker request log contained successful assignment, scenario, career-progress, profile, and transition requests with no runtime API failure during the accepted journey. An initial proxy connection race occurred only while the isolated Vite server started before the Worker and disappeared after reload.

## Automated verification

Final verification on 2026-12-01:

- `npm run validate:content`: PASS — 90 registered work scenarios; IT Support reports 10 scenarios, 63 nodes, 159 choices.
- `npm run backend:typecheck`: PASS.
- `npm run typecheck`: PASS.
- `npm run test`: PASS — 15 files, 211 tests.
- `npm run build`: PASS — validation, 211 tests, Worker/frontend TypeScript, production Vite build, and client-boundary verification.
- `npm run backend:db:migrate`: PASS locally — migration 0011 applied without data reset.

Coverage includes registry totals and graph execution, cross-track rejection, support delivery/persistence/exhaustion, reward calculation and uniqueness, Scenario Lab exclusion, finance classification and idempotency, guarded WFH fixture behavior, and existing interview/career/promotion regressions.

## Known limitations and remaining work

- Intermediate IT Support scenarios are not authored, so `0/0` is intentional. They are not synthesized or repeated.
- IT Support promotions remain intentionally disabled pending that content and an approved policy.
- Ten legacy `.NET` scenarios in `tech_life_dotnet_work_scenarios_beginner_011_040.json` still use documented runtime compatibility fallbacks for missing `scenarioType` and `completionAssessment`; validation reports warnings but passes. Phase 7.1 did not rewrite that legacy content.
- Vite reports the existing production chunk-size advisory for the main Phaser bundle; it is not a Phase 7.1 gameplay failure.
- Migration 0011 was applied only to the local development D1. No remote migration or Cloudflare deployment was performed.
- The disposable browser identity intentionally retains `IT-WORK-B-009` in progress as the Office/WFH continuation checkpoint. It is isolated from the primary development identity.

No Phase 7.1 acceptance defect remains. The next content milestone is authored Intermediate IT Support work plus its approved promotion requirements.
