# Ice Cut audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtrack (Adaptive Stems)

Every Run plays the one take, a Nordic folk score, from `take-a/`. It has two stems:
- `calm.mp3`: the melodic layers (fiddles and plucked strings). It plays while no Crack is being cut.
- `intense.mp3`: the full mix, with frame drum and bass added. It plays while a Crack is being cut and throughout the last life.

It was generated on 2026-12-16 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). The output is owned by the user and usable commercially; this is the ADR 0005 fallback route. Stems were separated with fal Demucs (`htdemucs_6s`). The owner chose it by ear from five candidates ("N4"); it replaced the earlier celesta-and-pizzicato takes A and B.

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 1674440376 | 84.6 BPM | 12 bars from 0:36.372 | other, guitar | bass, drums, guitar, other, piano |

Tags: "nordic folk game soundtrack, instrumental, 90 bpm, steady tempo, scandinavian, nyckelharpa and hardanger fiddle melody, kantele plucks, soft frame drum and stomping pulse, low drone, icy wintry fjord atmosphere, playful yet tense, loopable".
- Of five candidates, three held a steady tempo. The candidate is 95 s long, too short for a second, distinct 12-bar loop, so Ice Cut has one take.

Loop processing:
- The window was chosen on the measured bar grid where both stem groups were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the loop seam.
- The calm stem is normalized to −25 LUFS and the intense stem to −18 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All four were generated with ElevenLabs Sound Effects on the Starter plan on 2026-12-16.
- `ice-snap`: a predator breaks the Crack.
- `ice-shatter`: a Chunk breaks off. The catch chime and the trap fanfare still play as synthesized notes over it.
- `ice-scrape`: the blade scraping while cutting. It plays at 35% volume because it repeats.
- `pond-ambience` (`loop: true`): plays at 2.5× gain under the music, because it was generated quiet (peak −22 dB).

Abstract feedback (the chime and the fanfare) stays synthesized. Every sampled Cue falls back to its synthesized notes until its sample loads, and under `?audio=classic`.
