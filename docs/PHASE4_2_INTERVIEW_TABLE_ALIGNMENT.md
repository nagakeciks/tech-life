# Phase 4.2 — Interview Table Alignment

## Status

The interview table composition is visually corrected and verified in the running Phaser scene. The calibrated player and interviewer chairs, seated-body anchors, character scale, animation, facing, and depth relationships from Phase 4.1 were not changed.

No files in `D:\kerja\Games\Sprite` were changed. No artwork was modified or generated, and the local D1 database was not reset.

## Root cause

The previous `desk_large` sprite used atlas frame 13 at `(380,392)`. Its visible tabletop sits high within the transparent 128×128 atlas frame. With the manifest-normalized render scale, the visible tabletop center therefore landed near `(380,325)`, even though the midpoint of the fixed seated-body anchors is `(380,359)`. The desk was visibly biased toward the interviewer, leaving the player at its lower-left corner.

The old frame also reads as an executive desk: a full front panel and drawers make it less convincing as a shared face-to-face surface. Positioning only the sprite origin could not correct either the transparent padding or the visible tabletop geometry.

## Asset selection

The corrected composition uses `desk_large_se`:

- texture: `office_workstations_directional.png` / manifest key `office_workstations_directional`;
- atlas frame: `4` in a 128×128 frame grid;
- manifest logical dimensions: `96×64`;
- manifest origin: `(0.5,1)`;
- orientation: southeast;
- scene multiplier: `1.9`;
- applied Phaser scale: `scaleX = (96/108)×1.9 = 1.688889`, `scaleY = (64/108)×1.9 = 1.125926`;
- corrected sprite origin: `(380,432)`;
- depth: `310`.

This is the most suitable existing standalone surface. It has the required three-quarter perspective and no baked-in chairs. `meeting_table_4` (frame 49), `meeting_table_6` (frame 48), `collaboration_table` (frame 59), and `pantry_table` (frame 60) were rejected because their artwork already contains chairs/seats and would duplicate the separately calibrated layered chairs. The small coffee table is not proportioned as an interview work surface.

The selected artwork remains a directional office desk rather than a purpose-built chairless meeting table, but it creates a coherent shared surface with the existing asset library and does not require artwork changes.

## Corrected geometry

The fixed seated-body anchors remain:

- player: `(282,412)`;
- interviewer: `(478,306)`;
- body midpoint: `(380,359)`.

The table uses a source-frame tabletop polygon rather than the sprite's rectangular bounds:

```text
[(13,67), (82,39), (116,55), (45,84)]
```

After applying the manifest origin and non-uniform logical-dimension scale, the calibrated scene anchors are:

- visible tabletop center: `(380,357)`;
- player-facing edge center: `(321,373)`;
- interviewer-facing edge center: `(439,341)`.

The tabletop center is two pixels above the seated-body midpoint. The opposing usable edge centers fall between their corresponding body anchor and the table center, with approximately symmetrical horizontal separation from the two participants. The sprite origin is intentionally lower at `(380,432)` because it represents the furniture baseline, not the visible tabletop center.

| Geometry | Previous | Corrected |
| --- | --- | --- |
| Asset | `desk_large`, frame 13 | `desk_large_se`, frame 4 |
| Sprite origin | `(380,392)` | `(380,432)` |
| Visible tabletop center | approximately `(380,325)` | `(380,357)` |
| Logical dimensions | `96×64` | `96×64` |
| Scene multiplier | `1.9` | `1.9` |
| Table depth | `310` | `310` |

Chair and character anchors and depths remain exactly as previously calibrated:

- interviewer chair `(478,324)`, seat/body `(478,306)`, sprite `(477,328)`, chair depths `267/268/268`, character depth `270`;
- player chair `(282,430)`, seat/body `(282,412)`, sprite `(283,434)`, chair depths `357/358/358`, character depth `360`.

## Reusable composition and calibration mode

All company themes continue to use the single `INTERVIEW_SCENE_LAYOUT` contract. The table asset, geometry, scale, anchors, and depth are not duplicated per company.

On localhost, this route renders the Phaser interview composition without the normal question/result HTML panel:

```text
/?interviewComposition=1&interviewDebug=1
```

The development overlay plots the actual sprite bounds, source-frame tabletop polygon, visible tabletop center, participant-facing edge centers, chair anchors, seated-body anchors, sprite origins, facing directions, and depths. The preview is restricted to development hosts and does not alter production gameplay.

## Actual visual QA

The required screenshots were captured from the running Vite client backed by the local Worker during this correction. Each was inspected against the rendered Phaser composition, not inferred from coordinates:

| Screenshot/state | Status | Finding |
| --- | --- | --- |
| Isolated composition with debug overlay | PASS | Polygon follows the visible top; table center and usable edge markers lie between the fixed seated participants; no HTML question/result panel obscures calibration |
| Active Northstar question | PASS | Table remains centered under the live question UI; both participants remain seated at opposing usable sides |
| Completed Northstar result | PASS | Result transition preserves the corrected table, chairs, characters, and depth order |
| Nexa corporate introduction | PASS | Shared geometry remains correct with corporate palette/decor; no clipping or duplicate furniture |
| PixelForge startup introduction | PASS | Shared geometry remains correct with startup palette and tabletop laptop decoration |
| Northstar IT-services introduction | PASS | Shared geometry remains correct with IT-services palette/decor |
| Resume | PASS | Leaving on question 1 returned an office `Resume` action and restored the same active question/composition |
| Return to office | PASS | Completed and accepted interviews returned cleanly to the office scene |
| Browser console | PASS | No error-level messages after final verification |

The isolated, active-question, completed-result, corporate, and startup browser screenshots were displayed directly during the QA run. The browser run appended normal local interview attempts and invitations; it did not delete or reset existing D1 data.

## Files modified

- `src/gameplay/interview/InterviewRoomThemes.ts`
- `src/scenes/ExternalInterviewScene.ts`
- `src/ui/TechLifeUi.ts`
- `tests/interview-room-themes.test.ts`
- `docs/PHASE4_1_INTERVIEW_VISUAL_REDESIGN.md`
- `docs/PHASE4_2_INTERVIEW_TABLE_ALIGNMENT.md`

The interview engine, Worker routes, scoring, question selection, history, review data, TechOS, Inbox architecture, scenario engine, office layout, character sheets, and artwork were not changed.

## Automated verification

All checks ran on 2026-11-19:

| Check | Status | Result |
| --- | --- | --- |
| `npm run validate:content` | PASS | 1,200 questions; 10 scenarios, 92 nodes, 246 choices; 10 characters; 89 office assets |
| `npm run typecheck` | PASS | Frontend TypeScript clean |
| `npm run backend:typecheck` | PASS | Worker TypeScript clean |
| `npm test` | PASS | 8 files, 57 tests |
| `npm run backend:test` | PASS | 5 files, 46 tests |
| `npm run test:interviews` | PASS | 2 files, 17 tests |
| `npm run test:security` | PASS | 2 files, 21 tests |
| `npm run build` | PASS | Content validation, tests, Worker/frontend checks, Vite production build, and client-boundary verification |

The production build emitted the existing large Phaser bundle (`1,345.26 kB`, `357.59 kB` gzip) without a build failure.

## Remaining limitations

- The asset library has no dedicated chairless interview/meeting table. `desk_large_se` is the best compatible existing standalone surface; creating a purpose-built meeting-table asset remains optional future art work.
- The table uses the existing southeast perspective and deliberate non-uniform manifest normalization. Arbitrary rotation or mirroring is not supported because either would damage the pixel-art perspective.
- The previously documented seated-talking animation limitation remains unchanged; the interviewer uses the compatible seated typing/listening animation.

