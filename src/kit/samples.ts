/**
 * A Genre Slice's Sampled Cues, fetched and decoded once audio unlocks. `play` returns false
 * until a sample is decoded (or when it never will be) so the caller plays its synthesized Cue.
 */
export function createSampleBank<Name extends string>(
  unlocked: Promise<GainNode | undefined>, urls: Record<Name, string>,
) {
  const buffers = new Map<Name, AudioBuffer>();
  let bus: GainNode | undefined;

  const ready = unlocked.then(async output => {
    if (!output) return false;
    const { context } = output;
    const names = Object.keys(urls) as Name[];
    // Each sample loads on its own: one missing or corrupt file must not silence the rest.
    const loaded = await Promise.all(names.map(async name => {
      try {
        const response = await fetch(urls[name]);
        if (!response.ok) return false;
        buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()));
        return true;
      } catch {
        return false;
      }
    }));
    bus = output;
    return loaded.every(Boolean);
  }).catch(() => false);

  function play(name: Name, pan = 0, volume = 1) {
    const buffer = buffers.get(name);
    if (!buffer || !bus) return false;
    const { context } = bus;
    const source = context.createBufferSource();
    source.buffer = buffer;
    let destination: AudioNode = bus;
    if (volume !== 1) {
      const level = context.createGain();
      level.gain.value = volume;
      level.connect(destination);
      destination = level;
    }
    if (pan && context.createStereoPanner) {
      const stereo = context.createStereoPanner();
      stereo.pan.value = pan;
      source.connect(stereo).connect(destination);
    } else {
      source.connect(destination);
    }
    source.start();
    return true;
  }

  /**
   * Loops an ambience bed at `volume` once it is decoded, even if called before audio unlocks.
   * Returns a stop function that fades it out. A missing sample stays silent: an ambience bed
   * has no synthesized fallback.
   */
  function loop(name: Name, volume = 1) {
    let stopped = false;
    let stopSource: (() => void) | undefined;
    void ready.then(() => {
      const buffer = buffers.get(name);
      if (stopped || !buffer || !bus) return;
      const { context } = bus;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const level = context.createGain();
      level.gain.value = volume;
      source.connect(level).connect(bus);
      source.start();
      stopSource = () => {
        level.gain.setTargetAtTime(0, context.currentTime, 0.1);
        source.stop(context.currentTime + 0.5);
      };
    });
    return () => {
      stopped = true;
      stopSource?.();
      stopSource = undefined;
    };
  }

  return { ready, play, loop, has: (name: Name) => Boolean(bus && buffers.has(name)) };
}
