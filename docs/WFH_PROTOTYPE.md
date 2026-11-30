# Work From Home Prototype

## Scene architecture

`WorkFromHomeScene` is a dedicated Phaser scene registered beside the existing office and interview scenes. It reuses the office asset loader, character factory and animation controller, floor renderer, furniture factory, collision manager, interaction manager, TechOS coordinator, assignments, Inbox, Career, Finance, and calendar.

The office launches WFH as a parallel scene while freezing office input and tweens. This retains the office world and player state without duplicating it. Returning re-enables the retained office scene, restores its UI bridge and controls, and stops WFH. Scene shutdown removes WFH DOM controls and coordinator listeners. This avoids duplicate keyboard/input handlers and preserves the same player, employment, assignment, calendar, XP, skills, and finance records.

## Layout

The compact home is 28×20 tiles (896×640 pixels) with one entrance and a bounded spawn at `(464, 608)`. It contains:

- Home workstation: southeast desk, chair, monitor, keyboard, and plant.
- Coffee corner: coffee machine, refrigerator/storage, counter-area plant.
- Relaxation area: sofa, coffee table, and tall plant.
- A walkable central floor rather than a complete house or neighborhood.

The camera follows the player, uses the existing game scale, and has an opaque home-scene background so the retained office cannot show around compact-map edges.

## Reused assets

- `desk_workstation_se`
- `chair_office`
- `monitor_on_se`
- `keyboard_se`
- `coffee_idle`
- `waiting_sofa`
- `coffee_table`
- `plant_small` and `plant_tall`
- Existing refrigerator/storage furniture
- Existing ten 64×64 character sprite bundles

No artwork was generated or regenerated, and the separate Sprite project was not modified.

## Movement and collision

Arrow keys provide collision-checked movement and floor clicks use the existing pathfinder. Furniture uses manifest collision footprints rather than rendered image dimensions. Desk and coffee clicks route to the authored interaction anchors; player movement remains under the existing interaction manager. The entrance spawn, floor array, furniture group, collision geometry, and required interaction assets have automated regression coverage.

## Workstation, seating, and typing

The home workstation copies the production southeast workstation composition and its separate layer order. The chair's authored calibration is used: character scale `0.92` and depth offset `-1`. The interaction manager approaches the valid chair anchor, plays the southeast `sit_down` sequence, then the looping southeast `typing` row. It dispatches the normal `WORKSTATION_READY` event, enabling the same TechOS button as the office.

Live browser inspection at 1280×720 covered `male_01` through `male_05` and `female_01` through `female_05`. Every character walked to the workstation, sat within the chair/desk composition, typed with believable alignment and depth, left the seat for coffee, recovered to idle, and moved again without floating, clipping, or overlapping the monitor. No false rear-facing pose is synthesized.

Closing TechOS restores Phaser input. Clicking a floor destination or another interaction invokes the existing leave-before-movement behavior, stands the player, and prevents walking while logically seated.

## TechOS and assignments

WFH registers the normal office UI bridge, so the existing HTML/CSS TechOS opens from the home workstation. Inbox, Job Board, Career, My Tasks, Finance, Terminal, Code Editor, Database, and Logs are the same applications and repositories used in the office. An isolated local Worker identity completed `NET-WORK-B-040` from WFH across TechOS close/reopen, office/WFH switching, and a page reload. The persisted result reopened without starting a second session or issuing a second reward.

There is no WFH assignment engine or WFH financial state. An employed player sees and continues the same active scenario through My Tasks and the existing scenario engine.

## Coffee interaction

The coffee object uses the existing coffee interaction anchor. The player pathfinds to the station, performs the existing southeast `drink_coffee` animation where available, and returns to normal movement. Browser QA reached the completed `Coffee brewed and enjoyed` state. The interaction is cosmetic: it grants no salary, XP, performance, stamina, or productivity effect.

## Calendar and finance

The normal HUD remains available at home. Browser QA advanced Year 1, Month 1, Day 1 to Day 2 from WFH and displayed the trusted unemployed result, RM0.00 salary accrual, +0 XP, and RM0.00 cash. WFH emits no reward merely for entering or leaving.

The same Worker endpoint, optimistic version, request ID, D1 calendar, workday classification, salary schedule, payroll, ledger, and reward ledger are used from both scenes. Existing calendar and finance idempotency tests prevent switching scenes from claiming a day, salary, or reward twice.

## Visual and responsive QA

The running Phaser scene and TechOS were inspected in the in-app browser at:

- 1280×720
- 640×800
- 500×800
- Default desktop side-panel viewport, 584×893

At each size the document matched the viewport width/height with no page-level horizontal or vertical overflow. At narrow sizes the HUD uses its intentional horizontal rail and the Phaser map remains visible below it. The HUD top offset now follows the rendered WFH control height, so wrapped development controls remain usable at 500 and 640 pixels instead of being covered by the HUD. TechOS Career and task-result views were visually inspected at all three required sizes.

The inspected live journey covered office → WFH → office → WFH, entrance spawn, collision-aware desk travel, seating, typing, TechOS open/close, standing through movement, coffee travel and completion, assignment completion, result review, and responsive rendering. WFH scene relaunch now resets transient movement/input locks, preventing an enabled-looking but inert workstation control after re-entry. The final journey produced no browser warning or error logs.

## Automated validation

`tests/wfh-prototype.test.ts` now covers:

- Compact bounded map, floor data, entrance, and spawn.
- Complete southeast workstation and chair calibration.
- Actual coffee/lounge assets and collision footprints smaller than artwork where required.
- Existing 64×64 southeast sit, typing, and coffee animation definitions without a synthetic rear pose.
- All ten 512×640 manifests, 80-frame row mappings, shared seat anchors, and approved animation audit metadata.
- Seated keyboard locking, production QA gating, WFH relaunch state, completed-result routing, and responsive HUD spacing.

`worker/tests/wfh-stabilization.test.ts` verifies the guarded disposable fixture, trusted assignment completion across persistence boundaries, exactly-once rewards, and idempotent calendar advancement. The full project result is 15 test files and 193 passing tests. Frontend TypeScript, Worker TypeScript, the production build, and the client-boundary verification pass.

## Artwork status and future work

All ten existing character bundles passed live WFH visual inspection for idle, walking, sitting, typing, coffee, standing recovery, and furniture layering. `validation-summary.json` now records zero characters needing visual review while preserving the original structural warning counts. No source sprite or other artwork was changed.

Useful future improvements are a dedicated held mug prop/animation polish, automated pixel-diff screenshot fixtures, narrower HUD card variants instead of the intentional scroll rail, and an explicit player-facing WFH scheduling/menu flow. None are required for the verified shared gameplay foundation.
