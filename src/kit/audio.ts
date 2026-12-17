import { createStemPlayer } from "./music";
import { createSampleBank } from "./samples";
import { readStoredFlag, writeStoredFlag } from "./storage";

// The key predates the Slice Kit: keeping it lets players' earlier mute choices carry over.
const muteKey = "fun-prototypes:muted";
const musicOffKey = "games:music-off";

/**
 * `?audio=classic` plays a Genre Slice as it sounded before ADR 0005: synthesized Cues only,
 * with no Adaptive Stems or Sampled Cues, so the two can be compared by ear.
 */
/** The Feedback prompt for a Genre Slice that plays Adaptive Stems or Sampled Cues. */
export const audioFeedbackPrompt = "How do the music and sound feel?";

export function isClassicAudio(search = globalThis.location?.search ?? "") {
  return new URLSearchParams(search).get("audio") === "classic";
}

export interface Note {
  frequency: number;
  seconds?: number;
  type?: OscillatorType;
  endFrequency?: number;
  volume?: number;
}

export function mountAudio(container = document.body) {
  const AudioCtor = window.AudioContext
    ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const classic = isClassicAudio();
  let muted = readStoredFlag(muteKey);
  let musicOff = readStoredFlag(musicOffKey);

  let context: AudioContext | undefined;
  let output: GainNode | undefined;
  // Mute silences the master output. The Music toggle silences only the music bus, so
  // Adaptive Stems keep their place underneath and Cues stay audible.
  let musicBus: GainNode | undefined;
  let cueBus: GainNode | undefined;
  let waiting: ((buses: { music: GainNode; cues: GainNode } | undefined) => void)[] = [];
  let stopMusic: (() => void) | undefined;
  let musicToggle: HTMLButtonElement | undefined;
  let ready: Promise<boolean> | undefined;
  let finishTouch: ((result: boolean | Promise<boolean>) => void) | undefined;
  // Whether audio was still locked when the latest press began, so the press unlocks it.
  let gestureFoundLocked = false;
  const toggle = document.createElement("button");
  toggle.type = "button";
  if (container === document.body) {
    toggle.style.cssText = "position:fixed;right:1rem;bottom:1rem;min-height:44px;min-width:44px";
  }
  container.append(toggle);

  function applyMute() {
    toggle.textContent = muted ? "Unmute" : "Mute";
    if (output) output.gain.setTargetAtTime(muted ? 0 : 1, output.context.currentTime, 0.005);
  }
  applyMute();
  toggle.addEventListener("click", () => {
    muted = !muted;
    applyMute();
    writeStoredFlag(muteKey, muted);
  });

  function applyMusic() {
    musicToggle?.setAttribute("aria-pressed", String(!musicOff));
    if (musicBus) musicBus.gain.setTargetAtTime(musicOff ? 0 : 1, musicBus.context.currentTime, 0.005);
  }

  // Only a Genre Slice with a soundtrack shows the Music toggle, beside Mute.
  function mountMusicToggle() {
    if (musicToggle) return;
    musicToggle = document.createElement("button");
    musicToggle.type = "button";
    musicToggle.className = "music-toggle";
    musicToggle.textContent = "Music";
    toggle.before(musicToggle);
    musicToggle.addEventListener("click", () => {
      // A press that unlocks audio is the player asking to hear music that was on but
      // silent, so it starts the music rather than turning it off.
      if (!musicOff && gestureFoundLocked) return;
      musicOff = !musicOff;
      applyMusic();
      writeStoredFlag(musicOffKey, musicOff);
    });
    applyMusic();
  }

  /** Resolves with the music and Cue buses once a gesture unlocks audio, or undefined without Web Audio. */
  function buses() {
    return new Promise<{ music: GainNode; cues: GainNode } | undefined>(resolve => {
      if (!AudioCtor) resolve(undefined);
      else if (context?.state === "running" && musicBus && cueBus) resolve({ music: musicBus, cues: cueBus });
      else waiting.push(resolve);
    });
  }

  function unlock(event: Event) {
    if (event.type === "pointerdown" || event.type === "keydown") {
      gestureFoundLocked = event.isTrusted && Boolean(AudioCtor) && context?.state !== "running";
    }
    if (!event.isTrusted || !AudioCtor || context?.state === "running") return;
    if (event instanceof PointerEvent) {
      if (!event.isPrimary) return;
      if (event.type === "pointercancel") {
        finishTouch?.(false);
        finishTouch = undefined;
        return;
      }
      // Touch and pen activate on release. Hold tones requested during the press.
      if (event.type === "pointerdown" && event.pointerType !== "mouse") {
        finishTouch?.(false);
        ready = new Promise(resolve => { finishTouch = resolve; });
        return;
      }
    }
    try {
      if (!context) {
        context = new AudioCtor();
        output = context.createGain();
        output.gain.value = muted ? 0 : 1;
        output.connect(context.destination);
        musicBus = context.createGain();
        musicBus.gain.value = musicOff ? 0 : 1;
        musicBus.connect(output);
        cueBus = context.createGain();
        cueBus.connect(output);
      }
      ready = context.resume().then(() => true, () => false);
    } catch {
      // Some browsers refuse audio creation. Leave the next gesture free to retry.
      ready = Promise.resolve(false);
    }
    ready.then(ok => {
      // A refused unlock is not final for music or samples: playMusic and loadSamples
      // are called once at setup, so keep their resolvers for the next gesture instead
      // of settling them silent. Tones already retry this way via a fresh `ready`.
      if (!ok || !musicBus || !cueBus) return;
      const unlocked = { music: musicBus, cues: cueBus };
      for (const resolve of waiting) resolve(unlocked);
      waiting = [];
    });
    finishTouch?.(ready);
    finishTouch = undefined;
  }
  for (const event of ["pointerdown", "pointerup", "pointercancel", "touchend", "keydown"]) {
    window.addEventListener(event, unlock, { capture: true, passive: true });
  }

  // A hidden tab goes quiet and picks up where it left off when it returns.
  let hiddenSuspend = false;
  document.addEventListener("visibilitychange", () => {
    if (!context) return;
    if (document.hidden && context.state === "running") {
      hiddenSuspend = true;
      void context.suspend();
    } else if (!document.hidden && hiddenSuspend) {
      hiddenSuspend = false;
      void context.resume();
    }
  });

  async function playNotes(notes: readonly Note[], { waitForActivation = true, pluck = false, pan = 0 } = {}) {
    if (!notes.length || muted || !ready) return false;
    if (!waitForActivation && context?.state !== "running") return false;
    if (!(await ready) || muted || context?.state !== "running" || !cueBus) return false;

    let destination: AudioNode = cueBus;
    if (pan && context.createStereoPanner) {
      const stereo = context.createStereoPanner();
      stereo.pan.value = pan;
      stereo.connect(cueBus);
      destination = stereo;
    }
    let start = context.currentTime;
    for (const { frequency, seconds = 0.12, type = "sine", endFrequency, volume = 0.18 } of notes) {
      const end = start + seconds;
      const voice = context.createOscillator();
      voice.type = pluck ? "triangle" : type;
      voice.frequency.value = frequency;
      if (endFrequency !== undefined && endFrequency !== frequency) {
        voice.frequency.setValueAtTime(frequency, start);
        voice.frequency.exponentialRampToValueAtTime(endFrequency, end);
      }
      const envelope = context.createGain();
      const gain = envelope.gain;
      gain.setValueAtTime(0, start);
      if (pluck) {
        gain.linearRampToValueAtTime(0.21, start + Math.min(0.006, seconds / 2));
        gain.exponentialRampToValueAtTime(0.001, end);
      } else {
        gain.linearRampToValueAtTime(volume, start + Math.min(0.01, seconds / 2));
        gain.linearRampToValueAtTime(0, end);
      }
      voice.connect(envelope).connect(destination);
      voice.start(start);
      voice.stop(end);
      start = end;
    }
    return true;
  }

  function playTone(frequency: number, seconds?: number, type?: OscillatorType, pan = 0) {
    return playNotes([{ frequency, seconds, type }], { pan });
  }

  function playPluck(frequency: number, seconds = 0.22) {
    return playNotes([{ frequency, seconds }], { pluck: true });
  }

  function playMusic<Stem extends string>(urls: Record<Stem, string>, initial: NoInfer<Stem>) {
    stopMusic?.();
    if (!classic) mountMusicToggle();
    const unlocked = classic ? Promise.resolve(undefined) : buses().then(bus => bus?.music);
    const music = createStemPlayer(unlocked, urls, initial);
    stopMusic = music.stop;
    return music;
  }

  /**
   * Pre-decodes a Genre Slice's Sampled Cues once audio unlocks. `play` falls back to the
   * synthesized Cue while a sample is loading, missing, undecodable or under `?audio=classic`.
   * The fallback is a note sequence, or a function for a Cue built from overlapping tones.
   */
  function loadSamples<Name extends string>(urls: Record<Name, string>) {
    const unlocked = classic ? Promise.resolve(undefined) : buses().then(bus => bus?.cues);
    const bank = createSampleBank(unlocked, urls);
    return {
      ready: bank.ready,
      /** Loops an ambience bed on the Cue bus. Call the returned function to fade it out. */
      loop: (name: Name, { volume = 1 } = {}) => bank.loop(name, volume),
      /** Whether `play(name)` would play the sample now rather than its fallback. */
      has: (name: Name) => !muted && context?.state === "running" && bank.has(name),
      play(name: Name, fallback: readonly Note[] | (() => Promise<boolean>), { pan = 0, volume = 1 } = {}) {
        if (!muted && context?.state === "running" && bank.play(name, pan, volume)) return Promise.resolve(true);
        return typeof fallback === "function" ? fallback() : playNotes(fallback, { pan });
      },
    };
  }

  return { playTone, playNotes, playPluck, playMusic, loadSamples, isMuted: () => muted };
}
