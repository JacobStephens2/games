// Generates a Genre Slice's Sampled Cues from public/audio/<game>/cues.json (ADR 0005).
//
//   npm run cues -- <game>                 generate every Cue not yet generated
//   npm run cues -- <game> shot hit        (re)generate the named Cues
//
// Each generated Cue gets its provenance stamped back into cues.json: the date, the provider's
// plan when it was generated, and the model or seed. Free-plan output is refused, because
// its licence does not allow shipping it.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export type Provider = "elevenlabs" | "fal-sa3";

/** A Sampled Cue taken from an open-licensed library rather than generated. */
export interface CueSource {
  url: string;
  author: string;
  /** CC0, or CC-BY with a credit in the folder's README (ADR 0005). */
  license: "CC0" | "CC-BY 3.0" | "CC-BY 4.0";
  file: string;
  retrieved: string;
}

export interface CueSpec {
  /** For a generated Cue. A Cue with a `source` is never generated. */
  prompt?: string;
  source?: CueSource;
  duration_seconds?: number;
  /** ElevenLabs only: a seamless loop, for ambience beds. */
  loop?: boolean;
  prompt_influence?: number;
  model_id?: string;
  provider?: Provider;
  generated?: { date: string; plan: string; model: string; seed?: number };
}

export interface CueManifest {
  cues: Record<string, CueSpec>;
}

export const elevenLabsModel = "eleven_text_to_sound_v2";
export const falModel = "fal-ai/stable-audio-3/small/sfx/text-to-audio";

export function cuePath(game: string, name: string) {
  if (!/^[a-z0-9-]+$/.test(game) || !/^[a-z0-9-]+$/.test(name)) {
    throw new Error(`Game and Cue names must be kebab-case: ${game}/${name}`);
  }
  return `public/audio/${game}/cues/${name}.mp3`;
}

/** The request for one Cue, without credentials. */
export function requestFor(cue: CueSpec) {
  if (!cue.prompt) throw new Error("A generated Cue needs a prompt");
  const provider = cue.provider ?? "elevenlabs";
  if (provider === "elevenlabs") {
    return {
      provider,
      model: cue.model_id ?? elevenLabsModel,
      // 128 kbps is the best MP3 Starter offers, so this file is also the master.
      url: "https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128",
      body: {
        text: cue.prompt,
        model_id: cue.model_id ?? elevenLabsModel,
        ...(cue.duration_seconds === undefined ? {} : { duration_seconds: cue.duration_seconds }),
        ...(cue.prompt_influence === undefined ? {} : { prompt_influence: cue.prompt_influence }),
        ...(cue.loop ? { loop: true } : {}),
      },
    };
  }
  if (provider === "fal-sa3") {
    if (cue.loop) throw new Error("Stable Audio 3 has no loop option. Generate looping Cues with ElevenLabs.");
    return {
      provider,
      model: falModel,
      url: `https://fal.run/${falModel}`,
      body: {
        prompt: cue.prompt,
        output_format: "mp3",
        bitrate: "128k",
        ...(cue.duration_seconds === undefined ? {} : { duration: cue.duration_seconds }),
      },
    };
  }
  throw new Error(`Unknown provider ${String(provider)}`);
}

/** Which Cues to generate: the named ones, or every Cue without provenance yet. */
export function pendingCues(manifest: CueManifest, names: string[]) {
  for (const name of names) {
    if (!Object.hasOwn(manifest.cues, name)) throw new Error(`cues.json has no Cue named ${name}`);
    if (manifest.cues[name].source) throw new Error(`${name} comes from ${manifest.cues[name].source.url}, not a generator`);
  }
  return names.length
    ? names
    : Object.keys(manifest.cues).filter(name => !manifest.cues[name].generated && !manifest.cues[name].source);
}

/** A Cue whose loudest moment is below this is near-silent and should be regenerated. */
export const quietPeakDb = -20;

/** The file's peak level in dB from ffmpeg's volumedetect, or undefined without ffmpeg. */
function peakDb(path: string) {
  const probe = spawnSync("ffmpeg", ["-hide_banner", "-i", path, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" });
  const match = /max_volume: (-?[\d.]+) dB/.exec(probe.stderr ?? "");
  return match ? Number(match[1]) : undefined;
}

function key(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function elevenLabsPlan() {
  const response = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
    headers: { "xi-api-key": key("ELEVENLABS_API_KEY") },
  });
  if (!response.ok) throw new Error(`ElevenLabs subscription check failed: ${response.status}`);
  const { tier, status } = await response.json() as { tier: string; status: string };
  if (tier === "free" || status !== "active") {
    throw new Error(`ElevenLabs plan is ${tier} (${status}). ADR 0005 ships only paid-plan output.`);
  }
  return `ElevenLabs ${tier}`;
}

async function generate(cue: CueSpec) {
  const request = requestFor(cue);
  if (request.provider === "elevenlabs") {
    const plan = await elevenLabsPlan();
    const response = await fetch(request.url, {
      method: "POST",
      headers: { "xi-api-key": key("ELEVENLABS_API_KEY"), "Content-Type": "application/json" },
      body: JSON.stringify(request.body),
    });
    if (!response.ok) throw new Error(`ElevenLabs ${response.status}: ${await response.text()}`);
    return { audio: new Uint8Array(await response.arrayBuffer()), plan, model: request.model };
  }
  const response = await fetch(request.url, {
    method: "POST",
    headers: { Authorization: `Key ${key("FAL_AI_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify(request.body),
  });
  if (!response.ok) throw new Error(`fal ${response.status}: ${await response.text()}`);
  const { audio, seed } = await response.json() as { audio: { url: string }; seed?: number };
  const file = await fetch(audio.url);
  if (!file.ok) throw new Error(`fal download ${file.status}`);
  return {
    audio: new Uint8Array(await file.arrayBuffer()),
    plan: "fal pay-as-you-go, Stability AI Community License",
    model: request.model,
    seed,
  };
}

async function main([game, ...names]: string[]) {
  if (!game) throw new Error("Usage: npm run cues -- <game> [cue...]");
  const manifestFile = `public/audio/${game}/cues.json`;
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as CueManifest;
  for (const name of pendingCues(manifest, names)) {
    const path = cuePath(game, name);
    const { audio, plan, model, seed } = await generate(manifest.cues[name]);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, audio);
    manifest.cues[name].generated = {
      date: new Date().toISOString().slice(0, 10), plan, model, ...(seed === undefined ? {} : { seed }),
    };
    // Save after every Cue, so a failure part-way keeps the provenance already earned.
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`${path} (${audio.byteLength} bytes, ${plan})`);
    const peak = peakDb(path);
    if (peak !== undefined && peak < quietPeakDb) {
      console.warn(`  ${name} peaks at ${peak} dB, which is near-silent. Reword its prompt and regenerate it.`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
