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

---

## Second full-review correction wave

### Additional finding map

1. **Mid-review persistence** — V2 now stores `editorReview` with the complete candidate list (including unresolved items and each `confirmed` flag), `reviewComplete`, `view`, and `sourceOpacity`. `savePlan()` captures this state; view/opacity changes save immediately. Restore prefers this complete snapshot. Older V2 data without an explicit candidate snapshot conservatively requires review again instead of interpreting absence as completion.
2. **Raw calibration restoration** — restored pass calibration requires a complete `sourceTransform`. Both references must contain finite positive `pixelLength`, `millimetres`, `inputValue`, and an explicit supported `unit`; unit conversion must match the stored millimetres. Per-reference ppm, error percentage, final ppm, and transform ppm are recomputed from raw fields. Stored `status` and ppm are not trusted. Missing/forged data enters the existing safe-reset path with an accurate notice.
3. **Clearance language/scope** — the UI now says `NEAREST CLEARANCE` / `Nearest obstacle clearance`. All “main walkway”, “main circulation”, and “main route” claims were removed, including report export and score penalty. This wave explicitly does **not** claim entrance-to-exit circulation because no path-finding algorithm exists yet.
4. **Symmetric boundary distance** — wall and room-boundary clearance now uses complete segment-to-segment distance, including intersection=0 and endpoint-to-opposite-segment checks in both directions. This covers closest points inside a furniture edge and short-wall intersections.
5. **Whole-home room navigation** — `roomKeyForFurniture` resolves furniture `roomId` through the V2 room and returns its UI `room.key`; whole-home board selection uses that key for `activeRoom`.
6. **Legacy mutation bypass removed** — the former `ensureFurnitureModel` write path was replaced with a read-only V2-to-legacy display mirror. Demo/default placements were removed; reset now leaves placements empty. Furniture creation remains exclusively behind `mutateFurniture` and the V2 domain gate.

### Second-wave RED/GREEN evidence

- Initial focused run failed at module link because `roomKeyForFurniture` was absent.
- After exposing that API, four intended RED assertions remained:
  - mid-review refresh restored `[]` instead of the confirmed/unresolved pair;
  - forged stored ppm remained `999` instead of recomputed `0.1`;
  - closest point inside a furniture edge returned diagonal `565.685...` instead of `400`;
  - a short wall crossing the furniture edge returned `400` instead of `0`.
- GREEN: `node --test tests/second-review-fixes.test.js` passes all refresh, raw-calibration, segment-distance, V2 room-key, and board-integration cases.

### Second-wave verification

- Focused second-review suite: 7/7 pass.
- Full suite: 86/86 pass.
- All project and test JavaScript files pass `node --check`.
- `git diff --check` passes.
- `products.js` remains unchanged.

### Remaining attention point

“Nearest clearance” is a local minimum geometric separation. A future “main walkway” feature requires explicit entry/exit semantics plus navigable-free-space path analysis; this is intentionally outside the current implementation rather than inferred from obstacle distance.

---

## Third full-review correction wave

### Additional finding map

1. **Older V2 compatibility** — `parsePlan` now normalises a missing `editorReview` to `null` and forces `candidatesReviewed=false` before schema checks. Recognisable walls, rooms, fixtures, openings, and furniture remain intact and the user must review again.
2. **Review snapshot invariants** — furnishing validation now requires `candidatesReviewed === editorReview.reviewComplete`. A completed review requires every candidate confirmed and every confirmed candidate id/type to have a confirmed counterpart in walls/openings/fixtures. Contradictory restored snapshots are conservatively downgraded to incomplete review while preserving valid model content.
3. **Shared calibration rules** — restored references are rebuilt through `calibrationFromReference`, so the same ≥40px and 300–30000mm bounds, explicit-unit conversion, and positive finite rules apply at creation and restoration. Stored ppm is ignored and recomputed.
4. **Pure V2 analysis** — added `plan-analysis.js`. Coverage is `sum(width × depth) / V2 polygon shoelace area`, which remains correct under furniture rotation and concave rooms. Warnings come from V2 `item.issues`; clearance uses the same V2 walls/fixtures/furniture geometry as the canvas. `computeAnalysis` no longer reads legacy placements, `roomData.focus`, or percentage collision helpers.
5. **Unavailable clearance** — an empty room produces `nearestClearance=null`; UI and export render `—` / `Not available`, never `0mm`.
6. **Concave fixtures** — clearance no longer sends arbitrary fixture polygons through convex-only SAT. It uses boundary segment distances plus bidirectional point-in-polygon containment, so concave fixture overlap/containment returns zero safely.

### Third-wave RED/GREEN evidence

- Initial focused RED: `ERR_MODULE_NOT_FOUND` for the new pure `plan-analysis.js` contract.
- Full-suite RED after enforcing review invariants exposed five older tests that created `candidatesReviewed=true` without a matching editor snapshot; the fixtures were updated to represent a genuinely completed empty review.
- Concave fixture, old-V2 compatibility, contradictory snapshot, 1px/10mm calibration, V2 concave-room coverage, V2 warnings, and unavailable-clearance regressions are all GREEN.

### Third-wave verification

- Focused third-review suite: 6/6 pass.
- Full suite: 92/92 pass.
- All project/test JavaScript files pass `node --check`.
- `git diff --check` passes; `products.js` remains unchanged.

### Remaining attention point

Coverage is geometric footprint ratio, not a usability score. Nearest clearance remains a local obstacle measurement, not path availability.

---

## Fourth full-review correction wave

### Additional finding map

1. **Bidirectional review equivalence** — completed review now requires a one-to-one set match between confirmed editor candidates and confirmed walls/openings/fixtures. Matching covers id, architectural type, and geometry in both directions; duplicate candidate keys, omitted fixtures, extra walls/openings, wrong types, and geometry divergence all block furnishing. An empty completed snapshot is valid only when all three architectural collections are empty.
2. **Shared fixture footprint** — `fixtureFootprint` now prefers `geometry.bounds`/`bounds` and converts the real x/y/width/height range into a four-point millimetre polygon. Collision, nearest-clearance analysis, and SVG rendering all call this same footprint function. The prior centre-only fallback remains only for genuinely footprint-less fixtures.
3. **Wall thickness clearance** — wall boundary distance subtracts `wall.thickness / 2` from centreline distance and clamps the result at zero. Room polygon boundary edges remain zero-thickness boundaries.
4. **Domain transform gate** — `calibrationIsVerified` now requires a complete finite positive source/analysis/viewBox transform plus preserveAspectRatio metadata. This applies to normal domain mutation, not only restored parsing, so a hand-built `status:"pass"` object cannot bypass furniture gating.

### Fourth-wave RED/GREEN evidence

- Focused RED produced four intended failures:
  - extra confirmed wall was accepted by an empty completed snapshot;
  - 3000×1200 bounds incorrectly became a centre-based 600×600 footprint;
  - 200mm wall thickness left 500mm instead of the correct 400mm clearance;
  - pass calibration without a source transform remained domain-valid.
- The wrong-type candidate regression was already rejected by the previous one-way check and remained GREEN.
- After implementation, all bidirectional-set, bounds collision, wall-thickness, and domain-gate cases are GREEN.

### Fourth-wave verification

- Focused fourth-review suite: 6/6 pass.
- Full suite: 98/98 pass.
- All project/test JavaScript files pass `node --check`.
- `git diff --check` passes; `products.js` remains unchanged.

### Remaining attention point

Bounds are interpreted as axis-aligned millimetre geometry, matching the current vectorizer output. A future rotated fixed-fixture schema should persist an explicit polygon rather than overloading bounds.

---

## Fifth full-review correction wave

### Additional finding map

1. **All architectural elements must be confirmed** — completed review now rejects any wall, opening, or fixture whose `confirmed` value is not exactly `true`. Parse-time schema requires a boolean `confirmed` field for all three collections. Review set equivalence therefore cannot ignore an extra false/unset element.
2. **Shared concave polygon kernel** — added `plan-polygon.js` with general segment intersection, symmetric segment distance, point-in-polygon containment, polygon distance, and concave-safe polygon intersection. `plan-clearance.js` and `fixtureCollisionIssues` now consume the same kernel. Furniture in an L-fixture notch remains clear; furniture on either arm collides; ordinary convex collision remains covered.
3. **Wall visual thickness** — saved and candidate wall SVG lines now derive `stroke-width` from `thickness × pixelsPerMillimetre`, inside the same source-to-SVG transform used for geometry.

### Fifth-wave RED/GREEN evidence

- Focused RED exposed three intended failures:
  - completed review ignored an extra `confirmed:false` wall;
  - parse accepted missing confirmed flags (the first run was initially intercepted by calibration validation, then isolated to schema state);
  - convex SAT falsely reported collision for furniture inside an L-shaped fixture notch.
- The ordinary convex-footprint regression was GREEN before and after extraction.
- Focused GREEN confirms all three architecture collections, L-notch/arm behavior, and convex compatibility.

### Fifth-wave verification

- Focused fifth-review suite: 4/4 pass.
- Full suite: 102/102 pass.
- All project/test JavaScript files pass `node --check`.
- `git diff --check` passes; `products.js` remains unchanged.

### Remaining attention point

The shared polygon kernel handles simple concave polygons. Self-intersecting fixture polygons remain invalid input and should be rejected by any future freeform fixture editor.

---

## Final wall-thickness correction

### Fix map

- Added pure `wallStrokeWidth`, deriving source-space SVG stroke width from `thicknessMillimetres × pixelsPerMillimetre`.
- Wall lines now use a dedicated `.vector-wall` class and inline `--wall-stroke` custom property. They no longer inherit `.vector-candidate`'s fixed 6px, non-scaling stroke.
- Confirmed/unresolved colours are shared across wall and non-wall candidates, while non-wall points retain their fixed visible screen stroke.
- Wall selection uses a drop-shadow highlight only; it never changes `stroke-width`, so selecting a wall does not falsify its geometric thickness.

### RED/GREEN evidence

- RED: focused test failed at module link because `wallStrokeWidth` did not exist, proving the thickness behavior was absent.
- GREEN: 90mm and 200mm walls at 0.1px/mm resolve to distinct 9px and 20px source-space strokes; CSS contracts confirm walls do not use non-scaling-stroke and selected walls do not override width.

### Verification

- Focused wall-thickness suite: 2/2 pass.
- Full suite: 104/104 pass.
- All project/test JavaScript files pass `node --check`.
- `git diff --check` passes; `products.js` remains unchanged.

### Attention point

The custom property is expressed in analysis/source SVG units and then passes through the existing preserveAspectRatio transform, keeping wall geometry aligned with the source image at different viewport sizes.

---

## Immediate arbitrary-angle redraw correction

### Fix map

- `rotateFurniture` now redraws the SVG layer immediately after the immutable V2 rotation mutation and issue recalculation.
- Redraw occurs before persistence and no longer waits on the redundant legacy placement write-through. `renderFurnitureLayer` itself refreshes the read-only compatibility mirror, selection controls, measurement overlay, and analysis.
- Persistence and whole-home board refresh follow the visible redraw, so a storage/mirroring interruption cannot leave a successfully mutated model hidden behind stale SVG until the next operation.

### RED/GREEN evidence

- Behavioral rotation was already GREEN: the same 0→45 mutation produces a symbol containing `rotate(45)`.
- Coordinator RED proved `renderFurnitureLayer()` occurred only after legacy synchronization/save in the angle-change path.
- GREEN proves mutation → immediate layer redraw → save ordering, verifies selection/analysis are part of that redraw, and confirms the native change listener invokes this path directly.

### Verification

- Focused arbitrary-angle suite: 2/2 pass.
- Full suite: 106/106 pass.
- All project/test JavaScript files pass `node --check`.
- `git diff --check` passes; `products.js` remains unchanged.

### Attention point

Legacy percentage placements remain a display compatibility mirror only. V2 model state is authoritative for rotation and SVG generation.

---

## Whole-home candidate room-target correction

### Fix map

- Added pure `roomTargetForKey`, resolving a board section's UI room key to `{ key, roomId }` from the V2 room model.
- Whole-home unplaced candidate cards now carry both `data-board-room-key` and `data-board-room-id`. The metadata is generated per room section, so repeated products across multiple bedrooms retain distinct targets.
- Whole-home candidate clicks validate both values against V2, switch `activeRoom` to the target room key, then call the existing gated add path; the created furniture item therefore stores the target V2 `room.id`.
- Current-room mode does not attach or consume cross-room metadata and keeps its existing behavior.
- Whole-home sections lacking a V2 room mapping do not emit actionable candidate cards instead of silently adding them to the currently active room.

### RED/GREEN evidence

- RED: focused suite failed at module link because no room-key-to-V2-target operation existed.
- After adding the target helper, the integration contract remained RED until cards and click ordering were wired.
- GREEN: with living active, adding a bedroom candidate produces `roomId=room-bedroom2`, preserves the living furniture count, and source integration verifies room switching occurs before add.

### Verification

- Focused whole-home target suite: 2/2 pass.
- Full suite: 108/108 pass.
- All project/test JavaScript files pass `node --check`.
- `git diff --check` passes; `products.js` remains unchanged.

### Attention point

Board room sections are UI groupings; V2 room id remains the persisted authority. A section without a V2 mapping is intentionally non-actionable.
