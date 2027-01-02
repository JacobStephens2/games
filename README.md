# Game Catalog

Use Node.js 22.12+ and run `npm ci`, then `npm run dev`. Open the local URL Vite prints for the Catalog. Run `npx playwright install chromium` once to install the browser used by `npm run capture` and the browser tests. Run `npm run build` to typecheck and build `dist/` with the committed Previews, then `npm run preview` to serve that bundle.

Search the Catalog by title, Genre, Tech Stack or Input Profile. Try `three.js strategy` to find strategy games built with Three.js. Use **Order by** to sort Play now by Votes, launches, catalog clicks, page loads outside the catalog, publication date, last update or title. Activity counts sort highest first with alphabetical ties. Games without page-load data appear last in page-load order. Update order uses the publication date until a game gets its first update. Games with the same date appear alphabetically.

[Arcade Studio](https://arcade.stephens.page/) has its own releases. The header links to the collection. Search also finds individual arcade games by title, genre or technology. Each arcade deployment writes `catalog-data/arcade.json` on the host. The empty local copy lets the Catalog run on its own.

Set `ARCADE_CATALOG_PATH` on the Vote API to the absolute path to that JSON file. Its game slugs share the Vote database and private owner export. Reserve a unique slug per game. A game with at least one current thumbs-up appears in Play now at the next page load, sorted alongside the other games. Its Vote link opens the arcade card so the browser uses its existing arcade voter ID. Other arcade games stay available in search.

**Clear search** keeps your chosen order. The New row returns when the search is empty and **Top voted** is selected. Swipe through New, use the arrows to move one page at a time, or press Tab to browse individual games.

Play now cards show **Published** for the first playable web release and **Updated** for the latest game change on a later day. Maintain publication dates and bundled update dates in `src/games.ts` as `YYYY-MM-DD` dates in New York time. Record the first release minute as `publishedTime` in 24-hour New York time (`HH:mm`) when known. **Most recently published** puts later minutes first within each day, followed by games with an unknown time. Ties go in title order. The Catalog checks for fresher dates for every Play now game.

On `stephens.page`, a user systemd timer refreshes those dates every hour at half past. [The poller](scripts/refresh-game-updates.mjs) takes the latest commit date across each game's configured source paths on its release branch. Patzer uses `deploy/stephens`, The Long Night uses `prototype/footwork`, and Genre Slices use their own source and audio directories in this repository's `main`. This tracks source changes, which can reach the branch before a deployment. If GitHub is unavailable for a game, the poller keeps its previous date and logs the failure. The Catalog falls back to its bundled dates when the generated JSON is unavailable. Both deployment commands preserve the generated `catalog-data/` directory. Add a poller entry and reinstall it when adding a Play now game. The tests check that each game has an entry.

To install or update the poller, run these commands as `jacob` from a checkout on the host. Node and an authenticated `gh` with read access to the source repositories are required.

```sh
install -D -m 644 scripts/refresh-game-updates.mjs ~/.local/share/games-catalog-updates/refresh-game-updates.mjs
install -D -m 644 scripts/systemd/games-catalog-updates.service ~/.config/systemd/user/games-catalog-updates.service
install -D -m 644 scripts/systemd/games-catalog-updates.timer ~/.config/systemd/user/games-catalog-updates.timer
systemctl --user daemon-reload
systemctl --user start games-catalog-updates.service
systemctl --user enable games-catalog-updates.timer
systemctl --user restart games-catalog-updates.timer
journalctl --user -u games-catalog-updates.service -n 20
```

## Playing a Remix

Click a game card to play the original. In **Play now**, hover over **☆ Remix** or focus it with the keyboard to see the variation. Select it to start the challenge. On a touchscreen, **Preview** shows the rules and offers both versions. All eleven local games offer a Remix on desktop and eight support touch. A filled star marks each Remix you’ve won in this browser when local storage is available.

Open **Remix ?** during a challenge to see the rules, full seed and a link back to the original. Replay keeps the seed. New Seed changes the layout and keeps the mode. Challenge seeds begin with `remix:`, as in `/ice-cut/?seed=remix:ice77`. Share Cards carry the challenge name and exact link.

Supply Line and Crown & Frontier wait for the first order. Beltline waits for the first build. In either mode you can read the controls and plan before time starts. In Supply Line's Catch Up challenge, holding flags still earns income. No capture creates units. If only one side holds flags the other can buy Mills and Fortify for 15 less, and Vanguards on both sides capture at half speed.

Run `node scripts/playtest-openings.js` to repeat the scripted balance checks for Supply Line, Ice Cut, Rift Blade and Breach Line. The [playtest notes](research/2026-12-16-game-openings.md) explain what changed and what the results measure.

## Genre Slices

Vite builds the Catalog at `src/index.html` and an HTML entry at `src/<slug>/index.html` for each Genre Slice listed in `playable` in `src/games.ts`. An entry in `upcoming` shows under Coming soon on the Catalog, which hides that section while the list is empty. Keep each Genre Slice's simulation, rendering and Vitest tests in its directory. Playwright discovers browser tests under `tests/e2e/`, where the desktop and mobile projects exercise the built routes.

Add a playable entry's slug to `newSlugs` in `src/games.ts` to highlight it in New, at the front for the newest release. The row follows that list's order, so a graduated Round 1 game can lead New while keeping its Play now place. Each stays in Play now at its original URL. Play now shows each game's Genre, hook, Tech Stack chips and Input Profile, listing the `externalGames` after the Genre Slices with their destination host. An External Game opens in a new tab, marked ↗. `src/games.test.ts` fails if any Catalog entry has no cover, Genre or Tech Stack.

New and Play now use illustrations by default. For a gameplay cover, add the focal point (horizontal and vertical percentages) and zoom to `src/catalog-covers.ts`. Arcade Studio supplies its own optional `frame` in the catalog feed. Hover over a Play now card or focus its link to see the full Preview. On touch screens, the Preview button opens a sheet with Play and Close. `npm run capture` runs the seeded scenes in `scripts/capture-previews.js` at 1280×800 and regenerates `public/previews/slices/`. Builds use the committed images, so run it and commit the result when you add a Genre Slice (with a new scene) or change how one looks. Screenshots from the live External Games are committed in `public/previews/external/` and served with the Catalog.

Each Play now card carries its 👍 and 👎 Vote counts and a private Feedback box. When the Vote API answers, Play now ranks by net Votes (`up - down`), then by thumbs-up, combined launches and the order in `src/games.ts`. New keeps its own order above the grid. The Catalog ranks once per visit, so a card never moves under the pointer that voted on it. The new rank shows on the next visit.

Deep Vein uses Three.js WebGL at `/deep-vein/?seed=quartz`. On a laptop with a mouse, choose Enter cavern to capture the pointer. Hold E by each turquoise Core Vein on the map. Switch between the Pulse Carbine and Scattergun with 1, 2 or the mouse wheel. Close kills leave shards that restore health, shield and reserve ammo. After the fourth Core Vein, hold Shift to sprint back to the amber Drop Pod within 60 seconds. Press Esc to pause, adjust mouse sensitivity or return to the Catalog. Copy the Share Card at the end of the Run to share your result and Seed.

Beltline uses 2D Canvas at `/beltline/?seed=first+snow`. On a laptop with a mouse, place Extractors on Ore Veins and drag Belts into Processors and the Hub to clear three Contracts before each deadline: Iron Plates, then Copper Wire and Circuits, then Power Cores. Pick a Recipe from the right-hand toolbar or press `E` over a Processor. `Space` toggles 2× speed. An Overclock Beacon fed Coal doubles the Extractors and Processors around it. The result screen gives the Run's Scorecard, its time and the ore left in the veins, and copies a Share Card.

### Slice Kit

Import the TypeScript helpers you need from `src/kit/`.

- `seed.ts` provides `getSeed()` for the URL Seed. A missing or empty `?seed=` uses today's local date. `freshSeed()` generates a random Seed. `createRandom(seed)` returns one Mulberry32 stream with `nextFloat()`, inclusive `nextInt(min, max)`, half-open `range(min, max)`, `pick(items)` and `shuffle(items)`. The shuffle returns a copy.
- `timestep.ts` provides `createStepper(step)`. Pass the returned function the elapsed **seconds** each frame. It clamps each frame to 250 ms, calls `step(1 / 60)` for each whole tick and carries the remainder. `stepsPerSecond` is that tick rate, 60, for a Genre Slice that counts its own durations in ticks.
- `canvas.ts` provides `sizeCanvas(canvas, width, height)`. Call it on resize with CSS pixel dimensions. Draw with the returned 2D context in CSS pixels.
- `dialogs.ts` provides `mountScreen(element, { returnFocus, isStillNeeded })` for draft and result screens. Call `show()` after rendering and `hide()` to dismiss the screen on a choice or Replay. Escape leaves a dialog open, and a dialog the browser closes reopens while `isStillNeeded()` is true. On open the Kit focuses the element marked `autofocus` or the heading. An inline screen can take focus itself. Dismissal moves focus back to `returnFocus` when focus was inside. Keep the screen's accessible name in its markup. Dialogs open modally by default. Pass `modal: false` to keep outside controls reachable, or pass a `<section hidden>` for an inline screen.
- `tutorial.ts` provides `mountChecklist(container, steps, { done })`. Each step supplies a `label` and an `isComplete(run)` predicate that reads the Genre Slice's Run state. Call the returned `update(run)` after each settled tick or command. Steps stay ticked, in any order, and the checklist announces only new ticks. The optional `done` callback fires once all steps have ticked. Use `tutorialSeen(slug)` to check whether the player has already been offered a Tutorial and call `markTutorialSeen(slug)` when you offer it. Keep Tutorial results out of Share Cards and Vote prompts.
- `keys.ts` provides `shouldIgnoreHotkey(event)` for browser chords and keys that belong to the focused control, `isArrowKey(key)`, `isCursorKey(key, { wasd: true })` and `isConfirmKey(key)` for cursor and confirm keys, and `shouldIgnoreKeyRepeat(event)` to let only cursor keys repeat. Pass `{ wasd: true }` to the repeat guard when the Genre Slice uses WASD. `hotkeyBadge(label)` returns aria-hidden `<kbd>` markup. `prependHotkeyBadge(button, key)` adds both the visual hint and `aria-keyshortcuts`. Import `keys.css` to style the badge and hide it on touch-only devices. Sunset Claim and Watchfires use these helpers. Other Genre Slices adopt them when next touched.
- The HUD mounts `audio.ts` once. It exposes `hud.playTone(frequency, seconds, type, pan)`, `hud.playNotes([{ frequency, seconds, type, endFrequency, volume }])` for a sequence, and `hud.playPluck(frequency, seconds)` for a triangle pluck. Only frequency in hertz is required. The optional stereo pan runs from −1 (left) to 1 (right) and defaults to center. Each helper returns a promise for whether playback was scheduled. Pass `{ waitForActivation: false }` as the second argument to `playNotes` to drop cues during a pending touch. Pages without the HUD can call `mountAudio(container)` directly.
- `share.ts` provides `formatShareCard({ title, seed, metrics, url })` for metric lines and an absolute game URL. `mountShareCard(container, card)` also takes a `won` boolean and adds clipboard, manual copy and WhatsApp controls. It records a local star on a Remix win.
- `vote-controls.ts` provides `mountVote(container, { slug, title })`. Call it once per page, on an element beside the Share Card, to add the game's 👍 and 👎 Vote counts and its Feedback box (500 characters and an optional name). A thumb casts a Vote, the same thumb clears it and the other thumb flips it. The controls stay hidden until the Vote API answers, so a static preview shows none. Set `--vote-align: start` on the container where the result is not centred. `votes.ts` holds the logic underneath: `connectVotes()` loads every game's Vote tally under the browser's anonymous voter identifier (kept in `localStorage` as `games:voter-id`) and saves Votes and Feedback. `castVote(tally, thumb)` gives the tally after a press. A page that mounts several games passes one `connectVotes()` as the third argument, as `src/catalog.ts` does.
- `touch.ts` provides `touchOnly()`, true on a phone or tablet with no mouse or trackpad. A Laptop + Mouse Genre Slice calls `mountLaptopNotice(container, { slug, title })` in that case to show its cover art, the laptop-required sentence and a Back to Catalog link, and hides its own game UI.

### Adaptive Stems

Use beat-aligned loops of the same length. Vite serves `public/audio/` at `/audio/`. Call `playMusic` once when setting up the Genre Slice. The first user gesture unlocks the shared audio output. All layers start together after decoding and keep their place while muted.

```ts
const music = hud.playMusic({
  day: "/audio/sunset-claim/day-calm.mp3",
  night: "/audio/sunset-claim/night-raid.mp3",
}, "day");

// At nightfall, crossfade without restarting the loop.
music.select("night");
```

Stems play on their own music bus. `playMusic` adds a **Music** toggle beside Mute, which silences only the stems, keeps their place, and is remembered in `localStorage` as `games:music-off`. Pass `feedbackPrompt: audioFeedbackPrompt` (from `audio.ts`) to `mountVote` so Feedback asks about the audio.

`music.select` crossfades the stems over about a second. A selection made while loading sets the initial mix. `music.ready` resolves to `true` when playback is scheduled and `false` if there is no audio implementation, loading fails or playback is cancelled. A refused unlock leaves it pending, and the next user gesture retries that same player. Use `music.stop()` to end playback. Calling `playMusic` again replaces the previous player.

### Sampled Cues

A Sampled Cue replaces a synthesized Cue for a physical or ambient sound (ADR 0005). Call `loadSamples` once at setup. Every `play` call names the synthesized Cue it replaces, which plays instead while the sample is loading, missing or undecodable, and under `?audio=classic`.

```ts
const samples = hud.loadSamples({ shot: "/audio/deep-vein/cues/shot.mp3" });
samples.play("shot", [{ frequency: 180, seconds: 0.08, type: "square" }], { pan: -0.4 });
```

For a Cue built from overlapping tones, pass a function instead, such as `() => hud.playTone(145, 0.09, "sawtooth")`. `samples.loop(name, { volume })` loops an ambience bed (generated with `"loop": true`) once it has loaded and returns a function that fades it out. `samples.has(name)` says whether `play` would play the sample now, for a Cue that layers synthesized notes on top of its sample. `play` also takes `{ volume }`. Samples play on the Cue bus, so Mute silences them and the Music toggle does not. `samples.ready` resolves to whether every sample decoded.

To generate a Sampled Cue, describe it in `public/audio/<game>/cues.json`, then run `npm run cues -- <game> [cue...]`:

```json
{ "cues": { "shot": { "prompt": "Suppressed pistol shot in a stone tunnel", "duration_seconds": 0.8, "prompt_influence": 0.5 } } }
```

With no Cue names, the script generates every Cue that has no `generated` stamp yet. It writes `cues/<name>.mp3` and stamps the date, plan and model back into `cues.json`. It uses ElevenLabs (`ELEVENLABS_API_KEY`) by default and refuses to run on a free plan. Set `"loop": true` for an ambience bed, or `"provider": "fal-sa3"` to use Stable Audio 3 through fal (`FAL_AI_API_KEY`), which has no loop option. `npm run check:bundle` fails if one Run of a game would download more than 1.5 MB of audio. It counts the top-level audio files and `cues/`, plus the largest other subfolder, because each other subfolder holds an alternative soundtrack and a Run plays only one.

### Alternating takes

A Genre Slice with two soundtrack takes keeps them in `public/audio/<slug>/take-a/` and `take-b/`. `takeStems(slug, ["calm", "intense"])` from `takes.ts` builds both URL sets. `nextTake("games:<slug>-runs")` returns `"a"` for a player's first Run and then alternates across Runs and visits. Call it in `startRun` and pass the result to `playMusic`.

### A/B listening

Add `?audio=classic` to any Genre Slice URL to hear it as it sounded before ADR 0005: synthesized Cues only, with no Adaptive Stems, Sampled Cues or Music toggle. A Share Card drops the parameter, so friends hear the game as shipped. E2E tests that count synthesized oscillators load with `?audio=classic`, and each game has its own test for the sampled path.

### Run controls

Mount the HUD once alongside the canvas. It shows the current Seed, persistent mute toggle, Catalog link and both replay controls. The Genre Slice's `startRun(seed)` callback runs once just after `mountHud` returns, so it can use the returned controls, and again on each restart. `hud.currentSeed()` reads the Seed in play. A control clicked with a mouse or finger drops focus afterwards, so the Genre Slice's own Space and Enter bindings never re-trigger it. Replay keeps the Seed and New Seed generates one. In a real Run, both write `?seed=` before the callback runs.

For a Tutorial, `hud.setPractice({ seed, replay })` shows the practice Seed and gives Replay the Tutorial's restart action. The URL keeps the player's Seed. Call `hud.setPractice()` to show the player's Seed and restore normal replay controls.

```ts
import { mountScreen } from "../kit/dialogs";
import { mountHud } from "../kit/hud";

const result = document.querySelector("dialog")!;
const canvas = document.querySelector("canvas")!;
const resultScreen = mountScreen(result, { returnFocus: canvas, isStillNeeded: runHasEnded });
const hud = mountHud(document.body, seed => {
  resultScreen.hide();
  startRun(seed);
});
hud.mountReplayControls(result);
```

Call `resultScreen.show()` after rendering the result. The dialog and the HUD share the same Seed. When the Run HUD should stay reachable under the result, pass `modal: false` to `mountScreen`, as Sunset Claim does so players can use Mute while Island Watch plays. For a page without a result screen, use `mountHud(document.body, startRun)` alone.

### Deep Vein

For a new weapon using the existing firing rules, add one entry to `weapons` in `src/deep-vein/rules.ts` and its model in `effects.ts`. Table order determines the starting weapon and wheel order. The first ten weapons also get number keys, from 1 to 0. Later weapons stay on the wheel only, because the keyboard has no more number keys. For a new enemy using the existing melee, acid or charge attacks, add one entry to `bodies` and its model in `swarm-view.ts`, using one of the existing model shapes. The Director repeats the wave in order of `waveSlots`. The Runner takes slots 0 and 2, so it appears twice in the four-enemy wave.

### Breach Line

`src/breach-line/encounter.ts` simulates one Encounter: `createEncounter(seed, carried)` deals a board, and `moveUnit`, `useAbility`, `undoMove` and `endTurn` each return a new Encounter with the `events` that command caused. Nothing rolls dice after the deal, so a preview is the command itself run on the current Encounter and drawn without being kept. `forecastIntents(encounter)` runs the swarm's Intents in End Turn order for the Intent arrows, so the board shows exactly what End Turn will do.

`operation.ts` chains three Encounters into the Run. `createOperation(seed)` deals the first, `progress(operation, encounter)` takes the Encounter each command returns and opens the Perk Draft or ends the Run, and `draftPerk(operation, perk)` deals the next Encounter with the Grid Integrity, squad HP and Perks carried over. `scorecard(operation)` totals the Run for the result dialog and the Share Card. Each Encounter's terrain and each Perk Draft's offers draw from their own stream of the Seed, so they never depend on how the last Encounter was played. The swarm's opening moves and Intents do, because the swarm reacts to where the surviving squad deploys; two players on the same Seed face the same first Encounter and diverge only through their own play.

`perks.ts` is the Perk table. A Perk is one row with a `bonus` to a stat the Encounter reads through `bonusOf`, so adding a Perk needs no change to `encounter.ts` unless it touches a new stat. `describe.ts` turns events, tiles and the scorecard into the status line, the board callout and the Share Card's metric lines (`shareMetrics`). `cues.ts` picks the one tone a command sounds. `board-view.ts` draws a board at a moment in time: pass it `null` for the time and it draws every animation at rest, which is what `prefers-reduced-motion` gets. Terms are in `src/breach-line/GLOSSARY.md`.

Breach Line is turn-based, so its simulation steps once per command instead of on the fixed `1/60` timestep, as ADR 0002 allows for turn-based slices. Spec #36 asks for that: "Pure fixed-state turn engine decoupled from Canvas rendering". The simulation stays pure and apart from the renderer, and all chance comes from the Seed.

### Crown & Frontier

Click your Keep or a training building and **right-click the map** to set its rally point. A gold flag marks where newly trained units will walk. You can set it during construction or while paused. Moving it affects everyone still in training. Units already out keep their orders. Right-click food or gold with the Keep selected to send new Villagers straight to work. **Reset rally** restores the default. Press a building’s build key again to select it.

Use **Pause**, `P` or `Space` to plan while the clock, rival, gathering, training and combat stand still. You can select units and issue orders while paused. For a flanking route, select a squad, press `A` once and hold `Shift` while clicking each bend. The numbered path shows the orders remaining. Release `Shift` and resume. Each unit engages enemies along the way and continues its route after combat.

Use `M` for a move without engaging, or Shift-right-click to append a move, focus-fire or gathering order. Villagers finish their current delivery before the next task. A fresh order without Shift replaces that unit’s route. Shift-clicking a friendly unit in normal selection mode still toggles its membership.

Crown & Frontier uses 2D Canvas at `/crown-and-frontier/?seed=frontier-alpha` (`Laptop + Mouse`). Drag to box-select (`setPointerCapture`), right-click to move, gather or focus-fire (`contextmenu` suppressed, never requiring `Shift+Right-Click`), press `A` + click to Attack-Move or `M` + click to Move, assign control groups `1–3` with `Shift+1..3` or `Alt+1..3` (leaving `Ctrl+1..3` and `Cmd+1..9` to the browser), build with `B`/`N`/`V` and queue units with `Q/W/E/R` without moving the camera. Raze the rival Keep or hold at least 2 of the 3 central Sacred Shrines uncontested for 90 cumulative seconds to win.

Both sides start with a Keep and can build Barracks (`B`, Spearmen), a Range (`N`, Archers) and a Stable (`V`, Riders) on marked sites. The Range costs 40 Food and 10 Gold. The Stable costs 45 Food and 15 Gold. Each has its own queue and rally point, so you can train Archers and Riders at the same time and send them to different parts of the map.

The AI opponent alone constructs one Signature Building tied to its seeded AI Tendency - Forward Barracks (Rush), Field Mill (`econDepot`, Boom, an expansion Food drop-off) or War Forge (`forge`, Tech, which researches the Steel Upgrade for +20% combat damage and +15% combat HP). Because the single-screen map has no fog of war and the HUD never names the AI Tendency mid-Run, these AI-only structures act as readable on-map scouting tells that let the player read and counter the rival's strategy without adding three more buttons to the player's command bar.

The pure fixed-timestep (`1/60`) simulation is split across `rules.ts`, `map.ts`, `ai.ts`, `shrines.ts`, `units.ts` and `simulation.ts`. Canvas drawing is orchestrated by `renderer.ts` with `camera.ts`, `render-primitives.ts`, `render-shrines.ts`, `render-buildings.ts`, `render-units.ts` and `render-overlay.ts`, paired with `input.ts`, `audio.ts` and `main.ts`. Terms are in `src/crown-and-frontier/GLOSSARY.md`.

### Sunset Claim

Sunset Claim uses 2D Canvas at `/sunset-claim/?seed=ember` (`Either`). Keep the Campfire burning through 5 Nights. Each Daylight gives 6 actions: Explore / Gather lifts the Fog from a tile beside revealed land or harvests a Forest (3 Wood), a Quarry (2 Stone) or a Relic Shrine (1 Relic), and the other three tools build a Palisade, a Watchtower or a Brazier on open Meadow. On a laptop, `1` to `4` pick a tool, the arrow keys or `WASD` move the cursor, `Enter` or `Space` acts and `E` ends the day. On a phone, tap a tool, then a tile. The dashed lines on the board are tonight's Attack Vectors: amber chevrons for Skirmishers, a crimson wedge for a Ram. Each of the first four Nights survived ends on a draft of 1 of 3 Dawn Boons, taken with a click, a tap or `1` to `3`: a rule change for the rest of the Run, such as a seventh Daylight action or a Watchtower that volleys 3 tiles. Neither the draft nor the result is a modal dialog, so Mute, the Catalog link, Replay and New Seed stay in reach while Island Watch plays under them. Island Watch, the soundtrack, plays its Day Stem through Daylight and fades its Night Stem in over it at Nightfall.

`src/sunset-claim/island.ts` is the simulation. `createIsland(seed)` deals the island and its Attack Vectors, `act(island, tile, tool)` and `endDay(island)` spend Daylight, `step(island)` takes one fixed `1/60` step of Nightfall and `tickNight(island)` resolves one Night tick. A Night survived leaves three Dawn Boons in `island.offer`, and `draftBoon(island, boon)` takes one into `island.boons` and opens the day: until then `dayIsOpen(island)` is false and `act` and `endDay` return the same island. Each returns a new island, with the `events` the latest command or Night tick caused. `tileAction(island, tile, tool)` says what a press would do, so the board outlines exactly the tiles `act` accepts. `rules.ts` holds the content tables: a structure is one row of `structures` (cost, health, range, volley, aura, empower, splash), a raider archetype one row of `raiders` (landing, speed, strike, armor), a Night one row of `nights` and a Dawn Boon one row of `dawnBoons` (its effect as the draft reads it, then what it adds: `daylight`, `campfire`, `harvest` by resource, `structures` by kind and stat, or `salvage`). A new row needs no change to `island.ts` unless it adds a stat. A new structure also needs its drawing in `art.ts` (`structureArt`), and a new archetype its color and mark in `render.ts`.

Read a rule through the Run, not from the table: `structureRule(island, kind)`, `daylightLimit(island)`, `campfireLimit(island)` and `harvestOf(island, terrain)` give it as the Dawn Boons drafted leave it. A structure's cost is the exception: no Dawn Boon changes one, so it is read from `structures`. Each draft draws from its own stream, `createRandom(JSON.stringify([seed, "Dawn Boon", night]))`, so the Dawn Boons on offer depend on the Seed, the Night and the Dawn Boons held, and never on how the Night was fought.

`describe.ts` turns events and tiles into the field report, the cursor line, the forecast, the result's scorecard (`scorecardRows`) and the Share Card's metric lines (`shareMetrics`, built from the same rows). `cues.ts` picks the one cue a command or a Night tick sounds through `hud.playNotes` and `hud.playPluck`. It also names Island Watch's two Adaptive Stems (`stems`) and the one a Run is heard under (`stemFor(island)`): `main.ts` calls `hud.playMusic(stems, "day")` once and `music.select(stemFor(island))` each time the island changes. `layout.ts` sizes the board, 7 tiles and a strip of shore with tiles never under 44px on a phone 320px wide or more, and maps points to tiles. `render.ts` draws the island at a moment in time, with the terrain and structure art in `art.ts`: pass it `null` for the time and it draws every animation at rest, which is what `prefers-reduced-motion` gets. Terms are in `src/sunset-claim/GLOSSARY.md`.

Sunset Claim steps its simulation once per Daylight command, as ADR 0002 allows for a turn-based slice. Nightfall runs on ADR 0002's fixed timestep: `main.ts` feeds the Slice Kit's `createStepper` into `step(island)`, and the simulation counts its own beat, resolving one Night tick on every 37th fixed `1/60` step (`beatSteps` in `rules.ts`). A hidden tab pauses the raid.

### Supply Line

Supply Line uses a vertical 60Hz HiDPI 2D Canvas lane at `/supply-line/?seed=advance` (`Either`). Tap the four portrait order buttons or press `1–4` on a laptop to order **Mill** (`1`), **Skirmisher** (`2`), **Vanguard** (`3`), or **Fortify** (`4`). Contest three **Milepost Flags** to grow **Supply** income, counter the seeded **Rush**, **Boom**, or **Turtle** commander, and destroy the Enemy **Keep** before your **Base** falls.

After its opening, the commander scouts the lane for four purchases in five: it raises **Fortify** ahead of an advance and buys **Vanguards** while outmatched. `balance.test.ts` plays fixed plans through the rules to check that repeating one order loses most Runs and that using all four wins most.

The pure fixed-timestep (`1/60`) simulation lives in `src/supply-line/simulation.ts`, paired with `renderer.ts`, `effects.ts`, `input.ts`, `audio.ts`, and `main.ts`. Terms are in `src/supply-line/GLOSSARY.md`.

### Ice Cut

Ice Cut supports touch and mouse at `/ice-cut/?seed=first+snow` (`Either`). Drag from snow to snow to cut off a Chunk. Trap Golden Fish for points and keep the Crack away from Pike and dashing Muskie. After the first cut, watch for a roaming Pike. Its bubbles trace its path as it banks off the edges you cut. Clear 80% of each of three Ponds, choosing a Pond Perk between them. The [Ice Cut glossary](src/ice-cut/GLOSSARY.md) covers scoring and how Perks stack.

`src/ice-cut/clock.ts` feeds timestamped pointer samples into the Slice Kit stepper. `simulation.ts` resolves each tick with polygon operations in `geometry.ts` and predator sweeps in `patrol.ts`. The renderer and pointer controls share a square coordinate system.

### Order Ledger

Order Ledger is a DOM parchment **Valley** at `/order-ledger/?seed=ledger-demo` (`Either`). Tap or click a **Holding** in the **Draft Hand**, then a Meadow or Hill, to build. Tap a **Plot** to inspect it and **Tend** its **Holding** or **Clear** its Brambles. Each **Season** has four **Orders** and ends in a **Harvest Cascade** against a **Quota**. A met Quota drafts one of 12 **Charters**. Quotas start at 30 and grow 1.8 times each Season, because Harvests multiply as Holdings combine. Eight Quotas win the Run, and Continue Endless plays on. `balance.test.ts` plays bots through the rules to check that no single kind of Producer wins and that mixed play still does. The result is an inline panel under the Valley, not a dialog, because a met Quota drafts a Charter there; `hud.mountReplayControls` and the Share Card mount into that panel, and nothing calls `showModal()`.

On a laptop, `1–3` pick a Holding from the Draft Hand, `R` redraws, `H` harvests now, and the arrow keys or `WASD` step across the Valley from its center. `Enter` builds on the focused Plot or offers its Order, and a second `Enter` confirms it. A held `Enter` activates once. `Ctrl`, `Cmd` and `Alt` chords stay the browser's, and the shortcuts pause while a sealed Harvest shows its result.

`simulation.ts` and `charters.ts` are the rules: `startRun(seed)` deals the Valley, and `applyOrder`, `endSeason` and `advanceSeason` each return a new Run. It is turn-based, so it steps once per Order instead of on the fixed `1/60` timestep, as ADR 0002 allows for turn-based slices. `describe.ts` words the status line, the Cascade, the Harvest breakdown and the Share Card's metric lines. `input.ts` maps a key press to a shortcut, `cues.ts` holds the Order cues and the Cascade's semitone pitch, and `main.ts` draws the page. Terms are in `src/order-ledger/GLOSSARY.md`.

### Watchfires

Watchfires uses a 60Hz HiDPI 2D Canvas hex ridge at `/watchfires/?seed=gold` (`Either`). A Run is one Night: four 90-second Watches against a rival bot, won at five Feats or on Feats at Dawn. First Spark opens it: pick one of three Camp candidates on the west edge, optionally pick a Rival Temperament to practice against, and choose Light the Camp. Both Camps are revealed together and Watch 1 starts. Then pick an order and press a hex: **Light** and **Stoke** (Hearth), **Douse** and **Flare** (Torch), **Forge** (press it again for the next Craft) and **Guard**. On a laptop, `1` to `6` pick an order, the arrow keys move the cursor, `Enter` or `Space` gives the order and hovering a hex previews it. During First Spark, `1` to `3` pick the Camp and `Enter` lights it. The Seed's own Temperament stays hidden until the result, whose Share Card names it. A practice Temperament is marked `(practice)` there.

`simulation.ts` is the pure fixed `1/60` simulation from ADR 0002, with its types and the rule numbers the page restates in `rules.ts`, the map in `ridge.ts`, Links and Fuel in `supply.ts` and the rival in `bots.ts`. `step(night)` leaves what that step did in `night.events`, and the page reads nothing else to report or sound it. `input.ts` translates the order in hand and a hex for the simulation's `preview` and `submitOrder` (`quote` previews the decision, `issue` returns the decision it applied) and maps key presses to hotkeys. `describe.ts` words the standing clocks, the Watch announcement, the cursor line, the Night report, the scorecard (`scorecardRows`) and the Share Card's metric lines (`shareMetrics`, built from the same rows). `how-to-play.test.ts` holds the static How to play list to `rules.ts`. `cues.ts` picks the one cue a step sounds through `hud.playNotes` and `hud.playPluck`. `layout.ts` sizes the ridge, maps points to hexes and steps the keyboard cursor. `render.ts` draws the ridge at a moment in time: pass it `null` for the time and it draws every animation at rest, which is what `prefers-reduced-motion` gets. `main.ts` feeds the Slice Kit's `createStepper` into `bot.play(night)` and `step(night)`. Terms are in `src/watchfires/GLOSSARY.md`.

### Copper Vale

At `/copper-vale/?seed=winter`, send two crews to rebuild the valley before winter. Select Crew 1 or 2 by number or tap its truck marker. Build to a mill, scout East’s towns or cut a rival line. A parked crew guards adjacent friendly lines. The first order starts the 100-second clock. Space pauses. **Learn with Nell** teaches the five jobs. Press **Enter** to follow her current instruction or continue after a review. **Voice** controls her narration.

Each lit site pays once per second. Inspect the final chart to compare both rates, then open **Score breakdown** for the totals by site and the Share Card. Reloading the same seed in the same tab restores the match paused. The seed guides the rival’s choices. Long Blackout extends cuts from 14 to 20 seconds in the Line Crews duel.

In **Simultaneous rounds**, press **Enter** to reveal your selected order. Press it again to move to the next round.

## Round 1

Sunset Claim, Ice Cut, Supply Line, and Order Ledger run on the Slice Kit at their existing URLs. They have the `Either` Input Profile and return to the Catalog through the Run HUD. Round 1 links without a trailing slash keep their Seed when Vite redirects them.

## Game announcements

**Get email updates** next to **New** opens the Games signup on the Catalog. The form loads Turnstile on demand and submits only to the newsletter service’s `/games/subscribe` endpoint. The [standalone form](https://newsletter.stephens.page/?list=games) uses the same list. New subscribers confirm by email. Leaving the Games list does not change other subscriptions.

To announce a new game or a major update, open **Newsletter → Open Games list** in the [private dashboard](https://dashboard.stephens.page/newsletter/compose?list=games). Write a subject and message, include a link to play, check the preview and send yourself a test. Choose **Send to Games subscribers** when ready. Only confirmed Games subscribers receive the announcement. Deploys never send email.

The [newsletter service](https://github.com/JacobStephens2/newsletter.stephens.page) owns verification, delivery and subscriber data. The Catalog stores no email addresses. Local browser tests replace the challenge and subscription endpoints with test responses.

## Public leaderboards

After finishing a game, enter a public nickname and choose **Post score** to see your rank. The browser remembers the nickname for next time. Posting is optional and independent of private Feedback. Open **Leaderboard** on a Catalog card to see the top ten for Original or Remix. Tutorial and practice results skip posting.

Each game uses [its own metric](src/leaderboards.ts). Wins rank first. Beltline and Crown & Frontier reward faster wins, and Breach Line rewards wins in fewer turns. Other results rank by higher totals, including longer defenses in Crown & Frontier. Earlier submissions break ties. Scores come from the game client and use the honor system.

[Sunk Cost](https://arcade.stephens.page/sunk-cost/) has one pinball table shared by early finishes and full games. Enter one to three letters or digits for the public initials. The API stores uppercase initials and ranks everyone by dollars, with earlier entries first on ties. It ignores the win flag for this table. The arcade host forwards only `/api/leaderboards/sunk-cost` to the shared leaderboard service.

Leaderboards use the same service and SQLite database as Votes. Update the service checkout, including `src/leaderboards.ts`, and restart the API to create the scores table before publishing the bundle. The static fallback in `public/api/leaderboards` hides the controls when hosting without the API.

## Vote, leaderboard and private Feedback API

Run `npm run api` with Node.js 22.12+ to listen on `127.0.0.1:8787`. The service uses Node's built-in SQLite (`~/.games-votes.sqlite` by default) and reads the playable and External Game slugs from `src/games.ts`. It runs separately from Vite and the static deploy.

The Catalog and each Genre Slice ask for `/api/votes` on their own origin. The bundle carries `public/api/votes`, an empty JSON object, so a host with no Vote API answers with no Vote tallies: `npm run dev`, `npm run preview` and the static deploy before Apache proxies `/api/` all hide the Vote controls and keep the console clean. A missing file would do the same to the page, but the browser logs an error line for every 404. Apache's `ProxyPass /api/` takes over from the file once the service is provisioned. To vote locally, start the API and point Vite at it:

```sh
npm run api
VOTE_API=http://127.0.0.1:8787 npm run dev
```

The pages treat a 404, a non-JSON answer or a lost connection the same way as the empty file. Feedback is never rendered: the browser gets back only `hasFeedback`.

| Request | Response |
| --- | --- |
| `GET /api/health` | `{"ok":true}` |
| `GET /api/leaderboards` | The `games` array lists the hosted game slugs that accept results. |
| `GET /api/leaderboards/:slug?mode=original` | The `top` array holds up to ten entries with public `name`, `score` and `won`. Use `mode=remix` for the Remix board. |
| `POST /api/leaderboards/:slug?mode=original` | Send JSON with a public `name` of 1–20 characters, numeric `score`, boolean `won` and a random 32-character lowercase hexadecimal `runId`. Returns `top` and the player's `rank`. Retry with the same body to recover a lost response. Changing an existing result returns `409`. |
| `GET /api/votes` | An object keyed by the slugs of playable Genre Slices, External Games and registered arcade games. Each entry has `up`, `down`, `net` and `launches`. Send the `X-Voter-Id` header to include `vote` (zero if absent) and `hasFeedback` for that player. With the analytics export configured, this also includes `clicks` and, where measured, `loads`. A `voterId` in the query string is ignored. |
| `POST /api/loads/:slug` | Counts one direct arcade page load outside both catalogs. Accepts only arcade slugs and an empty body. Added to clicks to calculate launches. |
| `PUT /api/votes/:slug` | The updated entry for that game, including the caller's state. Unknown games return `404`, invalid Votes return `400` and request bodies over 16 KiB return `413`. |
| `POST /api/launches/:slug` | Adds one Catalog launch and returns `204`. Unknown games return `404`. Send no body or voter identifier. A body returns `400`, or `413` over 16 KiB. |
| `GET /api/feedback` | With `Authorization: Bearer <FEEDBACK_TOKEN>`, an array of notes ordered by most recent edit, each with `slug`, `vote`, `feedback`, `authorName` (nullable) and an ISO `timestamp`. Missing authorization returns `401` and an invalid token returns `403`. |

On stephens.page, install `scripts/game-views.sql` at `/usr/local/share/games-views.sql` and the two `scripts/systemd/games-views.*` units in `/etc/systemd/system/`. Enable and start `games-views.timer` and set `GAME_VIEWS_PATH=/var/lib/games-views/loads.json` in the Vote API environment. Every five minutes the timer replaces the aggregate snapshot from Umami history. It covers local game pages, The Card Room, Clave, Clowder & Crest and Thereish. Other games use clicks alone. Catalog referrals are excluded when identifiable. Missing referrers can cause overlap, and blocked analytics can miss visits.

The Catalog records a launch when a player activates a card in New or Play now for a Genre Slice or an External Game, including Play from a Preview. SQLite stores aggregate clicks. The API adds recorded game page loads from outside the Catalog to produce `launches`. In-game actions count only if they load the page again. The Catalog sends launch requests when the Vote API provides launch counts and leaves navigation to the link.

Include the player's desired `vote` in every JSON body. To edit Feedback while keeping the player's Vote, send the current `vote`. Use a random per-browser `voterId` of 32 lower-case hex characters.

```json
{ "voterId": "0123456789abcdef0123456789abcdef", "vote": 1, "feedback": "Great final round", "authorName": "Sam" }
```

Use `1` or `-1` to cast or flip a Vote. Retrying the same body has no effect. Omit `feedback` and `authorName` to keep them on a flip. Feedback is limited to the first 500 Unicode code points. An empty name removes the name, and an empty note removes both fields. Names are limited to 100 Unicode code points. Only the owner export returns notes and names.

Send `vote: 0` to submit Feedback without a Vote or to clear a Vote. Clearing a Vote keeps the note ([#95](https://github.com/JacobStephens2/games/issues/95), [#139](https://github.com/JacobStephens2/games/issues/139)).

### Provision the Vote API

The Fleet Steward provisions the Vote API separately from static deploys. The example uses a dedicated `games-votes` system user and a read-only checkout at `/opt/games`, outside the web root. Create those on the web host and confirm `/usr/bin/node` points to Node 22.12 or later in the Node 22 line. Put `FEEDBACK_TOKEN=<owner bearer token>` in `/etc/games-votes.env`, owned by root with mode `0600`.

Save the following unit as `/etc/systemd/system/games-votes.service`. `StateDirectory` creates the persistent SQLite directory for the service user. Include that database in the host's private SQLite backups. [systemd execution environment](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#StateDirectory=)

```ini
[Unit]
Description=Games Vote API

[Service]
User=games-votes
WorkingDirectory=/opt/games
StateDirectory=games-votes
StateDirectoryMode=0700
Environment=PORT=8787
Environment=VOTES_DB_PATH=/var/lib/games-votes/votes.sqlite
Environment=TRUST_PROXY=1
EnvironmentFile=/etc/games-votes.env
ExecStart=/usr/bin/node --experimental-sqlite --experimental-strip-types src/api/main.ts
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Run `sudo systemctl daemon-reload`, then `sudo systemctl enable --now games-votes`. Check `curl --fail http://127.0.0.1:8787/api/health` on the host. Enable Apache's `proxy` and `proxy_http` modules and add these directives inside the `games.stephens.page` HTTPS virtual host, before any wider proxy route. Apache appends the client address to `X-Forwarded-For`. `TRUST_PROXY=1` lets the loopback API use that address for rate limiting. [Apache reverse-proxy headers](https://httpd.apache.org/docs/2.4/mod/mod_proxy.html#x-headers)

```apache
ProxyRequests Off
ProxyAddHeaders On
ProxyPass /api/ http://127.0.0.1:8787/api/
ProxyPassReverse /api/ http://127.0.0.1:8787/api/
```

Run `sudo apachectl configtest` before reloading Apache. Older `fun.stephens.page` links redirect to the canonical host with their path and query intact.

## Tests

The Game tests workflow runs these checks on pull requests.

1. `npm test` exercises the deploy guard with a disposable bundle and an `rsync` stub and checks the release verifier against a loopback host.
2. `npm run build` typechecks the workspace, builds the site with the committed Previews and checks `dist/`.
3. `npm run test:unit` runs Vitest in `src/`, including a check that every Catalog entry has a committed Preview.
4. `npm run test:e2e` exercises the built Catalog and every Genre Slice at 1280×800 and 390×844 with touch on mobile. The mobile project checks the laptop-required notices for `Laptop + Mouse` slices. Their gameplay runs on desktop. `tests/e2e/votes.spec.js` drives Voting and Feedback through the real Vote API with a disposable SQLite database. Additional scenarios use `mockVoteApi`, the static preview, `dist/` on a plain static server and an API dropped mid-visit.

## Deploy

Pushes to `main` automatically run tests, build `dist/` and sync via `.github/workflows/deploy.yml` to `games.stephens.page`. Manually, run `npm run deploy` to build and mirror the contents of `dist/` to `jacob@stephens.page:/var/www/games.stephens.page/` over SSH. This requires `rsync` and SSH access to the host. On the web host itself, which has no SSH key for its own login, run `DEPLOY_TARGET=/var/www/games.stephens.page/ npm run deploy` to sync locally. Before `rsync --delete` can remove files from the web root, the deploy guard checks the Catalog and every Genre Slice page, their local HTML URLs, the generated assets listed by Vite, every Play now Preview, the Sunset Claim Adaptive Stems and the static Vote fallback. Run `npm run check:bundle` to check `dist/` on its own.

The Catalog links to [Codex](https://codex.stephens.page/). The new address and the original `/codex/` URL serve the same independently released game files. Keep the `/codex/` exclusion in both the workflow and `scripts/deploy.sh` so a catalog release preserves the game.

Online games that need the relay are released to `/play/` from a private repository. They are not in the Catalog. Keep the `/play/` exclusion in both places too, or the next deploy deletes them.

After syncing to production with the Vote API provisioned, run `node --experimental-strip-types scripts/verify-release.js` from the checkout that built the release. It compares the Catalog and every published Genre Slice page, generated asset, Preview and Adaptive Stem with the bundle, checks browser content types for HTML, JavaScript and CSS, checks that retired prototype URLs return 404, and probes anonymous Vote API responses. For production HTML only, verification expects the exact analytics tag that Apache inserts before the end of the head. Apache excludes the separate Codex release and the API. Keep the expected tag in `scripts/verify-release.js` in sync with that server rule. The production workflow runs this check after every sync. For static-only deployments and previews, `npm run check:bundle` verifies that the bundle includes its Vote fallback.

The Fleet Steward completes the production smoke with a fresh browser profile and a clearly labeled test note. Open the Catalog and each Genre Slice, confirm the games boot, and check that External Game links open their destinations. Cast, flip and clear one Vote and reload after each change to check the tally, active thumb and Play now rank. Send the test note, reload to confirm its submission state, and use the owner bearer token from the host's secret store to check `GET /api/feedback`. Remove the test Vote and note with `PUT /api/votes/:slug` using the same `voterId`, `vote: 0` and `feedback: ""`. Record pass or fail without including tokens or exported Feedback.
