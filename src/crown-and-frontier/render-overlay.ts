import { findBuilding, type SkirmishState, type Vec2, type VisualEffect } from "./rules";

export interface MarqueeBox {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface RenderOverlay {
  selectedUnitIds: ReadonlySet<number>;
  controlGroups: readonly ReadonlySet<number>[];
  marquee: MarqueeBox | null;
  hoverWorld: Vec2 | null;
  cursorMode: "normal" | "attackMove" | "move";
}

export function drawRallyLines(ctx: CanvasRenderingContext2D, state: SkirmishState): void {
  const keep = findBuilding(state.buildings, "player", "keep", "built");
  if (!keep || keep.rallyNodeId === null) return;
  const rallyNode = state.nodes.find(n => n.id === keep.rallyNodeId && n.amount > 0);
  if (!rallyNode) return;

  ctx.save();
  ctx.strokeStyle = "rgba(199, 250, 105, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(keep.x, keep.y);
  ctx.lineTo(rallyNode.x, rallyNode.y);
  ctx.stroke();
  ctx.restore();
}

function drawOrderMarker(ctx: CanvasRenderingContext2D, kind: "move" | "gather" | "attackMove" | "attackTarget", t: number, alpha: number): void {
  const color = kind === "move"
    ? `rgba(199, 250, 105, ${alpha})`
    : kind === "gather"
      ? `rgba(255, 223, 120, ${alpha})`
      : `rgba(255, 92, 119, ${alpha})`;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  const radius = 5 + t * 18;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  if (kind === "attackMove" || kind === "attackTarget") {
    ctx.beginPath();
    ctx.moveTo(-radius * 0.6, 0);
    ctx.lineTo(radius * 0.6, 0);
    ctx.moveTo(0, -radius * 0.6);
    ctx.lineTo(0, radius * 0.6);
    ctx.stroke();
  }
}

function drawEffect(ctx: CanvasRenderingContext2D, fx: VisualEffect): void {
  const t = fx.age / fx.duration;
  const alpha = Math.max(0, 1 - t);
  ctx.save();
  ctx.translate(fx.x, fx.y);

  switch (fx.kind) {
    case "slash":
      ctx.strokeStyle = `rgba(255, 245, 200, ${alpha * 0.9})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 6 + t * 10, -0.8, 0.8);
      ctx.stroke();
      break;

    case "burst":
      ctx.strokeStyle = `rgba(247, 201, 72, ${alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 18 + t * 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(199, 250, 105, ${alpha * 0.7})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10 + t * 28, 0, Math.PI * 2);
      ctx.stroke();
      break;

    case "techUpgrade": {
      ctx.strokeStyle = `rgba(213, 179, 255, ${alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 16 + t * 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(247, 201, 72, ${alpha * 0.85})`;
      ctx.lineWidth = 2;
      const spark = 10 + t * 24;
      ctx.beginPath();
      ctx.moveTo(0, -spark);
      ctx.lineTo(spark * 0.7, -spark * 0.7);
      ctx.lineTo(spark, 0);
      ctx.lineTo(spark * 0.7, spark * 0.7);
      ctx.lineTo(0, spark);
      ctx.lineTo(-spark * 0.7, spark * 0.7);
      ctx.lineTo(-spark, 0);
      ctx.lineTo(-spark * 0.7, -spark * 0.7);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case "alert": {
      ctx.strokeStyle = `rgba(255, 198, 72, ${alpha})`;
      ctx.lineWidth = 2.5;
      const size = 12 + t * 28;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size, 0);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case "move":
    case "gather":
    case "attackMove":
    case "attackTarget":
      drawOrderMarker(ctx, fx.kind, t, alpha);
      break;
  }

  ctx.restore();
}

export function drawEffects(ctx: CanvasRenderingContext2D, effects: readonly VisualEffect[]): void {
  for (const fx of effects) {
    drawEffect(ctx, fx);
  }
}

export function drawMarquee(ctx: CanvasRenderingContext2D, box: MarqueeBox): void {
  const x = Math.min(box.startX, box.endX);
  const y = Math.min(box.startY, box.endY);
  const w = Math.abs(box.endX - box.startX);
  const h = Math.abs(box.endY - box.startY);
  ctx.save();
  ctx.fillStyle = "rgba(199, 250, 105, 0.14)";
  ctx.strokeStyle = "#c7fa69";
  ctx.lineWidth = 1.5;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}
