# Tech Life

Tech Life is a Phaser 3 and TypeScript office game with HTML/CSS gameplay interfaces. Its job applications, company interviews, hiring decisions, employment state, and ten daily-work scenarios run through trusted Cloudflare Worker engines backed by local D1-compatible storage.

## Run locally

```powershell
npm install
npm run backend:db:migrate
npm run dev:all
```

Open `http://localhost:5173/`.

See [Phase 6.1 career progression](docs/PHASE6_1_CAREER_PROGRESS.md) for trusted career XP, technical skills, employee performance, reward-ledger guarantees, dashboard behavior, tests, and browser QA. [Phase 5 job applications and hiring](docs/PHASE5_JOB_APPLICATIONS_HIRING.md) covers the Job Board, application lifecycle, interview linkage, deterministic hiring, offers, employment, and work gating. The [Phase 4 external interview engine](docs/PHASE4_INTERVIEW_ENGINE.md) documents trusted interview behavior. Daily-work scenario coverage is in [Phase 3.1 scenario expansion](docs/PHASE3_1_SCENARIO_EXPANSION.md); earlier audits are in `docs/FOUNDATION_AUDIT.md`, `docs/GAMEPLAY_ARCHITECTURE.md`, and `docs/PHASE2_IMPLEMENTATION.md`.
