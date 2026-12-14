import {
  BUILDING_STATS,
  type Building,
  type ChokeRamp,
  formatCost,
  type Obstacle,
  type Side,
  type SkirmishState,
  type Unit,
  type Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 1.8;

export interface ViewportCamera {
  zoom: number;
  centerX: number;
  centerY: number;
}

export interface ViewportTransform {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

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

interface FactionPalette {
  main: string;
  light: string;
  dark: string;
  trim: string;
}

export function createCamera(): ViewportCamera {
  return {
    zoom: MIN_ZOOM,
    centerX: WORLD_WIDTH / 2,
    centerY: WORLD_HEIGHT / 2,
  };
}

function baseScaleFor(width: number, height: number): number {
  return Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT);
}

export function clampCamera(camera: ViewportCamera, width: number, height: number): ViewportCamera {
  camera.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, camera.zoom));
  const scale = baseScaleFor(width, height) * camera.zoom;
  const visibleW = width / scale;
  const visibleH = height / scale;

  camera.centerX = visibleW >= WORLD_WIDTH
    ? WORLD_WIDTH / 2
    : Math.max(visibleW / 2, Math.min(WORLD_WIDTH - visibleW / 2, camera.centerX));
  camera.centerY = visibleH >= WORLD_HEIGHT
    ? WORLD_HEIGHT / 2
    : Math.max(visibleH / 2, Math.min(WORLD_HEIGHT - visibleH / 2, camera.centerY));
  return camera;
}

export function resetCamera(camera: ViewportCamera, width: number, height: number): ViewportCamera {
  camera.zoom = MIN_ZOOM;
  camera.centerX = WORLD_WIDTH / 2;
  camera.centerY = WORLD_HEIGHT / 2;
  return clampCamera(camera, width, height);
}

export function zoomCameraAt(
  camera: ViewportCamera,
  view: ViewportTransform,
  screen: Vec2,
  factor: number,
): void {
  const before = screenToWorld(view, screen);
  const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, camera.zoom * factor));
  if (Math.abs(nextZoom - camera.zoom) < 1e-4) return;
  camera.zoom = nextZoom;
  const nextScale = baseScaleFor(view.width, view.height) * camera.zoom;
  camera.centerX = before.x - (screen.x - view.width / 2) / nextScale;
  camera.centerY = before.y - (screen.y - view.height / 2) / nextScale;
  clampCamera(camera, view.width, view.height);
}

export function computeViewport(width: number, height: number, camera: ViewportCamera): ViewportTransform {
  clampCamera(camera, width, height);
  const scale = baseScaleFor(width, height) * camera.zoom;
  return {
    width,
    height,
    scale,
    offsetX: width / 2 - camera.centerX * scale,
    offsetY: height / 2 - camera.centerY * scale,
  };
}

export function screenToWorld(view: ViewportTransform, screen: Vec2): Vec2 {
  return {
    x: (screen.x - view.offsetX) / view.scale,
    y: (screen.y - view.offsetY) / view.scale,
  };
}

const FACTION_PALETTE: Record<Side, FactionPalette> = {
  player: { main: "#4ea8ff", light: "#bfe2ff", dark: "#1d4b82", trim: "#f7c948" },
  rival: { main: "#f2546d", light: "#ffc4cf", dark: "#7d2036", trim: "#ffad5c" },
};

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
  drawRallyLines(ctx, state);
  drawNodes(ctx, state);
  drawBuildings(ctx, state, overlay.hoverWorld);
  drawObstacles(ctx, state.map.obstacles);
  drawEffects(ctx, state);
  drawUnits(ctx, state, overlay);
  drawProjectiles(ctx, state);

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

function drawRallyLines(ctx: CanvasRenderingContext2D, state: SkirmishState): void {
  const keep = state.buildings.find(b => b.side === "player" && b.kind === "keep" && b.status === "built");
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

function drawNodes(ctx: CanvasRenderingContext2D, state: SkirmishState): void {
  const playerKeep = state.buildings.find(b => b.side === "player" && b.kind === "keep");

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

function drawBuildings(
  ctx: CanvasRenderingContext2D,
  state: SkirmishState,
  hoverWorld: Vec2 | null,
): void {
  for (const building of state.buildings) {
    const palette = FACTION_PALETTE[building.side];
    const stats = BUILDING_STATS[building.kind];
    const hovered = hoverWorld !== null
      && Math.hypot(hoverWorld.x - building.x, hoverWorld.y - building.y) <= building.radius + 6;

    ctx.save();
    ctx.translate(building.x, building.y);

    if (building.status === "footprint") {
      drawFootprint(ctx, building, hovered);
      ctx.restore();
      continue;
    }

    // Drop shadow.
    ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
    roundRect(ctx, -building.radius - 2, -building.radius + 4, building.radius * 2 + 4, building.radius * 2 + 2, 8);
    ctx.fill();

    if (building.kind === "keep") {
      drawKeep(ctx, building, palette);
    } else if (building.status === "building") {
      drawConstructing(ctx, building, palette);
    } else if (building.kind === "barracks") {
      drawBarracks(ctx, building, palette);
    } else {
      drawRangeStable(ctx, building, palette);
    }

    // HP bar (always shown on Keeps and any damaged/constructing building).
    if (building.kind === "keep" || building.hp < building.maxHp || building.status === "building") {
      drawBar(
        ctx,
        -building.radius,
        -building.radius - 13,
        building.radius * 2,
        6,
        building.hp / building.maxHp,
        palette.main,
      );
    }

    // Production progress bar & queue count pip.
    if (building.status === "built" && building.queue.length > 0) {
      const current = building.queue[0];
      const progress = 1 - current.remaining / current.total;
      drawBar(ctx, -building.radius, building.radius + 7, building.radius * 2, 5, progress, "#c7fa69");
      ctx.fillStyle = "#171424";
      ctx.beginPath();
      ctx.arc(building.radius + 2, -building.radius + 2, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#c7fa69";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#c7fa69";
      ctx.font = '700 10px "Space Grotesk Variable", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(building.queue.length), building.radius + 2, -building.radius + 2);
    }

    // Subtle structure name tag below built structures.
    if (building.kind === "keep") {
      drawLabelPill(
        ctx,
        building.side === "player" ? "KEEP" : "RIVAL KEEP",
        0,
        building.radius + 21.5,
        60,
        15,
        palette.light,
        "rgba(16, 16, 27, 0.72)",
      );
    } else if (building.status === "built" && hovered) {
      drawLabelPill(
        ctx,
        stats.label.toUpperCase(),
        0,
        building.radius + 21.5,
        80,
        15,
        "#faf8ff",
        "rgba(16, 16, 27, 0.85)",
      );
    }

    ctx.restore();
  }
}

function drawFootprint(ctx: CanvasRenderingContext2D, building: Building, hovered: boolean): void {
  const r = building.radius;
  const isPlayer = building.side === "player";
  const stats = BUILDING_STATS[building.kind];

  ctx.fillStyle = isPlayer
    ? (hovered ? "rgba(199, 250, 105, 0.16)" : "rgba(78, 168, 255, 0.09)")
    : "rgba(242, 84, 109, 0.06)";
  ctx.strokeStyle = isPlayer
    ? (hovered ? "#c7fa69" : "rgba(191, 226, 255, 0.55)")
    : "rgba(242, 84, 109, 0.35)";
  ctx.lineWidth = hovered && isPlayer ? 2.2 : 1.5;
  ctx.setLineDash([5, 4]);
  roundRect(ctx, -r, -r, r * 2, r * 2, 7);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Minimal icon inside blueprint pad.
  ctx.strokeStyle = isPlayer ? "rgba(255, 255, 255, 0.55)" : "rgba(255, 196, 207, 0.35)";
  ctx.lineWidth = 1.8;
  if (building.kind === "barracks") {
    ctx.beginPath();
    ctx.moveTo(-9, 9);
    ctx.lineTo(9, -9);
    ctx.moveTo(9, 9);
    ctx.lineTo(-9, -9);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(-2, 0, 9, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.moveTo(-5, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
  }

  if (isPlayer) {
    const label = `[${stats.hotkey ?? ""}] ${stats.shortLabel} ${formatCost(stats.cost)}`;
    drawLabelPill(
      ctx,
      label,
      0,
      r + 13,
      88,
      16,
      hovered ? "#c7fa69" : "#d9d6f0",
      "rgba(16, 16, 27, 0.84)",
      9.5,
    );
  }
}

function drawKeep(ctx: CanvasRenderingContext2D, building: Building, palette: FactionPalette): void {
  const r = building.radius;
  // Outer stone fortress walls.
  ctx.fillStyle = "#5c5a70";
  ctx.strokeStyle = "#262538";
  ctx.lineWidth = 2;
  roundRect(ctx, -r, -r, r * 2, r * 2, 7);
  ctx.fill();
  ctx.stroke();

  // Inner courtyard & gilded royal hall.
  ctx.fillStyle = "#3c3b50";
  roundRect(ctx, -r + 7, -r + 7, (r - 7) * 2, (r - 7) * 2, 4);
  ctx.fill();

  ctx.fillStyle = palette.main;
  roundRect(ctx, -14, -14, 28, 28, 4);
  ctx.fill();
  ctx.strokeStyle = palette.trim;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Four corner stone towers.
  const corners: readonly [number, number][] = [[-r + 3, -r + 3], [r - 3, -r + 3], [-r + 3, r - 3], [r - 3, r - 3]];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = "#8a87a3";
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#2b2940";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Crown emblem / banner in center.
  ctx.fillStyle = palette.trim;
  ctx.beginPath();
  ctx.moveTo(-7, 5);
  ctx.lineTo(-7, -4);
  ctx.lineTo(-2, 0);
  ctx.lineTo(0, -6);
  ctx.lineTo(2, 0);
  ctx.lineTo(7, -4);
  ctx.lineTo(7, 5);
  ctx.closePath();
  ctx.fill();
}

function drawConstructing(ctx: CanvasRenderingContext2D, building: Building, palette: FactionPalette): void {
  const r = building.radius;
  ctx.fillStyle = "rgba(86, 72, 54, 0.72)";
  ctx.strokeStyle = palette.trim;
  ctx.lineWidth = 2;
  roundRect(ctx, -r, -r, r * 2, r * 2, 6);
  ctx.fill();
  ctx.stroke();

  // Scaffolding beams.
  ctx.strokeStyle = "#c9a87c";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r + 5, -r + 5);
  ctx.lineTo(r - 5, r - 5);
  ctx.moveTo(r - 5, -r + 5);
  ctx.lineTo(-r + 5, r - 5);
  ctx.stroke();

  // Progress arc.
  ctx.strokeStyle = "#c7fa69";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * building.buildProgress);
  ctx.stroke();
}

function drawBarracks(ctx: CanvasRenderingContext2D, building: Building, palette: FactionPalette): void {
  const r = building.radius;
  ctx.fillStyle = "#544c5e";
  ctx.strokeStyle = "#221f30";
  ctx.lineWidth = 2;
  roundRect(ctx, -r, -r, r * 2, r * 2, 6);
  ctx.fill();
  ctx.stroke();

  // Sloped martial roof.
  ctx.fillStyle = palette.dark;
  roundRect(ctx, -r + 4, -r + 4, (r - 4) * 2, (r - 4) * 2, 4);
  ctx.fill();
  ctx.fillStyle = palette.main;
  ctx.fillRect(-r + 5, -3, (r - 5) * 2, 6);

  // Crossed spears emblem.
  ctx.strokeStyle = palette.light;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-10, 10);
  ctx.lineTo(10, -10);
  ctx.moveTo(10, 10);
  ctx.lineTo(-10, -10);
  ctx.stroke();
}

function drawRangeStable(ctx: CanvasRenderingContext2D, building: Building, palette: FactionPalette): void {
  const r = building.radius;
  ctx.fillStyle = "#625042";
  ctx.strokeStyle = "#271f1a";
  ctx.lineWidth = 2;
  roundRect(ctx, -r, -r, r * 2, r * 2, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.dark;
  roundRect(ctx, -r + 4, -r + 4, (r - 4) * 2, r - 4, 4);
  ctx.fill();

  // Archery target + corral stripe.
  ctx.fillStyle = palette.trim;
  ctx.beginPath();
  ctx.arc(0, 7, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.main;
  ctx.beginPath();
  ctx.arc(0, 7, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Bow icon on roof.
  ctx.strokeStyle = palette.light;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-2, -9, 7, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.stroke();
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
      drawPolygon(ctx, 7, obs.radius, 0.3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#685884";
      drawPolygon(ctx, 6, obs.radius * 0.62, -0.2);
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

function drawUnits(ctx: CanvasRenderingContext2D, state: SkirmishState, overlay: RenderOverlay): void {
  // Build quick unitId -> control group number lookup for badges.
  const groupLookup = new Map<number, number>();
  overlay.controlGroups.forEach((group, idx) => {
    for (const id of group) {
      if (!groupLookup.has(id)) groupLookup.set(id, idx + 1);
    }
  });

  for (const unit of state.units) {
    const palette = FACTION_PALETTE[unit.side];
    const selected = overlay.selectedUnitIds.has(unit.id);

    ctx.save();
    ctx.translate(unit.x, unit.y);

    // Shadow.
    ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
    ctx.beginPath();
    ctx.ellipse(0, unit.radius * 0.45, unit.radius * 0.95, unit.radius * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Selection ring.
    if (selected) {
      ctx.strokeStyle = "#c7fa69";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, unit.radius + 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.rotate(unit.facing);
    drawUnitSilhouette(ctx, unit, palette);
    ctx.restore();

    if (unit.hitFlash > 0) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
      ctx.beginPath();
      ctx.arc(0, 0, unit.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Health bar when damaged or selected.
    if (selected || unit.hp < unit.maxHp) {
      const ratio = unit.hp / unit.maxHp;
      const barColor = ratio > 0.55 ? "#7cf28f" : ratio > 0.25 ? "#f7c948" : "#ff5a6e";
      drawBar(ctx, -unit.radius - 2, -unit.radius - 10, (unit.radius + 2) * 2, 3.8, ratio, barColor);
    }

    // Control group badge.
    const groupNum = groupLookup.get(unit.id);
    if (groupNum !== undefined && unit.side === "player") {
      ctx.fillStyle = "#171424";
      ctx.beginPath();
      ctx.arc(unit.radius + 3, -unit.radius - 2, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c7fa69";
      ctx.font = '700 8.5px "Space Grotesk Variable", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(groupNum), unit.radius + 3, -unit.radius - 2);
    }

    ctx.restore();
  }
}

function drawUnitSilhouette(ctx: CanvasRenderingContext2D, unit: Unit, palette: FactionPalette): void {
  const r = unit.radius;
  switch (unit.kind) {
    case "villager": {
      ctx.fillStyle = palette.dark;
      ctx.strokeStyle = palette.light;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hat / crown mark.
      ctx.fillStyle = "#d9c89e";
      ctx.beginPath();
      ctx.arc(-1, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();

      // Carried resource bundle.
      if (unit.carryAmount > 0 && unit.carryKind) {
        ctx.fillStyle = unit.carryKind === "food" ? "#ff5c77" : "#ffdf6b";
        ctx.beginPath();
        ctx.arc(r * 0.72, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case "spearman": {
      // Forward spear shaft + steel tip.
      ctx.strokeStyle = "#d8c29d";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, 4);
      ctx.lineTo(r + 11, 4);
      ctx.stroke();
      ctx.fillStyle = "#eef5ff";
      ctx.beginPath();
      ctx.moveTo(r + 16, 4);
      ctx.lineTo(r + 9, 1);
      ctx.lineTo(r + 9, 7);
      ctx.closePath();
      ctx.fill();

      // Armored infantry body.
      ctx.fillStyle = palette.main;
      ctx.strokeStyle = "#161626";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Buckler shield on left flank.
      ctx.fillStyle = palette.trim;
      ctx.beginPath();
      ctx.arc(3, -r * 0.68, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "archer": {
      // Curved wooden bow in front.
      ctx.strokeStyle = "#e0b370";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(3, 0, r * 0.9, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      // Hooded diamond silhouette.
      ctx.fillStyle = palette.main;
      ctx.strokeStyle = "#161626";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(r * 0.85, 0);
      ctx.lineTo(-r * 0.2, -r * 0.82);
      ctx.lineTo(-r * 0.95, 0);
      ctx.lineTo(-r * 0.2, r * 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.light;
      ctx.beginPath();
      ctx.arc(-1, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "rider": {
      // Elongated mount body.
      ctx.fillStyle = "#7a5843";
      ctx.strokeStyle = "#1f1614";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.18, r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mounted knight armor & lance.
      ctx.strokeStyle = palette.trim;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-2, 5);
      ctx.lineTo(r + 12, 3);
      ctx.stroke();

      ctx.fillStyle = palette.main;
      ctx.strokeStyle = palette.light;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-1, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
}

function drawProjectiles(ctx: CanvasRenderingContext2D, state: SkirmishState): void {
  for (const proj of state.projectiles) {
    const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
    ctx.save();
    ctx.translate(proj.x, proj.y);
    ctx.rotate(angle);
    ctx.strokeStyle = proj.side === "player" ? "#fff1a8" : "#ff9fb0";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(5, 0);
    ctx.stroke();
    ctx.restore();
  }
}

function drawEffects(ctx: CanvasRenderingContext2D, state: SkirmishState): void {
  for (const fx of state.effects) {
    const t = fx.age / fx.duration;
    const alpha = Math.max(0, 1 - t);
    ctx.save();
    ctx.translate(fx.x, fx.y);

    if (fx.kind === "slash") {
      ctx.strokeStyle = `rgba(255, 245, 200, ${alpha * 0.9})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 6 + t * 10, -0.8, 0.8);
      ctx.stroke();
    } else {
      const color = fx.kind === "move"
        ? `rgba(199, 250, 105, ${alpha})`
        : fx.kind === "gather"
          ? `rgba(255, 223, 120, ${alpha})`
          : `rgba(255, 92, 119, ${alpha})`;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      const radius = 5 + t * 18;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      if (fx.kind === "attackMove" || fx.kind === "attackTarget") {
        ctx.beginPath();
        ctx.moveTo(-radius * 0.6, 0);
        ctx.lineTo(radius * 0.6, 0);
        ctx.moveTo(0, -radius * 0.6);
        ctx.lineTo(0, radius * 0.6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawMarquee(ctx: CanvasRenderingContext2D, box: MarqueeBox): void {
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

function drawLabelPill(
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

function drawBar(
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

function drawPolygon(ctx: CanvasRenderingContext2D, sides: number, radius: number, phase: number): void {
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

function roundRect(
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
