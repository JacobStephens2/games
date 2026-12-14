const muteKey = "fun-game:muted";

export function mountAudio(container = document.body) {
  let muted = false;
  try {
    muted = localStorage.getItem(muteKey) === "true";
  } catch {
    // Storage may be disabled. Keep the preference for this page.
  }

  let context: AudioContext | undefined;
  let output: GainNode | undefined;
  let ready: Promise<void> | undefined;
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
    if (!event.isTrusted || !window.AudioContext || context?.state === "running") return;
    // A touch or pen activates the page on release.
    if (event instanceof PointerEvent && event.type === "pointerdown" && event.pointerType !== "mouse") return;
    if (!context) {
      context = new AudioContext();
      output = context.createGain();
      output.connect(context.destination);
      applyMute();
    }
    ready = context.resume().catch(() => {});
  }
  for (const event of ["pointerdown", "pointerup", "keydown"]) {
    window.addEventListener(event, unlock, { capture: true, passive: true });
  }

  async function playTone(frequency: number, seconds = 0.12, type: OscillatorType = "sine") {
    if (muted || !context || !output) return false;
    await ready;
    if (muted || context.state !== "running") return false;

    const start = context.currentTime;
    const voice = context.createOscillator();
    voice.type = type;
    voice.frequency.value = frequency;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(0.18, start + Math.min(0.01, seconds / 2));
    envelope.gain.linearRampToValueAtTime(0, start + seconds);
    voice.connect(envelope).connect(output);
    voice.start(start);
    voice.stop(start + seconds);
    return true;
  }

  return { playTone };
}
