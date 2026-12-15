# AI Audio Sources for Genre Slice Music and Cues

*Compiled: 2026-12-15*
*Primary sources:* official docs, pricing pages and terms for ACE Music (`acemusic.ai`, `api.acemusic.ai`), ElevenLabs (`elevenlabs.io/docs`, `/pricing`, Eleven Music model terms), fal.ai (model pages and `api.fal.ai/v1/models/pricing`), Google AI Studio (Lyria docs, pricing, terms), Mureka platform docs, Stability AI (Stable Audio 3 announcement, Community License), the ACE-Step 1.5, AudioCraft, MMAudio and jsfxr GitHub repos, WebKit and caniuse. We also made read-only model-list and account calls with the keys provided through `vaulted-agent`. Nothing was generated.
*Decision record:* [ADR 0005](../docs/adr/0005-ai-generated-audio-sourcing-and-provenance.md).

---

## Executive Synthesis

1. **ACE Music's web UI is the only source of real stems.** No music API we checked returns separate stems: not ACE Music, ElevenLabs, Lyria, Mureka, MiniMax or Stable Audio. **Adaptive Stems** need stems that are already synchronized, so music keeps coming from the ACE web UI on the Creator plan, as Sunset Claim's Island Watch did.
2. **ElevenLabs Sound Effects is the best source for Sampled Cues.** Of all the providers checked, it alone has a native `loop` flag that loops seamlessly, which ambience beds need. The account is already on **Starter** (active), and roughly 350 clips' worth of credits remain at about 200 credits each. All paid plans allow commercial use.
3. **Licensing depends on the plan in force when a file is generated.** ACE grants commercial rights only to output generated while a paid plan is active, and upgrading later does not cover earlier output. ElevenLabs Free output is non-commercial and has to be attributed. Lyria output carries SynthID and C2PA watermarks. MMAudio and AudioCraft weights are CC-BY-NC.
4. **A 16-bar, 96 kbps MP3 stem is about 0.45 MB.** Two stems plus a handful of Sampled Cues fit in about 1.5 MB per game. Safari has played Ogg/Opus only since 18.4, so MP3 avoids needing a second fallback set of files.

---

## 1. Music

### 1.1 ACE Music (acemusic.ai)

- **Web UI**: Free plan is 4 songs/day with no downloads and no commercial use, except ACE-Step v1.5 output, which is free and commercial. Creator is $7.90/mo for 1,000 credits, and a v1 generation costs 4 credits for 2 songs. The web UI exports MP3 and **stems**. Sunset Claim's `day-calm`/`night-raid` were built from stem groups (`public/audio/sunset-claim/README.md`). Source: https://acemusic.ai/pricing/
- **API**: asynchronous `POST /v1/tasks` (`song_generate`), then poll `GET /v1/tasks/{id}`. Bearer auth with an `Idempotency-Key` header. Fields are `model` (`acemusic1.0`, `acemusic1.1-preview`), `caption`, `lyrics`, `instrumental`, `duration_sec` (30–360) and `formats` (mp3 192k / wav 48k-16 / flac). Links expire after 7 days. **No stems, repaint, extend or loop.** Price is $0.12 (v1) or $0.15 (v1.1) per song, prepaid from a $10 minimum. Sources: https://api.acemusic.ai/v1/guide?lang=en, https://acemusic.ai/api-docs/pricing.md
- **Terms**: Web terms: commercial use requires a paid plan *at the time of generation*. API terms (effective 2026-11-26): "you own Output… may use Output commercially". You may not use output to train models, and there is no indemnity. Sources: https://acemusic.ai/terms/, https://acemusic.ai/api-terms/
- **Open model**: ACE-Step 1.5 is MIT, outputs 10 s–10 min, and runs on CUDA/MPS/CPU. The 4B XL model needs about 12–20 GB of VRAM. Sources: https://github.com/ace-step/ACE-Step-1.5, https://arxiv.org/abs/2602.00744
- **Unverified**: the web UI's maximum duration, whether the ACE Music v1 weights are public, and how acemusic.ai is related corporately to the ACE-Step project.

### 1.2 ElevenLabs Music

`POST /v1/music`, 3–600 s, with `force_instrumental` and `composition_plan`. Models are `music_v1`, `music_v2` and `music_v2_5`. **No stems.** The Eleven Music terms (Exhibit A) forbid building a "Music Library" and exclude "Studio Games" below full Enterprise, while "Indie Games" (under $500k lifetime revenue) are allowed. Free plan has no API access and needs attribution. **Not adopted**: it adds licence conditions and no stems. Sources: https://elevenlabs.io/docs/api-reference/music/compose, https://elevenlabs.io/eleven-music-model-specific-terms

### 1.3 Other music generators reachable with existing keys

| Provider / model | Stems | Loop | Price | Licence note | Verdict |
|---|---|---|---|---|---|
| Gemini Lyria 4 / 3.5 / 3 Clip | No | No | $0.04–0.10/song | SynthID + C2PA watermark. Lyria RealTime shuts down 2026-12-15 | Skip |
| Mureka v9.5 instrumental | Separate `/v1/song/stem` call | No | $0.15/track, stems $0.06–0.70 (**unverified**) | Paid API output is commercial | Skip |
| fal ACE-Step (text, inpaint, outpaint) | No | Inpaint/outpaint | $0.0002/s | MIT | Skip. Inpainting one stem breaks sync with the others |
| DeepInfra ACE-Step 1.5 XL | No | Repaint | $0.001/s | MIT | Skip |
| fal MiniMax Music, Stable Audio 2.5 | No | No | $0.15/audio, $0.20/clip | Commercial | Skip |
| Suno v6 | — | — | — | No official public API | Skip |
| Udio | — | — | — | Downloads disabled after the 2025 UMG settlement (2026 status **unverified**) | Skip |
| Meta AudioCraft / MusicGen | — | — | — | Weights CC-BY-NC 4.0 | Skip |

Sources: https://aistudio.google.com/docs/music-generation, https://platform.mureka.ai/docs/, https://fal.ai/models/fal-ai/ace-step/audio-outpaint/api, https://deepinfra.com/ACE-Step/acestep-v15-xl-sft, https://github.com/facebookresearch/audiocraft

### 1.4 Stem separation fallback

If an ACE take is the best musically but its stems are unusable, **fal Demucs** (about $0.0007/s) can separate the full mix. Mureka stem separation is the alternative. The Mureka account balance is about 6 units (probably cents), and its prices are unverified.

---

## 2. Sound effects (Sampled Cues)

### 2.1 ElevenLabs Sound Effects (adopted)

- `POST /v1/sound-generation` takes `text`, `duration_seconds` (0.5–30, or omitted so the model decides), **`loop`** (boolean, "a sound that loops smoothly"), `prompt_influence` (0–1, default 0.3) and `model_id` (`eleven_text_to_sound_v2` or `_v3`). Source: https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert
- **Output on Starter**: MP3 at up to 128 kbps. 192 kbps needs Creator, and 44.1 kHz PCM needs Pro. Opus at 48 kHz is also offered.
- **Cost**: 200 credits per generation, or 40 credits/s when the duration is set.
- **Licence**: every paid plan includes a commercial licence, except Beta features. Free output must carry "elevenlabs.io" in the title and is non-commercial. Source: https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform

### 2.2 Fallbacks

| Source | Licence | Use |
|---|---|---|
| fal **Stable Audio 3 Small SFX** (about $0.021/clip) | Stability Community License: you own outputs, commercial use allowed under $1M revenue | Backup when an ElevenLabs take falls short |
| Freesound | Filter to CC0 (CC-BY only with a credit) | Real recorded sounds |
| jsfxr | Unlicense | Retro and arcade Cues at zero bytes |
| fal CassetteAI / Mirelo / Sonilo | Tagged commercial; terms **unverified** | Not adopted |
| fal MMAudio v2 | Weights CC-BY-NC 4.0, even though fal tags it commercial | **Avoid** |

Sources: https://stability.ai/license, https://freesound.org/help/faq/, https://github.com/chr15m/jsfxr, https://github.com/hkchengrex/MMAudio

### 2.3 Speech-only providers (no music or sound-effect generation)

These only do speech: OpenAI (TTS and realtime), Cartesia (Sonic), Hume (Octave), Together, DeepInfra apart from ACE-Step, and Groq (TTS/ASR). SambaNova, Fireworks and Baseten list no audio-generation models.

---

## 3. Format and size

- Size ≈ kbps × seconds ÷ 8. A 38.4 s 96 kbps stereo stem is 461 KB (measured on Sunset Claim). Opus at 64 kbps would save about 30%.
- **Safari**: Ogg Opus and Vorbis since Safari 18.4 / iOS 18.4 (https://webkit.org/blog/16574/webkit-features-in-safari-18-4/). iOS 17 and older would need a fallback copy of every file, so we stay on MP3.
- **MP3 encoder padding** adds a gap at the loop point. `src/kit/music.ts` loops decoded `AudioBuffer`s and trims the loop end to the shortest stem, which removes the gap. Sunset Claim cut its loop over the same 16 bars on every stem and crossfaded 0.6 s at the seam.

---

## 4. Current state of the repo (2026-12-15)

- Only **Sunset Claim** has music: the Island Watch Day and Night Stems.
- All 10 **Genre Slices** play synthesized **Cues** through `src/kit/audio.ts` (`playTone`, `playNotes`, `playPluck`). Most are single oscillator tones.
- There is a single Mute switch (`fun-prototypes:muted`) and no separate music control.
- Nothing caps audio size. `scripts/check-bundle.js` only checks that the two Sunset Claim MP3s are present.
