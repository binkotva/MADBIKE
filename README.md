# Mad Bike

Browser motorcycle trials game with a 100-course campaign, RU/EN interface, keyboard layouts, independent touch controls, music and platform-specific save adapters.

## Build and test

Use Node 22.23.2 or a compatible newer version and pnpm 11.23.0. Dependencies are pinned in `pnpm-lock.yaml`.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm build:stage
```

`build:stage` outputs `dist/` with the local platform and isolated QA entry. `build:yandex`, `build:playgama` and `build:crazygames` produce separate publisher outputs without QA instrumentation. Builds do not load environment files. An explicitly supplied public `VITE_PLATFORM` selects the target for the ordinary `build` command. No build command publishes the game.

## Track records

Each of the 100 tracks ranks up to ten riders by their fastest verified finish on that track. A rider can enter after a single finish. An improved time replaces their previous best. Entries use the rider’s public name.

## Controls

Arrows and physical WASD work together without a separate setting. W/S/A/D mirror Up/Down/Left/Right before applying the selected layout:

| Action | Classic | Alternative |
| --- | --- | --- |
| Accelerate | Up or W | Right or D |
| Brake | Down or S | Left or A |
| Lean backward | Left or A | Down or S |
| Lean forward | Right or D | Up or W |

WASD refers to physical English-keyboard positions, independent of the typed character or current keyboard language. Held aliases have independent lifetimes and never double an action; opposing actions neutralize. Touch actions are independent of the keyboard layout. R retries. Playgama reserves every Escape press/release for its host: use visible Pause, Resume and Back/close actions instead. Other targets retain Escape pause/resume outside modal navigation. WASD does not replace arrow navigation in dialogs.

Keyboard settings appear only after keyboard applicability. Apply activates the selected layout and stays in Settings. Back discards unapplied draft changes and returns without resuming; Escape does the same outside Playgama. An unconfirmed save displays a retention warning rather than claiming cloud confirmation.

Touch/ambiguous startup does not prompt or write a default. A fresh eligible gameplay arrow or WASD key promotes keyboard availability, pauses the retained attempt and requests a choice only if needed. Explicit Resume and fresh input are required. Applicability is reassessed on each opening; it is not hardware detection.

On-screen pedals and steering are hidden/inert in desktop gameplay and tutorial when the opening reports zero touch points, a fine primary pointer with hover, and no coarse pointer. Width and sticky keyboard availability do not control that presentation: phone/tablet, hybrid and unknown/contradictory capability signals retain touch controls, including after keyboard promotion. The existing isolated stage `input=touch` fixture explicitly retains its touch surface; it is not evidence of a physical device. Canvas, camera framing and mobile safe areas are unchanged; the fixed controls overlay reserves no layout slot.

Known records-persistence failure is disclosed at finish/reward, campaign results, skin selection and Pause, separately from preferences/Controls warnings. Current-session progress and equip remain valid; the notice does not claim actual data loss or change save/reward rules. Credits links reveal/select an address; the separate Copy link action reports clipboard success or offers manual fallback.

## Build inputs and attribution

`src/` contains the game and retained physics engine. `tests/` contains regressions and numeric fixtures. `scripts/public-files.json` explicitly selects distributable assets from `public/`; assets outside that list are not copied or hashed into a build. `production-assets/` contains lossless prepared images, source/output hashes and dimensions verified at build time. Update the asset list when adding a distributable file. `build-info.json` identifies the source digest, Git revision and build mode.

For offline image regeneration, `scripts/prepare-production-art.mjs` accepts an explicitly supplied installed Sharp 0.35.5 package; ordinary builds need no image tooling.

See `LICENSE.md`, `THIRD_PARTY_NOTICES.md`, `public/asset-provenance.json`, font license files and the in-game music credits. Platform SDK behavior, physical devices and cloud retention require their own runtime verification; automated fixtures are not live-provider proof.
