import { createStemPlayer } from "./music";

// The key predates the Slice Kit: keeping it lets players' earlier mute choices carry over.
const muteKey = "fun-prototypes:muted";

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
  let muted = false;
  try {
    muted = localStorage.getItem(muteKey) === "true";
  } catch {
    // Storage may be disabled. Keep the preference for this page.
  }

  let context: AudioContext | undefined;
  let output: GainNode | undefined;
  let unlockMusic: ((output: GainNode | undefined) => void) | undefined;
  let stopMusic: (() => void) | undefined;
  let ready: Promise<boolean> | undefined;
  let finishTouch: ((result: boolean | Promise<boolean>) => void) | undefined;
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
    try {
      localStorage.setItem(muteKey, String(muted));
    } catch {
      // The toggle still works when storage is unavailable.
    }
  });

  function unlock(event: Event) {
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
      }
      ready = context.resume().then(() => true, () => false);
    } catch {
      // Some browsers refuse audio creation. Leave the next gesture free to retry.
      ready = Promise.resolve(false);
    }
    ready.then(ok => {
      // A refused unlock is not final for music: playMusic is called once at
      // setup, so keep its resolver for the next gesture instead of settling
      // that player silent. Tones already retry this way via a fresh `ready`.
      if (!ok) return;
      unlockMusic?.(output);
      unlockMusic = undefined;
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
    if (!(await ready) || muted || context?.state !== "running" || !output) return false;

    let destination: AudioNode = output;
    if (pan && context.createStereoPanner) {
      const stereo = context.createStereoPanner();
      stereo.pan.value = pan;
      stereo.connect(output);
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
    const unlocked = new Promise<GainNode | undefined>(resolve => {
      if (!AudioCtor || context?.state === "running") resolve(output);
      else unlockMusic = resolve;
    });
    const music = createStemPlayer(unlocked, urls, initial);
    stopMusic = music.stop;
    return music;
  }

  return { playTone, playNotes, playPluck, playMusic };
}
