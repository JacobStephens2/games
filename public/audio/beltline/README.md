# Beltline audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs alternate between two takes (`games:beltline-runs`): a player's first Run plays Take A, the next Take B. Each take has two stems:
- `calm.mp3`: the melodic layers. It plays while the current Contract has 30 s or more left.
- `intense.mp3`: the full mix, with drums and bass added. It plays in each Contract's last 30 s.

Both takes were generated on 2026-12-16 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). The output is owned by the user and usable commercially. This is the same ADR 0005 fallback route Watchfires used. Stems were separated with fal Demucs (`htdemucs_6s`).

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 1366478479 | 150 BPM (75 half-time, steady to 0.1 BPM) | 16 bars from 0:11.200 | guitar, other | guitar, other, drums, bass |
| `take-b/` | 409367594 | 130.2 BPM (within 1 BPM across the take) | 16 bars from 0:55.926 | other, guitar | other, guitar, drums, bass |

- Tags for Take A: "mechanical factory groove, instrumental, game soundtrack, 120 bpm, steady tempo, steady four-on-the-floor kick, ticking metallic percussion, plucky synth arpeggio, marimba, warm analog bass, upbeat, focused, industrial, loopable".
- Tags for Take B: "upbeat electronic factory groove, instrumental, game soundtrack, 120 bpm, steady tempo, steady four-on-the-floor kick, clockwork metallic percussion, plucky synth arpeggio, warm bass, focused, loopable".
- Seven candidates were generated in all; the other five drifted or had no clear beat.

Loop processing:
- Each window was chosen on the bar grid where both stem groups were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the loop seam.
- Calm stems are normalized to −25 LUFS and intense stems to −18 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All five were generated with ElevenLabs Sound Effects (`eleven_text_to_sound_v2`) on the Starter plan on 2026-12-16.
- `place`, `demolish`, `delivery` and `stall` replace the synth tones for those Cues. Turning a building, a cleared Contract, victory and defeat stay synthesized.
- `factory-hum` was generated with `loop: true` and plays at half volume under the music for the whole Run.
