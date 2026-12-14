// Shared with the Round 1 harness so one mute choice covers the whole Catalog origin.
const muteKey = "fun-prototypes:muted";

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
    if (output) output.gain.value = muted ? 0 : 1;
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
    if (!context) {
      context = new AudioCtor();
      output = context.createGain();
      output.connect(context.destination);
      applyMute();
    }
    ready = context.resume().then(() => true, () => false);
    finishTouch?.(ready);
    finishTouch = undefined;
  }
  for (const event of ["pointerdown", "pointerup", "pointercancel", "touchend", "keydown"]) {
    window.addEventListener(event, unlock, { capture: true, passive: true });
  }

  async function playTone(frequency: number, seconds = 0.12, type: OscillatorType = "sine", pan = 0) {
    if (muted || !ready) return false;
    if (!(await ready) || muted || context?.state !== "running" || !output) return false;

    const start = context.currentTime;
    const voice = context.createOscillator();
    voice.type = type;
    voice.frequency.value = frequency;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(0.18, start + Math.min(0.01, seconds / 2));
    envelope.gain.linearRampToValueAtTime(0, start + seconds);
    voice.connect(envelope);
    if (pan && context.createStereoPanner) {
      const stereo = context.createStereoPanner();
      stereo.pan.value = pan;
      envelope.connect(stereo).connect(output);
    } else {
      envelope.connect(output);
    }
    voice.start(start);
    voice.stop(start + seconds);
    return true;
  }

  return { playTone };
}
