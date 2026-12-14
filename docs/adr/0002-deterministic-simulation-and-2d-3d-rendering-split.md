# Deterministic Simulation and 2D/3D Rendering Split

Every **Genre Slice** separates a pure, deterministic fixed-timestep (`dt = 1/60` with a clamped frame-time accumulator and seeded PRNG) simulation from its renderer, and we standardize on 2D HTML5 Canvas for four slices (*Beltline*, *Breach Line*, *Crown & Frontier*, *Rift Blade*) while deliberately using Three.js WebGL + Pointer Lock for *Deep Vein*, where first-person cavern darkness, sightlines, and throwable flares are central to the genre fantasy.

## Considered Options

- Using 2D Canvas across all five slices, including a top-down *Deep Vein* shooter (rejected: misses the first-person spatial darkness and exploration feel of *Deep Rock Galactic* / *Left 4 Dead 2* when 3D genuinely serves the slice)
- Using Three.js 3D across all slices (rejected: 3D cameras and asset pipelines add cost while hurting orthographic legibility in factory grids, squad tactics, RTS, and sharp-hitbox brawlers)

## Consequences

- Pure fixed-`dt` simulation modules stay fast and deterministic in Vitest across 60Hz/120Hz/144Hz displays.
- A turn-based slice such as *Breach Line* steps its pure simulation once per player command instead of through the `dt = 1/60` accumulator. It keeps the rest of this decision: a seeded, deterministic simulation split from its renderer and tested in Vitest without a browser. (Amended 2026-12-14, #61.)
- *Deep Vein* must explicitly handle browser Pointer Lock and WebGL edge cases: absorbing the `Esc`-unlock re-lock cooldown in its pause UI, retrying `requestPointerLock` without `unadjustedMovement` on `NotSupportedError`, recovering via `webglcontextlost`/`webglcontextrestored`, and showing a polite laptop-required notice on touch/iOS browsers lacking Pointer Lock.
