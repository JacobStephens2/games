# Game prototypes

Serve `prototypes/` as the site root. The pages and ES modules run directly in the browser. To preview locally, run `node tests/e2e/serve-prototypes.js` and open `http://127.0.0.1:8000/`. The browser tests use the same server on an ephemeral port.

## Shared harness

- Import `getSeed()` and `createRandom(seed)` from `/shared/seed.js` to start a reproducible run from the URL seed or local date. The generator returns a value in `[0, 1)` when called directly. Use `random.int(min, max)` for inclusive integer bounds, `random.range(min, max)` for a half-open numeric range, and `random.shuffle(items)` for a shuffled copy. All share the same seeded stream.
- Call `mountSeedControls(container, startRun)` from `/shared/seed-controls.js` once per game page. It calls `startRun(seed)` immediately and on each replay or new run. It creates replay and New Seed buttons by default. Pass `{ replayLabel, daily }` as the third argument to customize the generated replay button or add a generated Daily Seed button. To place the controls in your own layout, supply buttons with `data-seed-action="replay"`, `"new"`, or `"daily"`. New Seed adds a random seed to the URL, and Daily Seed removes the parameter to use the current local date.
- Load `/shared/index.css` for the mobile viewport and canvas touch rules.
- Call `mountAudio(container)` from `/shared/audio.js` once per game page to add the mute toggle to a toolbar or other container. Omit `container` to pin the toggle to the bottom-right of the page. It returns `playTone(frequency, seconds)`, `playNotes([{ frequency, seconds }])`, and `playPluck(frequency, seconds)` for a short triangle-wave pluck. Use frequencies in hertz and positive durations in seconds. Each helper returns a promise for whether playback was scheduled.
- Build a result with `formatWhatsAppResult({ title, seed, scores, url })` from `/shared/share.js`, giving it an absolute game URL and an array of score lines. For direct WhatsApp sharing, use the result as the `text` query parameter of a `https://wa.me/` link. For a clipboard action, call `copyWhatsAppResult(result, { status, fallback })` in a click handler with a visible `role="status"` region and an initially hidden, labeled `textarea` for manual copying. Pass an optional `AbortSignal` as `signal` to suppress status and fallback updates when a share attempt is abandoned. An in-flight clipboard write can still complete.

## Tests

Run `npm ci` with Node.js 22 or later. Use `npm test` for unit tests, then `npx playwright install chromium` and `npm run test:e2e` for touch-enabled mobile Chrome smoke tests at 390×844. The Prototype tests workflow runs both suites for pull requests targeting `prototypes/round-1`.

## Deploy

Run `./scripts/deploy.sh` to mirror the contents of `prototypes/` to `jacob@stephens.page:/var/www/fun.stephens.page/` over SSH. The script requires `rsync` and SSH access to the host and deletes files from the dedicated web root when they are absent from the source tree.
