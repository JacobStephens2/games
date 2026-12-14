# Vite + TypeScript Multi-Slice Workspace and Round 1 Preservation

We are building the five new **Genre Slices** in a fresh Vite + TypeScript multi-page workspace with a razor-thin shared Slice Kit on `main` (providing TypeScript, Three.js bundling, Vitest, and independent per-slice engines), while keeping the four Round 1 prototypes (`Sunset Claim`, `Supply Line`, `Ice Cut`, `Order Ledger`) and their zero-build harness untouched in `prototypes/` and copying them verbatim into the built output (`dist/`) so `fun.stephens.page` hosts all nine games under one **Catalog** with zero broken URLs and zero runtime coupling.

## Considered Options

- Extending the Round 1 zero-build ES-module tree under `prototypes/` directly (rejected: blocks Three.js/WebGL bundling and TypeScript typing across five diverse genres)
- Overwriting `/var/www/fun.stephens.page/` with only the five new slices and archiving Round 1 to a branch or subpath (rejected: breaks existing shared WhatsApp links and removes the four live games from the landing page)

## Consequences

- Each **Genre Slice** owns its own simulation, rendering, and tests independently, consuming only the thin Slice Kit in `src/kit/`: Seed, Audio, fixed-timestep loop, HiDPI canvas sizing, the Run HUD with replay and fresh-Seed controls, Share Card, and the touch-only check with its Laptop + Mouse notice. The HiDPI helper came from #39 and the Run HUD from #53, both asked for by #33; the touch-only notice joined under #70 once three slices had copied it; anything a Genre Slice wants beyond this list stays in the slice until a second slice needs it.
- Build and deploy scripts must copy the Round 1 static directories (`/sunset-claim/`, `/supply-line/`, `/ice-cut/`, `/order-ledger/`, `/shared/`) into `dist/` verbatim without rewriting their internal asset paths.
