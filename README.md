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

## Controls

Classic: Up accelerates, Down brakes, Left/Right lean backward/forward. Alternative: Right accelerates, Left brakes, Down/Up lean backward/forward. Touch actions are independent of the keyboard layout. R retries; Escape pauses/resumes outside modal navigation.

Keyboard settings appear only after keyboard applicability. Apply activates the selected layout and stays in Settings. Back/Escape discards unapplied draft changes and returns without resuming. An unconfirmed save displays a retention warning rather than claiming cloud confirmation.

Touch/ambiguous startup does not prompt or write a default. A fresh eligible gameplay arrow promotes keyboard availability, pauses the retained attempt and requests a choice only if needed. Explicit Resume and fresh input are required. Applicability is reassessed on each opening; it is not hardware detection.

## Build inputs and attribution

`src/` contains the game and retained physics engine. `tests/` contains regressions and numeric fixtures. `scripts/public-files.json` explicitly selects distributable assets from `public/`; assets outside that list are not copied or hashed into a build. `production-assets/` contains lossless prepared images, source/output hashes and dimensions verified at build time. Update the asset list when adding a distributable file. `build-info.json` identifies the source digest, Git revision and build mode.

For offline image regeneration, `scripts/prepare-production-art.mjs` accepts an explicitly supplied installed Sharp 0.35.5 package; ordinary builds need no image tooling.

See `LICENSE.md`, `THIRD_PARTY_NOTICES.md`, `public/asset-provenance.json`, font license files and the in-game music credits. Platform SDK behavior, physical devices and cloud retention require their own runtime verification; automated fixtures are not live-provider proof.
