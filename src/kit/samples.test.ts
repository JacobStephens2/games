import { afterEach, expect, test, vi } from "vitest";
import { isClassicAudio } from "./audio";
import { createSampleBank } from "./samples";

afterEach(() => vi.unstubAllGlobals());

// Observe what reaches Web Audio without a sound device.
function cueBus() {
  const sources: {
    buffer?: unknown; loop: boolean;
    connect: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>;
  }[] = [];
  const context = {
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => {
      if (new TextDecoder().decode(data) === "corrupt") throw new Error("Cannot decode");
      return { duration: 0.4 };
    }),
    currentTime: 0,
    createGain: () => ({ gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn((node: unknown) => node) }),
    createBufferSource() {
      const source = { loop: false, connect: vi.fn((node: unknown) => node), start: vi.fn(), stop: vi.fn() };
      sources.push(source);
      return source;
    },
  };
  return { output: { context } as unknown as GainNode, sources };
}

test("a decoded sample plays through the Cue bus", async () => {
  vi.stubGlobal("fetch", async () => new Response("shot"));
  const bus = cueBus();
  const bank = createSampleBank(Promise.resolve(bus.output), { shot: "/audio/game/shot.mp3" });

  expect(await bank.ready).toBe(true);
  expect(bank.play("shot")).toBe(true);
  expect(bus.sources).toHaveLength(1);
  expect(bus.sources[0].connect).toHaveBeenCalledWith(bus.output);
  expect(bus.sources[0].start).toHaveBeenCalled();
});

test("a sample still loading reports false so the synthesized Cue plays instead", () => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const bank = createSampleBank(Promise.resolve(cueBus().output), { shot: "/audio/game/shot.mp3" });
  expect(bank.play("shot")).toBe(false);
});

test("a missing or undecodable sample falls back without silencing the others", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url.includes("missing") ? new Response("", { status: 404 }) : new Response(url.includes("corrupt") ? "corrupt" : "ok"));
  const bus = cueBus();
  const bank = createSampleBank(Promise.resolve(bus.output), {
    hit: "/audio/game/hit.mp3", lost: "/audio/game/missing.mp3", broken: "/audio/game/corrupt.mp3",
  });

  expect(await bank.ready).toBe(false);
  expect(bank.play("lost")).toBe(false);
  expect(bank.play("broken")).toBe(false);
  expect(bank.play("hit")).toBe(true);
});

test("without Web Audio or under ?audio=classic nothing is fetched and every play falls back", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const bank = createSampleBank(Promise.resolve(undefined), { shot: "/audio/game/shot.mp3" });

  expect(await bank.ready).toBe(false);
  expect(bank.play("shot")).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test("?audio=classic selects the pre-ADR 0005 audio", () => {
  expect(isClassicAudio("?audio=classic")).toBe(true);
  expect(isClassicAudio("?seed=abc&audio=classic")).toBe(true);
  expect(isClassicAudio("?seed=abc")).toBe(false);
  expect(isClassicAudio("")).toBe(false);
});

test("an ambience bed requested before unlock starts looping once decoded, and stops on request", async () => {
  vi.stubGlobal("fetch", async () => new Response("wind"));
  const bus = cueBus();
  let unlock!: (output: GainNode) => void;
  const bank = createSampleBank(new Promise<GainNode>(resolve => { unlock = resolve; }), { wind: "/audio/game/wind.mp3" });

  const stop = bank.loop("wind", 0.3);
  expect(bus.sources).toHaveLength(0);
  unlock(bus.output);
  await bank.ready;
  await Promise.resolve();
  expect(bus.sources).toHaveLength(1);
  expect(bus.sources[0].loop).toBe(true);
  stop();
  expect(bus.sources[0].stop).toHaveBeenCalled();
});

test("an ambience bed stopped before it loads never starts", async () => {
  vi.stubGlobal("fetch", async () => new Response("wind"));
  const bus = cueBus();
  const bank = createSampleBank(Promise.resolve(bus.output), { wind: "/audio/game/wind.mp3" });
  bank.loop("wind")();
  await bank.ready;
  await Promise.resolve();
  expect(bus.sources).toHaveLength(0);
});
