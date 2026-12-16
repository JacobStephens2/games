# Beltline audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs rotate through three takes (`games:beltline-runs`): a player's first Run plays Take A, then B, then C, then A again. All three are slow, atmospheric ambient electronic: warm evolving pads, a gentle arpeggio and a low drone. Each take has two stems:
- `calm.mp3`: everything but the percussion. It plays while the current Contract has 30 s or more left.
- `intense.mp3`: the full mix, with the soft percussion added. It plays in each Contract's last 30 s, only 4 dB louder, so the deadline swells rather than spikes.

All three were generated on 2026-12-16 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). The output is owned by the user and usable commercially; this is the ADR 0005 fallback route. Stems were separated with fal Demucs (`htdemucs_6s`). The owner chose them by ear ("A0", "A1", "A2") from six candidates; they replaced the earlier upbeat 130–150 BPM factory grooves, which played too intense.

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 1393517239 | 83.6 BPM | 12 bars from 0:25.229 | bass, guitar, other, piano | calm + drums |
| `take-b/` | 184753650 | 73.0 BPM | 12 bars from 0:27.723 | bass, other, piano | calm + drums |
| `take-c/` | 1972692306 | 85.0 BPM | 12 bars from 0:08.000 | bass, other, piano | calm + drums |

Tags for all three: "atmospheric ambient electronic soundtrack, instrumental, factory building game, 70 bpm, steady tempo, slow evolving warm analog synth pads, spacious reverb, gentle arpeggiated synth motif, distant metallic resonances, soft muted pulse, deep sub bass drone, contemplative, melancholic, wide open, hypnotic, no drums, loopable".

Loop processing:
- Each window was chosen on the measured bar grid where both stem groups were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the loop seam.
- Calm stems are normalized to −24 LUFS and intense stems to −20 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All five were generated with ElevenLabs Sound Effects (`eleven_text_to_sound_v2`) on the Starter plan on 2026-12-16.
- `place`, `demolish`, `delivery` and `stall` replace the synth tones for those Cues. Turning a building, a cleared Contract, victory and defeat stay synthesized.
- `factory-hum` was generated with `loop: true` and plays at half volume under the music for the whole Run.
