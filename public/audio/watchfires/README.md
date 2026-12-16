# Watchfires audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs alternate between two takes (`games:watchfires-runs`): a player's first Run plays Take A, the next Take B. Each take has two stems:
- `calm.mp3`: the melodic layers. It plays through Watches 1–3.
- `intense.mp3`: the full mix, with drums and bass added. It plays from Pre-Dawn (Watch 4), or as soon as either side reaches 4 Feats.

Both takes were generated on 2026-12-15 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). The output is owned by the user and usable commercially. The ACE Music web UI was unavailable to the session, and the ACE API had no balance, so this is the ADR 0005 fallback route. Stems were separated with fal Demucs (`htdemucs_6s`).

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 1312632828 | 110.0 BPM | 16 bars from 1:20.000 | guitar, other, piano | guitar, other, piano, drums, bass |
| `take-b/` | 716254340 | 139.8 BPM | 18 bars from 0:47.485 | guitar, piano | guitar, piano, drums, bass |

- Tags for Take A: "medieval war drums and cello nocturne, instrumental, game soundtrack, 100 bpm, steady driving frame drum and taiko groove throughout, low cello drone, hurdy-gurdy melody, dark, tense, loopable".
- Tags for Take B: "brooding medieval nocturne, instrumental, game soundtrack, 90 bpm, steady tempo, low cello drone, bowed lyre, hurdy-gurdy, frame drum, war drums, driving low strings, dark, tense, loopable".
- Tempo held steady (within 0.4 BPM) across every 30 s segment of both takes.

Loop processing:
- Each window was chosen on the bar grid where both stem groups were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the loop seam.
- Calm stems are normalized to −25 LUFS and intense stems to −18 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All seven were generated with ElevenLabs Sound Effects (`eleven_text_to_sound_v2`) on the Starter plan on 2026-12-15.
- `ridge-ambience` was generated with `loop: true` and plays under the music for the whole Night.
- `rival-fire` plays at 45% volume, so a rival's fire sounds further away than the player's own.
