const muteKey = "fun-prototypes:muted";

function storedMute() {
  try {
    return localStorage.getItem(muteKey) === "true";
  } catch {
    return false;
  }
}

export function mountAudio(container) {
  const target = container ?? document.body;
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  let muted = storedMute();
  let context;
  let output;
  let resumeAttempt;
  let pendingPointerActivation;

  const toggle = document.createElement("button");
  toggle.type = "button";
  if (target === document.body) {
    Object.assign(toggle.style, {
      position: "fixed",
      right: "max(1rem, env(safe-area-inset-right))",
      bottom: "max(1rem, env(safe-area-inset-bottom))",
      minHeight: "44px",
      minWidth: "44px",
    });
  }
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
  target.append(toggle);

  function finishPointerActivation(result) {
    pendingPointerActivation?.finish(result);
    pendingPointerActivation = undefined;
  }

  function unlock(event) {
    if (!AudioContext || !event.isTrusted) return;

    if (event.type === "pointercancel") {
      if (pendingPointerActivation?.pointerId === event.pointerId) finishPointerActivation(false);
      return;
    }
    if (context?.state === "running") {
      finishPointerActivation(true);
      return;
    }
    if (event.type === "pointerdown" && event.pointerType !== "mouse") {
      // Wait for release if a game requests a tone before touch or pen activation.
      if (event.isPrimary) {
        finishPointerActivation(false);
        const gesture = { pointerId: event.pointerId };
        gesture.activationResult = new Promise((resolve) => { gesture.finish = resolve; });
        pendingPointerActivation = gesture;
      }
      return;
    }
    if (navigator.userActivation?.isActive === false) {
      if (event.type === "pointerup" && pendingPointerActivation?.pointerId === event.pointerId) {
        finishPointerActivation(false);
      }
      return;
    }

    try {
      if (!context) {
        context = new AudioContext();
        output = context.createGain();
        output.gain.value = muted ? 0 : 1;
        output.connect(context.destination);
      }
      resumeAttempt = context.resume().then(() => true, () => false);
    } catch {
      resumeAttempt = Promise.resolve(false);
    }
    finishPointerActivation(resumeAttempt);
  }

  for (const event of ["pointerdown", "pointerup", "pointercancel", "touchend", "keydown"]) {
    window.addEventListener(event, unlock, { capture: true, passive: true });
  }

  async function playNotes(notes, { waitForActivation = true, pluck = false } = {}) {
    if (!notes.length || muted) return false;
    if (context?.state !== "running") {
      if (!waitForActivation) return false;
      const unlocked = await (pendingPointerActivation?.activationResult ?? resumeAttempt);
      if (!unlocked || muted || context?.state !== "running") return false;
    }

    let start = context.currentTime;
    for (const { frequency, seconds = 0.12, type = "sine", endFrequency = frequency, volume = 0.18 } of notes) {
      const end = start + seconds;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.connect(envelope).connect(output);
      if (pluck) {
        oscillator.type = "triangle";
        oscillator.frequency.value = frequency;
        envelope.gain.setValueAtTime(0.001, start);
        envelope.gain.linearRampToValueAtTime(0.21, start + Math.min(0.006, seconds / 2));
        envelope.gain.exponentialRampToValueAtTime(0.001, end);
      } else {
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, start);
        if (endFrequency !== frequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, end);
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(volume, start + Math.min(0.01, seconds / 2));
        envelope.gain.linearRampToValueAtTime(0, end);
      }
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
    playPluck: (frequency, seconds = 0.22) => playNotes([{ frequency, seconds }], { pluck: true }),
    playNotes,
  };
}
