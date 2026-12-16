import assert from "node:assert/strict";
import test from "node:test";
import { cuePath, pendingCues, requestFor } from "../scripts/generate-cues.ts";

test("an ElevenLabs Cue asks for 128 kbps MP3 and sends only the options it sets", () => {
  const request = requestFor({ prompt: "Crackling campfire at night", duration_seconds: 8, loop: true });
  assert.equal(request.url, "https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128");
  assert.deepEqual(request.body, {
    text: "Crackling campfire at night", model_id: "eleven_text_to_sound_v2", duration_seconds: 8, loop: true,
  });
  assert.deepEqual(requestFor({ prompt: "Pistol shot" }).body, { text: "Pistol shot", model_id: "eleven_text_to_sound_v2" });
});

test("a Stable Audio 3 Cue goes to fal and refuses a loop it cannot make", () => {
  const request = requestFor({ prompt: "Ice shatter", duration_seconds: 1.5, provider: "fal-sa3" });
  assert.equal(request.url, "https://fal.run/fal-ai/stable-audio-3/small/sfx/text-to-audio");
  assert.deepEqual(request.body, { prompt: "Ice shatter", output_format: "mp3", bitrate: "128k", duration: 1.5 });
  assert.throws(() => requestFor({ prompt: "Wind", loop: true, provider: "fal-sa3" }), /no loop option/);
});

test("only Cues without provenance are generated unless named", () => {
  const manifest = { cues: {
    shot: { prompt: "Pistol shot", generated: { date: "2026-12-15", plan: "ElevenLabs starter", model: "m" } },
    hit: { prompt: "Bullet impact on rock" },
  } };
  assert.deepEqual(pendingCues(manifest, []), ["hit"]);
  assert.deepEqual(pendingCues(manifest, ["shot"]), ["shot"]);
  assert.throws(() => pendingCues(manifest, ["missing"]), /no Cue named missing/);
});

test("open-licensed Cues are never sent to a generator", () => {
  const source = { url: "https://kenney.nl/assets/sci-fi-sounds", author: "Kenney", license: "CC0", file: "laserLarge_000.ogg", retrieved: "2026-12-15" };
  const manifest = { cues: { shot: { source }, hit: { prompt: "Bullet impact" } } };
  assert.deepEqual(pendingCues(manifest, []), ["hit"]);
  assert.throws(() => pendingCues(manifest, ["shot"]), /comes from https:\/\/kenney\.nl/);
});

test("Cue files land beside cues.json and names cannot escape the folder", () => {
  assert.equal(cuePath("deep-vein", "shot"), "public/audio/deep-vein/cues/shot.mp3");
  assert.throws(() => cuePath("deep-vein", "../../secrets"), /kebab-case/);
});
