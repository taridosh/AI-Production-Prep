# AI Production Prep

A practical Adobe Illustrator ExtendScript utility for cleaning artwork and preparing an AI copy for handoff.

## Current version

**v0.2 — performance and off-artboard layer cleanup update.**

## Workflow

1. Unlocks layers and page items.
2. Removes hidden layers and hidden page items.
3. Removes an entire layer or sub-layer only when none of its artwork intersects any artboard.
   - If even one item intersects an artboard, that entire layer is preserved.
   - Artwork touching an artboard edge is treated as intersecting and is preserved.
   - The check uses visible bounds where available, with geometric bounds as fallback.
4. Runs Expand Appearance on all remaining text frames.
5. Re-selects remaining text frames and runs Create Outlines.
6. Attempts to remove unused swatches using Illustrator's native Swatches-panel commands.
7. Runs non-destructive preflight checks for color mode, placed images, bleed availability, overprint/transparency properties, and spot colors.
8. Saves a separate `_Outline.ai` copy and writes a `_Preflight.txt` report with per-stage timings.

## Install / run

1. Save the Illustrator document at least once.
2. Open it in Illustrator.
3. Choose **File → Scripts → Other Script…** (menu wording may vary by version).
4. Select `Illustrator/AI_Production_Prep_v0.2.jsx`.
5. Review the confirmation prompt.

## Performance notes

The script reduces repeated document-wide scans and attempts bulk text-frame selection. Expand Appearance and Create Outlines are native Illustrator operations; their runtime still depends on text count, live effects, artwork complexity, and Illustrator version. The generated preflight report records the time spent in each stage so further optimization can target the actual slow step rather than guessing.

## Safety and limitations

- Always test on a duplicate before running on important client artwork.
- The original file on disk is not overwritten. Illustrator saves the processed document as a separate `_Outline.ai` copy.
- Hidden layers/objects and fully off-artboard layers are deleted from the working document.
- Off-artboard layer detection is intentionally conservative: uncertain bounds are preserved rather than deleted.
- A layer containing any artwork that intersects any artboard is preserved in full, including its off-artboard objects.
- Unused-swatch deletion uses Illustrator internal menu commands and should be checked in the Swatches panel after running.
- Bleed inspection is best-effort; verify the actual bleed in **File → Document Setup** and follow the print provider's specification.
- RGB is not automatically converted to CMYK. Spot colors and overprint are reported, not modified.
- Preflight checks are warnings, not a guarantee of print readiness. This script does not create or certify PDF/X output.

## Roadmap

- Settings dialog with independent operation toggles.
- More complete swatch-use analysis for gradients, patterns, and spot-color dependencies.
- Version-specific bleed detection.
- Image resolution and color-profile checks.
- Stray-point and out-of-artboard object reporting.
- Optional PDF/X-4 export based on the print provider's specifications.
