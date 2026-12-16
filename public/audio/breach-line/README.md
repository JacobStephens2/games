# Breach Line audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs alternate between two takes (`games:breach-line-runs`): a player's first Run plays Take A, the next Take B. Each take has two stems:
- `calm.mp3`: the synth and pad layers.
- `intense.mp3`: the full mix, with drums and bass added. It takes over when Grid Integrity is 3/6 or less, in the last two turns of an Encounter, or for the whole final Encounter.

Both takes were generated on 2026-12-15 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). The output is owned by the user and usable commercially. This is ADR 0005's fallback route, since the ACE Music web UI and API were unavailable. Stems were separated with fal Demucs (`htdemucs_6s`).

Tags for both: "tactical sci-fi strategy game soundtrack, instrumental, 100 bpm, steady tempo, pulsing analog synth bass arpeggio, tight electronic drums, cold atmospheric pads, military snare, tense, focused, loopable".

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 487773225 | 87.3 BPM, steady throughout | 12 bars from 1:19.453 | guitar, other, piano | all but vocals |
| `take-b/` | 139100390 | 94.0 BPM for its first 72 s (it then changes feel) | 12 bars from 0:30.969 | guitar, other, piano | all but vocals |

Loop processing:
- Each window was chosen on the bar grid where both stem groups were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the loop seam.
- Calm stems are normalized to −25 LUFS and intense stems to −18 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All five were generated with ElevenLabs Sound Effects (`eleven_text_to_sound_v2`) on the Starter plan on 2026-12-16 (UTC):
- `deploy`: Cover dropping into place.
- `hit`: a blow landing.
- `bump`: a blocked push.
- `down`: a unit going down.
- `relay`: a Relay Node struck.

Selection, moves, Undo, End Turn, Perks and the result stay synthesized tones.
