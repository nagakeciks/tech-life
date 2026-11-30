# Tech Life gameplay architecture

## Boundary

Phaser owns the office world: movement, collisions, characters, furniture, workstation interactions, and the camera. HTML/CSS owns TechOS and text-heavy workflows. Entering a workstation should pause or disable office input, open a DOM overlay above the canvas, and restore office focus when TechOS closes.

Do not couple Phaser scenes directly to question or scenario JSON. Scenes publish gameplay intents such as `open-workstation`, and an application coordinator opens a TechOS route. This keeps the copied office implementation stable while UI and gameplay evolve independently.

## Suggested layers

```text
Phaser office scenes
  -> OfficeComputerGateway / gameplay intents
    -> application coordinator + player state
      -> Inbox and notifications
      -> TechOS window/router shell (HTML/CSS)
      -> Interview session service
      -> Work-scenario session service (trusted boundary)
        -> validated content repositories
```

The initial contracts and pure engines live under `src/gameplay`:

- `content`: exact TypeScript models for the observed JSON.
- `interview`: bank filtering, injected randomization, composite IDs, answer locking, and explanation release after selection.
- `scenarios`: explicit choice effects, no-repeat node rewards, graph movement, first-matching outcome resolution, tier evaluation, and a redacted client view.
- `inbox`: messages, assignments, notifications, status transitions, and typed TechOS routes.
- `techos`: window and office-computer gateway contracts.
- `state`: versioned player career, skills, active tasks, histories, and inbox status.

## Inbox and notifications

Use one repository-backed inbox model rather than scene-local flags. Work assignments and interview invitations reference content by stable ID; inbox actions route into TechOS. Status changes (`unread`, `read`, `accepted`, `completed`, `archived`) should be idempotent and saved with the player career state. Notifications are transient summaries with an optional deep link; they do not own task truth.

Create inbox items from domain events such as `interview-offered`, `scenario-assigned`, and `task-completed`. Phaser can show a small unread badge, but all reading and action controls belong to the HTML overlay.

## TechOS shell

Build a single accessible overlay root attached beside the Phaser canvas. Use an app registry and typed routes for Inbox, Interview, Work, and Career. Keep window state (open, active, minimized, z-order) separate from domain state. The shell should trap focus while open, support Escape/Close, and scale independently from the pixel-art canvas.

The shell must never receive the raw work-scenario file. It receives only the assignment context, current node prompt/evidence, choice IDs/text, a decision count, and selected feedback after a decision. Final outcome, aggregate metrics, and explanation can be released when complete.

## Technical Interview Engine and UI

Load validated banks through a content repository and assign each a stable bank ID such as `dotnet` or `it-support`. Session creation filters by bank, category, and difficulty, then shuffles with an injected random source for testability. The UI receives one question at a time. Only after an answer is locked does it receive correctness, the correct choice ID, and explanation.

Because source JSON has no score or timer fields, interview scoring, pass thresholds, question count, and timing are session configuration. Persist session summaries, not mutated question content.

## Daily Work Scenario Engine and UI

Run scenario sessions behind a trusted service or local trusted host if hidden solutions matter. The engine starts from `startNodeId`, applies only the selected option's explicit `stateChanges`, accumulates score/time/stress/reputation, and moves to `nextNodeId`. It rejects a second award for an already visited node.

At the outcome node, evaluate outcome IDs in declared priority and choose the first whose required state matches. Apply base rewards once. Only for the configured success outcome, evaluate completion tiers in declared order. Persist the current node, state, visited nodes, accumulated consequences, and content schema/version so sessions can resume safely.

The work UI should present evidence as an investigation trail, not as quiz decoration. Preserve branches and show selected feedback and visible consequences. Do not reveal future nodes, state predicates, numeric scoring thresholds, rewards, root cause, or technical explanation before completion.

## Player state

Keep a versioned aggregate with career level, reputation, satisfaction, trust, stress, skill XP, active task references, histories, and inbox statuses. Scenario session state should be a separate resumable record because it contains server-only graph progress. Update career rewards and task completion atomically to prevent duplicate payouts.

## Recommended implementation order

1. Add runtime content repositories and schema-validation tests using the existing validator rules. Decide the trusted-host approach for scenarios before exposing any content to Vite.
2. Add a Phaser-to-DOM application coordinator and a minimal TechOS shell with focus/input handoff; preserve the existing office scene unchanged.
3. Implement persisted player/career state and event-driven Inbox/notifications.
4. Build the Interview UI against `TechnicalInterviewEngine`, beginning with one bank and adding filters once the session loop is stable.
5. Put `DailyWorkScenarioEngine` behind the trusted boundary, add save/resume and deterministic graph tests, then build the evidence/decision UI.
6. Integrate task completion/rewards with career progression and inbox status.
7. Add route-level code splitting, accessibility checks, end-to-end tests, and then broader scenario/question content.

