import type { Input } from "./run";
import { weaponOrder } from "./rules";

export const graphicsInterrupted = "Graphics interrupted. Waiting for WebGL to recover…";

export function controls(canvas: HTMLCanvasElement, onPlay: (playing: boolean) => void) {
  const enter = document.querySelector<HTMLButtonElement>("#enter")!;
  const phase = document.querySelector("#phase")!;
  const message = document.querySelector("#message")!;
  const sensitivity = document.querySelector<HTMLElement>("#sensitivity")!;
  const slider = sensitivity.querySelector("input")!;
  slider.addEventListener("input", () => {
    sensitivity.querySelector("output")!.value = slider.value + "%";
  });
  let playing = false;
  let requesting = false;
  let lost = false;
  let availableAt = 0;
  let timer = 0;
  const held = new Set<string>();
  let pending: Input = {};

  const slots = "1234567890".slice(0, weaponOrder.length).split("");
  document.querySelector("#weapon-keys")!.textContent = slots.join(" / ");
  const shortcuts = new Map(slots.map((digit, i) => [`Digit${digit}`, weaponOrder[i]]));
  function selectWeapon(code: string) {
    const weapon = shortcuts.get(code);
    if (weapon) pending.weapon = weapon;
  }

  function refresh() {
    clearTimeout(timer);
    const delay = availableAt - performance.now();
    enter.disabled = lost || requesting || delay > 0;
    if (lost) {
      message.textContent = graphicsInterrupted;
      return;
    }
    message.textContent = requesting ? "Capturing mouse…" : delay > 0 ? "Mouse released. Please wait a moment…" : "";
    if (delay > 0) timer = window.setTimeout(refresh, Math.ceil(delay));
  }

  function pause() {
    requesting = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    if (playing) {
      playing = false;
      held.clear();
      pending = {};
      phase.textContent = "Run paused";
      enter.textContent = "Resume";
      sensitivity.hidden = false;
      // Browsers can reject an immediate re-lock after the user's escape gesture.
      availableAt = performance.now() + 1500;
      onPlay(false);
    }
    refresh();
  }

  function reset() {
    pause();
    phase.textContent = "Cavern extraction";
    enter.textContent = "Enter cavern";
    sensitivity.hidden = true;
  }

  function denied() {
    if (!requesting) return;
    requesting = false;
    refresh();
    message.textContent = "Mouse capture failed. Click again to retry.";
  }
  // Promise-based browsers also emit pointerlockerror for the raw request.
  // Its delayed event must not cancel a successful standard retry.
  async function request(raw: boolean) {
    try {
      const result = raw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock();
      if (!result) document.addEventListener("pointerlockerror", denied, { once: true });
      await result;
    } catch (error) {
      if (raw && requesting && error instanceof Error && error.name === "NotSupportedError") {
        await request(false);
      } else {
        denied();
      }
    }
  }
  enter.addEventListener("click", () => {
    requesting = true;
    refresh();
    request(true);
  });
  document.addEventListener("pointerlockchange", () => {
    document.removeEventListener("pointerlockerror", denied);
    if (document.pointerLockElement !== canvas || !requesting) return pause();
    requesting = false;
    playing = true;
    held.forEach(selectWeapon);
    onPlay(true);
  });
  window.addEventListener("blur", pause);
  canvas.addEventListener("webglcontextlost", () => {
    lost = true;
    pause();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    refresh();
  });
  // Track held keys even before Pointer Lock settles: a key pressed while clicking Enter
  // cavern, or in the gap before pointerlockchange fires, must still count once play starts.
  window.addEventListener("keydown", event => {
    if (event.repeat) return;
    held.add(event.code);
    if (!playing) return;
    if (event.code === "Escape") return pause();
    selectWeapon(event.code);
    if (event.code === "KeyF") pending.flare = true;
    if (event.code === "KeyR") pending.reload = true;
  });
  window.addEventListener("keyup", event => held.delete(event.code));
  // Keys released while the window is unfocused never send keyup.
  window.addEventListener("blur", () => held.clear());
  document.addEventListener("mousemove", event => {
    if (!playing) return;
    const scale = Number(slider.value) * 0.000022;
    pending.turn = (pending.turn ?? 0) + event.movementX * scale;
    pending.tilt = (pending.tilt ?? 0) - event.movementY * scale;
  });
  document.addEventListener("mousedown", event => {
    if (playing && event.button === 0) {
      held.add("Fire");
      pending.fire = true;
    }
  });
  document.addEventListener("mouseup", event => {
    if (event.button === 0) held.delete("Fire");
  });
  const startsGesture = wheelGestures();
  document.addEventListener("wheel", event => {
    if (!playing || !event.deltaY) return;
    event.preventDefault();
    if (startsGesture(event.timeStamp)) pending.swapWeapon = true;
  }, { passive: false });

  function read(): Input {
    const input = pending;
    pending = {};
    return {
      ...input,
      forward: Number(held.has("KeyW")) - Number(held.has("KeyS")),
      right: Number(held.has("KeyD")) - Number(held.has("KeyA")),
      sprint: held.has("ShiftLeft") || held.has("ShiftRight"),
      mine: held.has("KeyE"),
      fire: input.fire || held.has("Fire"),
    };
  }
  return { read, reset, pause };
}

/**
 * One scroll gesture swaps weapons once. A trackpad sends a burst of wheel events, so a
 * wheel event starts a new gesture only after a pause since the previous wheel event.
 */
export function wheelGestures(pauseMs = 200) {
  let last = -Infinity;
  return (timeStamp: number) => {
    const starts = timeStamp - last > pauseMs;
    last = timeStamp;
    return starts;
  };
}
