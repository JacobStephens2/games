# Glossary Map

## Contexts

- [Portfolio](./GLOSSARY.md): Shared language for the unified **Catalog**, **Genre Slices**, **Input Profiles**, **Seeds**, **Runs**, and **Share Cards**
- [Order Ledger](./prototypes/order-ledger/GLOSSARY.md): 5x5 seasonal valley-building prototype built around shared Orders, adjacency synergies, and escalating Quotas
- [Beltline](./src/beltline/GLOSSARY.md): 2D factory-throughput **Genre Slice** built around finite **Ore Veins**, Belts, Processors, and a central Hub clearing Contracts
- [Breach Line](./src/breach-line/GLOSSARY.md): Deterministic 8x8 squad tactics Genre Slice built around three-Encounter Operations, a three-unit Squad, Swarm Intents, Perk Drafts, and Relay Nodes sharing Grid Integrity
- [Crown & Frontier](./src/crown-and-frontier/GLOSSARY.md): Single-screen 2D Canvas 1v1 RTS **Genre Slice** built around symmetric **Choke Ramps**, three **Sacred Shrines**, a three-unit **Counter Triangle**, and a seeded rival whose **AI Tendency** (**Rush**, **Boom**, or **Tech**) shows through its **Signature Building**

*(Round 1 prototypes—Sunset Claim, Supply Line, and Ice Cut—and each remaining **Genre Slice**—Deep Vein and Rift Blade—add context glossaries lazily under their own directories as their in-game terminology crystallizes.)*

## Relationships

- **Portfolio → Genre Slices**: Every **Genre Slice** inherits **Seed**, **Run**, **Input Profile**, and **Share Card** semantics while owning its own in-game domain language.
- **Catalog → Round 1 Prototypes & Genre Slices**: The unified **Catalog** surfaces both the preserved Round 1 games and the new **Genre Slices** without coupling their internals.
- **Shared Prototype Harness → Round 1 Prototypes**: The four Round 1 prototypes remain independent static games consuming the Round 1 shared zero-build harness.
