# Rift Blade audio

Provenance for every file in this folder, under the licence rule in [ADR 0005](../../../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

## Soundtracks (Adaptive Stems)

Runs alternate between two takes (`games:rift-blade-runs`): a player's first Run plays Take A, the next Take B, and so on.

Each take has two stems:
- `calm.mp3` has everything but the drums. It plays while the arena holds between waves, during the countdown to the next wave, and after a round is cleared.
- `intense.mp3` is the full mix. It plays while rivals are in the arena (`waves`), through the ring warning, and in overtime.

Both takes were generated on 2026-12-16 with **ACE-Step** (open model, Apache-2.0) through fal (`fal-ai/ace-step`, pay-as-you-go). The output is owned by the user and usable commercially. This is ADR 0005's fallback route: the ACE Music web UI was unavailable to the session, and the ACE API had no balance. Stems were separated with fal Demucs (`htdemucs_6s`).

Prompt (both takes): "dark synthwave arena combat, instrumental, game soundtrack, 128 bpm, steady four-on-the-floor tempo, pulsing analog bass arpeggio, neon synth lead, gated snare drum machine, tense, energetic, loopable".

| Take | Seed | Tempo (measured) | Loop | Calm stems | Intense stems |
|---|---|---|---|---|---|
| `take-a/` | 1033672217 | 129.8 BPM, steady within 0.1 across the track | 16 bars from 1:25.658 | bass, other, piano, guitar | all of those plus drums |
| `take-b/` | 1082883511 | 115.4 BPM, steady within 0.3 over its first minute | 16 bars from 0:08.000 | bass, other, piano, guitar | all of those plus drums |

**Calm stem:** the bass arpeggio carries this style, and these takes' melodic layers alone are thin. So the calm stem keeps the bass; it differs from Watchfires, whose calm stem is the melodic layers only.

**Rejected candidates:**
- One drifted 1.7 BPM.
- One had drums too sparse for an intense stem.

**Loop processing:**
- Each window was chosen on the bar grid where both stem groups were loudest and steadiest.
- The 0.6 s past the window was crossfaded onto the head at the seam.
- Calm stems are normalized to −25 LUFS and intense stems to −18 LUFS, then limited and encoded at 96 kbps.

## Sampled Cues (`cues/`)

`cues.json` holds each Cue's prompt and stamp. All six were generated with ElevenLabs Sound Effects (`eleven_text_to_sound_v2`) on the Starter plan.
- Throw and recall play at 55% volume and Dash at 70%, so the frequent moves sit under the impacts: parry, kill, and a shield blocking a hit.
- Victory and defeat stay synthesized.
- Rift Blade has no ambience loop; the arena music fills the space.
