# Phase 6.1 — Career Progression

Phase 6.1 adds server-authoritative career XP, category-specific technical skills, employee performance, an auditable reward ledger, and a Career Progress Dashboard. It extends the existing Phase 3 scenario engine and Phase 5 employment model; it does not create a parallel task, identity, or career system.

## Existing systems reused

- The trusted Worker scenario engine remains responsible for decisions, state changes, score, time, outcomes, and completion tiers.
- Existing Phase 5 employment records establish the player, career track, company, and employment context.
- Inbox assignment acceptance, office workstation movement, TechOS, My Tasks, and completed scenario results retain their existing flow.
- Existing scenario outcome rewards such as programming XP, debugging XP, reputation, trust, and stress are preserved as scenario content. They are displayed separately from career progression.
- The local session cookie remains the trusted development identity. No client-supplied player or owner ID is accepted.

## Three separate progression concepts

1. **Career XP** measures cumulative professional learning. Career level is `floor(total XP / 250) + 1`, capped at 50.
2. **Technical skill XP** measures specialization in one scenario category. It never increments unrelated skills.
3. **Employee performance** measures work quality. It is normalized from the trusted completion tier and is never calculated from XP.

Raw scenario score is not career XP. Score, time, risk, state, and outcome have already contributed to the scenario engine's completion tier, so the reward policy consumes that tier and avoids applying the same penalties twice.

## Reward policy

The centralized policy is `career-rewards-v1` in `worker/src/progression/policy.ts`.

| Trusted completion tier | Career XP | Skill XP | Performance |
| --- | ---: | ---: | ---: |
| `excellent` | 100 | 60 | 100 |
| `efficient` | 75 | 45 | 85 |
| `completed` | 50 | 30 | 70 |
| `not_completed` | 15 | 8 | 25 |

Difficulty multipliers are Beginner 1.0, Intermediate 1.5, and Advanced 2.0. Current work content is Beginner. XP values are multiplied and rounded by the Worker. Missing future tier names use the conservative `not_completed` policy until explicitly configured.

Scenario categories map to skills by metadata, not scenario ID:

| Scenario category | Technical skill |
| --- | --- |
| `C# and .NET` | C# / .NET |
| `ASP.NET Core` | ASP.NET Core |
| `Database and EF Core` | Database / EF Core |
| `Software Development Operations` | DevOps |

Each skill uses 100 XP per level, begins at Level 1, and is capped at Level 20. Designations are Beginner (1–4), Developing (5–9), Proficient (10–14), Advanced (15–19), and Expert (20). XP is retained when employment changes.

## Eligibility and replay policy

The Worker awards a reward only when all of the following are true:

- the scenario session is completed with a terminal outcome;
- its trusted source is `career`;
- it has a server-recorded employment ID owned by the same session identity;
- that employment is on the `.NET Developer` track;
- the scenario category has an explicit skill mapping; and
- the same scenario has not already been rewarded in that employment context.

Full rewards are granted once per scenario per employment. Reopening a result, repeating a completion call, refreshing, network retries, concurrent requests, or multiple tabs return or derive the existing result and cannot add another ledger row. Practice and Scenario Lab attempts remain playable but have source `development` and do not award career XP, skill XP, or employee performance.

IT Support employment intentionally shows an unavailable message until qualifying IT Support work scenarios exist. Unemployed players retain lifetime XP and skills without fabricated current-employee performance.

## Reward processing and consistency

On scenario completion, the Worker persists the scenario result first, validates eligibility, calculates the policy result, and attempts an immutable ledger insert. Database uniqueness is the concurrency boundary. If a request stops after scenario completion but before the reward insert is returned, reopening the completed result safely retries processing. Dashboard totals are derived from ledger rows rather than mutable aggregate counters, eliminating aggregate drift.

The safe scenario response may include `completion.careerReward`; the client only renders these Worker-calculated values. The frontend has no API for setting XP, skill XP, performance, source, employment ownership, or reward records.

## D1 migration and ledger

Migration `worker/migrations/0007_career_progression.sql` is non-destructive:

- adds `source` and `employment_id` to `scenario_sessions`;
- defaults all pre-migration sessions to `legacy`;
- creates `career_reward_ledger`; and
- adds owner, employment, and skill indexes.

Ledger records include player/session owner, employment, scenario session, scenario, skill, career XP, skill XP, performance, policy version, immutable payload, and creation time. `scenario_session_id` is unique. `(owner_session_id, employment_id, scenario_id)` is also unique, enforcing once-per-scenario-per-employment rewards under concurrent requests.

Existing scenario, interview, application, offer, and employment history is preserved. Historical scenario attempts are not backfilled because they do not contain a provable employment association. They remain source `legacy` and receive no rewards. No D1 reset is required or permitted.

## APIs

- `GET /api/career-progress` returns career XP, overall level, all four skills, lifetime performance, current-employment performance, performance by employment, recent rewards, availability, and policy version.
- `GET /api/career-rewards` returns the current identity's safe ledger history.
- Existing scenario start, current, decision, and result responses can include a trusted reward summary after eligible completion.

Both read endpoints resolve identity from the local session cookie. Owner IDs are never exposed in safe responses. Cross-player employment/session access and arbitrary reward mutation are rejected by construction.

## Employee performance

Each eligible ledger row records the tier-normalized rating (100, 85, 70, or 25), outcome type, scenario score, and time. Dashboard performance is reliably derived from those immutable records:

- overall average;
- recent-five average;
- best rating;
- completed, successful, and failed counts;
- average trusted scenario score and time;
- completion-tier counts; and
- a separate view for every employment record.

The current-employer panel uses only rows for the current employment. Lifetime XP and skills aggregate eligible rows across employments.

## UI integration

Career Profile and the TechOS Career application share the same dashboard renderer. It shows total XP, career level, rewarded assignment count, current performance, four skill progress bars, performance summaries, recent rewards, employment availability, and employment history.

Eligible completed assignments add a `CAREER PROGRESSION APPLIED` block alongside the existing technical evaluation and scenario outcome rewards. Non-rewardable results omit that block instead of displaying zero or fabricated rewards.

## Local development

```powershell
cd D:\Kerja\Games\TechLife
npm install
npm run backend:db:migrate
npm run dev:all
```

The existing Worker runs on port 8787 and Vite proxies `/api`. Migration 0007 can be applied repeatedly through Wrangler's migration tracking without deleting `.wrangler/state`.

## Testing

Focused progression coverage is in `worker/tests/career-progression.test.ts`. It covers tier/difficulty policy, score/XP separation, every category mapping, skill thresholds and cap, eligible completion, failed and lower-quality outcomes, duplicate and concurrent processing, replay/reopen, lab/legacy/unemployed/wrong-track/cross-owner exclusion, employment-specific and lifetime performance, recent-five calculation, and the real HTTP completion-to-dashboard flow.

Run:

```powershell
npm run test:progression
npm run test
npm run backend:typecheck
npm run typecheck
npm run build
```

Browser QA exercises the real job application, ten-question company interview, offer acceptance, employment, Inbox assignment, Phaser workstation, TechOS scenario, reward result, dashboard, reload persistence, completed-result reopen, Scenario Lab exclusion, and responsive dashboard layouts.

## Balance and limitations

- Values are intentionally simple and centralized for future rebalancing.
- Only the four .NET-related skills backed by current scenarios are active.
- Current content is Beginner; Intermediate and Advanced multipliers are tested and ready for later content.
- IT Support skill definitions and work scenarios are intentionally not invented.
- There is no salary, promotion, resignation, skill decay, leaderboard, or historical auto-backfill in Phase 6.1.
- Reward insertion is safely retryable rather than distributed-transactional with scenario completion; the immutable unique ledger and result-reopen path provide eventual exactly-once application.

