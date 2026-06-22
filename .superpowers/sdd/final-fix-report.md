# HomeVerse final fix report

## Outcome

All eight final-review findings are addressed without modifying `products.js`. The browser coordinator now consumes pure transform, clearance, and furniture-domain modules; restored state is schema/semantic checked before use.

## Finding-to-fix map

1. **Source/analysis/SVG/mm transform** — added `plan-transform.js`. It models source-to-analysis resize, SVG `preserveAspectRatio` meet/slice scaling, and x/y letterbox offsets. `planner.js` uses the same transform for calibration clicks, architectural rendering, furniture rendering, and drag coordinates. Covered by non-900x680, 2x source/analysis ratio, and centred letterbox assertions.
2. **Real clearance** — added `plan-clearance.js`. Minimum clearance is computed in millimetres from rotated furniture polygons to room edges, walls, fixture polygons, and other furniture. Removed the percentage-coverage-derived `mm` estimate from `computeAnalysis`.
3. **Furniture domain gate** — added `plan-operations.js`. Add, move, rotate, and remove all call `validatePlanModel` before mutation. The photo board, furniture library, ±90° buttons, and angle control are inert/disabled until the gate is valid.
4. **Stable manual room relation** — manual wall closure keeps stable `room-manual-1`; detected rooms retain their stable key; furniture stores the V2 room id. A calibrated V2 room never falls back to `roomData.focus`. Added a concave-polygon interior-point search and retained polygon containment/collision checks.
5. **Restored V2 semantic validation** — `plan-model.js` validates finite numeric wall/room/opening/fixture/furniture geometry, finite positive transforms, calibration references, recomputed discrepancy, warning confirmation, and transform/scale consistency. Invalid persisted state is removed and reset with an accurate recovery notice.
6. **Candidate restoration** — `restoreEditorState(model)` reconstructs confirmed editor candidates from saved walls/openings/fixtures and restores explicit review completion. `syncReviewedCandidates` refuses to replace existing saved architecture with accidental transient emptiness.
7. **SVG safety** — persisted furniture/candidate ids and furniture labels are XML-escaped before SVG `innerHTML`; restored geometry must be numeric before rendering.
8. **Calibration warning confirmation** — added `resolveCalibration` and an explicit “Confirm scale warning and continue” button. An 8–20% warning stays non-pass until confirmation; >20% stays blocked.

## TDD evidence

| Group | RED | GREEN |
|---|---|---|
| Coordinate transform | `ERR_MODULE_NOT_FOUND: plan-transform.js`; later the corrected 2x expectation failed `4500 !== 2250` | source/analysis resize, 1200×680 letterbox and mm mapping pass |
| Real clearance | initial suite could not import missing `plan-clearance.js` | rotated 45° clearance resolves to 1293mm and passes |
| Domain gate | initial suite could not import missing `plan-operations.js` | invalid add/move/rotate all reject; valid add succeeds with stable room id |
| Manual room association | missing `polygonInteriorPoint` export caused focused test failure | concave L-room produces a contained centre |
| V2 semantic validation | focused assertion failed because conflicting references still validated (`true !== false`) | conflict is blocked; malformed wall numeric geometry throws |
| Candidate recovery | initial suite could not import the new restore API | saved walls reconstruct a completed non-empty editor state |
| SVG safety | grouped RED was blocked by missing final-fix modules | malicious id/label assertion passes with escaped markup |
| Warning confirmation | grouped RED was blocked by missing final-fix modules | warning stays warning without confirmation, becomes pass with confirmation, >20 remains blocked |

Focused final result: `node --test tests/final-fixes.test.js` — 8/8 pass.

## Verification

- Full suite: `npm test` — 79/79 pass.
- Syntax: `node --check` for every changed JavaScript file — pass.
- Whitespace/errors: `git diff --check` — pass.
- Protected file: `git diff -- products.js` — empty.

## Files

- New: `plan-transform.js`, `plan-clearance.js`, `plan-operations.js`, `tests/final-fixes.test.js`
- Updated: `plan-calibration.js`, `plan-editor-state.js`, `plan-geometry.js`, `plan-model.js`, `plan-persistence.js`, `planner.js`, `planner.html`
- Updated contracts: `tests/planner-markup.test.js`, `tests/planner-persistence.test.js`

## Self-review and attention points

- Clearance is the minimum obstacle separation around placed polygons, not a path-finding claim; the UI now reports only geometry-derived millimetres.
- Recovery deliberately resets invalid spatial state. Known furniture products are retained only when the surrounding V2 document passes parsing; corrupt geometry is not partially trusted.
- The transform assumes SVG `preserveAspectRatio` meet/slice alignment keywords. The current UI uses `xMidYMid meet`, which is fully covered.
- No changes were made to `products.js`.
