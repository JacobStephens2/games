# Supply Line audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Each Run advances the music through A, B, C, D and back to A. Replay and New Seed both advance the rotation. The browser remembers the count in `games:supply-line-runs` and downloads only the current pair of stems:
- `calm.mp3`: the melodic layers, before the fighting reaches either stronghold.
- `intense.mp3`: the full march, with field drums and bass added. It takes over once either the Base or the Keep is struck, or the rival holds two Milepost Flags.

### Takes A and B

Both takes were generated on 2026-12-16 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). This is the ADR 0005 fallback route, used because the ACE Music web UI was unavailable and the ACE API had no balance. Stems were separated with fal Demucs (`htdemucs_6s`).

Both takes used the same tags: "martial march, instrumental, game soundtrack, 120 bpm, steady tempo, snare field drums, timpani, low brass, pizzicato strings, fife melody, determined, strategy game, loopable".

Four candidates were generated, and these two held the steadiest tempo:

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 807181662 | 85.0 BPM | 12 bars from 1:04.471 | guitar, piano, other | guitar, piano, other, drums, bass |
| `take-b/` | 1046793315 | 93.6 BPM | 14 bars from 0:20.821 | guitar, other, piano | guitar, other, piano, drums, bass |

How the loops were made:
- Each window was chosen on the measured bar grid, where both stem groups were loudest and steadiest.
- The 0.6 s past each window was crossfaded onto its head at the loop seam.
- Calm stems were normalized to −25 LUFS and intense stems to −18 LUFS, then limited and encoded at 96 kbps.

### Takes C and D

Both marches were composed and synthesized locally on 2027-01-01 using Python and NumPy. The instruments use additive synthesis, pitch envelopes and filtered noise. All parts use the same bar grid in both mixes, with instrument decays and room reflections wrapping around the loop point.

| Take | Music | Calm | Added in intense |
|---|---|---|---|
| `take-c/` | **River Patrol**, 16 bars in 12/8 at 100 dotted beats per minute (38.4 s) | Whistle and reed trade a melody over plucked strings and soft bows | Low horns, short bow strokes, field drum and shaker |
| `take-d/` | **Bronze Signal**, 16 bars in 4/4 at 120 BPM (32 s) | Horn calls over plucked strings, sustained strings and bells | Low brass, pulsing strings, toms and snare rolls |

FFmpeg encoded the stereo loops as 48 kHz, 96 kbps MP3s with targets of −25 LUFS for calm and −18 LUFS for intense. The largest Run downloads 1.03 MB of audio (Take C plus `cues/`).

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All six were generated with ElevenLabs Sound Effects (`eleven_text_to_sound_v2`) on the Starter plan on 2026-12-16.
- `clash-1` and `clash-2` alternate for melee hits, at 70% and 55% volume, because hits come often.
- Spawn horns, Milepost Flag captures and the result fanfares stay synthesized.
