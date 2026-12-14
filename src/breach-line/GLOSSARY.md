# Breach Line

A deterministic 8x8 squad tactics **Genre Slice** where three squad units hold a line of **Relay Nodes** against a **Swarm** that shows its **Intents** a turn ahead.

## Language

**Encounter**:
One seeded 8x8 battle of at most six turns, won by neutralizing the **Swarm** or holding the line through the last turn, and lost when **Grid Integrity** or the **Squad** runs out.
_Avoid_: Level, map, mission, battle

**Squad**:
The player's fixed three units: the Vanguard, the Marksman and the Tactician. Each may move once and then use one ability per turn.
_Avoid_: Team, party, heroes

**Swarm**:
The opposing units, each an archetype (Skitter, Ram, Spitter) with one attack and a lean toward the **Squad** or the **Relay Nodes**.
_Avoid_: Enemies, aliens, mobs

**Relay Node**:
A stationary objective tile. Every hit on one costs 1 **Grid Integrity**, however hard the blow.
_Avoid_: Building, tower, objective, base

**Grid Integrity**:
The pool every **Relay Node** shares. At zero the **Run** ends.
_Avoid_: Health, power, lives

**Intent**:
A **Swarm** unit's announced next attack: a direction fixed when the unit stops moving and resolved on End Turn from wherever the unit then stands.
_Avoid_: Plan, telegraph, threat

**Bump**:
The 1 bonus damage both sides take when a push is blocked by a unit, **Cover** or a **Relay Node**. A ledge or the board edge bumps only the unit pushed.
_Avoid_: Collision damage, crash, knockback damage

**Cover**:
A destructible 2 HP barrier that stops moves, pushes and shots.
_Avoid_: Wall, crate, barricade

**Hazard**:
A pit, which neutralizes any unit pushed in, or fire, which burns 1 when a unit lands in it.
_Avoid_: Trap, obstacle

**Undo Move**:
Taking back the latest move, available until an ability or End Turn commits it.
_Avoid_: Rewind, take back, reset
