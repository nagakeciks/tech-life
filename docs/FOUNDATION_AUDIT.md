# Tech Life foundation audit

Audit date: 2026-11-18

## Project and copied office runtime

The copied source is a Phaser 3 office-world prototype. Tech Life now has its own `index.html`, strict TypeScript configuration, dependency lockfile, content validator, and production build. The project no longer advertises Sprite asset-generation scripts because their `tools` directory was not copied and those responsibilities remain in the independent Sprite workspace.

The default scene is `OfficeDemoScene`; query-string QA scenes remain available for characters, seating, and workstation perspectives. Runtime verification found one Phaser canvas, status `Ready`, no browser warnings or errors, and a complete office render. Selecting workstation `obj_015` exercised object selection, pathfinding, seating, and typing (`Typing · it_ws_3`).

Copied asset inventory validated by `npm run validate:content`:

- 10 character sets (`female_01`–`female_05`, `male_01`–`male_05`) with JSON manifests and sprite sheets.
- 89 office asset definitions, 10 floor tiles, and 4 directional workstation layouts.
- One 40 × 30 map, 8 rooms, and 92 placed office objects. Every placed object references a known asset.
- The floor layer contains exactly 1,200 entries and every manifest texture URL resolves to a file under `public`.

No artwork was changed or regenerated. Nothing under `D:\Kerja\Games\Sprite` was modified.

## Technical-question audit

Both files use the same question shape:

```text
bank: title, language, version, totalQuestions, difficultyCounts, questions[]
question: id, category, difficulty, question, choices[], correctAnswer, explanation
choice: id, text
```

`id` is an integer, `difficulty` is `beginner | intermediate | advanced`, every question has exactly four choices (`A`–`D`), and `correctAnswer` stores the matching choice ID as a string. `explanation` is always present. There is no question-level score, time limit, topic/tag array, or other metadata; scoring must be interview-session policy. The files have a `category` field but no separate `topic` field.

All 1,200 questions parse as JSON. IDs are unique and contiguous from 1 to 600 within each bank, all correct answers reference an existing choice, and no required strings are empty. Because both banks reuse IDs 1–600, runtime identity must be composite (`bankId:id`).

### .NET bank

File: `Technical_Questions/dotnet_600_technical_questions.json`

- Title: `.NET Technical Assessment - 600 MCQs`
- Language: `en`
- Content version: `2.0`
- Total: 600; 200 beginner, 200 intermediate, 200 advanced

| Category/topic grouping | Beginner | Intermediate | Advanced | Total |
|---|---:|---:|---:|---:|
| C# Fundamentals | 20 | 20 | 20 | 60 |
| C# OOP and Type System | 20 | 20 | 20 | 60 |
| Async and Concurrency | 20 | 20 | 20 | 60 |
| .NET Runtime and Memory | 20 | 20 | 20 | 60 |
| ASP.NET Core and Web APIs | 20 | 20 | 20 | 60 |
| Dependency Injection and Configuration | 20 | 20 | 20 | 60 |
| Entity Framework Core | 20 | 20 | 20 | 60 |
| Security and Authentication | 20 | 20 | 20 | 60 |
| API Design and Testing | 20 | 20 | 20 | 60 |
| Architecture, Performance and Deployment | 20 | 20 | 20 | 60 |

### IT Support bank

File: `Technical_Questions/it_support_600_technical_questions.json`

- Title: `IT Support Technical Assessment - 600 MCQs`
- Language: `en`
- Content version: `1.0`
- Total: 600; 200 beginner, 200 intermediate, 200 advanced

| Category/topic grouping | Beginner | Intermediate | Advanced | Total |
|---|---:|---:|---:|---:|
| Hardware & Peripherals | 20 | 20 | 20 | 60 |
| Operating Systems & Troubleshooting | 20 | 20 | 20 | 60 |
| Networking & Connectivity | 20 | 20 | 20 | 60 |
| Identity & Access Management | 20 | 20 | 20 | 60 |
| Microsoft 365 & Collaboration | 20 | 20 | 20 | 60 |
| Security & Incident Response | 20 | 20 | 20 | 60 |
| IT Service Management & Troubleshooting | 20 | 20 | 20 | 60 |
| Servers, Virtualization & Storage | 20 | 20 | 20 | 60 |
| Cloud & Endpoint Management | 20 | 20 | 20 | 60 |
| Scripting, Monitoring & Automation | 20 | 20 | 20 | 60 |

## Daily-work scenario audit

File: `Work_Scenarios/tech_life_dotnet_work_scenarios_beginner_001_010.json`

- Schema version `1.0`, content type `work_scenarios`, career `dotnet-developer`.
- Batch 001–010 contains exactly 10 beginner scenarios.
- 92 nodes: 21 investigation, 29 diagnosis, 19 implementation, 10 verification, 3 communication, and 10 outcome nodes.
- 82 decision nodes, each with three choices, for 246 choices total.
- All 10 graphs are directed and acyclic; all nodes are reachable, all `startNodeId` and `nextNodeId` references resolve, and no choice can loop for repeat rewards.

| ID | Category | Scenario type | Nodes | Choices | Distinct decision sequences | Est. minutes |
|---|---|---|---:|---:|---:|---:|
| NET-WORK-B-001 | C# and .NET | bug_fix | 10 | 27 | 183 | 18 |
| NET-WORK-B-002 | C# and .NET | build_failure | 9 | 24 | 83 | 15 |
| NET-WORK-B-003 | ASP.NET Core | api_contract_bug | 9 | 24 | 97 | 20 |
| NET-WORK-B-004 | ASP.NET Core | frontend_api_integration | 8 | 21 | 69 | 16 |
| NET-WORK-B-005 | Software Development Operations | deployment_configuration | 11 | 30 | 181 | 20 |
| NET-WORK-B-006 | C# and .NET | query_logic_bug | 9 | 24 | 129 | 16 |
| NET-WORK-B-007 | ASP.NET Core | dependency_injection_failure | 8 | 21 | 69 | 18 |
| NET-WORK-B-008 | Database and EF Core | input_validation_bug | 9 | 24 | 97 | 20 |
| NET-WORK-B-009 | Database and EF Core | missing_resource_handling | 9 | 24 | 97 | 18 |
| NET-WORK-B-010 | Software Development Operations | ci_dependency_restore | 10 | 27 | 139 | 22 |

Each scenario contains assignment context (`description`, `assignedBy`), environment, skills, estimated duration, starting state, graph, outcomes, root-cause explanation, scenario type, and completion assessment. Frameworks are evenly split between .NET 8 and .NET 10; all use SQL Server. Assigners are QA tester (4), team lead (3), customer support (2), and senior developer (1).

### State, evidence, consequences, and completion

Every scenario starts with these seven boolean flags set to false: `investigated`, `rootCauseIdentified`, `fixApplied`, `testsPassed`, `escalated`, `qualityChecksPassed`, and `handoffComplete`.

Decision nodes reveal 0–3 evidence strings (120 total) and exactly three choices. A choice contains `id`, `text`, delayed `feedback`, score, time cost, stress change, reputation change, explicit state changes, and `nextNodeId`. Only the explicitly listed state keys change. Choice ranges are score −10 to 12, time 1–12 minutes, stress 0–3, and reputation −3 to 2.

The outcome node uses `firstMatchingRequiredState` in this priority order: `escalated`, `success`, `partial_success`, `failure`. Each outcome contains a state predicate and rewards for programming XP, debugging XP, database XP, reputation, customer satisfaction, team trust, and stress. The failure outcome is the sole empty-state fallback and is last in priority.

After a success, completion quality is evaluated in order: `excellent`, `efficient`, `completed`. Tiers can require state, a minimum accumulated score, and/or a maximum accumulated time. Non-success outcomes receive `not_completed`. Outcome rewards and completion tier evaluation are distinct and must not be conflated.

## Schema incompatibilities and integration constraints

1. The two question banks share numeric question IDs. Use a bank ID plus question ID; never store a bare number as global identity.
2. Question bank versions differ (`2.0` and `1.0`) despite a compatible observed shape. Content adapters should validate shape instead of branching only on the version string.
3. Questions have categories but no separate topics/tags and no scoring metadata. Filtering can use category and difficulty; scoring belongs in interview configuration.
4. Work scenarios are not multiple-choice quizzes. Choices mutate state and graph position, accumulate four consequence metrics, and eventually select outcomes and completion tiers.
5. The scenario file explicitly marks graph, answers, scores, thresholds, rewards, root cause, and technical explanation as server-only. Serving this JSON from `public` or importing it into the Vite client would expose the entire solution graph. It remains outside `public`; a trusted service boundary is required if answer secrecy matters.
6. Current scenario coverage is only .NET beginner batch 001–010. Engine types allow later difficulty values, but content selection must not assume intermediate or advanced scenarios exist.
7. The Phaser bundle remains large (about 1.26 MB minified, 338 kB gzip). This is a performance warning, not a correctness failure; defer scene/UI code splitting until gameplay routes are added.
8. The latest installed Vite toolchain has no production dependency findings (`npm audit --omit=dev` is clean), but npm currently reports a high-severity ReDoS advisory in the dev-only `picomatch` chain and no newer patched `picomatch` release is available from the registry. Do not run `npm audit fix --force`; it proposes downgrading Vite to an older vulnerable line.

## Verification commands

```text
npm run validate:content
npm run typecheck
npm run build
```

All three pass. The production build uses Vite 8.3.8 and TypeScript 5.9.3.

