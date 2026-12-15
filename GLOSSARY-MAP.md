# Glossary Map

## Contexts

- [Portfolio](./GLOSSARY.md): Shared language for the unified **Catalog**, **Genre Slices**, **External Games**, **Genres**, **Tech Stacks**, **Input Profiles**, **Seeds**, **Runs**, **Share Cards**, **Votes**, **Feedback**, **Adaptive Stems**, **Cues**, and **Sampled Cues**
- [Beltline](./src/beltline/GLOSSARY.md): 2D factory-throughput **Genre Slice** built around finite **Ore Veins**, Belts, Processors, and a central Hub clearing Contracts
- [Breach Line](./src/breach-line/GLOSSARY.md): Deterministic 8x8 squad tactics Genre Slice built around three-Encounter Operations, a three-unit Squad, Swarm Intents, Perk Drafts, and Relay Nodes sharing Grid Integrity
- [Crown & Frontier](./src/crown-and-frontier/GLOSSARY.md): Single-screen 2D Canvas 1v1 RTS **Genre Slice** built around symmetric **Choke Ramps**, three **Sacred Shrines**, a three-unit **Counter Triangle**, and a seeded rival whose **AI Tendency** (**Rush**, **Boom**, or **Tech**) shows through its **Signature Building**
- [Deep Vein](./src/deep-vein/GLOSSARY.md): First-person cavern extraction **Genre Slice** built around **Core Veins**, the **Drop Pod**, the swarm **Director** and its archetypes
- [Ice Cut](./src/ice-cut/GLOSSARY.md): Cut **Chunks** from three frozen **Ponds**, catch **Golden Fish** and draft **Pond Perks** while dodging **Pike** and **Muskie**
- [Order Ledger](./src/order-ledger/GLOSSARY.md): 5x5 seasonal valley-building **Genre Slice** built around a **Valley** of **Plots**, four shared **Orders** a **Season**, **Producer** and **Multiplier** adjacency, the **Harvest Cascade**, escalating **Quotas**, and drafted **Charters**
- [Rift Blade](./src/rift-blade/GLOSSARY.md): Seven **Arena Rounds**, the **Dash-Slice** and the **Relics** that stack across a **Run**.
- [Sunset Claim](./src/sunset-claim/GLOSSARY.md): Deterministic 7x7 island survival **Genre Slice** built around a **Campfire** held through five Nights: **Daylight** actions against the **Fog**, three structures (**Palisade**, **Watchtower**, **Brazier**), two raider archetypes (**Skirmisher**, **Ram**) at **Nightfall**, a **Dawn Boon** drafted at each dawn, and **Island Watch**, its soundtrack of a **Day Stem** and a **Night Stem**
- [Supply Line](./src/supply-line/GLOSSARY.md): Vertical 60Hz micro-RTS **Genre Slice** built around **Supply**, **Mills**, **Skirmishers**, armored **Vanguards**, **Fortify** barricades, **Milepost Flags**, **Base**, and **Keep**
- [Watchfires](./src/watchfires/GLOSSARY.md): 1v1 real-time hex signal-fire **Genre Slice** built around connected **Links**, three **Avenues** (**Hearth**, **Torch**, **Forge**), on-map **Crafts**, a posted **Guard**, **Beacon Hills**, and shared **Feats**

## Relationships

- **Portfolio → Genre Slices**: Every **Genre Slice** inherits **Seed**, **Run**, **Input Profile**, **Share Card**, **Vote**, **Feedback**, **Adaptive Stem**, **Cue**, and **Sampled Cue** semantics while owning its own in-game domain language.
- **Catalog → Genre Slices & External Games**: The **Catalog** links to local **Genre Slices** and **External Games**, with shared **Votes** and **Feedback**.
- **Round 1 → Slice Kit**: Sunset Claim, Ice Cut, Supply Line, and Order Ledger each use the Slice Kit implementation under `src/` and have the `Either` **Input Profile**.
