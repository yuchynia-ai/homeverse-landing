# HomeVerse

HomeVerse helps Australian homeowners check furniture fit, layout, and delivery timing before moving in.

## Local preview

From the repository root, start a local static server:

```sh
python3 -m http.server 4173
```

Then open `http://127.0.0.1:4173/planner.html`.

Run the complete automated test suite with:

```sh
npm test
```

## Planner workflow

1. Upload a PDF, JPG, JPEG, or PNG floor plan (maximum 15 MB).
2. Confirm the drawing scale with two separate printed dimension references. Furniture placement remains blocked until both references agree.
3. Review the generated vector walls, openings, fixtures, and room boundary. Confirm or delete every candidate and draw missing walls manually.
4. Confirm at least one closed room, then place and rotate furniture using real-world millimetre dimensions.
5. Switch between the original image, redrawn vector plan, and overlay while checking fit and collision guidance.

Floor-plan parsing, vector review, planning, and saved-plan storage run in the browser. Uploaded files are not sent to a server by this prototype.

## Limitations

- Scale confirmation is mandatory; inferred or single-reference scale is not enough to unlock furniture placement.
- Automatic vector extraction is a starting point and always requires manual review. Scans, photographs, faint lines, and unusual symbols can produce missing or incorrect candidates.
- A browser can retain the verified V2 plan locally, but the original uploaded file may need to be selected again after a reload.
- HomeVerse output is planning guidance, not construction measurement. Confirm dimensions against builder documentation and on-site measurements before purchasing, installing, or building anything.
