import { type ViewportTransform } from "./camera";
import { drawBuildings } from "./render-buildings";
import { drawEffects, drawMarquee, drawRallyFlag, drawRallyLines, drawRoutes, type RenderOverlay } from "./render-overlay";
import { drawLabelPill, roundRect } from "./render-primitives";
import { drawShrineLabels, drawShrines } from "./render-shrines";
import { drawProjectiles, drawUnits } from "./render-units";
import {
  type ChokeRamp,
  findBuilding,
  type Obstacle,
  type SkirmishState,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";

export function renderSkirmish(
  ctx: CanvasRenderingContext2D,
  state: SkirmishState,
  view: ViewportTransform,
  overlay: RenderOverlay,
): void {
  ctx.clearRect(0, 0, view.width, view.height);
  ctx.fillStyle = "#10101b";
  ctx.fillRect(0, 0, view.width, view.height);

  ctx.save();
  ctx.translate(view.offsetX, view.offsetY);
  ctx.scale(view.scale, view.scale);

  drawTerrain(ctx, state);
  drawRamps(ctx, state.map.ramps);
  drawShrines(ctx, state);
  if (!overlay.selectedBuilding) drawRallyLines(ctx, state);
  drawNodes(ctx, state);
  drawBuildings(ctx, state, overlay.hoverWorld);
  drawObstacles(ctx, state.map.obstacles);
  drawShrineLabels(ctx, state.shrines);
  drawEffects(ctx, state.effects);
  drawRoutes(ctx, state, overlay, view.scale);
  drawUnits(ctx, state, overlay);
  drawProjectiles(ctx, state.projectiles);
  if (overlay.selectedBuilding) drawRallyFlag(ctx, state, overlay.selectedBuilding, view.scale);

  // Crisp map perimeter frame.
  ctx.strokeStyle = "#3c3a57";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, WORLD_WIDTH - 2, WORLD_HEIGHT - 2);
  ctx.restore();

  if (overlay.marquee) {
    drawMarquee(ctx, overlay.marquee);
  }
}

function drawTerrain(ctx: CanvasRenderingContext2D, state: SkirmishState): void {
  const ground = ctx.createLinearGradient(0, WORLD_HEIGHT, WORLD_WIDTH, 0);
  ground.addColorStop(0, "#243a31");
  ground.addColorStop(0.5, "#283a2d");
  ground.addColorStop(1, "#352c3d");
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Subtle tactical grid lines for crisp spatial reading.
  ctx.strokeStyle = "rgba(255, 255, 255, 0.032)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 60; x < WORLD_WIDTH; x += 60) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, WORLD_HEIGHT);
  }
  for (let y = 60; y < WORLD_HEIGHT; y += 60) {
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_WIDTH, y);
  }
  ctx.stroke();

  // Soft territorial glow under each Keep.
  for (const building of state.buildings) {
    if (building.kind !== "keep") continue;
    const radial = ctx.createRadialGradient(building.x, building.y, 18, building.x, building.y, 210);
    if (building.side === "player") {
      radial.addColorStop(0, "rgba(78, 168, 255, 0.14)");
      radial.addColorStop(1, "rgba(78, 168, 255, 0)");
    } else {
      radial.addColorStop(0, "rgba(242, 84, 109, 0.14)");
      radial.addColorStop(1, "rgba(242, 84, 109, 0)");
    }
    ctx.fillStyle = radial;
    ctx.beginPath();
    ctx.arc(building.x, building.y, 210, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle frontier divider connecting the central ramps.
  if (state.map.ramps.length >= 3) {
    const [, north, south] = state.map.ramps;
    ctx.save();
    ctx.strokeStyle = "rgba(191, 179, 255, 0.12)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(north.x, 12);
    ctx.lineTo(south.x, WORLD_HEIGHT - 12);
    ctx.stroke();
    ctx.restore();
  }
}

function drawRamps(ctx: CanvasRenderingContext2D, ramps: readonly ChokeRamp[]): void {
  for (const ramp of ramps) {
    ctx.save();
    ctx.translate(ramp.x, ramp.y);
    ctx.rotate(ramp.angle);
    const hw = ramp.width / 2;
    const hh = ramp.height / 2;

    ctx.fillStyle = "#4d4843";
    ctx.strokeStyle = "#8a7f70";
    ctx.lineWidth = 2;
    roundRect(ctx, -hw, -hh, ramp.width, ramp.height, 8);
    ctx.fill();
    ctx.stroke();

    // Flagstone paving lines across the choke ramp.
    ctx.strokeStyle = "rgba(229, 216, 194, 0.28)";
    ctx.lineWidth = 1.5;
    for (let x = -hw + 16; x < hw - 8; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, -hh + 6);
      ctx.lineTo(x, hh - 6);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawNodes(ctx: CanvasRenderingContext2D, state: SkirmishState): void {
  const playerKeep = findBuilding(state.buildings, "player", "keep");

  for (const node of state.nodes) {
    if (node.amount <= 0) continue;
    const ratio = node.amount / node.maxAmount;
    const isRally = playerKeep?.rallyNodeId === node.id;

    ctx.save();
    ctx.translate(node.x, node.y);

    // Subtle ground patch.
    ctx.fillStyle = "rgba(0, 0, 0, 0.26)";
    ctx.beginPath();
    ctx.ellipse(0, 5, node.radius + 4, node.radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isRally) {
      ctx.strokeStyle = "#c7fa69";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, node.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (node.kind === "food") {
      // Lush berry & wheat grove.
      const bushes: readonly [number, number, number][] = [
        [-7, -4, 11],
        [8, -3, 10],
        [0, 6, 11],
      ];
      for (const [bx, by, br] of bushes) {
        ctx.fillStyle = "#2b6b3e";
        ctx.beginPath();
        ctx.arc(bx, by, br * (0.72 + 0.28 * ratio), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#419655";
        ctx.beginPath();
        ctx.arc(bx - 2, by - 2, br * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      // Bright berries.
      ctx.fillStyle = "#ff5c77";
      const berries: readonly [number, number][] = [[-9, -5], [-4, -1], [7, -6], [10, 1], [-1, 7], [4, 5]];
      for (const [bx, by] of berries) {
        ctx.beginPath();
        ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Faceted gold crystal outcrop echoing the Crown palette.
      const shards: readonly [number, number, number, string][] = [
        [-8, 3, 11, "#b8731b"],
        [7, 4, 10, "#d48822"],
        [0, -5, 13, "#f7af32"],
      ];
      for (const [sx, sy, sr, color] of shards) {
        const s = sr * (0.7 + 0.3 * ratio);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(sx, sy - s);
        ctx.lineTo(sx + s * 0.85, sy + s * 0.3);
        ctx.lineTo(sx, sy + s * 0.8);
        ctx.lineTo(sx - s * 0.85, sy + s * 0.3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "#ffef85";
      ctx.beginPath();
      ctx.moveTo(-2, -13);
      ctx.lineTo(3, -5);
      ctx.lineTo(-2, -2);
      ctx.lineTo(-6, -6);
      ctx.closePath();
      ctx.fill();
    }

    // Remaining stock label.
    drawLabelPill(
      ctx,
      String(Math.ceil(node.amount)),
      0,
      node.radius + 11,
      36,
      14,
      node.kind === "food" ? "#a6f49d" : "#ffdf78",
      "rgba(16, 16, 27, 0.78)",
    );
    ctx.restore();
  }
}

function drawObstacles(ctx: CanvasRenderingContext2D, obstacles: readonly Obstacle[]): void {
  for (const obs of obstacles) {
    ctx.save();
    ctx.translate(obs.x, obs.y);
    if (obs.kind === "ridge") {
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.beginPath();
      ctx.ellipse(2, 5, obs.radius + 2, obs.radius * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#473b5e";
      ctx.strokeStyle = "#261f38";
      ctx.lineWidth = 2;
      traceRidgeSilhouette(ctx, 7, obs.radius, 0.3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#685884";
      traceRidgeSilhouette(ctx, 6, obs.radius * 0.62, -0.2);
      ctx.fill();
    } else {
      // Woodline canopy.
      ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
      ctx.beginPath();
      ctx.arc(3, 5, obs.radius + 1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#163322";
      ctx.beginPath();
      ctx.arc(0, 0, obs.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#214f32";
      ctx.beginPath();
      ctx.arc(-2, -2, obs.radius * 0.78, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#316e45";
      ctx.beginPath();
      ctx.arc(-4, -4, obs.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function traceRidgeSilhouette(ctx: CanvasRenderingContext2D, sides: number, radius: number, phase: number): void {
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
