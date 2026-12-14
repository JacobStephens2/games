import { drawLabelPill, FACTION_PALETTE } from "./render-primitives";
import { type SacredShrine, shrineDisplayState, type SkirmishState } from "./rules";

interface ShrineColors {
  owner: string;
  progress: string;
  ring: string;
  auraInner: string;
  auraOuter: string;
  tag: string;
}

const SHRINE_NEUTRAL_COLOR = "#bfb3ff";
const SHRINE_CONTESTED_COLOR = "#f7c948";
const SHRINE_CONTESTED_TAG = "#ffdf78";

function shrineColorsFor(shrine: SacredShrine, pulse = 0): ShrineColors {
  const display = shrineDisplayState(shrine);
  const owner = shrine.owner ? FACTION_PALETTE[shrine.owner].main : SHRINE_NEUTRAL_COLOR;
  const progress = display.kind === "contested"
    ? SHRINE_CONTESTED_COLOR
    : display.kind === "owned" || display.kind === "capturing"
      ? FACTION_PALETTE[display.side].main
      : FACTION_PALETTE.player.main;
  const tag = display.kind === "contested" ? SHRINE_CONTESTED_TAG : owner;

  if (display.kind === "contested") {
    return {
      owner,
      progress,
      ring: `rgba(247, 201, 72, ${0.65 + 0.35 * pulse})`,
      auraInner: `rgba(247, 201, 72, ${0.18 + 0.14 * pulse})`,
      auraOuter: "rgba(247, 201, 72, 0)",
      tag,
    };
  }
  if (display.kind === "owned" && display.side === "player") {
    return {
      owner,
      progress,
      ring: "rgba(78, 168, 255, 0.58)",
      auraInner: "rgba(78, 168, 255, 0.28)",
      auraOuter: "rgba(78, 168, 255, 0)",
      tag,
    };
  }
  if (display.kind === "owned" && display.side === "rival") {
    return {
      owner,
      progress,
      ring: "rgba(242, 84, 109, 0.58)",
      auraInner: "rgba(242, 84, 109, 0.28)",
      auraOuter: "rgba(242, 84, 109, 0)",
      tag,
    };
  }
  return {
    owner,
    progress,
    ring: "rgba(191, 179, 255, 0.42)",
    auraInner: "rgba(191, 179, 255, 0.16)",
    auraOuter: "rgba(191, 179, 255, 0)",
    tag,
  };
}

function drawShrine(ctx: CanvasRenderingContext2D, shrine: SacredShrine, pulse: number): void {
  const r = shrine.radius;
  const colors = shrineColorsFor(shrine, pulse);

  ctx.save();
  ctx.translate(shrine.x, shrine.y);

  // Soft sanctum aura.
  const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, r + 6);
  aura.addColorStop(0, colors.auraInner);
  aura.addColorStop(1, colors.auraOuter);
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
  ctx.fill();

  // Outer Sacred Shrine boundary ring.
  ctx.strokeStyle = colors.ring;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Progress ring track.
  const ringR = r - 6;
  ctx.strokeStyle = "rgba(16, 16, 27, 0.55)";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // Live capture progress arc.
  const absProgress = Math.min(1, Math.abs(shrine.captureProgress));
  if (absProgress > 0.005) {
    ctx.strokeStyle = colors.progress;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * absProgress);
    ctx.stroke();
  }

  // Central carved Sacred Shrine obelisk diamond (low-profile so units remain crisp on top).
  ctx.fillStyle = "rgba(22, 22, 36, 0.85)";
  ctx.strokeStyle = colors.owner;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(13, 0);
  ctx.lineTo(0, 13);
  ctx.lineTo(-13, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = shrine.contested ? SHRINE_CONTESTED_COLOR : colors.owner;
  ctx.beginPath();
  ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawShrines(ctx: CanvasRenderingContext2D, state: SkirmishState): void {
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 7);
  for (const shrine of state.shrines) {
    drawShrine(ctx, shrine, pulse);
  }
}

export function drawShrineLabels(ctx: CanvasRenderingContext2D, shrines: readonly SacredShrine[]): void {
  for (const shrine of shrines) {
    const colors = shrineColorsFor(shrine);
    const tag = shrine.contested ? "CONTESTED" : shrine.label.toUpperCase();
    drawLabelPill(
      ctx,
      tag,
      shrine.x,
      shrine.y - 30,
      shrine.contested ? 72 : 54,
      15,
      colors.tag,
      "rgba(16, 16, 27, 0.86)",
      9,
    );
  }
}
