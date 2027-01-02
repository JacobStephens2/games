# Portfolio

Shared domain language for the **Catalog** and its multi-genre **Genre Slices**.

## Language

**Genre Slice**:
A self-contained, single-loop game capturing one genre's core fantasy in a short repeatable **Run**, built for **Horizontal Expansion** first.
_Avoid_: MVP, prototype, minigame, simple version

**Catalog**:
The landing showcase listing every playable **Genre Slice** and **External Game** alongside its **Genre**, **Tech Stack**, target **Input Profile**, **New** highlight band, and net **Vote** standing.
_Avoid_: Hub, launcher, menu, arcade, index

**External Game**:
A standalone game hosted outside this repository and linked from the **Catalog** alongside local **Genre Slices**.
_Avoid_: Off-site game, external link, third-party game

**Preview**:
A screenshot of a **Catalog** entry's gameplay shown on hover, keyboard focus, or activation of its Preview button. The cover uses a pixel illustration or a selected crop of the same screenshot. The **Preview** shows the full image.

**Catalog launch**:
One activation of a **Genre Slice** or **External Game** card in New or Play now, including Play from its **Preview**. The Catalog adds tracked game page loads from outside the Catalog to these clicks to break **Vote** ties in Play now.

**Vote**:
A player's thumbs-up or thumbs-down endorsement of a **Genre Slice** or **External Game**, used to rank the **Catalog** from highest to lowest net sentiment.
_Avoid_: Like, rating, upvote, score

**Feedback**:
A player's private short note on a **Genre Slice** or **External Game**, with an optional display name, for owner review. Players can send Feedback with or without a **Vote**.
_Avoid_: Comment, review, message

**Adaptive Stem**:
One synchronized instrument layer of a soundtrack—such as calm daytime melodies or intense night-raid percussion—that fades in or out with game state without losing the beat.
_Avoid_: Audio track, BGM layer, loop file

**Cue**:
A short synthesized feedback sound, built from Web Audio oscillator notes, that marks one game event such as an order confirmed, a hit landed or a fire lit.
_Avoid_: SFX, sound effect, beep, blip

**Sampled Cue**:
A generated or recorded audio clip that replaces a **Cue** for a physical or ambient sound such as a gunshot, impact, crackling fire or ambience bed. It falls back to its synthesized **Cue** when unavailable, and its source is recorded beside the file.
_Avoid_: SFX file, sample, sound asset

**Input Profile**:
The device and control class a **Genre Slice** is designed around: `Laptop + Mouse`, `Phone`, or `Either`.
_Avoid_: Platform, control scheme, device mode

**Genre**:
The single standard player-facing sub-genre assigned to a **Genre Slice** or **External Game** in the **Catalog**, drawn from a controlled Steam-aligned vocabulary.
_Avoid_: Category, tag, game type

**Tech Stack**:
The one to three defining runtime, rendering, backend, or AI technologies that characterize how a **Genre Slice** or **External Game** is built, surfaced in the **Catalog** without shared build boilerplate.
_Avoid_: Tech chip, tech badge, framework tag, stack pill

**Seed**:
A deterministic string or calendar date identifier that fixes procedural generation so every player using the same **Seed** faces the same **Run**.
_Avoid_: Code, map ID, daily challenge key

**Run**:
One complete three-to-ten-minute play session of a **Genre Slice** from start to victory or defeat under a specific **Seed**.
_Avoid_: Match, session, game, attempt

**Tutorial**:
A guided practice **Run** that teaches a **Genre Slice**'s orders by having the player give them. A **Tutorial** never counts for a **Share Card** or a **Vote** prompt.

**Tutorial Checklist**:
The short list of steps that guides a **Tutorial** or a player's first **Run**. Each step ticks off when the player does it.

**Share Card**:
A compact plain-text summary of a completed **Run**—containing the game title, **Seed**, key outcome metrics, and direct seeded link—copied to share with friends.
_Avoid_: Score summary, result snippet, WhatsApp blurb

**Horizontal Expansion**:
Growing a **Genre Slice** by adding content modules (maps, factions, weapons, contracts, relics, mutators) inside its existing core loop rather than adding new macro subsystems.
_Avoid_: Content update, DLC, scaling out

**Vertical Expansion**:
Evolving a proven **Genre Slice** into a larger multi-system game, which normally requires structural re-architecture rather than additive layering.
_Avoid_: Full version, scaling up, sequel-in-place
