import { type Input, type Point, unit } from "./simulation";
import { arenaPoint } from "./render";

function floatingStick() {
  const pad = document.querySelector<HTMLElement>("#pad")!;
  const stick = pad.querySelector<HTMLElement>("#stick")!;
  const thumb = stick.querySelector("i")!;
  let origin: Point | undefined;
  let pointer: number | undefined;
  let direction: Point | undefined;

  function release() {
    if (pointer !== undefined && pad.hasPointerCapture(pointer)) pad.releasePointerCapture(pointer);
    pointer = origin = direction = undefined;
    stick.style.left = stick.style.top = thumb.style.transform = "";
  }

  pad.addEventListener("pointerdown", event => {
    if (pointer !== undefined) return;
    pointer = event.pointerId;
    pad.setPointerCapture(pointer);
    const rect = pad.getBoundingClientRect();
    origin = { x: event.clientX, y: event.clientY };
    stick.style.left = origin.x - rect.left + "px";
    stick.style.top = origin.y - rect.top + "px";
  });
  pad.addEventListener("pointermove", event => {
    if (!origin || pointer !== event.pointerId) return;
    const x = event.clientX - origin.x;
    const y = event.clientY - origin.y;
    const distance = Math.hypot(x, y);
    const scale = Math.min(1, 32 / distance);
    thumb.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
    direction = distance < 6 ? undefined : unit({ x, y });
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    pad.addEventListener(name, event => {
      if (pointer === event.pointerId) release();
    });
  }
  return { direction: () => direction, release };
}

export function bindControls(canvas: HTMLCanvasElement) {
  const keys = new Set<string>();
  const stick = floatingStick();
  let cursor: Point | undefined;
  let blade = false;
  let dash = false;

  function reset() {
    keys.clear();
    stick.release();
    cursor = undefined;
    blade = dash = false;
  }

  window.addEventListener("blur", reset);
  // A second finger held alongside the stick need not generate a click.
  function bindAction(selector: string, act: () => void) {
    const button = document.querySelector<HTMLButtonElement>(selector)!;
    button.addEventListener("pointerdown", event => {
      if (event.button === 0) act();
    });
    button.addEventListener("click", event => {
      if (event.detail === 0) act();
      else button.blur();
    });
  }
  bindAction("#throw", () => { blade = true; });
  bindAction("#dash", () => { dash = true; });
  window.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.code === "Space") {
      if (event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      if (!event.repeat) dash = true;
    } else if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(event.code)) {
      if (event.target instanceof HTMLButtonElement) event.target.blur();
      keys.add(event.code);
    }
  });
  window.addEventListener("keyup", event => keys.delete(event.code));
  function point(event: PointerEvent) {
    cursor = arenaPoint(canvas, event);
  }
  canvas.addEventListener("pointermove", point);
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    point(event);
    blade = true;
  });

  function aim(player: Point) {
    if (stick.direction()) return stick.direction();
    if (!cursor) return;
    const x = cursor.x - player.x;
    const y = cursor.y - player.y;
    if (x || y) return unit({ x, y });
  }

  function read(player: Point): Input {
    const x = Number(keys.has("KeyD")) - Number(keys.has("KeyA"));
    const y = Number(keys.has("KeyS")) - Number(keys.has("KeyW"));
    const move = stick.direction() ?? (x || y ? { x, y } : undefined);
    if (stick.direction()) cursor = undefined;
    const input = { move, aim: aim(player), blade, dash };
    blade = dash = false;
    return input;
  }

  return { read, aim, reset };
}
