# Crown & Frontier

A single-screen 2D Canvas 1v1 RTS **Genre Slice** where a **Run** plays out across symmetric **Choke Ramps** and **Sacred Shrines** against a seeded rival with a readable **AI Tendency**.

## Language

**Sacred Shrine**:
One of three central sanctum objectives (North, Center, South) set on the frontier's **Choke Ramps**. Standing inside uncontested captures a **Sacred Shrine** in 5 seconds; rival presence contests and pauses it, and abandoning a partial capture decays it at half rate. Holding at least two uncontested **Sacred Shrines** advances that side's 90-second cumulative victory clock without resetting on loss.
_Avoid_: Control point, capture zone, flag, sacred site

**AI Tendency**:
The deterministic strategy personality - **Rush**, **Boom**, or **Tech** - selected for the rival from the **Seed**. Never named on the mid-**Run** HUD; read on the map through the rival's **Signature Building** and army mix, and revealed on the end-of-**Run** scorecard and **Share Card**.
_Avoid_: Difficulty, AI mode, archetype, script

**Rush**:
The aggressive **AI Tendency** that builds a **Forward Barracks**, keeps a lean 3-**Villager** economy, and floods early Spearmen toward the Center **Sacred Shrine**.
_Avoid_: Aggro, zerg, early push

**Boom**:
The economic **AI Tendency** that builds a **Field Mill** (`econDepot`) beside expansion Food, grows to 7 **Villagers**, and scales into Riders and Archers.
_Avoid_: Greed, eco, turtle

**Tech**:
The upgrade-focused **AI Tendency** that builds a **War Forge**, researches the **Steel Upgrade**, and fields upgraded Archers and Spearmen.
_Avoid_: Upgrade build, late game, forge build

**Signature Building**:
One of three AI-only structures - **Forward Barracks** (**Rush**), **Field Mill** (`econDepot`, **Boom**), or **War Forge** (`forge`, **Tech**) - built exclusively by the rival as a visible scouting tell on the fog-free map while keeping the player's own loop to **Keep**, **Barracks**, **Range**, and **Stable**.
_Avoid_: Special building, faction building, unique structure

**Keep**:
Each side's starting 750 HP fortress that trains **Villagers** (`Q`), rallies them to a chosen point or a Food or Gold node, and receives gathered resources. Razing the rival **Keep** wins the **Run** immediately (`Keep Raze`); losing both on the same tick ends in a `Mutual Keep Raze` draw.
_Avoid_: Town center, base, castle, HQ

**Rally Point**
The destination a training building gives each new unit when it finishes training. Select the building to see its gold flag and right-click to move it. The **Keep** can also assign new **Villagers** to gather from a resource node.

**Barracks**:
The pre-placed production footprint built with `B` (60 Food) that trains Spearmen (`W`). Razing it refunds queued units and leaves a rebuildable footprint.
_Avoid_: Infantry tent, camp

**Range**:
The pre-placed production footprint built with `N` (40 Food, 10 Gold) that trains Archers (`E`). Its queue and rally point are independent of the **Stable**.
_Avoid_: Archery hall

**Stable**:
The pre-placed production footprint built with `V` (45 Food, 15 Gold) that trains Riders (`R`). Both sides can train Riders and Archers at the same time and send them to separate rally points.
_Avoid_: Cavalry hall

**Counter Triangle**:
The three-unit combat matchup - Spearman > Rider > Archer > Spearman - where each combat unit deals at least double damage against its counter target (Spearman 2.2× vs. Rider, Archer 2.1× vs. Spearman, Rider 2.0× vs. Archer).
_Avoid_: Rock-paper-scissors, unit chart, hard counter

**Villager**:
The resource-gathering unit trained at the **Keep** (`Q`) that normally rallies onto Food or Gold nodes, carries 10 resources per trip back to the nearest **Keep** or **Field Mill**, and automatically switches to another node on depletion.
_Avoid_: Peasant, probe, worker, gatherer

**Choke Ramp**:
One of three paved crossings through the central frontier ridge where the **Sacred Shrines** sit, funneling armies across the 180°-symmetric map.
_Avoid_: Bridge, lane, pass, bottleneck

**Steel Upgrade**:
The **War Forge** research (80 Food, 60 Gold, 7.5 seconds) available to the **Tech** rival, granting +20% combat damage and +15% combat HP to its combat units and marking them with a golden aura.
_Avoid_: Blacksmith tech, armor buff, tier 2

**Attack-Move**:
An order (`A` + left-click) that marches selected units toward a destination while autonomously engaging any hostile unit or building encountered along the way.
_Avoid_: A-move, patrol, hunt

**Waypoint**
One numbered stop on a selected squad’s route. Holding Shift while issuing orders appends them. Each unit finds its way to its next formation position after finishing its current order.

**Pause**
Stops the skirmish clock for both sides while leaving selection and orders available. Use the Pause button, P or Space to pause and resume.

**Muster Stem**:
The melodic layer of a Crown & Frontier soundtrack, without drums or bass. It plays while the frontier is quiet.
_Avoid_: Calm track, peace music

**Clash Stem**:
The full mix of a Crown & Frontier soundtrack, with drums and bass added. It takes over while either side's **Sacred Shrine** victory clock runs, and for a few seconds after any blow, fall, or attack on a **Keep**. Runs alternate between two takes, each with its own Muster Stem and Clash Stem.
_Avoid_: Battle music, combat track

**Surrender**:
The player conceding a **Run** on the spot, from the HUD's Surrender button or `Shift+S`. The first press only arms it ("Confirm?" for 4 seconds, `Escape` cancels); the second press ends the **Run** as a defeat whose `Ended By` reads `Surrender`. The scorecard heads it "Surrendered" and the **Share Card** reads `Outcome: Defeat (Surrender)`; it never counts as a win.
_Avoid_: Forfeit, resign, quit, concede
