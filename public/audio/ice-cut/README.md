# Ice Cut audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs alternate between two takes (`games:ice-cut-runs`): a player's first Run plays Take A, the next Take B. Each take has two stems:
- `calm.mp3`: the melodic layers. It plays while no Crack is being cut.
- `intense.mp3`: the full mix, with drums and bass added. It plays while a Crack is being cut and throughout the last life.

Both takes were generated on 2026-12-16 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). The output is owned by the user and usable commercially; this is the ADR 0005 fallback route. Stems were separated with fal Demucs (`htdemucs_6s`).

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 614083380 | 89.05 BPM | 12 bars from 1:01.902 | guitar | all six minus vocals |
| `take-b/` | 652751076 | 87.0 BPM | 12 bars from 0:52.138 | guitar, other | all six minus vocals |

Tags for both: "frosty winter arcade puzzle game soundtrack, instrumental, 120 bpm, steady tempo, celesta and glockenspiel melody, pizzicato strings, soft electric piano, brushed drums and upright bass groove throughout, playful, crisp, tense undercurrent, loopable".
- ACE-Step ignored the requested 120 BPM. Two of four candidates held a steady tempo: Take A within 0.1 BPM and Take B within 0.6 BPM, across every 30 s segment. The other two drifted and were dropped.

Loop processing:
- Each window was chosen on the measured bar grid where both stem groups were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the loop seam.
- Calm stems are normalized to −25 LUFS and intense stems to −18 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All four were generated with ElevenLabs Sound Effects on the Starter plan on 2026-12-16.
- `ice-snap`: a predator breaks the Crack.
- `ice-shatter`: a Chunk breaks off. The catch chime and the trap fanfare still play as synthesized notes over it.
- `ice-scrape`: the blade scraping while cutting. It plays at 35% volume because it repeats.
- `pond-ambience` (`loop: true`): plays at 2.5× gain under the music, because it was generated quiet (peak −22 dB).

Abstract feedback (the chime and the fanfare) stays synthesized. Every sampled Cue falls back to its synthesized notes until its sample loads, and under `?audio=classic`.
