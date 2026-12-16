import { chooseVillagerRallyNode, findBuilding, type Building, type QueuedOrder, type SkirmishState, type UnitOrder, type Vec2, type VisualEffect } from "./rules";

export interface MarqueeBox {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface RenderOverlay {
  readonly selectedBuilding: Building | null;
  selectedUnitIds: ReadonlySet<number>;
  controlGroups: readonly ReadonlySet<number>[];
  marquee: MarqueeBox | null;
  hoverWorld: Vec2 | null;
}

function destination(state: SkirmishState, order: UnitOrder | QueuedOrder): Vec2 | undefined {
  switch (order.type) {
    case "idle": return;
    case "move":
    case "attackMove": return order.waypoint ?? order.target;
    case "gather": return state.nodes.find(node => node.id === order.nodeId && node.amount > 0);
    case "attackTarget": return state.units.find(unit => unit.id === order.targetId)
      ?? state.buildings.find(building => building.id === order.targetId && building.hp > 0);
  }
}

export function drawRoutes(ctx: CanvasRenderingContext2D, state: SkirmishState, overlay: RenderOverlay, scale: number) {
  if (!overlay.selectedUnitIds.size) return;
  type Stop = { point: Vec2; color: string };
  // A squad shares a destination. Keep its earliest unfinished stop visible until the last member arrives.
  const routes = new Map<Vec2, { start: Vec2; stops: Stop[] }>();
  for (const unit of state.units) {
    if (!overlay.selectedUnitIds.has(unit.id) || unit.order.type === "idle") continue;
    const stops: Stop[] = [];
    for (const order of [unit.order, ...unit.queuedOrders]) {
      const point = destination(state, order);
      if (!point) continue;
      const color = order.type === "move" ? "#c7fa69" : order.type === "gather" ? "#ffdf78" : "#ff92a5";
      stops.push({ point, color });
    }
    const end = stops.at(-1)?.point;
    if (end && (routes.get(end)?.stops.length ?? 0) < stops.length) routes.set(end, { start: unit, stops });
  }

  ctx.save();
  ctx.font = `bold ${12 / scale}px system-ui`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const ink = "#141423";
  for (const { start, stops } of routes.values()) {
    let from = start;
    for (const { point, color } of stops) {
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(point.x, point.y);
      ctx.setLineDash([7 / scale, 4 / scale]);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4 / scale;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 / scale;
      ctx.stroke();
      from = point;
    }
    ctx.setLineDash([]);
    stops.forEach(({ point, color }, index) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 10 / scale, 0, 2 * Math.PI);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(String(index + 1), point.x, point.y, 16 / scale);
    });
  }
  ctx.restore();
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

export function drawRallyFlag(ctx: CanvasRenderingContext2D, state: SkirmishState, building: Building, scale: number) {
  const node = building.rallyNodeId === null ? undefined : chooseVillagerRallyNode(state, building);
  const point = node ?? building.rallyPoint;
  const angle = Math.atan2(point.y - building.y, point.x - building.x);
  const radius = building.radius + 6;
  const gold = "#ffdc79";
  const ink = "#151426";
  ctx.save();
  ctx.lineWidth = 2 / scale;
  ctx.strokeStyle = gold;
  ctx.beginPath();
  ctx.arc(building.x, building.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(building.x + Math.cos(angle) * radius, building.y + Math.sin(angle) * radius);
  ctx.lineTo(point.x, point.y);
  ctx.setLineDash([6 / scale, 4 / scale]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.translate(point.x, point.y);
  ctx.scale(1 / scale, 1 / scale);
  ctx.lineWidth = 2;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -28);
  ctx.lineTo(19, -28);
  ctx.lineTo(14, -22);
  ctx.lineTo(19, -16);
  ctx.lineTo(0, -16);
  ctx.fillStyle = gold;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fill();
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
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
