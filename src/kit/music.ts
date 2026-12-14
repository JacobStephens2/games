// Leave headroom for SFX even when a stem peaks at full scale.
const musicLevel = 0.5;
// A setTargetAtTime fade is 98% of the way there after four time constants: about 1 s here.
export const crossfadeTimeConstant = 0.25;

export function createStemPlayer<Stem extends string>(
  unlocked: Promise<GainNode | undefined>, urls: Record<Stem, string>, initial: NoInfer<Stem>,
) {
  let selected = initial;
  let crossfade: (() => void) | undefined;
  const controller = new AbortController();
  const { signal } = controller;
  const cancelled = new Promise<false>(resolve => signal.addEventListener("abort", () => resolve(false)));

  const started = unlocked.then(async output => {
    if (signal.aborted || !output || !Object.hasOwn(urls, selected)) return false;
    const { context } = output;
    const names = Object.keys(urls) as Stem[];
    const buffers = await Promise.all(names.map(async name => {
      const response = await fetch(urls[name], { signal });
      if (!response.ok) throw new Error(`Cannot load ${name}`);
      return context.decodeAudioData(await response.arrayBuffer());
    }));
    if (signal.aborted) return false;
    // Trim encoder padding to one loop period. Never restart individual layers.
    const loopEnd = Math.min(...buffers.map(buffer => buffer.duration));
    const layers = buffers.map((buffer, index) => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopEnd = loopEnd;
      const level = context.createGain();
      level.gain.value = names[index] === selected ? musicLevel : 0;
      source.connect(level);
      level.connect(output);
      return { name: names[index], source, gain: level.gain };
    });
    const start = context.currentTime + 0.02;
    for (const { source } of layers) source.start(start);

    crossfade = () => {
      // Each target starts at the instantaneous gain. Equal time constants keep the
      // sum at musicLevel even when a second switch interrupts the first fade.
      const now = context.currentTime;
      for (const { name, gain } of layers) {
        gain.setTargetAtTime(name === selected ? musicLevel : 0, now, crossfadeTimeConstant);
      }
    };
    signal.addEventListener("abort", () => {
      crossfade = undefined;
      const now = context.currentTime;
      for (const { source, gain } of layers) {
        gain.setTargetAtTime(0, now, 0.005);
        source.stop(now + 0.05);
      }
    }, { once: true });
    return true;
  }).catch(() => false);

  function select(name: Stem) {
    if (selected === name || !Object.hasOwn(urls, name)) return;
    selected = name;
    crossfade?.();
  }

  return { ready: Promise.race([started, cancelled]), select, stop: () => controller.abort() };
}
