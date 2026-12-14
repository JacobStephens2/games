# Graduate Round 1 Games into Vite + TypeScript Slice Kit

We are migrating the four Round 1 games (*Sunset Claim*, *Ice Cut*, *Supply Line*, and *Order Ledger*) out of the untyped zero-build `prototypes/` harness into the Vite + TypeScript workspace and shared `src/kit/` (`Seed`, `Audio` including promoted `playNotes`/`playPluck`, `Adaptive Stem` player, `createStepper`, HiDPI `sizeCanvas`, unified `← Catalog` Run HUD, `Share Card`, and touch-only notice), preserving their exact live URLs (`/sunset-claim/`, `/ice-cut/`, `/supply-line/`, `/order-ledger/`) and retiring `prototypes/` once all four graduate.

## Considered Options

- Keeping ADR-0001's dual-harness split (leaving Round 1 in zero-build JS under `prototypes/` copied verbatim into `dist/` and duplicating UX fixes across two harnesses — we did this initially, and dropped it because it caused visible UX/input/Share Card drift, kept `All prototypes` terminology alive against `GLOSSARY.md`, and prevented *Ice Cut* and *Supply Line* from sharing `createStepper`, `sizeCanvas`, TypeScript, and Vitest)
- Rebuilding each Round 1 game at a brand-new URL (rejected: breaks existing shared WhatsApp `?seed=` links)

## Consequences

- `vite.config.ts` and `scripts/deploy.sh` must support incremental per-game graduation (only copying unmigrated Round 1 directories while a game is still in `prototypes/`, then removing the verbatim-copy requirement and `prototypes/` entirely once all four live under `src/`).
- Round 1's richer Web Audio helpers (`playNotes`, `playPluck`) move into `src/kit/audio.ts` alongside the new `src/kit/music.ts` adaptive stem player so migrated games do not lose audio richness.
- All nine local games converge on one TypeScript + Vitest + Playwright + `← Catalog` architecture.
