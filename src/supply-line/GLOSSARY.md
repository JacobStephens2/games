# Supply Line

A phone-first vertical 1D micro-RTS **Genre Slice** (`Either` **Input Profile**) played at 60Hz on a 2D HiDPI Canvas lane, where a **Run** contests three **Milepost Flags** along the road between the player's **Base** and the rival's **Keep**.

## Language

**Supply**:
The sole resource currency of a **Run**, starting at 90 and regenerating continuously at 60Hz up to a cap of 160. Base income is `+3/sec`, raised by `+2.5/sec` per **Mill** and `+2/sec` per owned **Milepost Flag**.
_Avoid_: Gold, mana, energy, credits, funds

**Mill**:
An economy order (hotkey `1`, max 3 per side) that permanently adds `+2.5/sec` **Supply** income at an escalating cost of 40, 60, and 80 **Supply**.
_Avoid_: Farm, refinery, generator, harvester

**Skirmisher**:
A fast, unarmored infantry unit (hotkey `2`, 25 **Supply**, 34 HP, speed `0.14/sec`) that captures **Milepost Flags** at double rate (0.8 seconds uncontested) and deals 2 melee / 2 siege damage per strike.
_Avoid_: Scout, runner, grunt, light infantry

**Vanguard**:
A heavy armored siege unit (hotkey `3`, 55 **Supply**, 108 HP, speed `0.085/sec`, `0.5` melee armor) that splashes adjacent enemies on melee strikes (4 primary + 1 splash damage) and breaks **Fortify** barricades and strongholds with 7 siege damage per strike.
_Avoid_: Tank, knight, brute, juggernaut

**Fortify**:
A defensive order (hotkey `4`, 35 **Supply**) that raises or repairs (at `<= 50%` HP) a 110 HP defensive barricade and rapid-fire turret on the side's forward-most owned **Milepost Flag**, or on its **Base**/**Keep** if no flag is held. The barricade intercepts siege attacks, blocks flag capture until destroyed, and fires at approaching units (6 damage vs. **Skirmisher**, 3 vs. **Vanguard**).
_Avoid_: Wall, tower, bunker, shield

**Milepost Flag**:
One of three neutral road objectives positioned at `25%`, `50%`, and `75%` along the lane. Holding a **Milepost Flag** grants `+2/sec` **Supply** income and advances the forward **Fortify** target.
_Avoid_: Control point, checkpoint, shrine, beacon

**Base**:
The player's 240 HP southern stronghold at lane position `0` where friendly units deploy. Losing the **Base** ends the **Run** in Defeat.
_Avoid_: HQ, nexus, town hall, camp

**Keep**:
The enemy commander's 240 HP northern stronghold at lane position `1` where rival forces deploy. Destroying the **Keep** ends the **Run** in Victory.
_Avoid_: Castle, citadel, fortress, enemy base

**Commander Tendency**:
One of three deterministic AI strategies selected by the **Seed** - **Rush** (two early **Skirmishers**, then **Fortify**), **Boom** (two opening **Mills** into heavy **Vanguards**), or **Turtle** (a **Skirmisher** to claim a **Milepost Flag**, then **Fortify** and **Vanguards** to hold it) - revealed on the end-of-**Run** scorecard. Keeping a **Fortify** up behind **Vanguards** counters Rush, one **Skirmisher** ahead of **Vanguards** counters Boom, and two **Mills** before **Vanguards** counter Turtle.
_Avoid_: Difficulty, AI mode, personality, script

**Scouting**:
How the commander answers the lane after its opening. Four purchases in five it raises **Fortify** once a player unit passes the first **Milepost Flag**, unless player units already stand where the barricade would go, and buys **Vanguards** while the player's army is worth more. Otherwise it follows its **Commander Tendency**.
_Avoid_: Cheating, rubber-banding, difficulty scaling

**Calm Stem**:
The melodic layer of a Supply Line soundtrack, heard until the fighting reaches a stronghold.
_Avoid_: Quiet track, ambient music

**Intense Stem**:
The full march of a Supply Line soundtrack, with field drums and bass. It takes over once the **Base** or **Keep** is struck, or the rival holds two **Milepost Flags**. Runs alternate between two takes, each with its own Calm Stem and Intense Stem.
_Avoid_: Battle music, combat track
