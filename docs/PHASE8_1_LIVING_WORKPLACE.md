# Phase 8.1 — Living Workplace

Date: 2 December 2026

Status: **PASS**

## Starting point

Phase 8.1 started from clean local and remote `main` at `6cad2cae804ef70645e77e44065dcb0c6e8ebb09`. The existing office conversation system already selected a reachable diagonal cell, reserved the player and NPC cells, pathfound to the target, faced both characters, and used an available talking animation. It then ended every interaction after a fixed 1,600 ms delay.

The implementation preserves those geometry, pathfinding, collision, reservation, character, workstation, TechOS, and WFH foundations. No artwork, scenario content, question content, Worker route, D1 schema, career rule, reward policy, or map furniture was changed.

## Architecture

The new dialogue implementation is a small frontend-only domain under `src/gameplay/dialogue`:

- `DialogueTypes.ts` defines NPC roles, safe context, authored nodes, choices, UI state, and presentation data.
- `OfficeNpcRoster.ts` maps stable fictional NPC identities to the existing character sprites and office spawn locations.
- `DialogueCatalog.ts` contains the 12 authored workplace conversations.
- `DialogueCatalogValidator.ts` validates IDs, roles, speakers, start nodes, choice references, reachability, endings, and cycles.
- `DialogueEngine.ts` performs deterministic context selection and local node progression without persistence or rewards.
- `DialogueContextResolver.ts` reads only safe career profile, career progress, promotion overview, career-assignment summary, and game-calendar views. Failed services produce partial or generic context.

Phaser still owns movement and the office world. `OfficeConversationManager` now awaits the coordinator-controlled dialogue lifecycle instead of a timer. The manager keeps reservations and facing state until the dialogue is completed or cancelled, then returns both characters to idle and releases every reservation in `finally` cleanup.

`TechLifeUiCoordinator` owns one dialogue session at a time. It locks office input while dialogue is open, rejects duplicate starts, resolves safe context, processes choices, and completes or cancels the promise awaited by Phaser. Opening another main interface cancels conversation movement first. No dialogue operation saves player progression.

`TechLifeUi` renders the lower dialogue panel as HTML/CSS above the Phaser canvas. It supports mouse, Tab, Enter, Space, Escape, visible focus, readable wrapping, and reduced-motion preferences.

## NPC roles and identity mapping

| Stable ID | Display name | Role | Existing sprite | Spawn |
| --- | --- | --- | --- | --- |
| `marcus-lee` | Marcus Lee | Engineering Manager | `male_01` | 10, 16 |
| `priya-nair` | Priya Nair | Senior Technical Mentor | `female_03` | 20, 17 |
| `daniel-wong` | Daniel Wong | Colleague | `male_04` | 31, 17 |
| `aisha-rahman` | Aisha Rahman | Colleague | `female_05` | 20, 6 |
| `jon-tan` | Jon Tan | Colleague | `male_03` | 30, 27 |

The selected player character is filtered out of the roster, so a player sprite is never duplicated as an NPC. Priya moved one grid cell from the copied prototype position because the original 20,16 cell overlaps a furniture collision and was not reservable. The map and furniture remain unchanged. A transparent high-priority interaction rectangle makes visible NPCs reliably selectable even when their rendered sprite overlaps a desk, while the original sprite interaction remains available.

## Authored conversations

| ID | Role | Topic | Primary context |
| --- | --- | --- | --- |
| `MGR-001` | Manager | First Day at Work | Newly employed |
| `MGR-002` | Manager | Current Work Assignment | Accepted or in-progress work |
| `MGR-003` | Manager | Work Completed | At least one trusted completion |
| `MGR-004` | Manager | Career Development | Safe fallback; preferred for promotion context |
| `MENTOR-001` | Mentor | Troubleshooting Approach | Generic safe fallback |
| `MENTOR-002` | Mentor | Technical Learning | Track-specific .NET or IT Support employment |
| `MENTOR-003` | Mentor | Handling Difficult Problems | Accepted or in-progress work |
| `MENTOR-004` | Mentor | Professional Growth | At least one trusted completion |
| `COL-001` | Colleague | Morning Greeting | Deterministic social rotation |
| `COL-002` | Colleague | Coffee Break | Deterministic social rotation |
| `COL-003` | Colleague | Team Collaboration | Deterministic social rotation |
| `COL-004` | Colleague | End-of-Day Conversation | Deterministic social rotation; never advances time |

Every conversation has multiple meaningful player responses and more than one exchange. Catalog selection is deterministic: contextual priority selects manager and mentor topics, while equally appropriate colleague topics rotate from stable NPC ID plus authoritative game-day index. `Math.random()` is not used.

## Context and security boundary

The resolver uses only existing safe client contracts:

- employment status, company, role, career track, and a bounded 72-hour first-day signal from the authoritative employment start timestamp;
- active assignment status and title;
- count of trusted completed assignments;
- public promotion status;
- current fictional day label and index.

The dialogue bundle contains no scenario graphs, correct decisions, root causes, outcome predicates, score thresholds, or interview answers. It does not request raw trusted content and adds no Worker endpoint. When services are unavailable, generic text explicitly avoids claims about employment, achievements, or promotion eligibility.

Dialogue choices are presentation-only. They cannot change Career XP, Skill XP, Employee Performance, employment, assignments, promotions, salary, finance, or calendar state.

## UI and animation integration

The lower panel leaves the office scene visible and shows NPC name, role, conversation topic, text, choices, close control, keyboard help, and safe context status. It uses a compact single-row choice layout on desktop and stacked controls at narrow widths.

Characters face one another after the existing approach movement. The authored `talking` animation is used when the facing direction supports it; otherwise that participant retains the correct directional idle pose. Closing, cancellation, target removal, scene shutdown, or context failure restores idle state and releases collision reservations.

NPC labels and role cues use Phaser text and the existing sprites. No sprite sheet, furniture asset, or office artwork was regenerated.

## Input, cancellation, and cleanup

Verified lifecycle handling includes:

- unreachable or non-reservable targets;
- Escape during approach movement;
- Escape or close during dialogue;
- opening another main UI while approaching;
- duplicate and rapid repeated clicks;
- NPC or player destruction;
- scene shutdown;
- Office to WFH transition while a dialogue is open;
- WFH to Office return and a new conversation;
- context loading cancellation;
- page reload.

Conversation movement accepts an `AbortSignal`. Aborting stops the active tween and resolves the movement as cancelled. Reservation release, event-listener removal, animation reset, and busy-state reset are centralized in `finally` cleanup.

## Automated verification

The final suite contains 333 passing tests in 19 files, up from the 318-test Phase 7 baseline.

New focused coverage validates:

- exactly 12 catalog entries and four conversations per role;
- unique IDs, valid roles and speakers, complete text, valid references, reachable endings, and no cycles;
- start, choice progression, terminal completion, early cancellation, invalid response rejection, and duplicate protection;
- deterministic selection and .NET/IT Support variants;
- safe authoritative and offline fallback context;
- successful approach, unreachable target, movement abort, rapid clicks, reservation cleanup, and idle restoration;
- coordinator input locking and UI-conflict cancellation;
- isolation from progression, performance, assignment history, salary, finance, promotion, and calendar data.

Final commands:

| Check | Result |
| --- | --- |
| `npm run validate:content` | PASS — 1,200 questions, 160 scenarios, copied office assets |
| `npm run backend:typecheck` | PASS |
| `npm run typecheck` | PASS |
| `npm run test` | PASS — 333/333 |
| `npm run build` | PASS, including client-boundary verification |

The 20 existing compatibility warnings for missing `scenarioType` and `completionAssessment` metadata in legacy .NET scenarios 011–020 remain visible and unchanged.

## Browser QA

QA used system Chrome through Playwright against a fresh Vite origin at `127.0.0.1:5174` and a local Worker at `127.0.0.1:8787`. All 12 migrations were applied to a disposable `%TEMP%` persistence directory. Primary `.wrangler/state` and user identities were not used.

Verified journeys:

- Manager: `MGR-004` opened through a real Phaser NPC click; two distinct choices produced distinct replies; terminal completion and early close both restored office play.
- Mentor: isolated `.NET Developer` and `IT Support` identities opened `MENTOR-002` with visibly different track-specific text.
- Colleague: Daniel opened deterministic `COL-002`; an early close cleaned up and immediate repeat interaction succeeded.
- Cancellation: Escape during long-distance movement produced a cancelled status; a manager conversation worked immediately afterward; rapid clicks produced one panel.
- Keyboard: Enter and Space selected focused responses, Tab focus was visible, and Escape completed or cancelled appropriately.
- Office/WFH: forcing the WFH transition while dialogue was open cancelled it, loaded WFH, allowed the real workstation typing interaction, opened and closed TechOS, returned to Office, and opened another NPC dialogue.

Responsive rendered inspection:

| Viewport | Panel bounds | Focus / close | Overflow | Result |
| --- | --- | --- | --- | --- |
| 1280×720 | 980×275, fully visible | First choice focused; close visible | 0 px | PASS |
| 640×800 | 624×356, fully visible | First choice focused; close visible | 0 px | PASS |
| 500×800 | 488×382, fully visible | First choice focused; close visible | 0 px | PASS |

At 500×800 with `prefers-reduced-motion: reduce`, the computed panel animation is `none`. The Phaser canvas remains scaled within the viewport at all three sizes.

## Performance

Dialogue is event-driven. There are no per-frame API calls, continuous DOM renders, external dialogue libraries, or persistent timers. Safe context is loaded once per conversation using the existing repositories. UI nodes are replaced only on lifecycle events and choices. Phaser listeners and movement abort listeners are removed on cleanup.

The production bundle continues to report the existing large-bundle advisory; the build and client-boundary check pass. No new runtime dependency was added.

## Known limitations

- The current authored `talking` animation is directional, so some facing combinations use a correct idle pose rather than a mirrored or fabricated talking animation.
- Conversation history and relationship consequences are intentionally not persisted in this milestone.
- Colleague topic rotation uses the current game-day index when available; it does not infer real-world time of day.
- WFH has no office NPCs or remote colleague messaging.

## Next action

Keep Living Workplace isolated on `feature/phase8-living-workplace` until reviewed. A future social milestone may add relationship state or remote messaging only after defining explicit trusted gameplay policies; it must not turn dialogue into an alternate reward path.
