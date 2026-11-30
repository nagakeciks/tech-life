# Tech Life Phase 2 implementation

Implemented 2026-11-18.

## Playable flow

The default office scene now supports this complete demonstration workflow:

1. A demo assignment notification arrives and displays a toast.
2. The Office HUD shows unread messages and the current assignment.
3. Inbox displays assignment, interview, manager, and system categories.
4. Accepting the Login API assignment updates the message and shared gameplay state.
5. Any compatible workstation can report the player as ready after the normal walk, sit, and typing sequence.
6. TechOS becomes available without resetting the Phaser scene.
7. My Tasks displays the accepted safe assignment summary and a non-functional detail placeholder.
8. Inbox uses the same notification source inside TechOS.
9. Terminal, Code Editor, Database, and Logs are honest application shells with no fabricated results.
10. Closing TechOS returns to the same office scene with the player still seated and the workstation still reserved.

## Architecture

- `NotificationManager` owns notification operations, unread counts, deduplication, and change events.
- `TechLifeUiCoordinator` is the single source of truth for `OFFICE`, `INBOX`, and `TECHOS` transitions, active assignment, workstation readiness, selected TechOS app, and window minimization.
- `OfficeDemoScene` exposes a narrow input bridge and publishes workstation-ready/left events. It does not import DOM components.
- `TechLifeUi` is the HTML/CSS view. It subscribes to managers, delegates DOM events from one root, handles Escape, and removes all listeners on destruction.
- Existing `PlayerCareerState` remains the player-progress aggregate. `PlayerProgressRepository` is its repository boundary; the former `CareerStateRepository` name remains as an alias.
- `NotificationRepository`, `InterviewRepository`, `ScenarioRepository`, and `PlayerProgressRepository` are typed boundaries. Only demo/local adapters exist in this phase.

When Inbox or TechOS is open, Phaser pointer and keyboard input are disabled and active tweens are paused. Closing restores input, resets cursor-key state, resumes tweens, and returns focus to the game canvas. The scene and interaction manager remain alive, so position and workstation occupancy are not recreated.

## Local demonstration persistence

Only non-sensitive demonstration state is stored in browser local storage:

- `techlife.demo.notifications.v1`
- `techlife.demo.player-progress.v1`
- `techlife.demo.ui-preferences.v1`

These records are not authoritative scoring or progression storage. They contain no question answers, scenario graphs, scoring thresholds, or hidden outcome rules.

## Security boundary

`Technical_Questions` and `Work_Scenarios` remain outside `public` and are not imported by the Vite entry graph. `npm run verify:client-boundary` scans source imports and the emitted `dist` files for protected directories and content markers. The production build passes this check.

## Automated verification

`npm run build` now runs:

1. Content and copied-asset validation.
2. Five Vitest tests covering notification state, deduplication, acceptance, local persistence, coordinator input locking, workstation gating, assignment reload, and state restoration.
3. Strict TypeScript checking.
4. Vite production compilation.
5. Client-boundary verification.

## Browser acceptance results

- Office canvas, furniture, characters, HUD, and initial toast rendered without console errors.
- Unread count changed from 3 to 2 when the assignment was read and accepted.
- Escape closed Inbox and TechOS.
- Workstation `it_ws_3` completed the existing sit/typing sequence and enabled TechOS.
- My Tasks displayed `Login API Issue`, ASP.NET Core, beginner, accepted.
- Start/Resume opened only the safe placeholder; no scenario graph was loaded.
- TechOS minimize/restore worked.
- Closing TechOS retained `Typing · it_ws_3` and the Open TechOS action.
- A subsequent office click restored movement, left the workstation, and cleared TechOS availability.
- Three additional Inbox open/close cycles left zero duplicate overlays and produced no browser warnings or errors.
- Reload restored the accepted assignment and two remaining unread notifications without duplicating or replaying the arrival toast.

Captured screenshots:

- `docs/screenshots/phase2-office-hud.png`
- `docs/screenshots/phase2-inbox.png`
- `docs/screenshots/phase2-techos-tasks.png`

