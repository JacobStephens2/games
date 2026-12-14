# Portfolio

Shared domain language for the **Catalog** and its multi-genre **Genre Slices**.

## Language

**Genre Slice**:
A self-contained, single-loop game capturing one genre's core fantasy in a short repeatable **Run**, built for **Horizontal Expansion** first.
_Avoid_: MVP, prototype, minigame, simple version

**Catalog**:
The landing showcase listing every playable **Genre Slice** and preserved Round 1 game alongside its target **Input Profile**.
_Avoid_: Hub, launcher, menu, arcade, index

**Input Profile**:
The device and control class a **Genre Slice** is designed around: `Laptop + Mouse`, `Phone`, or `Either`.
_Avoid_: Platform, control scheme, device mode

**Seed**:
A deterministic string or calendar date identifier that fixes procedural generation so every player using the same **Seed** faces the same **Run**.
_Avoid_: Code, map ID, daily challenge key

**Run**:
One complete three-to-ten-minute play session of a **Genre Slice** from start to victory or defeat under a specific **Seed**.
_Avoid_: Match, session, game, attempt

**Share Card**:
A compact plain-text summary of a completed **Run**—containing the game title, **Seed**, key outcome metrics, and direct seeded link—copied to share with friends.
_Avoid_: Score summary, result snippet, WhatsApp blurb

**Horizontal Expansion**:
Growing a **Genre Slice** by adding content modules (maps, factions, weapons, contracts, relics, mutators) inside its existing core loop rather than adding new macro subsystems.
_Avoid_: Content update, DLC, scaling out

**Vertical Expansion**:
Evolving a proven **Genre Slice** into a larger multi-system game, which normally requires structural re-architecture rather than additive layering.
_Avoid_: Full version, scaling up, sequel-in-place
