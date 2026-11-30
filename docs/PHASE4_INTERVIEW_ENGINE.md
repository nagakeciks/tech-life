# Phase 4 — External Company Technical Interview Engine

## Status

Phase 4 is complete for local onsite interview gameplay. The existing trusted interview engine, scoring, persistence, and review flow were retained and extended with company metadata and a dedicated Phaser scene. Technical interviews no longer use the player's current office or an office NPC.

| Area | Status | Evidence |
|---|---|---|
| .NET question bank | PASS | 600 validated questions, 10 categories, 200 per difficulty |
| IT Support question bank | PASS | 600 validated questions, 10 categories, 200 per difficulty |
| Company-aware invitations and attempts | PASS | Company identity persists from Inbox through result/history |
| External onsite scene | PASS | Separate Phaser scene with two characters, furniture, and three themes |
| Trusted selection and scoring | PASS | Worker selects, persists, and scores; active responses hide answers |
| Resume and completed review | PASS | Same attempt/order resumes after leave or reload; results reopen |
| Office restoration | PASS | Office scene, camera, controls, and input restore after exit |
| Previous phases | PASS | 10 scenarios and existing Inbox/TechOS tests remain green |
| Online interview UI | NOT_TESTED | Data model reserves `online`; this phase implements onsite only |
| New artwork | Not required | Existing TechLife character sheets and office furniture were sufficient |

No original technical-question JSON, work-scenario JSON, or artwork was modified. The Sprite resource project remains independent.

## Architecture

The implementation keeps one Interview Engine for both careers and all companies:

```text
Interview Lab / future job system
  -> development-only invitation API
  -> Notification Manager and Inbox
  -> accept invitation
  -> Attend Interview
  -> office coordinator locks input and preserves OfficeDemoScene
  -> ExternalInterviewScene renders company room and characters
  -> HTML/CSS interview overlay calls the trusted Worker API
  -> D1 persists invitation, selected order, answers, and result
  -> exit stops ExternalInterviewScene and resumes OfficeDemoScene
```

Company themes affect presentation only. Track configuration chooses the question bank, while the same attempt engine, API, persistence, UI, and scene lifecycle handle both .NET Developer and IT Support.

### Responsibilities

- `worker/src/interviews`: trusted catalog, question validation/selection, progression, scoring, safe projections, API service, and stores.
- `src/scenes/ExternalInterviewScene.ts`: company room, furniture, player/interviewer sprites, nameplates, and basic seated animation.
- `src/gameplay/interview/InterviewRoomThemes.ts`: reusable room theme definitions.
- `src/ui/TechLifeUi.ts`: Inbox details, Interview Lab, travel/introduction flow, questions, result, review, and history.
- `TechLifeUiCoordinator` and `OfficeDemoScene`: input locking and Office -> Interview -> Office lifecycle.

The Phaser scene never receives correct answers and is not an authoritative question engine.

## Company catalog and room themes

The Worker-owned catalog currently supplies three fictional companies:

| Company | Industry | Theme | Interviewer | Character |
|---|---|---|---|---|
| Nexa Technologies | Enterprise software | `corporate` | Maya Chen | `female_05` |
| PixelForge Labs | Technology products | `startup` | Evan Cole | `male_02` |
| Northstar IT Services | Managed IT services | `it-services` | Sara Malik | `female_04` |

Each company also owns its accent color. Invitations and attempts persist the company ID; safe API views resolve consistent name, industry, visual theme, interviewer, and `${company.name} — Interview Room` venue.

The three room configurations reuse the existing office manifest:

- `corporate`: `meeting_table_6`, glass partitions, office art, and plants.
- `startup`: `collaboration_table`, wall display, laptop, noticeboard, sofa, and plant.
- `it-services`: `meeting_table_4`, whiteboard, server rack, network cabinet, wall display, and plant.

`ExternalInterviewScene` creates a themed wall/floor shell and composes these assets with two meeting chairs. The player and interviewer use the existing character factory, seated `typing` frames, compatible facing, explicit depth, and separate nameplates. No Sprite source or generated art is required.

## Invitation and scene flow

An invitation has `offered`, `accepted`, `in_progress`, `completed`, or `expired` status. Acceptance never starts the attempt. The player must select **Attend Interview**, which produces a short deterministic travel screen before the introduction.

The coordinator adds explicit `INTERVIEW_TRANSITION` and `INTERVIEW` modes. The office bridge:

1. disables office input;
2. starts `ExternalInterviewScene` with safe company/interview metadata and the current player character ID;
3. pauses `OfficeDemoScene` without rebuilding it;
4. stops the external scene on exit;
5. resumes the existing office scene and restores controls/input.

Because the office scene is paused rather than recreated, the player position, camera state, office NPC state, active assignment, and TechOS/player repositories remain intact. Repeated entry/exit was browser-tested after fixing scene shutdown ordering; no duplicate external scene or UI listener was observed.

The HTML/CSS overlay leaves the Phaser stage visible above the question/result content. The top bar identifies the hiring company, position, track, and venue. The introduction is a separate step from starting or restoring the trusted attempt.

## Technical-question content and schema

The Worker imports the two source banks directly from `Technical_Questions`; they are not public Vite assets.

Observed bank shape:

```text
bank: title, language, version, totalQuestions, difficultyCounts, questions[]
question: id, category, difficulty, question, choices[], correctAnswer, explanation
choice: id, text
```

Every question has four `A`-`D` choices. `correctAnswer` is the matching choice ID. There is no separate topic/tag field or question-level score; category and difficulty are the authored classifications and scoring belongs to the interview configuration.

| Bank | Version | Questions | Categories | Beginner | Intermediate | Advanced |
|---|---:|---:|---:|---:|---:|---:|
| .NET | 2.0 | 600 | 10 | 200 | 200 | 200 |
| IT Support | 1.0 | 600 | 10 | 200 | 200 | 200 |

Every category contains 20 questions at each difficulty. All required text is present, choices are unique within a question, and every correct-answer reference resolves.

Numeric IDs `1` through `600` are reused between banks. The trusted repository therefore creates collision-safe keys in the form:

```text
bankId@bankVersion:encodedCategory:numericId
```

The differing bank versions are compatible at the observed shape but are still validated structurally rather than assumed equivalent from version alone.

## Question selection, progression, and scoring

Three backend configurations are available:

| Configuration | Beginner | Intermediate | Advanced | Total |
|---|---:|---:|---:|---:|
| Entry Level | 7 | 3 | 0 | 10 |
| Intermediate | 3 | 7 | 0 | 10 |
| Advanced | 0 | 3 | 7 | 10 |

For each attempt, the Worker selects one question from each of the track bank's ten categories, assigns the configured difficulty slots, avoids duplicate categories/questions, randomizes selection/order, and persists the resulting composite keys. The client cannot choose the bank, questions, order, score, correctness, or destination.

An active response contains only the current question, its four choices, position, and safe metadata. It does not contain the correct answer, explanation, future questions, percentage, evaluation, or the full bank. Answer submission requires the current question key, available choice ID, expected attempt version, and a request ID. Duplicate request IDs are idempotent; stale or forged submissions are rejected.

The Worker awards one point per correct answer. Evaluation thresholds are:

- 90-100%: Excellent
- 70-89%: Good
- 50-69%: Needs Improvement
- below 50%: Unsuccessful

This is explicitly a technical evaluation, not a hiring decision. Correct answers, explanations, category performance, and the ten-answer review appear only after completion.

## API

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/interview-catalog` | Safe tracks, companies, and configurations |
| `POST` | `/api/dev/interview-invitations` | Local development invitation; server-flag protected |
| `GET` | `/api/interview-invitations` | Owner-scoped invitations |
| `POST` | `/api/interview-invitations/:id/accept` | Accept without starting |
| `GET` | `/api/interview-attempts` | Owner-scoped active/completed history |
| `POST` | `/api/interview-attempts` | Start or resume by accepted invitation |
| `GET` | `/api/interview-attempts/:id` | Restore authoritative attempt state |
| `POST` | `/api/interview-attempts/:id/answers` | Submit one current answer |

Ownership is derived from the local HttpOnly development session cookie. The API does not accept a player ID as authorization. The Interview Lab endpoint returns `404` unless `ENABLE_DEV_INTERVIEWS=true` on the Worker.

## D1 persistence and migrations

Migration `0003_interview_engine.sql` introduced owner-scoped `interview_invitations` and `interview_attempts`, invitation/attempt lifecycles, one attempt per invitation, and at most one active attempt per owner.

Migration `0004_external_interview_companies.sql` added indexed `company_id` columns. Migration `0005_backfill_interview_company_metadata.sql` preserved legacy rows, mapped .NET invitations to Nexa and IT Support invitations to Northstar, and added `companyId`/`interviewMode` to persisted JSON payloads when absent.

The attempt payload retains track, company, mode, bank/version, configuration, selected composite question keys in order, current index, submitted answers, version, timestamps, status, and completion. Starting an invitation with an existing attempt returns that same attempt and question order.

The final local migration run reported no pending migrations. Local rows after browser QA:

| Table | Rows |
|---|---:|
| `scenario_sessions` | 10 |
| `interview_invitations` | 5 |
| `interview_attempts` | 5 |

All five attempts are completed: two Nexa, two Northstar, and one PixelForge. The ten existing scenario sessions were preserved.

## Local development

```powershell
cd D:\kerja\Games\TechLife
npm install
npm run backend:db:migrate
npm run dev:all
```

Open `http://localhost:5173/`. Vite proxies `/api` to the local Worker on `http://127.0.0.1:8787`.

The combined development command enables both Scenario Lab and Interview Lab. It uses local Wrangler/D1 state only; it does not deploy or require Cloudflare authentication.

## Automated verification

Final results on 2026-11-19:

| Command/check | Result |
|---|---|
| `npm run validate:content` | PASS — 1,200 questions; 10 scenarios, 92 nodes, 246 choices; 89 office assets |
| `npm run test:interviews` | PASS — 17 tests |
| `npm run test:security` | PASS — 21 tests |
| `npm test` | PASS — 8 files, 56 tests |
| `npm run backend:typecheck` | PASS |
| `npm run typecheck` | PASS |
| `npm run build` | PASS |
| client-boundary scan | PASS — no question banks or scenario graphs emitted |
| `npm run backend:db:migrate` | PASS — no pending migrations |

Tests cover both bank schemas, category/difficulty distribution, composite IDs, random selection, bank isolation, answer secrecy, all-correct/all-incorrect/mixed scoring, forged references, duplicate/stale submissions, cookie isolation, full completion/review, company metadata, coordinator transitions, and distinct room configuration.

The production bundle is successful. Phaser remains in a large client chunk (about 1.34 MB minified / 356 kB gzip); this is a performance warning, not a Phase 4 correctness failure.

## Browser and visual QA

The running game and local Worker were exercised in the browser, not only through unit tests.

- PASS — PixelForge startup invitation displayed correct company/position/onsite details.
- PASS — accepting produced an explicit **Attend Interview** action and did not start the attempt.
- PASS — travel transition and PixelForge startup room displayed Evan Cole, the current player sprite, collaboration furniture, laptop, décor, and company identification.
- PASS — .NET interview showed ten trusted questions, progress, four readable choices, confirmation, final score, category breakdown, answers, correct answers, and explanations.
- PASS — leaving after question 3 and returning resumed question 4 at 30% without reshuffling.
- PASS — Northstar IT-services room was visually distinct, with Sara Malik, technical green theme, meeting furniture, and visible infrastructure décor.
- PASS — IT Support interview used only the IT Support bank and completed through the shared engine.
- PASS — both completed results returned to the preserved office and reopened through the office objective.
- PASS — repeated scene entry/exit restored office controls and did not create duplicate UI behavior.
- PASS — desktop visual inspection and a 390 x 844 responsive check completed; document width remained 390 px with no horizontal overflow.

The live test exposed two scene-exit defects during development: ambiguous scene-plugin lifecycle calls and a shutdown handler that accessed sprite data after destruction. The final implementation uses explicit SceneManager keys and relies on Phaser object cleanup; the full enter/resume/exit/reopen sequence passed afterward.

## Limitations and future boundaries

- The existing character manifests provide a compatible seated `typing` loop but no dedicated seated-listening and seated-talking pair in all required directions. The scene uses that loop at reduced speed and flips the interviewer for a compatible facing direction; there is no lip synchronization.
- The room is a focused reusable interview stage, not a full explorable external office, by design.
- `online` is reserved in the domain model but no TechOS video-call experience is implemented.
- Hiring decisions, job applications, salary, promotions, production authentication, and deployment remain outside Phase 4.
- If a later art pass needs richer talking/listening poses or more convincing company-specific rooms, it should be performed in the independent Sprite resource workflow and then copied into TechLife deliberately. No new asset is required for the current playable flow.
