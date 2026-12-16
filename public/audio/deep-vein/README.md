# Deep Vein audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs alternate between two takes: a player's first Run plays Take A, the next Take B, and so on across visits (`games:deep-vein-runs`). Each take has a **Relax Stem** (`relax.mp3`) and a **Peak Stem** (`peak.mp3`), which the Director crossfades.

Both takes were generated on [acemusic.ai](https://acemusic.ai/create/) on 2026-12-15:
- Custom mode, ACE Music v1, instrumental, no lyrics.
- Plan: **Creator** (monthly, active at generation), which carries commercial-use rights.
- Style: "dark sci-fi industrial instrumental game soundtrack, 120 BPM, 4/4, low analog synth drone pad, sub-bass pulse, sparse metallic pings, driving metallic and taiko percussion, pulsing synth bassline, tense underground cavern mining atmosphere, no vocals".
- Stems came from ACE's "All Detected Stems" split.
- Both takes measure 120.06 BPM, so 32 s is 16 bars.

Each take's stems were grouped, then ffmpeg cut the same 32 s window from both groups:
- **Relax Stem:** Synth, Guitar and FX.
- **Peak Stem:** Drums and Percussion.
- The 0.6 s past the window was faded onto the head as a triangular crossfade at the loop seam.
- Encoding: 96 kbps MP3, 44.1 kHz stereo.
- Take B was raised by 2.2 dB (Relax Stem) and 4.7 dB (Peak Stem) to match Take A at −25.0 and −18.1 LUFS.

| Take | ACE candidate | Full length | Loop window | Stems dropped |
|---|---|---|---|---|
| `take-a/` | `so_23e46d075c894cb0aa494bba` | 2:38 | 1:16.25–1:48.25 | Backing vocals, Brass (silent) |
| `take-b/` | `so_e72b783158894ac5854b9cf0` | 3:38 | 1:26.25–1:58.25 | Vocals, Backing vocals, Bass, Brass (silent or near-silent) |

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's provenance. The owner chose each one by ear on 2026-12-15, comparing the ElevenLabs version with open-licensed alternatives (see [`research/2026-12-15-open-licensed-deep-vein-sfx.md`](../../../research/2026-12-15-open-licensed-deep-vein-sfx.md)).

| Cue | Source | Licence |
|---|---|---|
| `carbine-shot` | Kenney, [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds) `laserLarge_000` | CC0 |
| `scattergun-blast` | SuperPhat, [ScifiHeavyBlasterShot](https://freesound.org/people/SuperPhat/sounds/531861/) | CC0 |
| `damage-taken` | ElevenLabs Sound Effects (`eleven_text_to_sound_v2`, Starter plan) | ElevenLabs paid-plan commercial licence |
| `mining-hit-1`, `mining-hit-2` | Kenney, [Impact Sounds](https://kenney.nl/assets/impact-sounds) `impactMining_000`, `_003` | CC0 |
| `vein-cracked` | unfa, [Glass Break](https://freesound.org/people/unfa/sounds/221528/) | CC0 |

No credit is required. All open-licensed picks are CC0.
