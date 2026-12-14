# Beltline

A 2D factory-throughput **Genre Slice** where a **Run** routes finite ore from **Ore Veins** into a central **Hub** to clear **Contracts**.

## Language

**Hub**:
The 2×2 building at the centre of the grid that takes every item delivered to it and counts those the current **Contract** asks for. This is the Beltline building only; the Portfolio's landing page is the **Catalog**.
_Avoid_: Base, core, depot, sink

**Ore Vein**:
A grid tile holding a finite count of Iron Ore, Copper Ore or Coal, laid out by the **Seed**.
_Avoid_: Deposit, node, patch, resource tile

**Extractor**:
A building placed on an **Ore Vein** that mines one ore at a time and pushes it out of the side it faces.
_Avoid_: Miner, drill, harvester

**Belt**:
A building that carries one item across its tile toward the side it faces. Drag-painting a line of Belts turns each corner toward the next tile.
_Avoid_: Conveyor, track, pipe

**Splitter**:
A building that takes items through its back and hands them in turn to each connected side: left, front, right.
_Avoid_: Sorter, junction, balancer

**Processor**:
A building that consumes a recipe's inputs and pushes the crafted item out of the side it faces.
_Avoid_: Smelter, furnace, assembler, factory

**Overclock Beacon**:
A building that boosts the **Extractors** and **Processors** beside it.
_Avoid_: Booster, accelerator, tower

**Contract**:
A quota of one crafted item that the **Hub** must receive. Clearing the last Contract completes the **Run**.
_Avoid_: Order, quest, objective, level
