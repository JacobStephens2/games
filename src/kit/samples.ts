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

  function play(name: Name, pan = 0) {
    const buffer = buffers.get(name);
    if (!buffer || !bus) return false;
    const { context } = bus;
    const source = context.createBufferSource();
    source.buffer = buffer;
    if (pan && context.createStereoPanner) {
      const stereo = context.createStereoPanner();
      stereo.pan.value = pan;
      source.connect(stereo).connect(bus);
    } else {
      source.connect(bus);
    }
    source.start();
    return true;
  }

  return { ready, play };
}
