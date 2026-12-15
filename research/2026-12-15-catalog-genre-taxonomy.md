# Catalog Genre Taxonomy and Tech Stack Audit

*Compiled: 2026-12-15*
*Primary sources:* Live inspection (2026-12-15) of Steam Store (`store.steampowered.com/tag/browse/` and official Categories menu hubs), IGDB (`igdb.com/advanced_search` and `/genres/<slug>`), MobyGames (`mobygames.com/genre/`), itch.io (`itch.io/games`), and direct source-tree inspection of `fun-game` plus the six sibling **External Game** repositories (`wire-report`, `clowder-and-crest`, `thereish`, `channel-zero-news`, `clave`, `princess-rosie`).

---

## Executive Synthesis

1. **Steam-aligned player-facing sub-genres beat coarse directory lists:** IGDB (23 genres) and itch.io (18 genres) collapse distinct playstyles into coarse buckets (`Strategy`, `Simulator`, `Puzzle`, `Shooter`) and omit or relegate `Party Game`, `Word Game`, `Management`, `Automation`, and `Tower Defense` to secondary tags or themes. MobyGames separates `Basic Genres` from `Pacing` and `Gameplay` attributes, producing formal multi-faceted labels. Steam's Categories menu and 429 official tags provide widely recognized player-facing sub-genres (`Real-Time Strategy`, `Turn-Based Tactics`, `Tower Defense`, `Automation`, `First-Person Shooter`, `Action Roguelike`, `Arcade`, `City Builder`, `Management`, `Word Game`, `Party Game`, `Card Game`, `Adventure`) that differentiate all 16 **Catalog** games cleanly.
2. **`"Real-Time Tactical Strategy"` is non-standard; *Wire Report* maps to `Real-Time Strategy`:** Direct checks across Steam, IGDB, itch.io, and MobyGames confirm `"Real-Time Tactical Strategy"` does not exist as an official genre, category, or tag in any of the four taxonomies. The phrase originated in `wire-report/README.md` and `wire-report/GLOSSARY.md`. In standard taxonomy, **Real-Time Strategy (RTS)** covers real-time combat paired with base construction and resource management, whereas **Real-Time Tactics (RTT)** covers fixed-force positioning without base building or economy. Because *Wire Report* pairs fireteam combat with `Home Wire` base construction (`Tactical Operations Center`, `Perimeter Expansion`, constructible `Shelters`, `Auto-Build`, `Waiting for Supply`) and a continuous `Supply` economy (`Working` Shelters), it belongs in **`Real-Time Strategy`**.
3. **Signature `Tech Stack` audit (1–3 technologies per card):** Across the 16 games, omitting shared build/runtime boilerplate (`Vite`, `TypeScript`, `Web Audio`) isolates the defining rendering, framework, backend, or AI technologies (`2D Canvas`, `Three.js`, `HTML/CSS`, `Phaser 3`, `Phaser 4`, `Capacitor`, `PWA`, `React`, `Hono`, `WebSockets`, `Elixir`, `LiveView`, `LLM`, `Rust`, `Axum`).

---

## 1. Primary-Source Taxonomy Comparison

### 1.1 Steam Store (`store.steampowered.com`)

Verified from the Steam **Categories → ALL GENRES & THEMES** menu and the 429-entry **Popular Tags on Steam** directory (`https://store.steampowered.com/tag/browse/`). Note that `https://store.steampowered.com/tags/en/` redirects to the Steam home page, and `https://store.steampowered.com/category/real_time_tactics/` also redirects to the home page (`Real Time Tactics` exists as an official tag rather than a `/category/` hub).

- **Verified Top-Level Genre Hubs (HTTP 200):**
  - `Action` (`https://store.steampowered.com/category/action/`)
  - `Adventure` (`https://store.steampowered.com/category/adventure/`)
  - `Role-Playing` (`https://store.steampowered.com/category/rpg/`)
  - `Simulation` (`https://store.steampowered.com/category/simulation/`)
  - `Strategy` (`https://store.steampowered.com/category/strategy/`)
  - `Casual` (`https://store.steampowered.com/category/casual/`)
  - `Puzzle` (`https://store.steampowered.com/category/puzzle_matching/`)
  - `Sports` (`https://store.steampowered.com/category/sports/`)
  - `Racing` (`https://store.steampowered.com/category/racing/`)

- **Relevant Verified Category Hubs (from Official Categories Menu & Tag Redirects):**
  - `Real-Time Strategy` — `https://store.steampowered.com/category/strategy_real_time/`
  - `Turn-Based Strategy` — `https://store.steampowered.com/category/strategy_turn_based/`
  - `Tower Defense` — `https://store.steampowered.com/category/tower_defense/`
  - `City & Settlement Builders` — `https://store.steampowered.com/category/strategy_cities_settlements/`
  - `Building & Automation Sims` — `https://store.steampowered.com/category/sim_building_automation/` and `Automation` — `https://store.steampowered.com/category/automation`
  - `First-Person Shooter` — `https://store.steampowered.com/category/action_fps/`
  - `Action Rogue-Like` — `https://store.steampowered.com/category/action_rogue_like`
  - `Arcade & Rhythm` — `https://store.steampowered.com/category/arcade_rhythm/`
  - `Card & Board` — `https://store.steampowered.com/category/strategy_card_board/` (note `/category/card_and_board/` redirects to home)
  - `Adventure` — `https://store.steampowered.com/category/adventure/`
  - `Casual` — `https://store.steampowered.com/category/casual/`
  - `Local Multiplayer & Party` — `https://store.steampowered.com/category/multiplayer_local_party`
  - `Life & Immersive Sims` — `https://store.steampowered.com/category/sim_life/`

- **Relevant Verified Official Tags (`https://store.steampowered.com/tag/browse/`):**
  - `RTS` (ID `1676`) — `/tags/en/RTS/` redirects to `https://store.steampowered.com/category/strategy_real_time` (`Real-Time Strategy`)
  - `Real Time Tactics` (ID `3813`, unhyphenated display name) — `https://store.steampowered.com/tags/en/Real%20Time%20Tactics/`
  - `Turn-Based Tactics` (ID `14139`) — `https://store.steampowered.com/tags/en/Turn-Based%20Tactics/`
  - `Tower Defense` (ID `1645`) — redirects to `/category/tower_defense`
  - `Automation` (ID `255534`) — redirects to `/category/automation`
  - `FPS` (ID `1663`) — redirects to `/category/action_fps`
  - `Action Roguelike` (ID `42804`) — redirects to `/category/action_rogue_like`
  - `Arcade` (ID `1773`) — `https://store.steampowered.com/tags/en/Arcade/`
  - `Management` (ID `12472`) — `https://store.steampowered.com/tags/en/Management/` (alongside `Resource Management` ID `8945`, `Time Management` ID `16689`, `Colony Sim` ID `220585`)
  - `Word Game` (ID `24003`) — `https://store.steampowered.com/tags/en/Word%20Game/`
  - `Party Game` (ID `7178`) — redirects to `/category/multiplayer_local_party`
  - `Card Game` (ID `1666`) — `https://store.steampowered.com/tags/en/Card%20Game/`
  - `Side Scroller` (ID `3798`) — `https://store.steampowered.com/tags/en/Side%20Scroller/`
  - `Flight` (ID `15045`) — `https://store.steampowered.com/tags/en/Flight/`

### 1.2 IGDB (`igdb.com`)

Verified from `https://www.igdb.com/advanced_search` (Genres & Themes filters) and live `/genres/<slug>` pages. Note that `https://www.igdb.com/genres` itself returns HTTP 404.

- **All 23 Official IGDB Genres:**
  `Adventure`, `Arcade`, `Card & Board Game`, `Fighting`, `Hack and slash/Beat 'em up`, `Indie`, `MOBA`, `Music`, `Pinball`, `Platform`, `Point-and-click`, `Puzzle`, `Quiz/Trivia`, `Racing`, `Real Time Strategy (RTS)` (`https://www.igdb.com/genres/real-time-strategy-rts`), `Role-playing (RPG)`, `Shooter` (`https://www.igdb.com/genres/shooter`), `Simulator` (`https://www.igdb.com/genres/simulator`), `Sport`, `Strategy` (`https://www.igdb.com/genres/strategy`), `Tactical` (`https://www.igdb.com/genres/tactical`), `Turn-based strategy (TBS)` (`https://www.igdb.com/genres/turn-based-strategy-tbs`), `Visual Novel`.
- **Taxonomy limitation for Catalog:** IGDB separates `Action`, `Party`, `Sandbox`, `Business`, `4X (explore, expand, exploit, and exterminate)`, `Educational`, `Stealth`, `Survival`, and `Warfare` into **Themes** (22 total) rather than **Genres**. It lacks dedicated Genre buckets for `Party Game`, `Word Game`, `Management`, `Automation`, `Tower Defense`, or `First-Person Shooter`.

### 1.3 MobyGames (`mobygames.com`)

Verified from `https://www.mobygames.com/genre/` (note `https://www.mobygames.com/attributes/list/` returns an error page; technical attributes live at `https://www.mobygames.com/attributes/tech-specs/`).

- **15 Orthogonal Facets:** `Basic Genres`, `Perspective`, `Visual Presentation`, `Art Style`, `Pacing`, `Gameplay`, `Interface/Control`, `Sports Themes`, `Educational Categories`, `Vehicular Themes`, `Setting`, `Narrative Theme/Topic`, `Add-on`, `Special Edition`, `Other Attributes`.
- **14 Basic Genres:** `Action`, `Add-on`, `Adventure`, `Compilation`, `Educational`, `Gambling`, `Idle`, `Puzzle`, `Racing / Driving`, `Role-playing (RPG)`, `Simulation`, `Special edition`, `Sports`, `Strategy / tactics` (`https://www.mobygames.com/genre/strategy/`).
- **4 Pacing Attributes:** `Meditative / Zen`, `Persistent`, `Real-time` (`https://www.mobygames.com/genre/real-time/`), `Turn-based` (`https://www.mobygames.com/genre/turn-based/`).
- **Relevant Gameplay Attributes:** `Real-time strategy (RTS)` (`https://www.mobygames.com/genre/rts/`), `Real-time tactics (RTT)` (`https://www.mobygames.com/genre/real-time-tactics-rtt/`), `Turn-based strategy (TBS)` (`https://www.mobygames.com/genre/tbs/`), `Turn-based tactics (TBT)` (`https://www.mobygames.com/genre/turn-based-tactics-tbt/`), `Tower defense` (`https://www.mobygames.com/genre/tower-defense/`), `Shooter`, `Arcade`, `Roguelike`, `City building / construction simulation`, `Managerial / business simulation`, `Party game`, `Cards / tiles`, `Word construction`.

### 1.4 itch.io (`itch.io/games`)

Verified from the **Genre** filter sidebar on `https://itch.io/games` and `/games/tag-*` directories.

- **18 Genre Sidebar Items (11 native `/genre-*` slugs + 7 `/tag-*` slugs):**
  `Action` (`/genre-action`), `Adventure` (`/genre-adventure`), `Card Game` (`/tag-card-game`), `Educational` (`/tag-educational`), `Fighting` (`/tag-fighting`), `Interactive Fiction` (`/tag-interactive-fiction`), `Platformer` (`/genre-platformer`), `Puzzle` (`/genre-puzzle`), `Racing` (`/tag-racing`), `Rhythm` (`/tag-rhythm`), `Role Playing` (`/genre-rpg`), `Shooter` (`/genre-shooter`), `Simulation` (`/genre-simulation`), `Sports` (`/genre-sports`), `Strategy` (`/genre-strategy`), `Survival` (`/tag-survival`), `Visual Novel` (`/genre-visual-novel`), `Other` (`/genre-other`).
- **Relevant Community Tags:** `Real time strategy` (`/games/tag-real-time-strategy`, 6,030 results; `/games/tag-rts` redirects here), `Tower Defense` (`/games/tag-tower-defense`, 18,218 results), `Automation` (`/games/tag-automation`, 2,116 results), `Arcade` (`/games/tag-arcade`, 114,078 results), `Word game` (`/games/tag-word-game`, 3,635 results), `party-game` (`/games/tag-party-game`, 6,053 results), plus uncurated lowercase `real-time-tactics` (34 results) and `turn-based-tactics` (41 results).

---

## 2. Case Study: Wire Report (`Real-Time Strategy` vs. `Real-Time Tactics` vs. `"Real-Time Tactical Strategy"`)

### 2.1 Direct Negative Verification of `"Real-Time Tactical Strategy"`

Checked live across all four primary taxonomies on 2026-12-15:

| Taxonomy | Verification Result | Observed Evidence |
|---|---|---|
| **Steam Store** | **Absent** | Not among the 429 official tags at `https://store.steampowered.com/tag/browse/` or the Categories menu; `https://store.steampowered.com/tags/en/Real-Time%20Tactical%20Strategy/` redirects to `https://store.steampowered.com/`. |
| **IGDB** | **Absent** | Not among the 23 official Genres or 22 official Themes on `https://www.igdb.com/advanced_search`; `https://www.igdb.com/genres/real-time-tactical-strategy` returns HTTP 404. |
| **itch.io** | **Absent** | Absent from the Genre sidebar and curated tags; `https://itch.io/games/tag-real-time-tactical-strategy` returns `0 results`. |
| **MobyGames** | **Absent** | Absent across all 15 taxonomy facets on `https://www.mobygames.com/genre/`. |

The phrase `"Real-Time Tactical Strategy"` comes solely from *Wire Report*'s internal documentation (`wire-report/README.md` line 81 and `wire-report/GLOSSARY.md` line 3).

### 2.2 `Real-Time Strategy` vs. `Real-Time Tactics` Against *Wire Report*'s Mechanics

Standard industry taxonomies (Steam, IGDB, MobyGames) split real-time command games along one boundary:
- **Real-Time Strategy (RTS):** Combines real-time unit/combat control with **base building, production structures, tech/expansion upgrades, and a continuous resource economy**.
- **Real-Time Tactics (RTT):** Focuses on tactical troop positioning, cover, sightlines, and abilities using a fixed or pre-allocated force **without base building or resource harvesting/economy**.

Inspecting `wire-report/GLOSSARY.md` shows *Wire Report* explicitly models both base building and continuous resource economy:
- **Base building & expansion:** A permanent **Tactical Operations Center** (`TOC`) anchors a constructible **Home Wire** perimeter that expands via **Perimeter Expansion** upgrades (`GLOSSARY.md` lines 53–71). Players stake and construct four specialist **Shelter** types (**Readiness**, **Recon & Electronic Warfare**, **Heavy Weapons**, **Overwatch Tower**) with **Auto-Build** and **Waiting for Supply** queues (`lines 73–119`).
- **Continuous economy vs. field commitment:** Each **Shelter** alternates between **Working** (internally generating continuous **Supply** and **Victory**) and **Committed** (stepping onto the battlefield as a four-person **Fireteam**, halting internal output) (`lines 93–108`).
- **Tactical combat layer:** **Committed** Fireteams use directional cover, **Overwatch**, **Signal Jamming**, and indirect-fire counterplay (**Spotted Mortar Fire**) to contest **Relays**.

Just like *Company of Heroes* (classified under `Real-Time Strategy` on Steam and IGDB due to base construction and territory/resource economy paired with tactical squad cover), *Wire Report*'s defining loop is the macro-economy-versus-combat tradeoff (`Working` vs. `Committed` plus `Home Wire` construction). Its canonical **Catalog** **Genre** is **`Real-Time Strategy`**.

---

## 3. Candidate 16-Game Genre Mapping

| Game | Origin | Current Label | Proposed **Genre** | Steam Reference | Gameplay Basis (Repo Primary Source) |
|---|---|---|---|---|---|
| **Sunset Claim** | Local Slice | *(none)* | `Tower Defense` | `/category/tower_defense/` | Explore a 7×7 island by day and build Palisades, Watchtowers, and Braziers to defend the Campfire against night raids (`src/sunset-claim/GLOSSARY.md`, `island.ts`). |
| **Supply Line** | Local Slice | *(none)* | `Real-Time Strategy` | `/category/strategy_real_time/` | Spend continuous Supply to build Mills, train Skirmishers/Vanguards, fortify, hold Milepost Flags, and destroy the rival Keep (`src/supply-line/GLOSSARY.md`). |
| **Ice Cut** | Local Slice | *(none)* | `Arcade` | Tag `Arcade` (ID 1773) | Real-time Qix-style line-slicing on frozen ponds to catch fish and draft Pond Perks while dodging Pike and Muskie (`src/ice-cut/GLOSSARY.md`, `simulation.ts`). |
| **Order Ledger** | Local Slice | *(none)* | `City Builder` | `/category/strategy_cities_settlements/` | Spend limited Orders to place spatial Producers & Multipliers on a 5×5 seasonal Valley grid to hit escalating Harvest quotas (`src/order-ledger/GLOSSARY.md`). |
| **Rift Blade** | Local Slice | *(none)* | `Action Roguelike` | `/category/action_rogue_like` | Dash-slice, parry, and throw/catch blades across 7 Arena Rounds with stacking Relic drafts between rounds (`src/rift-blade/GLOSSARY.md`). |
| **Crown & Frontier** | Local Slice | *(none)* | `Real-Time Strategy` | `/category/strategy_real_time/` | Single-screen 1v1 RTS with Villager resource gathering, Barracks/Range-Stable construction, 3-unit Counter Triangle, and Sacred Shrines (`src/crown-and-frontier/GLOSSARY.md`). |
| **Deep Vein** | Local Slice | *(none)* | `First-Person Shooter` | `/category/action_fps/` | First-person Pointer Lock cavern combat with Pulse Carbine & Scattergun, AI Director waves, Core Vein mining, and extraction (`src/deep-vein/GLOSSARY.md`, `README.md`). |
| **Beltline** | Local Slice | *(none)* | `Automation` | `/category/automation` | Place Extractors, Belts, Splitters, Processors, and Overclock Beacons to route ore and fulfill timed Contracts (`src/beltline/GLOSSARY.md`). |
| **Breach Line** | Local Slice | *(none)* | `Turn-Based Tactics` | Tag `Turn-Based Tactics` (ID 14139) | Deterministic 8×8 grid squad tactics with telegraphed Swarm Intents, push/pull positioning, and shared Grid Integrity (`src/breach-line/GLOSSARY.md`). |
| **Watchfires** | Local Slice | *(none)* | `Real-Time Strategy` | `/category/strategy_real_time/` | 1v1 real-time hex signal-fire territory and Fuel economy duel contesting Beacon Hills and Feats across connected Links (`src/watchfires/GLOSSARY.md`). |
| **Wire Report** | External | `Strategy` | `Real-Time Strategy` | `/category/strategy_real_time/` | Construct Shelters inside the Home Wire and balance Working Supply output vs. Committed Fireteams contesting Relays (`wire-report/GLOSSARY.md`). |
| **Clowder & Crest** | External | `Management` | `Management` | Tag `Management` (ID 12472) | Recruit cats, manage morale/beds/reputation, run guildhall rooms, and complete town jobs (`clowder-and-crest/README.md`). |
| **Thereish** | External | `Word game` | `Word Game` | Tag `Word Game` (ID 24003) | Multiplayer word-bridging party game graded for semantic closeness by an LLM (`thereish/README.md`). |
| **The Channel Zero News** | External | `Party game` | `Party Game` | Tag `Party Game` (ID 7178) | Live partner-script writing and teleprompter newsroom performance for rooms of players (`channel-zero-news/README.md`). |
| **Clave** | External | `Co-op cards` | `Card Game` | Tag `Card Game` (ID 1666) | Cooperative two-player salsa card game playing Moves, Positions, and Flourishes (`clave/README.md`). |
| **Princess Rosie** | External | `Flying adventure` | `Adventure` | `/category/adventure/` | Gentle one-button storybook flight across Sicily collecting seven Birthday Stars (`princess-rosie/README.md`). |

---

## 4. Primary-Source Tech Stack Audit (All 16 Catalog Games)

Every entry below was verified directly in each game's source tree (`package.json`, `mix.exs`, `Cargo.toml`, `index.html`, and entry modules), omitting shared repo tooling (`Vite`, `TypeScript`, `Web Audio` / `Slice Kit`) so only distinguishing technologies remain:

| Game | Primary Source Observed | Full Verified Tech Stack | Proposed **Tech Stack** (1–3 chips) |
|---|---|---|---|
| **Deep Vein** | `src/deep-vein/main.ts`, `package.json` | Three.js `0.187.0` (WebGL 2 + Pointer Lock), TypeScript, Vite, Web Audio | `Three.js` |
| **Beltline** | `src/beltline/main.ts`, `render.ts` | HTML5 2D Canvas (`sizeCanvas`), TypeScript, Vite, Web Audio | `2D Canvas` |
| **Breach Line** | `src/breach-line/breach-line.ts`, `board-view.ts` | HTML5 2D Canvas (`sizeCanvas`), TypeScript, Vite, Web Audio | `2D Canvas` |
| **Crown & Frontier** | `src/crown-and-frontier/main.ts`, `renderer.ts` | HTML5 2D Canvas (`sizeCanvas`), TypeScript, Vite, Web Audio | `2D Canvas` |
| **Rift Blade** | `src/rift-blade/main.ts`, `render.ts` | HTML5 2D Canvas (`sizeCanvas`), TypeScript, Vite, Web Audio | `2D Canvas` |
| **Supply Line** | `src/supply-line/main.ts`, `renderer.ts` | HTML5 2D Canvas (`sizeCanvas`), TypeScript, Vite, Web Audio | `2D Canvas` |
| **Sunset Claim** | `src/sunset-claim/main.ts`, `render.ts` | HTML5 2D Canvas (`sizeCanvas`), TypeScript, Vite, Web Audio | `2D Canvas` |
| **Ice Cut** | `src/ice-cut/main.ts`, `renderer.ts` | HTML5 2D Canvas (`sizeCanvas`), TypeScript, Vite, Web Audio | `2D Canvas` |
| **Watchfires** | `src/watchfires/main.ts`, `render.ts` | HTML5 2D Canvas (`sizeCanvas`), TypeScript, Vite, Web Audio | `2D Canvas` |
| **Order Ledger** | `src/order-ledger/index.html`, `main.ts` | Semantic HTML/CSS Grid DOM (`div#valley`), TypeScript, Vite, Web Audio | `HTML/CSS` |
| **Wire Report** | `wire-report/package.json`, `README.md` | Three.js `0.187.0`, TypeScript, Vite, Node.js daemon, WebSockets (`ws`), SQLite | `Three.js`, `WebSockets` |
| **Clowder & Crest** | `clowder-and-crest/package.json`, `README.md` | Phaser `3.80.1`, HTML/CSS UI overlays, TypeScript, Vite, Capacitor (Android/iOS) | `Phaser 3`, `Capacitor` |
| **Thereish** | `thereish/mix.exs`, `README.md` | Elixir `~> 1.17`, Phoenix LiveView `~> 1.2.0`, PostgreSQL (`postgrex`), Tailwind/esbuild, LLM grading | `Elixir`, `LiveView`, `LLM` |
| **The Channel Zero News** | `channel-zero-news/Cargo.toml`, `README.md` | Rust (2021), Axum `0.7` (`ws`), Tokio, WebSockets, PostgreSQL (`sqlx`), static SPA | `Rust`, `Axum`, `WebSockets` |
| **Clave** | `clave/packages/*/package.json`, `README.md` | React `19.2.7`, Tailwind CSS, Zustand, TypeScript, Hono `4.12.30`, WebSockets (`ws`), SQLite (`better-sqlite3`) | `React`, `Hono`, `WebSockets` |
| **Princess Rosie** | `princess-rosie/apps/web/package.json`, `README.md` | Phaser `4.2.1`, TypeScript, Vite, `vite-plugin-pwa` (offline PWA caching), Web Audio | `Phaser 4`, `PWA` |
