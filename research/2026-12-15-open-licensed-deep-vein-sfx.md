# Open-Licensed Sound Effects to A/B Against Deep Vein's Generated Cues

*Compiled: 2026-12-15*
*Primary sources:* the Freesound sound pages listed below, each with its licence link (searched with Freesound's `license:"Creative Commons 0"` and `license:"Attribution"` filters); the OpenGameArt content pages listed below, each with its "License(s)" field; Kenney's [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds) and [Impact Sounds](https://kenney.nl/assets/impact-sounds) pack pages and the `License.txt` in each pack zip; the [Sonniss GDC Bundle licence](https://sonniss.com/gdc-bundle-license/); and the [Pixabay Content License summary](https://pixabay.com/service/license-summary/). Prompts for the generated cues come from `public/audio/deep-vein/cues.json`.
*Decision record:* [ADR 0005](../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md). A Freesound clip must be CC0, or CC-BY with a credit. NC is never allowed.

Fit notes are based on each sound's title, its author's description and its duration. **Nobody has listened to these yet.** The audition copies are in `/private/tmp/claude-501/s/508713078523/scratchpad/oss-candidates/<cue>/`, alongside `00-generated-elevenlabs-<cue>.mp3` for the A/B. Freesound copies are the public HQ previews (128 kbps MP3). The original WAV needs a free Freesound login to download. Those previews are fine for auditioning, but a shipped file should come from the original.

---

## Executive Synthesis

1. **Kenney packs are the cleanest match.** Both pages, and each zip's `License.txt`, say CC0 ("free to use in personal, educational and commercial projects"; credit optional). The clips are already trimmed for games and short (0.36–1 s). Impact Sounds even includes `impactMining_*` (0.8–1 s), which is the closest ready-made "mining tick". The catch is that they are generic: there is no drill whine, and the "laser" shots are thinner than the "zap + bass thump" prompt.
2. **On Freesound, the best character matches are CC0 designed layers that are longer than the target.** For example, SuperPhat's *ScifiHeavyBlasterShot* (1.67 s) is built from synth, shotgun and kick-drum layers, and matt_ratz's *Shattering Chandelier* runs 2.04 s. They will need a trim and fade to hit 0.5–1.5 s. That counts as editing, which CC0 allows freely.
3. **Real drill-into-rock is the weak spot.** CC0 drill recordings are long construction takes (6–20 s), and the most "burst-like" one (PatrickLieberkind, *Drilling Bursts*) is CC-BY 4.0. For `mining-tick`, the generated cue may well win, or a Kenney `impactMining` layered with a short grind (qubodup, CC0) could beat it.
4. **Sonniss and Pixabay are not a clean fit for this repo.** Sonniss GDC sounds are royalty-free and need no attribution. But the licence bars supplying them "as sound effects", including in an "asset pack", and bans AI training. This repo is **public** and ships raw files under `public/audio/`, so Sonniss sounds would be openly redistributed as standalone files. Pixabay needs no attribution, but its summary forbids "Standalone" distribution "where no creative effort has been applied", and it is not CC. Both carry more licence risk than CC0, so neither was used.

---

## 1. carbine-shot (target: single energy-rifle zap + bass thump, ~0.5 s)

| Candidate | Author | Licence | Duration | Fit | URL |
|---|---|---|---|---|---|
| Laser gunshot (660404) | MattBrs | CC0 | 0.55 s | Closest length; a distorted recorded bang, so it should have a real transient and some low end | https://freesound.org/people/MattBrs/sounds/660404/ |
| Sci Fi Gun Shot (317136) | Bird_man | CC0 | 0.62 s | "Peww" laser; probably lighter, with less thump | https://freesound.org/people/Bird_man/sounds/317136/ |
| Pulse Rifle (169775) | Andromadax24 | CC0 | 0.99 s | Gunshot + flanger + low-passed explosion layered under it, which is the "zap + thump" recipe; trim the flutter tail | https://freesound.org/people/Andromadax24/sounds/169775/ |
| Projectile Shoot (193427) | unfa | CC0 | 0.60 s | Synth (ZynAddSubFX) game shot; clean and retro-leaning | https://freesound.org/people/unfa/sounds/193427/ |
| Sci-Fi Sounds `laserLarge_000` / `_002` | Kenney | CC0 | 0.68 / 0.74 s | Game-ready laser; likely thinner than the prompt | https://kenney.nl/assets/sci-fi-sounds |
| Alien Blaster | cyklon698 | CC0 | 0.41 s | Short blaster, from OpenGameArt | https://opengameart.org/content/alien-blaster |

## 2. scattergun-blast (target: heavy sci-fi shotgun, bassy boom + metallic crack, ~0.8 s)

| Candidate | Author | Licence | Duration | Fit | URL |
|---|---|---|---|---|---|
| ScifiHeavyBlasterShot (531861) | SuperPhat | CC0 | 1.67 s | Best on paper: synth + real shotgun + gun echo + kick + noise, with multiband compression and distortion. Trim to ~0.8 s | https://freesound.org/people/SuperPhat/sounds/531861/ |
| Heavy blaster shot 05 (702000) | xkeril | CC0 | 1.93 s | Author: "heavy size with more bass. More like a canon, or shotgun"; trim the tail | https://freesound.org/people/xkeril/sounds/702000/ |
| shotgun shoot (773873) | MrGungus | CC0 | 1.18 s | Real shotgun recorded on a phone mic; good as a realistic layer, but not sci-fi | https://freesound.org/people/MrGungus/sounds/773873/ |
| Alien_Weapon_Shotgun_ (729121) | HarqoGames | **CC-BY 4.0** | 4.64 s | Made for a sci-fi shooter; long, so it needs cutting; requires credit | https://freesound.org/people/HarqoGames/sounds/729121/ |
| Sci-Fi Sounds `explosionCrunch_000` | Kenney | CC0 | 0.78 s | Right length; an explosion "crunch" that could serve as the boom layer | https://kenney.nl/assets/sci-fi-sounds |

Excluded: *Futuristic Shotgun* by Michael Klier on OpenGameArt (https://opengameart.org/content/futuristic-shotgun) is **CC-BY-SA 3.0**. Share-alike is outside ADR 0005's CC0/CC-BY bar, so it was not downloaded.

## 3. damage-taken (target: blunt impact on metal armour, thud + short shield crackle, ~0.5 s)

| Candidate | Author | Licence | Duration | Fit | URL |
|---|---|---|---|---|---|
| Impact Sounds `impactPlate_heavy_000` | Kenney | CC0 | 0.49 s | Heavy metal-plate hit at the target length; no crackle | https://kenney.nl/assets/impact-sounds |
| Impact Sounds `impactMetal_heavy_001` | Kenney | CC0 | 0.36 s | Shorter metal thud alternative | https://kenney.nl/assets/impact-sounds |
| Sci-Fi Sounds `impactMetal_000` (+ `forceField_000` as a crackle layer) | Kenney | CC0 | 0.63 s (+0.95 s) | Sci-fi metal impact; force-field hum could supply the "shield" element if layered and cut short | https://kenney.nl/assets/sci-fi-sounds |
| clank (616492) | Empiremonkey | CC0 | 0.52 s | Described as "armor getting hit by a blade"; right length, probably more clank than thud | https://freesound.org/people/Empiremonkey/sounds/616492/ |
| shield guard (370203) | nekoninja | CC0 | 0.82 s | Designed "guard" hit made in Reaper | https://freesound.org/people/nekoninja/sounds/370203/ |
| 01ARMOR02 (1417) | lostchocolatelab | CC0 | 0.35 s | Real sword on armour, raw recording | https://freesound.org/people/lostchocolatelab/sounds/1417/ |
| space shield sounds 1 | bart | CC0 | 1.67 s | Sci-fi shield hit, from OpenGameArt; long, so use the attack only | https://opengameart.org/content/space-ship-shield-sounds |

## 4. mining-tick (target: short power-drill burst biting crystal/rock, ~0.5 s)

| Candidate | Author | Licence | Duration | Fit | URL |
|---|---|---|---|---|---|
| Impact Sounds `impactMining_000` / `_003` | Kenney | CC0 | 0.94 / 0.99 s | Purpose-made game "mining" hit; reads as a pick rather than a drill | https://kenney.nl/assets/impact-sounds |
| Short Grind Sound (743257) | qubodup | CC0 | 0.37 s | Cast-iron grinder; a gritty grind layer at the right length | https://freesound.org/people/qubodup/sounds/743257/ |
| Drilling Bursts (212967) | PatrickLieberkind | **CC-BY 4.0** | 5.55 s (5 bursts) | Five short drill bursts, so cut one out; closest "burst" character; requires credit | https://freesound.org/people/PatrickLieberkind/sounds/212967/ |
| deconstruction noise stone-drill (703567) | y.t. | CC0 | 6.29 s | Real drill into a stone wall; cut a 0.5 s slice | https://freesound.org/people/y.t./sounds/703567/ |
| mining sample | jordan4ibanez | CC0 | 20.9 s | Long mining take from OpenGameArt; needs slicing | https://opengameart.org/content/mining-sample |
| Pick Hitting Rock | spookymodem | **CC-BY 3.0** | 4.19 s | Pick on rock from OpenGameArt; requires credit | https://opengameart.org/content/mining-pick |
| cordless drill 1 | dklon | **CC-BY 3.0** | 11.0 s | Real cordless drill from OpenGameArt; free-running, not biting rock; requires credit | https://opengameart.org/content/drill-1 |

## 5. vein-cracked (target: large crystal cracking and shattering in a cave, ~1.5 s)

| Candidate | Author | Licence | Duration | Fit | URL |
|---|---|---|---|---|---|
| Shattering Chandelier (541601) | matt_ratz | CC0 | 2.04 s | Layered glass breaks simulating a crystal chandelier crash; the closest "big crystal" character | https://freesound.org/people/matt_ratz/sounds/541601/ |
| Glass Break (221528) | unfa | CC0 | 1.91 s | Real sheet glass shattered by a rock; clean recording | https://freesound.org/people/unfa/sounds/221528/ |
| OWI_CrystalShatter 2 (542560) | matthewHoldenSound | CC0 | 8.5 s | Crystal glass shatter; long, so trim | https://freesound.org/people/matthewHoldenSound/sounds/542560/ |
| Hard Glass Impact (418194) | deleted user 3656686 | CC0 | 0.65 s | "Meaty" impact plus cracks; a good crack-onset layer | https://freesound.org/people/deleted_user_3656686/sounds/418194/ |
| Rock destroy (524312) | Bertsz | CC0 | 4.71 s | Rock breaking; possible "deep rumble" layer under a glass break | https://freesound.org/people/Bertsz/sounds/524312/ |
| Ice Breaking/Shattering (`LedasLuzta33`, `LedasLuzta4`) | IgnasD | CC0 | 1.32 / 1.04 s | Ice shatter at close to the target length, from OpenGameArt | https://opengameart.org/content/ice-breakingshattering |
| Glass Break | Till Behrend (submitted by TinyWorlds) | CC0 | 1.31 s | Game-ready glass break from OpenGameArt | https://opengameart.org/content/glass-break |
| Impact Sounds `impactGlass_heavy_001` | Kenney | CC0 | 0.43 s | Short glass hit; too small alone, usable as a layer | https://kenney.nl/assets/impact-sounds |

## 6. Sources checked and not used

| Source | Licence terms (from the page) | Fits ADR 0005? |
|---|---|---|
| Sonniss GDC Game Audio Bundle | "worldwide, non-exclusive, royalty-free"; use in "games, films, television & interactive projects" "without attribution". But you "may not distribute, publish, sub-license or otherwise supply the sound effects as sound effects", including in an "asset pack", and the licence "expressly prohibit[s]" AI training. | **No, for this repo.** It is not CC, and committing raw files to a public repo arguably supplies them "as sound effects". It could only work in a private build pipeline. |
| Pixabay sound effects | Free; no attribution needed; "cannot sell or distribute Content ... on a Standalone basis", where Standalone means "no creative effort has been applied". The summary says only the full licence is binding. | **Not recommended.** It is not CC, the standalone clause clashes with raw files in a public repo, and the full licence was not read. |

---

## Credits needed if shipped

Only if one of these CC-BY picks is chosen. Put the credit in `public/audio/deep-vein/README.md`, per ADR 0005.

- "Alien_Weapon_Shotgun_" by HarqoGames, https://freesound.org/people/HarqoGames/sounds/729121/, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Note if edited.
- "Drilling Bursts" by PatrickLieberkind, https://freesound.org/people/PatrickLieberkind/sounds/212967/, licensed CC BY 4.0. Note if edited.
- "Pick Hitting Rock" by spookymodem, https://opengameart.org/content/mining-pick, licensed CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/).
- "cordless drill 1" by dklon, https://opengameart.org/content/drill-1, licensed CC BY 3.0.

Every other candidate is CC0, so no credit is needed. Kenney asks for credit as a courtesy ("not mandatory").

## Could not verify

- **Pixabay full Content License**: only the summary page was read. Its clauses on AI training and warranties are unchecked.
- **Sonniss**: the licence page was read through a fetch tool, because direct requests hit a Cloudflare challenge. Its wording on web-game builds specifically was inferred, not stated.
- **Sound quality and fit**: nothing has been auditioned by ear. The Fit column comes from titles, descriptions and durations only.
- **Recording provenance**: the Freesound and OpenGameArt uploaders' own claims to the source material (e.g. Lambich's "sounds from audio stock site", which was skipped for that reason) are taken at face value. The deleted Freesound account behind 418194 can't be contacted. Its CC0 licence still stands on the page.
- **Freesound originals**: the WAV originals (behind login) were not downloaded. Their bit depth and sample rate are as stated on each page, unchecked.
