# Phase 8.2 — 3D Character Customization

Date: 2026-12-02

## Status

PASS. The Babylon.js WFH character now supports a validated local appearance profile, live preview, Apply/Cancel/Reset, responsive controls, and reload persistence. Customization is visual-only and does not change trusted gameplay state.

## Appearance schema

`CharacterAppearance3D` is an explicit version-1 schema:

```text
version: 1
skinTone: warm-light | golden | deep | rose
hairColor: espresso | black | chestnut | auburn
hairStyle: short | bob
topColor: sky | teal | plum | coral | mustard | slate
bottomColor: navy | charcoal | olive | denim
```

Only catalog IDs are persisted. Arbitrary colors, URLs, model paths, scripts, and unknown schema versions are rejected. Invalid or unreadable local data falls back to the default appearance without stopping the 3D route.

The profile is stored under `techlife:wfh3d-character-appearance:v1` in browser local storage. It is intentionally not written to the Worker or D1 because this phase defines device-local visual customization, not account sync.

## Runtime integration

- Character skin, hair, top, and bottom use materials created exclusively for the character rig. Room, furniture, and laptop materials are not mutated.
- Skin changes update the head and both arms through the shared character skin material.
- Top and bottom changes update the seated torso, hips, thighs, and shins without changing their transforms.
- Short Crop uses a compact flattened hair cap.
- Layered Bob uses a separate rounded cap with two side sections. Only the selected style root is enabled.
- The existing seated rig, chair position, desk position, idle motion, typing motion, and laptop pick target remain unchanged.
- Customization is disabled while TechOS owns input, then becomes available again after TechOS closes.
- The HUD offset follows the now-wrapping 3D control bar, preventing narrow-screen controls from being covered by the established HUD.

## UI behavior

- `Customize Character` opens an accessible HTML/CSS dialog over the Babylon scene.
- Select changes preview immediately on the live 3D rig.
- `Apply` validates and persists the draft, then closes the dialog.
- `Cancel` restores the last applied appearance and closes the dialog.
- `Reset` previews the approved default. The reset is persisted only when the player chooses Apply, so Cancel remains reversible.
- Reloading the 3D route restores the applied appearance before the first rendered frame of normal interaction.

## Gameplay boundary

Customization contains no Worker endpoint, gameplay command, reward calculation, career XP, skill XP, performance, finance, calendar, promotion, interview, or scenario mutation. Browser QA observed zero mutating `/api` requests during preview, cancel, reset, apply, reload, and responsive checks.

TechOS continues to open through the Phase 8.1 workstation controller. The character keeps the chosen appearance while changing from seated-idle to typing and back to seated-idle.

## Browser QA

| Check | Result |
| --- | --- |
| Live preview of all five fields | PASS |
| Cancel restores last applied appearance | PASS |
| Apply writes validated version-1 data | PASS |
| Reload restores applied appearance | PASS |
| Reset previews defaults without implicit persistence | PASS |
| Invalid local data falls back to defaults | PASS |
| TechOS idle/typing lifecycle retains appearance | PASS |
| No mutating gameplay API request | PASS |

The complete Phase 8.1 journey was then repeated with customization present. The final run's randomized assignment `IT-WORK-B-038` completed its five-decision trusted success path for 100 career XP, one completed assignment, and exactly one reward after reload. The standard Phaser office continued to load on `/`.

Responsive dialog measurements:

| Viewport | Dialog bounds | Status |
| --- | --- | --- |
| 1280×720 | Right-side desktop panel, inspected | PASS |
| 640×800 | x=7, y=412.5, 626×380.5 | PASS |
| 500×800 | x=7, y=286.5, 486×506.5 | PASS |

At all required sizes the dialog, actions, control bar, and TechOS entry remain inside the viewport. Screenshots exist only in a disposable operating-system temporary directory and are not tracked.

## Automated coverage

The Phase 8.2 suite verifies:

- approved schema acceptance and rejection;
- save/reload persistence;
- malformed and unsupported storage fallback;
- preview/cancel/reset/apply session semantics;
- fixed color-to-material mappings;
- customization isolation from gameplay commands and APIs.

Final full-project results:

- Content validation: PASS with only the documented pre-existing .NET compatibility warnings.
- Frontend TypeScript: PASS.
- Worker TypeScript: PASS.
- Vitest: 17 files, 328 tests passed.
- Production Vite build: PASS.
- Client-boundary verification: PASS.

The Babylon route uses direct tree-shakeable module imports. Its minified route chunk is approximately 900 KB instead of the approximately 5.3 MB barrel-import prototype, while remaining dynamically isolated from the default 2D entry.

## Files added or changed

- `src/wfh3d/CharacterAppearance3D.ts`
- `src/wfh3d/CharacterCustomizer3D.ts`
- `src/wfh3d/WorkFromHome3DRuntime.ts`
- `src/ui/techlife-ui.css`
- `tests/wfh3d-character-customization.test.ts`
- `docs/PHASE8_2_3D_CHARACTER_CUSTOMIZATION.md`

## Future-compatible boundary

Account synchronization, model imports, user-uploaded textures, unrestricted color input, face/body morphology, standing/walking 3D rigs, and 3D office scenes are outside this phase. A later version can add a new schema and migration without weakening the version-1 allow list.
