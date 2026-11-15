# Third-party notices

## Physics and native course data

Physics and support files in `src/vendor/` originate from Gravity Defied Web, https://github.com/yurkagon/gravity-defied-web, pinned at commit `aad47d0019b7d8feb4d71d1bdbdc9f3a200e243a`. Upstream authorship notices are preserved. The upstream GNU General Public License version 2 is reproduced in `LICENSE.md`.

Changes to the copied engine expose wheel-contact and rider-pose observations, remove legacy canvas/menu side effects from the simulation adapter, and use type-only canvas imports in the level loader. Fixed-point math and collision/constraint calculations remain retained. Game scheduling, rendering, progression and presentation are implemented separately. No original-Java equivalence claim is made.

The native GD PRO 100 course pack is by GRAVITIMAN: https://gdtr.net/level/981/ (archive https://gdtr.net/mrg/981.mrg), SHA-256 `bc141c444f1d57e740e943afe38df128cbbb6c24e56885841f50947d4a968b7a`. Runtime archives live in `src/vendor/assets/`; their hashes are declared in `src/tracks.ts`. The campaign retains original Gravity Defied courses followed by selected unchanged PRO courses. Numeric contour fixtures preserve the independent decoded reference values used in regression checks, not a historical research report.

## Artwork and fonts

Existing game exports comprise generated landscape and articulated-rider atlases, authored pixel-art sprites/animation sheets, UI geometry and city layers. Rendering adapts their geometry/pivots to actual physics poses. `public/asset-provenance.json` retains export hashes. `production-assets/provenance.json` records original/output image hashes, dimensions, decoded-pixel hashes and the lossless Sharp 0.35.5 conversion. Generated-art provenance is not a claim of legal exclusivity.

Tiny5, Russo One and Barlow are supplied under SIL Open Font License 1.1. Preserve the adjacent font license files. Font source records are retained in `public/art/fonts/r22-provenance.json`; Tiny5's license is `public/art/pixel-v6/fonts/OFL.txt`.

## Music

The soundtrack consists of twelve AAC exports. `public/music-credits.html` supplies recording titles, artists, original sources, CC BY 3.0/4.0 license links and changes, and is accessible in the game. `public/asset-provenance.json` preserves the original/export hashes and attribution for each recording. Sources were transcoded from MP3 to AAC-LC at 128000 bit/s with Apple afconvert, without trimming or normalization; the game applies volume control and a 300 ms location fade-out. Preserve the required attribution with distributed builds.
