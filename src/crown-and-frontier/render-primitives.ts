import { type Side } from "./rules";

export interface FactionPalette {
  main: string;
  light: string;
  dark: string;
  trim: string;
}

export const FACTION_PALETTE: Readonly<Record<Side, FactionPalette>> = {
  player: { main: "#4ea8ff", light: "#bfe2ff", dark: "#1d4b82", trim: "#f7c948" },
  rival: { main: "#f2546d", light: "#ffc4cf", dark: "#7d2036", trim: "#ffad5c" },
};

export function drawLabelPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  width: number,
  height: number,
  color: string,
  background: string,
  fontSize = 10,
): void {
  ctx.fillStyle = background;
  roundRect(ctx, cx - width / 2, cy - height / 2, width, height, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.font = `700 ${fontSize}px "Space Grotesk Variable", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy);
}

export function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  ratio: number,
  color: string,
): void {
  const clamped = Math.max(0, Math.min(1, ratio));
  ctx.fillStyle = "rgba(16, 16, 27, 0.82)";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * clamped, height);
}

export function drawPolygon(ctx: CanvasRenderingContext2D, sides: number, radius: number, phase: number): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = phase + (i / sides) * Math.PI * 2;
    const r = radius * (0.86 + 0.14 * Math.sin(i * 2.1));
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}
