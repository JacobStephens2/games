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

export function drawBadgePip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  text: string,
  fontSize: number,
  stroke = false,
): void {
  ctx.fillStyle = "#171424";
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = "#c7fa69";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = "#c7fa69";
  ctx.font = `700 ${fontSize}px "Space Grotesk Variable", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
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
