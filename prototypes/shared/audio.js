const muteKey = "fun-prototypes:muted";

function storedMute() {
  try {
    return localStorage.getItem(muteKey) === "true";
  } catch {
    return false;
  }
}

export function mountAudio() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  let muted = storedMute();
  let context;
  let output;
  let ready;
  let pendingTouch;

  const toggle = document.createElement("button");
  toggle.type = "button";
  Object.assign(toggle.style, {
    position: "fixed",
    right: "max(1rem, env(safe-area-inset-right))",
    bottom: "max(1rem, env(safe-area-inset-bottom))",
    minHeight: "44px",
    minWidth: "44px",
  });
  toggle.textContent = muted ? "Unmute" : "Mute";
  toggle.addEventListener("click", () => {
    muted = !muted;
    toggle.textContent = muted ? "Unmute" : "Mute";
    if (output) output.gain.value = muted ? 0 : 1;
    try {
      localStorage.setItem(muteKey, String(muted));
    } catch {
      // Keep the current page's preference when browser storage is unavailable.
    }
  });
  document.body.append(toggle);

  function finishTouch(result) {
    pendingTouch?.finish(result);
    pendingTouch = undefined;
  }

  function unlock(event) {
    if (!AudioContext || !event.isTrusted) return;

    if (event.type === "pointercancel") {
      if (pendingTouch?.pointerId === event.pointerId) finishTouch(false);
      return;
    }
    if (context?.state === "running") {
      finishTouch(true);
      return;
    }
    if (event.type === "pointerdown" && event.pointerType !== "mouse") {
      // Wait for release if a game requests a tone before touch or pen activation.
      if (event.isPrimary) {
        finishTouch(false);
        const gesture = { pointerId: event.pointerId };
        gesture.released = new Promise((resolve) => { gesture.finish = resolve; });
        pendingTouch = gesture;
      }
      return;
    }
    if (navigator.userActivation?.isActive === false) {
      if (event.type === "pointerup" && pendingTouch?.pointerId === event.pointerId) finishTouch(false);
      return;
    }

    try {
      if (!context) {
        context = new AudioContext();
        output = context.createGain();
        output.gain.value = muted ? 0 : 1;
        output.connect(context.destination);
      }
      ready = context.resume().then(() => true, () => false);
    } catch {
      ready = Promise.resolve(false);
    }
    finishTouch(ready);
  }

  for (const event of ["pointerdown", "pointerup", "pointercancel", "touchend", "keydown"]) {
    window.addEventListener(event, unlock, { capture: true, passive: true });
  }

  async function playNotes(notes) {
    if (!notes.length || muted) return false;
    const unlocked = context?.state === "running" || await (pendingTouch?.released ?? ready);
    if (!unlocked || muted || context?.state !== "running") return false;

    let start = context.currentTime;
    for (const { frequency, seconds = 0.12 } of notes) {
      const end = start + seconds;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.frequency.value = frequency;
      oscillator.connect(envelope).connect(output);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(0.18, start + Math.min(0.01, seconds / 2));
      envelope.gain.linearRampToValueAtTime(0, end);
      oscillator.start(start);
      oscillator.stop(end);
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
      };
      start = end;
    }
    return true;
  }

  return {
    playTone: (frequency, seconds) => playNotes([{ frequency, seconds }]),
    playNotes,
  };
}
