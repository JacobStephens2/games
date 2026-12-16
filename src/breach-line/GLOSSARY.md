# Breach Line

A deterministic 8x8 squad tactics **Genre Slice** where three squad units hold a line of **Relay Nodes** against a **Swarm** that shows its **Intents** a turn ahead, across a three-**Encounter** **Operation**.

## Language

**Operation**:
The three **Encounters** of one **Run**, each against a bigger **Swarm** than the last. **Grid Integrity**, the **Squad**'s HP and its losses carry from one **Encounter** to the next. Winning the third wins the **Run**, and losing any one loses it.
_Avoid_: Campaign, mission, gauntlet

**Encounter**:
One seeded 8x8 battle of at most six turns, won by neutralizing the **Swarm** or holding the line through the last turn, and lost when **Grid Integrity** or the **Squad** runs out.
_Avoid_: Level, map, mission, battle

**Squad**:
The player's fixed three units: the Vanguard (Shield Bash), the Marksman (Line Shot) and the Tactician (Swap, Pull, Deploy Cover). Each may move once and then use one ability per turn. A unit neutralized in one **Encounter** stays down for the rest of the **Operation**.
_Avoid_: Team, party, heroes

**Swarm**:
The opposing units, each an archetype (Skitter, Ram, Spitter) with one attack and a lean toward the **Squad** or the **Relay Nodes**.
_Avoid_: Enemies, aliens, mobs

**Relay Node**:
A stationary objective tile. Every hit on one costs 1 **Grid Integrity**, however hard the blow.
_Avoid_: Building, tower, objective, base

**Grid Integrity**:
The pool every **Relay Node** shares across the whole **Operation**. At zero the **Run** ends.
_Avoid_: Health, power, lives

**Intent**:
A **Swarm** unit's announced next attack: a direction fixed when the unit stops moving and resolved on End Turn from wherever the unit then stands.
_Avoid_: Plan, telegraph, threat

**Bump**:
The 1 bonus damage both sides take when a push or a Pull is blocked by a unit, **Cover** or a **Relay Node**. A ledge or the board edge bumps only the unit moved.
_Avoid_: Collision damage, crash, knockback damage

**Cover**:
A destructible 2 HP barrier that stops moves, pushes and shots.
_Avoid_: Wall, crate, barricade

**Friendly Fire**:
Harm a squad command would do to the **Squad** itself: a Line Shot or Shield Bash into an ally, a **Bump** against one, or an ally pushed, pulled, swapped or moved into a **Hazard**. The board rings the allies at risk, and the command waits for the player to confirm it.
_Avoid_: Team damage, self-damage

**Hazard**:
A pit, which neutralizes any unit pushed or pulled in, or fire, which burns 1 when a unit lands in it.
_Avoid_: Trap, obstacle

**Undo Move**:
Taking back the latest move, available until an ability or End Turn commits it.
_Avoid_: Rewind, take back, reset

**Perk**:
A lasting squad bonus, drafted between Encounters, that holds for the rest of the **Operation**. Each adds a fixed bonus to one stat or ability: push distance, Line Shot damage, ability range, move, HP or **Cover** charges.
_Avoid_: Upgrade, power-up, relic, buff

**Perk Draft**:
The choice of one **Perk** from three the **Seed** offers after each **Encounter** won, except the last. A **Perk** already drafted is not offered again.
_Avoid_: Shop, reward screen, level-up

**Playback**:
The board showing what a command or End Turn did, one event after another, once the **Encounter** has already changed: a Line Shot streaks to its target, a Shield Bash lunges, each **Intent** resolves in order and the **Swarm** then advances. Any press or key skips to its end, and with reduced motion there is none.
_Avoid_: Animation, replay, cutscene

## Sound

**Calm Stem**:
The synth and pad layer of a Breach Line soundtrack, heard while the line holds.
_Avoid_: Quiet track, ambient music

**Intense Stem**:
The full mix of a Breach Line soundtrack, with drums and bass. It takes over when **Grid Integrity** falls to half, in the last two turns of an **Encounter**, and for the whole final **Encounter**. Runs alternate between two takes, each with its own Calm Stem and Intense Stem.
_Avoid_: Battle music, danger track

