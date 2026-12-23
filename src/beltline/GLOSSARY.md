# Beltline

A 2D factory-throughput **Genre Slice** where a **Run** routes finite ore from **Ore Veins** into a central **Hub** to clear **Contracts**.

## Language

**Item**:
One unit carried between buildings: an ore mined from an **Ore Vein**, or something a **Processor** crafted, such as an Iron Plate or a Circuit.
_Avoid_: Resource, good, unit, product

**Recipe**:
The inputs a **Processor** consumes, the **Item** it crafts from them and how long the craft takes. The four Recipes are Iron Plate, Copper Wire, Circuit and Power Core.
_Avoid_: Blueprint, formula, conversion

**Hub**:
The 2×2 building at the centre of the grid that takes every **Item** delivered to it and counts those the current **Contract** asks for. This is the Beltline building only; the Portfolio's landing page is the **Catalog**.
_Avoid_: Base, core, depot, sink

**Ore Vein**:
A grid tile holding a finite count of Iron Ore, Copper Ore or Coal, laid out by the **Seed**.
_Avoid_: Deposit, node, patch, resource tile

**Obstacle**:
A grid tile nothing can be built on, laid out by the **Seed**.
_Avoid_: Rock, boulder, wall, hazard

**Extractor**:
A building placed on an **Ore Vein** that mines one ore at a time and pushes it out of the side it faces.
_Avoid_: Miner, drill, harvester

**Belt**:
A building that carries one **Item** across its tile toward the side it faces. Drag-painting a line of Belts turns each corner toward the next tile.
_Avoid_: Conveyor, track, pipe

**Splitter**:
A building that takes **Items** through its back and hands them in turn to each connected side: left, front, right.
_Avoid_: Sorter, junction, balancer

**Processor**:
A building that consumes its **Recipe**'s inputs and pushes the crafted **Item** out of the side it faces.
_Avoid_: Smelter, furnace, assembler, factory

**Overclock Beacon**:
A building that burns Coal to boost the **Extractors** and **Processors** on the eight tiles around it. It burns one Coal every four seconds while lit, whether or not they have work.
_Avoid_: Booster, accelerator, tower

**Boosted**:
How an **Extractor** or **Processor** reads while a lit **Overclock Beacon** is within reach: it works at double pace. Belts, Splitters and other Beacons gain nothing from one.
_Avoid_: Overclocked, buffed, sped up

**Stalled**:
How a building reads once the **Item** at its exit has waited four seconds for the next building to take it. After half a second it reads as congested.
_Avoid_: Jammed, blocked, clogged

**Contract**:
A quota of crafted **Items** that the **Hub** must receive. A real **Run** has three timed Contracts: Iron Plates, then Copper Wire and Circuits, then Power Cores. The first Contract begins with the first successful build. Clearing the last one ends the **Run** in Victory. The **Run** is lost out of time when a Contract falls due unfilled, and out of ore when the veins and the factory can no longer cover the Contracts. The **Tutorial** has one Contract with no deadline.
_Avoid_: Order, quest, objective, level

**Scorecard**:
How an ended **Run** is measured: Contracts cleared, simulated time played since the first build and the share of the **Seed**'s ore still in the veins.
_Avoid_: Score, rating, grade

**First-Run Checklist**:
The Slice Kit **Tutorial Checklist** in the **Contract** panel. It marks four milestones as they happen in any order: an **Extractor** stands on Iron Ore, Iron Ore enters a **Processor**, a **Processor** is set to the Iron Plate **Recipe**, and the **Hub** receives an Iron Plate. It hides on that first Iron Plate delivery and resets on a fresh **Run**. The accompanying hints end after the first counted **Item** or when the player skips the coaching. A Processor, **Splitter** or **Overclock Beacon** can take the place of a Belt, facing the way the Belt did.

**Tutorial**:
A guided practice **Run** offered on the first visit and available through the Tutorial button. Its fixed **Seed** has Iron Ore, Copper Ore and Coal near the **Hub**. The Tutorial Checklist reads the factory and ticks seven steps, from mining Iron Ore to filling the first **Contract**. Production runs without a deadline. Finishing offers a real **Run** on the player's **Seed**. The Tutorial has no **Share Card** or **Vote** prompt.
_Avoid_: Onboarding, guide, walkthrough

**Wasted**:
How the **Hub** reads an **Item** the current **Contract** does not count, such as raw ore. It takes the Item all the same, flashes red and says why under the Contract.
_Avoid_: Rejected, discarded, lost

## Sound

**Calm Stem**:
The pads, arpeggio and drone of a Beltline soundtrack, without its percussion, heard while the current **Contract** has 30 seconds or more left.
_Avoid_: Quiet track, ambient music

**Intense Stem**:
The full mix of a Beltline soundtrack, with its soft percussion added. It takes over in each **Contract**'s last 30 seconds. **Runs** rotate through three atmospheric takes, each with its own Calm Stem and Intense Stem.
_Avoid_: Panic music, timer track

**Factory Hum**:
The looping machine-hum ambience that plays under the music for the whole **Run**.
_Avoid_: Background noise, ambient loop
