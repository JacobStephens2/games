# Crown & Frontier audio

Provenance for every file in this folder, following the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs alternate between two takes (`games:crown-and-frontier-runs`): a player's first Run plays Take A, the next Take B. Each take has two stems:
- `calm.mp3` (Muster Stem): the melodic layers, without drums or bass. It plays while the frontier is quiet.
- `intense.mp3` (Clash Stem): the full mix. It plays while either side's Sacred Shrine victory clock runs, and for 8 s after any blow, fall, or attack on a Keep.

Both takes were generated on 2026-12-15 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go); the output is usable commercially. This is the ADR 0005 fallback route: the ACE web UI was unavailable to the session, and the ACE API had no balance. Stems were separated with fal Demucs (`htdemucs_6s`).

Tags for both takes: "heroic orchestral real-time strategy soundtrack, instrumental, 120 bpm, steady marching snare and timpani groove throughout, brass fanfare melody, pizzicato strings, bodhran, tin whistle, bright major key, frontier kingdom, loopable".

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 1360736874 | 104.3 BPM | 16 bars from 1:14.731 | other, guitar, piano | other, guitar, piano, drums, bass |
| `take-b/` | 682539642 | 100.0 BPM | 12 bars from 0:17.600 | other, guitar | other, guitar, drums, bass |

- Tempo held within 0.4 BPM across every 30 s segment of both takes.
- Four candidates were generated. The other two drifted in tempo (one fell from 100 to 75 BPM after its intro; the other wandered between 99 and 146 BPM).
- Take B uses 12 bars, because its drums drop out within 16.

Loop processing:
- Each window was chosen on the measured bar grid where both stem groups were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the loop seam.
- Calm stems are normalized to −25 LUFS and intense stems to −18 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All five were generated with ElevenLabs Sound Effects (`eleven_text_to_sound_v2`) on the Starter plan on 2026-12-15.
- Blows (`melee-hit`, `arrow-hit`) play at 45% volume, because a melee lands several a second. `unit-slain` plays at 70% volume.
- `keep-alarm` and `building-built` sound only for the player's own Keep and buildings, as the synthesized Cues did.
- No ambience loop: the frontier is a busy battlefield, and the music already fills it.
- Order clicks, Shrine captures, countdowns, tech and the Run's end stay synthesized.
