import type { Point } from "./geometry";
import { pondSize } from "./patrol";
import type { Input } from "./simulation";

export const snow = 6;
export const extent = pondSize + 2 * snow;
export interface Guide { contact: Point; cursor: Point }

export function bindDrag(canvas: HTMLCanvasElement, send: (time: number, input: Input) => void) {
  let pointer: number | null = null;
  let guide: Guide | null = null;

  function sample(event: PointerEvent, type: "start" | "move" | "release") {
    const bounds = canvas.getBoundingClientRect();
    const scale = bounds.width / extent;
    const touch = event.pointerType === "touch";
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    // Taper near the bottom so a thumb can reach the far snow bank.
    const offset = touch ? Math.min(40, 2 * Math.max(0, bounds.height - y)) : 0;
    const project = (position: number) => Math.max(0, Math.min(extent, position / scale)) - snow;
    const cursor = { x: project(x), y: project(y - offset) };
    if (touch) guide = { contact: { x: project(x), y: project(y) }, cursor };
    send(event.timeStamp, { type, ...cursor });
  }

  function reset() {
    const id = pointer;
    pointer = null;
    guide = null;
    if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  canvas.addEventListener("pointerdown", event => {
    if (pointer !== null || event.button !== 0 || !event.isPrimary) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    sample(event, "start");
  });
  canvas.addEventListener("pointermove", event => {
    if (pointer !== event.pointerId) return;
    const samples = event.getCoalescedEvents?.();
    for (const point of samples?.length ? samples : [event]) sample(point, "move");
  });
  canvas.addEventListener("pointerup", event => {
    if (pointer !== event.pointerId) return;
    sample(event, "release");
    reset();
  });
  function cancel(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    send(event.timeStamp, { type: "cancel" });
    reset();
  }
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("lostpointercapture", cancel);
  return { reset, guide: () => guide };
}
