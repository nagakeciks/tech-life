# Phase 4.1 — Interview Visual Redesign

## Status

Phase 4.1 replaces the external interview presentation while retaining the trusted Phase 4 interview engine, Worker routes, D1 contracts, question banks, scoring, history, and resume behavior.

No files in `D:\kerja\Games\Sprite` were changed. No artwork, question content, scenario content, Worker API, migration, or D1 schema was regenerated or rewritten.

## Previous visual problems and root causes

- The old interview overlay devoted most of the viewport to an opaque dashboard. The Phaser room was a shallow header and stopped contributing meaningfully to the interview.
- Meeting-table sprites already contained chair artwork, while separate chair sprites were also placed around them. This produced duplicate/disconnected furniture.
- The first Phase 4.1 pass incorrectly bypassed the office manifest's calibrated silhouette scaling and rendered every 128×128 atlas frame at the raw interview multiplier. The chair artwork is logically 32×40 within that frame, so it appeared roughly three to four times too large relative to the seated character. Matching sprite origins therefore did not match the visible hip and cushion.
- Characters, chairs, and the table were placed independently instead of sharing one calibrated composition and explicit scene-specific depths.
- The results view reused the question-shell hierarchy and eagerly rendered all answer explanations, creating an oversized initial scroll surface.
- Phaser `FIT` centers its canvas vertically in portrait viewports. The transparent mobile scene window therefore exposed the top of the canvas while the table and participants were below the window.

## Scene composition

`INTERVIEW_SCENE_LAYOUT` is the single geometry contract used by every company theme. It defines:

- room focus;
- table asset, anchor, scale, and depth;
- interviewer chair and seated-character anchors;
- player chair and seated-character anchors;
- explicit chair, character, and table depths;
- the compatible facing direction for each participant.

The composition uses the existing `desk_large_se` and `chair_office` assets. Phase 4.2 replaced the earlier executive `desk_large` frame and calibrated the visible tabletop polygon against the fixed seated-body anchors; see `PHASE4_2_INTERVIEW_TABLE_ALIGNMENT.md`. Chair backs render behind the characters, the interviewer renders behind the table, and the near player renders in front of the table. This keeps both upper bodies visible while the tabletop naturally covers only the far participant's lower seated region.

The office manifest is the source of texture, frame, origin, and logical silhouette dimensions. Interview furniture now follows the same normalization as the normal office: `(logical dimension / 108) × scene multiplier` on each axis. This restores the intended chair/character proportions without changing the player scale.

The chair is rendered from the existing `chair_back`, `chair_seat`, and `chair_front` layers. All three layers remain immediately behind the seated character because the current `chair_front` artwork contains a solid cushion center that would otherwise cover the legs. The layered chair still supplies a visible backrest and cushion while the character remains readable.

The visual seat calibration uses artwork-derived anchors rather than frame centers:

- chair surface: `(chair origin x, chair origin y - 18)`;
- seated-frame hip estimate: `(sprite origin x ± scale, sprite origin y - 19 × scale)`;
- horizontal hip sign is reversed for the flipped interviewer;
- player chair/origin/body: `(282,430)`, `(283,434)`, `(282,412)`;
- interviewer chair/origin/body: `(478,324)`, `(477,328)`, `(478,306)`.

The body anchors and chair surfaces coincide within sub-pixel rounding at runtime.

## Character seating and animation compatibility

All current character manifests provide southeast seated frames:

- `sit_down`: frames 48–55;
- `typing`: frames 56–63;
- `talking`: frames 64–71.

The available talking frames are standing frames, so using them would violate the seated-interview requirement. The player therefore uses a paused seated typing/listening frame. The interviewer uses the same seated animation set, flipped horizontally to form a compatible southwest-facing opponent, animates briefly on intro/question/result phase changes, and then pauses. No walking or stand/sit cycle is introduced between questions.

This is an intentional asset-compatible compromise. A distinct seated-talking animation would require new artwork and is outside Phase 4.1.

## Depth and rendering order

The corrected composition uses explicit scene depths instead of generic `depth = y` behavior:

1. far interviewer chair layers (`267/268/268`);
2. far seated interviewer (`270`);
3. table (`310`);
4. near player chair layers (`357/358/358`);
5. near seated player (`360`);
6. development-only calibration graphics.

Theme decoration remains outside the participant/table depth band. The startup laptop is allowed above the tabletop; wall and room decoration stays behind the meeting arrangement.

## Interview layout

The external interview is now one cohesive two-section experience:

- a transparent scene window that exposes the Phaser room, company badge, participant key, and short interviewer dialogue;
- a single HTML interaction region for the introduction, progress, question, answers, results, and review.

Desktop and laptop layouts use a side-by-side scene/question composition so the room stays prominent without reducing technical-question readability. The interaction region is the only intentional scroll surface.

At 820 px and below the sections stack vertically. In portrait mode the UI measures the scene window and aligns Phaser's centered `FIT` canvas to its top edge. This prevents the table and seated participants from falling below the transparent window. Dialogue moves away from the participant cluster at tablet widths, while the narrow layout uses a compact full-width dialogue card.

## Question presentation

- Current position and percentage are shown without exposing score or correctness.
- Interviewer, category, and difficulty are grouped in one question header.
- Four answer choices use complete clickable cards with radio semantics.
- Selected, hover, focus-visible, disabled, and submitting states are distinct.
- Confirm remains disabled until a choice is selected, and the existing submission lock prevents duplicate requests.
- Correctness remains server-controlled and hidden until the completed result.
- Technical text is escaped before rendering. Fenced code, inline code, and line breaks receive safe semantic formatting; no question string is interpreted as executable HTML.
- Code blocks use a monospace font, preserve whitespace, wrap safely, and provide horizontal containment for unusually long tokens.

## Results presentation

Completed attempts use a dedicated result hierarchy:

1. prominent evaluation label and percentage;
2. correct-answer sentence and threshold description;
3. position, career track, and completion date;
4. compact score/correct/incorrect metrics;
5. actual server-returned category performance;
6. explicit `Review Answers` and `Return to Office` actions;
7. collapsed prior-attempt history.

Answer review is not rendered into the initial result viewport. Opening it reveals only the completed attempt's server-authorized question, selected answer, correct answer, and explanation data. The result remains an assessment outcome and does not imply a hiring decision.

## Company themes

The same scene and UI work across the existing catalog:

- Corporate — Nexa Technologies;
- Startup — PixelForge Labs;
- IT services — Northstar IT Services.

Themes vary room palette, company identity, and modest decoration. They share the same calibrated meeting composition and trusted gameplay flow.

## Development calibration overlay

On development builds only, append `?interviewDebug=1` to enable the composition overlay. Add `interviewComposition=1` to suppress the normal interview HTML panel for isolated furniture calibration. It displays live:

- table anchor, visual bounds, tabletop polygon, center, and participant-facing edges;
- chair anchors;
- character seat anchors and visual bounds;
- facing directions;
- explicit rendering depths.

The overlay is absent from normal gameplay and production builds.

## Files modified

- `src/gameplay/interview/InterviewRoomThemes.ts`
- `src/gameplay/techos/TechOSContract.ts`
- `src/gameplay/coordinator/TechLifeUiCoordinator.ts`
- `src/scenes/ExternalInterviewScene.ts`
- `src/scenes/OfficeDemoScene.ts`
- `src/ui/TechLifeUi.ts`
- `src/ui/techlife-ui.css`
- `tests/interview-room-themes.test.ts`
- `tests/ui-coordinator.test.ts`
- `docs/PHASE4_1_INTERVIEW_VISUAL_REDESIGN.md`

## Automated verification

All commands ran on 2026-11-19 against the local project:

| Check | Status | Result |
| --- | --- | --- |
| `npm run validate:content` | PASS | 1,200 questions; 10 scenarios, 92 nodes, 246 choices; 10 characters; 89 office assets |
| `npm run typecheck` | PASS | Frontend TypeScript clean |
| `npm run backend:typecheck` | PASS | Worker TypeScript clean |
| `npm test` | PASS | 8 files, 57 tests |
| `npm run backend:test` | PASS | 5 files, 46 tests |
| `npm run test:interviews` | PASS | 2 files, 17 tests |
| `npm run test:security` | PASS | 2 files, 21 tests |
| `npm run build` | PASS | Content validation, tests, Worker/frontend type checks, Vite production build, and client-boundary verification |
| Local Worker `/api/health` | PASS | `techlife-scenario-engine` reported `ok` on port 8787 |
| Client-boundary verification | PASS | No question banks or scenario graphs imported or emitted into the client |

Vite still reports the existing Phaser bundle-size advisory (the main minified JavaScript chunk exceeds 500 kB). It is a performance advisory, not a build failure or a Phase 4.1 regression.

## Actual browser visual QA

The running Vite client and local Worker were exercised through the real UI, not mocked markup.

| Area | Status | Evidence |
| --- | --- | --- |
| Corporate theme | PASS | Nexa Technologies intro, room, seated composition, active `.NET Developer` question, and result inspected |
| Startup theme | PASS | PixelForge Labs intro, laptop decoration, seated composition, active IT Support question, and result inspected |
| IT-services theme | PASS | Northstar room, completed IT Support result, categories, and review inspected |
| .NET track | PASS | Ten-question attempt completed through the trusted Worker flow; dedicated result returned |
| IT Support track | PASS | Ten-question attempt completed; leave/resume restored question 1 and its stable ordering |
| Desktop/laptop | PASS | 1280×720 side-by-side intro, question, and result layouts inspected |
| Portrait tablet | PASS | 640×800 stacked layout inspected after Phaser canvas alignment correction |
| Narrow viewport | PASS | 390×844 intro, active question, and completed result inspected; controls remained reachable without horizontal overflow |
| Completed review | PASS | Review absent initially, opened on demand, and exposed all ten completed authorized records |
| History/persistence | PASS | Existing completed attempts remained listed; new attempts appended; reload and resume retained active/completed state |
| Browser console | PASS | No error-level messages after final normal-gameplay verification |
| Code-heavy random sample | NEEDS_VISUAL_REVIEW | Safe code formatting is implemented, but the randomized browser attempts selected text-only questions during this QA pass |

### Critical seating correction QA

The earlier Phase 4.1 seating claim was treated as **FAIL** until this correction was inspected in the rendered game. The following states now have direct screenshot inspection evidence:

| State | Status | Visual finding |
| --- | --- | --- |
| Startup introduction | PASS | `male_02` and `female_01` visibly occupy opposing layered chairs |
| Corporate introduction | PASS | `female_05` and the player sit on the measured cushions with the desk between them |
| First question | PASS | Both characters remain in seated frame 56/typing cycle |
| Question progression | PASS | Seating unchanged at question 6 |
| Mid-interview resume | PASS | Question 6 and both seated sprites restored after leaving/re-entering |
| Final question | PASS | Seating unchanged at question 10 |
| Completed result | PASS | Result transition retains seated poses instead of resetting to standing idle |
| Completed-result reopening | PASS | Startup completed result reopened with the same correct chair alignment |
| IT-services introduction | PASS | `female_04` and the player visibly seated in the shared composition |
| 640×800 framing | PASS | Both seated characters and the table remain visible in the stacked scene window |

The active question progression used the normal trusted Worker flow. No debug-only scene substitution was used for these PASS results.

The browser QA added completed local attempts but did not delete or reset any historical invitation, attempt, scenario session, or D1 data.

## Regression coverage

- Office context/input restoration is exercised by the coordinator tests and repeated interview return/resume flows.
- Inbox invitation generation, acceptance, attendance, active progression, completion, history, and review were exercised in the running game.
- TechOS and office systems remain on the existing coordinator and were not rewritten.
- All ten daily-work scenarios passed registry/content validation and the Worker scenario suite.
- Interview hidden-answer, stale-version, ownership, completion-only review, and client-boundary protections passed the Worker/security suites.

## Remaining limitations

- **NEEDS_ASSET:** there is no dedicated seated-talking animation. The interviewer uses a short seated typing/listening motion instead of standing talking frames.
- **NEEDS_VISUAL_REVIEW:** a specifically code-heavy randomized question was not selected during the browser run; escaping, fenced-code rendering, wrapping, and responsive code CSS are present and build-tested.
- **PASS with advisory:** Vite reports the pre-existing large Phaser client chunk. Code splitting can be considered separately from the interview presentation work.

