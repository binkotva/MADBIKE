# Mad Bike editable menu fallback

Local SVG source delivered on 24 November 2026. **This does not complete native Figma delivery.** The lead explicitly requested this fallback after the connector was blocked. No future-mode entry was added to the game.

## Open and edit

Open [index.html](index.html) to inspect all screens, or open any SVG in a vector editor. UI labels remain SVG `<text>` elements; panels, controls and content have named `<g>` layers. Tiny5 is embedded for browser display. The original font is `public/art/pixel-v6/fonts/Tiny5-Regular.ttf`; install it if the editor ignores embedded fonts. Import parity in Figma has not been verified.

| Source | State |
|---|---|
| [01-selector.svg](01-selector.svg) | Existing selector, page 01–10, per-course leader and personal record, first row linked |
| [02-finish.svg](02-finish.svg) | Retained result, current time, personal best, next / same-course top-10 / retry / tracks |
| [03-ranking.svg](03-ranking.svg) | Track 01 detail with standings, personal best, race start and return to catalogue |
| [08-ranking-from-finish.svg](08-ranking-from-finish.svg) | Same course detail opened from the finish, with return to that result |
| [04-future-modes.svg](04-future-modes.svg) | Future campaign and second-mode selection, desktop |
| [05-future-campaign.svg](05-future-campaign.svg) | Future campaign selector with return to Modes |
| [06-future-second-mode.svg](06-future-second-mode.svg) | Explicit route placeholder with return; second-mode gameplay and rules remain a separate task |
| [07-future-modes-phone.svg](07-future-modes-phone.svg) | Future selection at 390 × 844 |

Current screens are 1280 × 720 compositions derived from implemented UI and actual stage captures. The course and ranking lists show a viewport window, not all rows. Fixture name/times come from the captures. Controls contain file links for reviewing destinations; they do not simulate racing, saving, selecting the next track or backend submission. The first catalogue row opens track 01. Starting from its detail skips the ride in this static review. Retry likewise points to the same result specimen. Production's new-user route still enters course 01 directly; these source screens do not insert an entry screen.

Future selection appears only after a second mode actually becomes available. Campaign retains the same course-selection screen, adding a Modes return. The second-mode card and destination are explicitly unnamed placeholders: no new rules, rewards, progression or availability are claimed. The phone variant demonstrates card reflow; its destination links open the desktop source frames and are not a mobile game prototype.

## Figma blocker and attempted route

Canonical accepted frame: https://www.figma.com/design/VGqWwqhLlFxLVl1STVwKSL/Mad-Bike?node-id=759-22027

`create_session` succeeded with session `50744842-47cf-4baa-bd4f-91b4ef3dd33b`. The first `use_figma` read returned: **“You've reached the Figma MCP tool call limit on the Starter plan”**. `whoami` reported a **Starter plan, View seat**. Opening the MCP app succeeded, but the contributor's CUA inventory exposed no browser. No file read/write workaround or alternate transport was used.

Available official import descriptions were inspected: `generate_figma_design` requires paired `use_figma` work for web design; `send_code_to_figma` requires Edit access and does not create native Design shapes; `html_to_figma` was not exposed in the current tool catalog. No quota-free authorized import route was established or attempted. These SVGs can be reconsidered for import once editor access and quota permit, then their resulting editable layers must be inspected.

## Source and scope

- Implemented composition: `src/main.ts`, `src/leaderboard-ui.ts`, `src/rider-name-ui.ts`, `src/pixel-ui.css`, `src/leaderboard.css`.
- Actual-frame evidence: `docs/qa/redesign-2026-11-24/before-menu.jpg`, `after-result-desktop.jpg`, `after-result-phone.jpg`, `after-ranking-phone.jpg`, `after-ranking-landscape.jpg`.
- Background raster: `public/art/city-v2/day-backdrop.png`.
- Rider decoration: clipped original `before-menu.jpg` capture, kept in a separate `rider-reference-raster` group. This is a reference raster, not newly authored rider art or a flattened UI screen.
- `generate.py` reproduces the self-contained SVGs using repository assets. Editing a generated SVG directly is supported; rerunning the script replaces manual edits.

Validation: each SVG is parsed as XML and rendered in headless Chromium from a local file, without a local server. PNG previews are review exports, not editable sources. No game build, runtime code or deployment was changed by this fallback delivery.
