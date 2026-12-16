# Order Ledger audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs alternate between two takes (`games:order-ledger-runs`): a player's first Run plays Take A, the next Take B. Each take has two stems:
- `calm.mp3`: the melodic layers, without drums or bass.
- `intense.mp3`: the full mix. It plays when the Quota is at risk: half the Season's Orders are spent and the projected Harvest still falls short, or a sealed Harvest missed.

Both takes were generated on 2026-12-15 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). This is the ADR 0005 fallback route. Stems were separated with fal Demucs (`htdemucs_6s`).

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 295278684 | 101.6 BPM | 12 bars from 1:04.693 | guitar, other, piano | guitar, other, piano, drums, bass |
| `take-b/` | 1900191220 | 73.4 BPM | 12 bars from 0:30.888 | guitar, other | guitar, other, drums, bass |

- Tags for Take A: "pastoral folk dance, instrumental, game soundtrack, 100 bpm, steady tempo, steady hand drum and tambourine groove throughout, fingerpicked acoustic guitar, fiddle, wooden flute, upright bass, warm, cheerful, village harvest, loopable".
- Tags for Take B: "pastoral folk, instrumental, game soundtrack, 96 bpm, steady tempo, fingerpicked acoustic guitar, harp, wooden flute, soft hand drum, upright bass, warm, contemplative, village harvest, loopable".
- Take A held within 0.6 BPM, and Take B within 0.8 BPM, across 30 s segments; the loop windows sit inside the steady part.
- Eight candidates were generated across two batches. These two were the steadiest with usable stems.

Loop processing:
- Each window was chosen on the bar grid where the calm group and the full mix were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the loop seam.
- Calm stems are normalized to −25 LUFS and intense stems to −18 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All four were generated with ElevenLabs Sound Effects (`eleven_text_to_sound_v2`) on the Starter plan on 2026-12-15 or 2026-12-16.

| Cue | Plays on |
|---|---|
| `build` | the Build Order: a hammer setting a wooden peg |
| `clear` | the Clear Order: a sickle through Brambles |
| `redraw` | the Redraw Order: a shuffle of stiff cards |
| `charter` | drafting a Charter: a quill and a wax seal |

Tend, a Draft Hand pick and the Harvest Cascade's rising plucks stay synthesized: they are feedback, not physical acts. Each Sampled Cue falls back to its synthesized tones until it has loaded.
