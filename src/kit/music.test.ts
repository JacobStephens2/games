import { afterEach, expect, test, vi } from "vitest";
import { mountAudio } from "./audio";
import { createStemPlayer } from "./music";

const stems = { day: "/day.mp3", night: "/night.mp3" };
afterEach(() => vi.unstubAllGlobals());

// Observe the schedule sent to Web Audio without a sound device or wall-clock timers.
function audioBus() {
  vi.stubGlobal("fetch", async (url: string) => new Response(url === stems.day ? "day" : "night"));
  const source = () => ({ loop: false, loopEnd: 0, connect: vi.fn(), start: vi.fn(), stop: vi.fn() });
  const gain = () => ({ gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn() });
  const context = {
    currentTime: 3,
    decodeAudioData: async (data: ArrayBuffer) => ({ duration: data.byteLength === 3 ? 38.4 : 38.41 }),
    createBufferSource: vi.fn(source),
    createGain: vi.fn(gain),
  };
  return {
    context,
    output: { context } as unknown as GainNode,
    sources: () => context.createBufferSource.mock.results.map(result => result.value),
    gains: () => context.createGain.mock.results.map(result => result.value.gain),
  };
}

test.each(["constructor", "resume"])("a refused AudioContext %s leaves the same stem player pending for the next gesture", async failure => {
  const bus = audioBus();
  let unavailable = true;
  const listeners: Record<string, (event: { isTrusted: boolean }) => void> = {};
  vi.stubGlobal("PointerEvent", class {});
  vi.stubGlobal("window", {
    addEventListener(name: string, handler: typeof listeners[string]) { listeners[name] = handler; },
    AudioContext: class {
      constructor() {
        if (unavailable && failure === "constructor") throw new Error("Audio unavailable");
      }
      createGain() { return { ...bus.output, gain: {}, connect() {} }; }
      async resume() {
        if (unavailable) throw new Error("Resume refused");
      }
    },
  });
  vi.stubGlobal("document", {
    body: { append() {} },
    addEventListener() {},
    createElement() { return { style: {}, addEventListener() {}, before() {}, setAttribute() {} }; },
  });
  const audio = mountAudio();
  // The documented setup calls playMusic once, so that same player must
  // survive a refused first unlock instead of needing a second call.
  const music = audio.playMusic(stems, "day");
  listeners.keydown({ isTrusted: true });
  const timeout = new Promise(resolve => setTimeout(() => resolve("pending"), 100));
  expect(await Promise.race([music.ready, timeout])).toBe("pending");
  expect(bus.sources()).toHaveLength(0);

  unavailable = false;
  listeners.keydown({ isTrusted: true });
  expect(await music.ready).toBe(true);
});

test("stem readiness settles false when no AudioContext implementation exists", async () => {
  vi.stubGlobal("PointerEvent", class {});
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("document", {
    body: { append() {} },
    addEventListener() {},
    createElement() { return { style: {}, addEventListener() {}, before() {}, setAttribute() {} }; },
  });
  const audio = mountAudio();
  expect(await audio.playMusic(stems, "day").ready).toBe(false);
});

test("Adaptive Stems wait for unlock, then loop from a shared beat with the latest selection", async () => {
  const bus = audioBus();
  let unlock!: (output: GainNode) => void;
  const output = new Promise<GainNode>(resolve => { unlock = resolve; });
  const music = createStemPlayer(output, stems, "day");
  music.select("night");
  expect(bus.sources()).toHaveLength(0);
  unlock(bus.output);
  expect(await music.ready).toBe(true);
  const [day, night] = bus.sources();
  expect(day.loop && night.loop).toBe(true);
  expect([day.loopEnd, night.loopEnd]).toEqual([38.4, 38.4]);
  const start = day.start.mock.calls[0][0];
  expect(start).toBeGreaterThanOrEqual(3);
  expect(night.start).toHaveBeenCalledWith(start);
  expect(bus.gains().map(gain => gain.value)).toEqual([0, 0.5]);
});

test("switching mid-fade retargets complementary gains on the same clock without restarting", async () => {
  const bus = audioBus();
  const music = createStemPlayer(Promise.resolve(bus.output), stems, "day");
  await music.ready;
  const [day, night] = bus.gains();
  bus.context.currentTime = 10;
  music.select("night");
  expect(day.setTargetAtTime).toHaveBeenCalledWith(0, 10, expect.any(Number));
  const fade = day.setTargetAtTime.mock.calls[0][2];
  // Spec #87: a phase change crossfades the stems over roughly 0.8-1.5 s.
  expect(4 * fade).toBeGreaterThanOrEqual(0.8);
  expect(4 * fade).toBeLessThanOrEqual(1.5);
  expect(night.setTargetAtTime).toHaveBeenCalledWith(0.5, 10, fade);
  bus.context.currentTime = 10.01;
  music.select("day");
  expect(day.setTargetAtTime).toHaveBeenLastCalledWith(0.5, 10.01, fade);
  expect(night.setTargetAtTime).toHaveBeenLastCalledWith(0, 10.01, fade);
  for (const source of bus.sources()) expect(source.start).toHaveBeenCalledTimes(1);
});

test("one unavailable stem leaves the player silent without starting a partial mix", async () => {
  const bus = audioBus();
  vi.stubGlobal("fetch", async (url: string) => new Response("day", { status: url === stems.day ? 200 : 404 }));
  const music = createStemPlayer(Promise.resolve(bus.output), stems, "day");
  expect(await music.ready).toBe(false);
  expect(bus.sources()).toHaveLength(0);
});

test("stopping before the first gesture cancels pending playback", async () => {
  const bus = audioBus();
  const music = createStemPlayer(Promise.resolve(bus.output), stems, "day");
  music.stop();
  expect(await music.ready).toBe(false);
  expect(bus.sources()).toHaveLength(0);
});

test("stopping a Run fades every layer out and releases the looping sources", async () => {
  const bus = audioBus();
  const music = createStemPlayer(Promise.resolve(bus.output), stems, "day");
  await music.ready;
  bus.context.currentTime = 6;
  music.stop();
  music.select("night");
  for (const gain of bus.gains()) expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 6, expect.any(Number));
  for (const source of bus.sources()) expect(source.stop.mock.calls[0][0]).toBeGreaterThan(6);
});
