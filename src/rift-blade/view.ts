import { height, width } from "./simulation";

export const rim = 32;
export const viewWidth = width + rim * 2;
export const viewHeight = height + rim * 2;

export function arenaPoint(canvas: HTMLCanvasElement, event: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * viewWidth - rim,
    y: (event.clientY - rect.top) / rect.height * viewHeight - rim,
  };
}
