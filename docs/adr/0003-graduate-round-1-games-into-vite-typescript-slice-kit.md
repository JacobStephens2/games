# Graduate Round 1 Games into Vite + TypeScript Slice Kit

The four Round 1 games (*Sunset Claim*, *Ice Cut*, *Supply Line*, and *Order Ledger*) use the Vite + TypeScript workspace and shared `src/kit/` (`Seed`, `Audio` including promoted `playNotes`/`playPluck`, `Adaptive Stem` player, `createStepper`, HiDPI `sizeCanvas`, unified `← Catalog` Run HUD, `Share Card`, and touch-only notice). Graduation preserved their exact live URLs (`/sunset-claim/`, `/ice-cut/`, `/supply-line/`, `/order-ledger/`). The original zero-build harness was retired after all four graduated.

## Considered Options

- Keeping ADR-0001's dual-harness split (leaving Round 1 in zero-build JS under `prototypes/` copied verbatim into `dist/` and duplicating UX fixes across two harnesses — we did this initially, and dropped it because it caused visible UX/input/Share Card drift, kept `All prototypes` terminology alive against `GLOSSARY.md`, and prevented *Ice Cut* and *Supply Line* from sharing `createStepper`, `sizeCanvas`, TypeScript, and Vitest)
- Rebuilding each Round 1 game at a brand-new URL (rejected: breaks existing shared WhatsApp `?seed=` links)

## Consequences

- During graduation, Vite copied only the unmigrated games. With all four under `src/`, Vite builds the Catalog and all nine Genre Slices together. The deploy guard checks that artifact before mirroring it to the web root.
- Round 1's richer Web Audio helpers (`playNotes`, `playPluck`) move into `src/kit/audio.ts` alongside the new `src/kit/music.ts` adaptive stem player so migrated games do not lose audio richness.
- All nine local games converge on one TypeScript + Vitest + Playwright + `← Catalog` architecture.
