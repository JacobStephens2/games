# AI-Generated Audio: ACE Web UI Stems, ElevenLabs Sampled Cues, and Recorded Provenance

Every **Genre Slice** gets a soundtrack of **Adaptive Stems** taken from the ACE Music web UI and played by `src/kit/music.ts`. Physical, weighty sounds (gunshots, impacts, fire, ice, ambience beds) become **Sampled Cues** generated with the ElevenLabs Sound Effects API. Abstract UI feedback keeps its synthesized **Cues**. Each generated file is shipped only if it was made on a paid plan active at generation time, and that plan and date are recorded next to the file.

## Considered Options

- **ACE Music API, ElevenLabs Music, Gemini Lyria, Mureka or MiniMax for music.** Rejected: none of these APIs returns synchronized stems, which Adaptive Stems need. Lyria output is watermarked. Eleven Music's terms forbid building a music library and exclude Studio Games below Enterprise.
- **Replace every synthesized Cue with a sample.** Rejected: oscillator Cues already work well for abstract feedback, cost zero bytes, and have no licensing question.
- **Keep everything synthesized and improve it, for example with jsfxr.** Rejected as the main route. Oscillators sound thin for physical sounds and can't produce ambience. jsfxr remains a fallback.
- **Repair loop seams with fal ACE-Step inpaint or outpaint.** Rejected: inpainting one stem on its own throws it out of sync with its sibling stems. An ffmpeg cut of the same bars from every stem, with a crossfade at the seam, is enough.
- **Ogg/Opus delivery.** Rejected for now: it would save about 30%, but iOS 17 and older would need a second MP3 copy of every file.

## Consequences

- **Licence rule** for every non-synthesized audio file:
  1. Only ship output generated on a paid plan that was active at generation time (ACE Creator or above; ElevenLabs Starter or above). Free-plan output never ships, even after an upgrade.
  2. Record the tool, model, prompt or source, plan and generation date for each file in `public/audio/<game>/`: in `README.md` for ACE stems, and in `cues.json` for Sampled Cues.
  3. An open-licensed clip (Freesound, Kenney, OpenGameArt) must be CC0, or CC-BY with a credit in that folder's README. Its `cues.json` entry records a `source` (URL, author, licence, file, date) instead of a prompt. Non-commercial (NC) sources are never used, so MMAudio and AudioCraft are excluded.
- **Music**: Claude drives the ACE web UI in the owner's logged-in Chrome to write prompts, generate candidates and download stems. The owner picks takes by ear. Claude cuts the same 16 bars from every stem with ffmpeg. Each game defaults to two stems (calm and intense, driven by game state). A game with no state split gets one stem. If a take's stems are unusable, fal Demucs separates the full mix.
- **Sampled Cues**: `scripts/generate-cues.ts` reads `public/audio/<game>/cues.json` (prompt, duration, `loop`, `prompt_influence`, model, provider, plan, date) and writes MP3s (128 kbps on Starter, which is also the master). `provider: "fal-sa3"` (Stable Audio 3 Small SFX) is the backup. Open-licensed clips are equal options, picked by ear against the generated take, as Deep Vein did (see `research/2026-12-15-open-licensed-deep-vein-sfx.md`). jsfxr remains a fallback.
- **Budget**: MP3 at 96 kbps for stems, 16-bar loops, and at most **1.5 MB of audio downloaded by one Run**, enforced by `scripts/check-bundle.js`. That counts a game's top-level audio files and its `cues/` folder, plus its largest alternative soundtrack: each other subfolder of `public/audio/<game>/`, since a Run plays only one. (Amended 2026-12-15, when Deep Vein began alternating two soundtracks between Runs. The first rule counted every stored file.) WAV and FLAC masters never go in `public/`.
- **Shared kit** (`src/kit/audio.ts`): separate music and Cue gain buses, a saved Music toggle alongside Mute, and `playSample(name)`, which pre-decodes a game's Sampled Cues and falls back to the synthesized Cue when a file is missing or won't decode. `?audio=classic` restores the original audio for A/B listening, and players are asked through the ADR 0004 Feedback API.
- **Orchestration**: audio work needs a logged-in ACE session and a human ear, so its issues are labelled `ready-for-human`, not `ready-for-agent`, and are run from a local Claude session.
- Research: [`research/2026-12-15-ai-game-audio-sources.md`](../../research/2026-12-15-ai-game-audio-sources.md).
