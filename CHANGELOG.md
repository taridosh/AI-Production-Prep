# Changelog

## v0.2
- Added whole-layer cleanup for layers whose artwork is entirely outside all artboards.
- Preserves any layer with at least one item intersecting an artboard.
- Treats artboard-edge contact as an intersection (safe/preserve behavior).
- Combined object unlocking and hidden-object removal into one reverse traversal.
- Added bulk text-frame selection attempt with compatibility fallback.
- Added per-stage timing to the preflight report.

## v0.1
- Initial cleanup, text expansion/outlining, unused-swatch cleanup, basic preflight, and copy-save workflow.
