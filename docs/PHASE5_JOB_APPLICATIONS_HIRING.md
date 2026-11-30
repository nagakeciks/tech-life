# Phase 5 — Job Applications, Hiring, and Employment

## Scope and boundaries

Phase 5 connects the existing Job Board, Inbox, trusted Interview Engine, and daily-work Scenario Engine into a persistent career loop. The Cloudflare Worker remains authoritative for application transitions, interview linkage, decisions, offers, employment, and work eligibility. Phaser still owns the office world; the Career Center is an HTML/CSS overlay coordinated through the existing Phaser-to-DOM state coordinator.

This phase does not add authentication, salary, promotion, reputation, new technical questions, new work scenarios, company offices, characters, furniture, or artwork. The existing interview rooms and seating geometry were preserved.

## Job Board and vacancy catalog

The configurable catalog is in `worker/src/careers/catalog.ts`. It reuses the three entries in the existing interview company catalog rather than duplicating company metadata.

| Vacancy ID | Company | Position | Track | Requirement |
| --- | --- | --- | --- | ---: |
| `nexa-junior-dotnet-001` | Nexa Technologies | Junior .NET Developer | .NET Developer | 70% |
| `nexa-graduate-software-001` | Nexa Technologies | Graduate Software Developer | .NET Developer | 80% |
| `pixelforge-junior-backend-001` | PixelForge Labs | Junior Backend Developer | .NET Developer | 70% |
| `northstar-it-support-001` | Northstar IT Services | IT Support Technician | IT Support | 70% |
| `northstar-junior-support-001` | Northstar IT Services | Junior IT Support Engineer | IT Support | 80% |
| `pixelforge-helpdesk-001` | PixelForge Labs | Helpdesk Analyst | IT Support | 70% |

All six vacancies are open, entry-level roles. They publish their career track, description, required skills, interview configuration, screening rule, and deterministic threshold. The initial screening rule is `auto_invite`: a valid application atomically creates one application-linked invitation. Filters for track, level, company, and application status run in the Job Board view.

## Application lifecycle

The Worker recognizes these application states:

```text
submitted → under_review → interview_invited → interview_accepted
          → interview_in_progress → interview_completed
          → offer_issued → hired
          → rejected
          → withdrawn
          → offer_declined
```

The initial auto-invite policy creates a new application directly in `interview_invited`. Later screening rules can use `submitted` and `under_review` without changing storage. The Worker validates every transition. A user may withdraw only before accepting or starting the interview. Duplicate active applications for the same owner and vacancy return the existing application; historical terminal applications cannot be silently replaced.

Multiple vacancies remain independent. Application, invitation, attempt, decision, offer, and employment IDs are linked explicitly and owner-scoped.

## Interview integration

No second interview engine was introduced. Application invitations and attempts add:

- `applicationId`
- `vacancyId`
- `source` (`application`, `development`, or `legacy`)
- the vacancy position title where relevant

The existing Interview Engine still selects questions, accepts one answer at a time, scores on the Worker, stores results, supports resume/history, and returns only safe views. The lifecycle observer moves only the matching application through accepted, in-progress, and completed states.

The hiring boundary verifies that a completed attempt has the same owner, application, vacancy, company, track, and `application` source. Interview Lab attempts use the `development` source and cannot qualify an application. Existing attempts default to `legacy` and are not assigned retroactively to an employer.

## Hiring policy

Hiring decisions are separate from technical evaluations. A completed technical interview leaves the application in `interview_completed` until the player requests decision processing.

The Worker compares the linked result percentage to the vacancy's published requirement:

- percentage greater than or equal to the threshold: persist an `offer` decision and one job offer;
- percentage below the threshold: persist a `rejected` decision and constructive feedback;
- incomplete or mismatched attempt: reject the transition.

There is no random or hidden rejection. The same application/result produces the same persisted decision. A qualifying evaluation never creates employment by itself.

## Offers and employment

Offers have `offered`, `accepted`, and `declined` states. Only an owner-scoped `offered` record attached to an `offer_issued` application can be accepted. Acceptance is idempotent and creates at most one employment record for the application. Decline requires confirmation in the UI, creates no employment, and cannot later be reversed into acceptance.

One active employer is supported. Accepting a later valid offer is the explicit switching action: the current employment record becomes `ended`, the new record becomes `active`, and both remain in employment history. Merely receiving another offer does not switch employers.

The Career Profile displays actual persisted applications, completed interview count, current employer, role, track, level, start date, and employment history. It does not fabricate salary, XP, reputation, or promotion data.

## Daily-work eligibility

Normal scenario-session creation is enforced by the Worker in the actual runtime:

- unemployed: `403 EMPLOYMENT_REQUIRED`;
- active .NET Developer employment: existing .NET scenarios are available;
- active IT Support employment: `403 WORK_TRACK_UNAVAILABLE`, with a clear message that dedicated IT Support scenarios are not yet available.

Scenario Lab keeps a server-controlled development bypass only when `ENABLE_DEV_ASSIGNMENTS=true` and the request is explicitly marked as development. Interview Lab is similarly controlled by `ENABLE_DEV_INTERVIEWS`. These flags are local development configuration, not client authority.

## D1 schema

Migration `worker/migrations/0006_job_applications_hiring.sql` is additive and non-destructive. It adds application linkage and source columns to interview invitations/attempts, then creates:

- `job_applications`
- `hiring_decisions`
- `job_offers`
- `employment_records`

Important constraints include one application per owner/vacancy, one invitation/decision/offer/employment record per application, one decision per interview attempt, optimistic versions on mutable records, owner/time indexes, foreign keys to trusted interview/application records, status checks, and a partial unique index allowing one active employment per owner.

Existing scenario sessions, interview invitations, attempts, development identities, and question/scenario content are preserved. Migration 0006 was applied to the existing local database without reset.

## Worker APIs

All protected routes resolve the `techlife_dev_session` HttpOnly cookie on the Worker. No player ID is accepted from the client.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/jobs` | Safe vacancy catalog |
| GET, POST | `/api/job-applications` | List or create owner applications |
| GET | `/api/job-applications/:id` | Application detail |
| POST | `/api/job-applications/:id/withdraw` | Validated withdrawal |
| POST | `/api/job-applications/:id/process-decision` | Deterministic hiring decision |
| GET | `/api/job-offers/:id` | Owner-scoped offer detail |
| POST | `/api/job-offers/:id/accept` | Idempotent employment creation/switch |
| POST | `/api/job-offers/:id/decline` | Validated offer decline |
| GET | `/api/career-profile` | Aggregated career profile |
| GET | `/api/employment` | Current employment |
| GET | `/api/employment/history` | Employment history |

## UI components

The existing `TechLifeUi` now supplies:

- an always-available Jobs HUD action;
- Job Board cards, details, published thresholds, filters, and apply confirmation;
- Application Tracker progress, next actions, evaluations, decisions, and offer actions;
- Career Profile and employment history;
- Inbox application, invitation, offer, rejection, hired, and declined messages;
- Job Board and Career surfaces inside TechOS;
- employment-aware My Tasks messaging and Scenario Lab bypass handling.

Notification IDs are deterministic, so reloads and repeated synchronization do not create duplicate messages. Complex career screens remain DOM/CSS overlays; the Phaser office and external interview scenes are retained.

## Local development

```powershell
cd D:\Kerja\Games\TechLife
npm install
npm run backend:db:migrate
npm run dev:all
```

Open `http://localhost:5173/`. The combined command starts Wrangler on port 8787 and Vite on port 5173. If either port is already in use, stop the older process before relying on the displayed Vite URL.

Useful focused checks:

```powershell
npm run test:careers
npm run test:interviews
npm run test:scenarios
npm run test:security
npm run backend:test
npm run build
```

## Verification

Automated coverage includes safe catalog output, invalid and duplicate applications, withdrawal, owner isolation, independent applications, track-specific question banks, accept/start/resume/completion linkage, 70% and 80% boundaries, rejection, deterministic/idempotent decisions, offer acceptance/decline, invalid and cross-owner offers, employer switching/history, Lab isolation, and employment-based work gating.

Final continuation results on 2026-11-20:

| Check | Status | Result |
| --- | --- | --- |
| `npm run validate:content` | PASS | 1,200 questions, 10 scenarios / 92 nodes / 246 choices, 10 characters, 89 assets |
| `npm run typecheck` | PASS | Client TypeScript emitted no errors |
| `npm run backend:typecheck` | PASS | Worker TypeScript emitted no errors |
| `npm test` | PASS | 9 files, 73 tests |
| `npm run backend:test` | PASS | 6 files, 62 tests |
| `npm run test:careers` | PASS | 1 file, 16 tests |
| `npm run test:interviews` | PASS | 2 files, 17 tests |
| `npm run test:scenarios` | PASS | 1 file, 12 tests |
| `npm run test:security` | PASS | 2 files, 21 tests |
| `npm run verify:client-boundary` | PASS | No question banks or scenario graphs in the client bundle |
| `npm run build` | PASS | Vite production output created successfully |

Vite reports a non-blocking large-chunk warning for the existing Phaser/client bundle (`1,374.73 kB`, `363.89 kB` gzip). Code splitting remains a future optimization, not a Phase 5 correctness failure.

Browser QA was performed against the running local Worker and Vite client:

- .NET: apply → Inbox invitation → existing external room → 10/10 → separate offer → accept → employment → office workstation → TechOS/My Tasks → start eligible .NET assignment;
- IT Support: apply → correct bank → 10/10 → offer, plus a separate accepted IT Support offer → PixelForge employment → explicit “dedicated assignments not available” state;
- decline: Northstar IT Support offer declined with no new employment;
- rejection: selective Graduate Software Developer interview completed at 0/10 → rejected with no offer;
- employer switch: Nexa record ended and PixelForge record active, with both retained in history;
- responsive: desktop, 800×900, and 500×820 Career Center views were inspected for readable cards, filters, progress, results, and profile content.
- persistence: after a full page reload, the Career Profile restored 5 applications, 5 completed interviews, the active PixelForge Junior Backend Developer role, and 3 employment-history records.

The browser-created career records intentionally remain in local D1 as persistence evidence.

The final read-only D1 audit reported 10 scenario sessions, 21 interview invitations, 18 interview attempts, 5 Phase 5 applications, 5 hiring decisions, 4 offers, and 3 employment records. The pre-existing scenario/interview rows were not reset or reassigned.

## Phase 5 implementation files

Career foundation and persistence:

- `worker/src/careers/api.ts`
- `worker/src/careers/catalog.ts`
- `worker/src/careers/store.ts`
- `worker/src/careers/types.ts`
- `worker/migrations/0006_job_applications_hiring.sql`
- `worker/src/index.ts`

Existing interview integration:

- `worker/src/interviews/api.ts`
- `worker/src/interviews/engine.ts`
- `worker/src/interviews/store.ts`
- `worker/src/interviews/types.ts`
- `src/gameplay/interview/InterviewApiClient.ts`

Client gameplay and UI:

- `src/gameplay/careers/CareerApiClient.ts`
- `src/gameplay/coordinator/TechLifeUiCoordinator.ts`
- `src/gameplay/inbox/InboxTypes.ts`
- `src/gameplay/repositories/RepositoryContracts.ts`
- `src/gameplay/scenarios/ScenarioApiClient.ts`
- `src/gameplay/techos/TechOSContract.ts`
- `src/gameplay/TechLifeApplication.ts`
- `src/ui/TechLifeUi.ts`
- `src/ui/techlife-ui.css`

Verification and documentation:

- `worker/tests/career-api.test.ts`
- `tests/interview-room-themes.test.ts`
- `src/scenes/ExternalInterviewScene.ts` (TypeScript safety guards only; no geometry changes)
- `package.json`
- `README.md`
- `docs/PHASE5_JOB_APPLICATIONS_HIRING.md`

No file in `D:\Kerja\Games\Sprite` was modified.

## Known limitations

- The vacancy catalog is code-configured rather than editable through an admin interface.
- Initial screening auto-invites every valid beginner application.
- Hiring processing is player-triggered and immediate; there is no simulated waiting period.
- Offers do not expire and contain no salary or benefits model.
- IT Support has interview content and employment but no dedicated work-scenario bank yet.
- One active employer is supported; accepting another offer performs the documented immediate switch without resignation penalties.
- Notifications remain in the existing local Notification Manager rather than a new persisted notification table.
- Production authentication, remote D1, Cloudflare deployment, and third-party integrations remain out of scope.
