import { drawBadgePip, drawBar, drawLabelPill, FACTION_PALETTE, type FactionPalette, roundRect } from "./render-primitives";
import {
  BUILDING_STATS,
  type Building,
  canRally,
  formatCost,
  isSignatureBuilding,
  type Side,
  type SkirmishState,
  type Vec2,
} from "./rules";

export function drawBuildings(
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

    if (hovered && building.side === "player" && canRally(building)) {
      drawLabelPill(ctx, "Click to rally", 0, -building.radius - 28, 100, 18, "#ffdc79", "#151426");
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
    } else if (building.kind === "range") {
      drawRange(ctx, building, palette);
    } else if (building.kind === "stable") {
      drawStable(ctx, building, palette);
    } else if (building.kind === "forwardBarracks") {
      drawForwardBarracks(ctx, building, palette);
    } else if (building.kind === "econDepot") {
      drawEconDepot(ctx, building, palette);
    } else {
      drawForge(ctx, building, palette, state.sides[building.side]);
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
      drawBadgePip(ctx, building.radius + 2, -building.radius + 2, 9, String(building.queue.length), 10, true);
    }

    // Forge upgrade progress bar.
    if (building.kind === "forge" && building.status === "built") {
      const sideState = state.sides[building.side];
      if (sideState.upgrading) {
        drawBar(ctx, -building.radius, building.radius + 7, building.radius * 2, 5, sideState.upgradeProgress, "#d5b3ff");
      }
    }

    // Subtle structure name tag below built structures (and always visible on signature AI tells).
    if (building.kind === "keep") {
      drawLabelPill(
        ctx,
        building.side === "player" ? "KEEP" : "RIVAL KEEP",
        0,
        building.radius + 21.5,
        64,
        15,
        palette.light,
        "rgba(16, 16, 27, 0.72)",
      );
    } else if (isSignatureBuilding(building.kind)) {
      drawLabelPill(
        ctx,
        stats.shortLabel,
        0,
        building.radius + 17,
        82,
        15,
        palette.trim,
        "rgba(16, 16, 27, 0.86)",
        9,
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
  } else if (building.kind === "stable") {
    drawHorseshoe(ctx);
  } else {
    ctx.beginPath();
    ctx.arc(-2, 0, 9, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.moveTo(-5, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
  }

  if (isPlayer) {
    // Keep the home cluster legible beside the gold node. Costs also appear on the command bar.
    const label = `[${stats.hotkey ?? ""}] ${stats.shortLabel}`;
    const offset = building.kind === "barracks" ? -22 : building.kind === "stable" ? 8 : 0;
    drawLabelPill(
      ctx,
      hovered ? `${label} ${formatCost(stats.cost)}` : label,
      offset,
      r + 13,
      hovered ? 108 : 74,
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

function drawRange(ctx: CanvasRenderingContext2D, building: Building, palette: FactionPalette): void {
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

  // Archery target.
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

function drawHorseshoe(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-10, -8);
  ctx.lineTo(-8, 1);
  ctx.arc(0, 1, 8, Math.PI, 0, true);
  ctx.lineTo(10, -8);
  ctx.stroke();
  ctx.restore();
}

function drawStable(ctx: CanvasRenderingContext2D, building: Building, palette: FactionPalette): void {
  const r = building.radius;
  ctx.fillStyle = "#966138";
  ctx.strokeStyle = "#291f1a";
  ctx.lineWidth = 2;
  roundRect(ctx, -r, -r, r * 2, r * 2, 5);
  ctx.fill();
  ctx.stroke();

  // Open stalls under the painted eaves.
  ctx.fillStyle = "#34241f";
  for (const x of [-20, 3]) {
    ctx.fillRect(x, 4, 17, 18);
    ctx.fillStyle = "#d6a566";
    ctx.fillRect(x, 12, 17, 3);
    ctx.fillRect(x, 18, 17, 3);
    ctx.fillStyle = "#34241f";
  }
  ctx.fillStyle = palette.dark;
  roundRect(ctx, -r + 2, -r + 2, r * 2 - 4, 27, 4);
  ctx.fill();
  ctx.fillStyle = palette.main;
  ctx.fillRect(-r + 2, 1, r * 2 - 4, 3);
  ctx.save();
  ctx.translate(0, -11);
  ctx.strokeStyle = palette.trim;
  drawHorseshoe(ctx);
  ctx.restore();
}

function drawForwardBarracks(ctx: CanvasRenderingContext2D, building: Building, palette: FactionPalette): void {
  const r = building.radius;
  ctx.fillStyle = "#5c3b3a";
  ctx.strokeStyle = palette.trim;
  ctx.lineWidth = 2.2;
  roundRect(ctx, -r, -r, r * 2, r * 2, 5);
  ctx.fill();
  ctx.stroke();

  // Forward palisade roof + war pennant.
  ctx.fillStyle = palette.dark;
  roundRect(ctx, -r + 4, -r + 4, (r - 4) * 2, (r - 4) * 2, 3);
  ctx.fill();
  ctx.fillStyle = palette.main;
  ctx.beginPath();
  ctx.moveTo(-10, -r + 3);
  ctx.lineTo(12, -r - 7);
  ctx.lineTo(12, -r + 3);
  ctx.closePath();
  ctx.fill();

  // Crossed forward spears.
  ctx.strokeStyle = "#fff1c2";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-9, 9);
  ctx.lineTo(9, -9);
  ctx.moveTo(9, 9);
  ctx.lineTo(-9, -9);
  ctx.stroke();
}

function drawEconDepot(ctx: CanvasRenderingContext2D, building: Building, palette: FactionPalette): void {
  const r = building.radius;
  ctx.fillStyle = "#6c5938";
  ctx.strokeStyle = "#2b2214";
  ctx.lineWidth = 2;
  roundRect(ctx, -r, -r, r * 2, r * 2, 7);
  ctx.fill();
  ctx.stroke();

  // Gilded roof + mill sails / wheat sigil.
  ctx.fillStyle = palette.dark;
  roundRect(ctx, -r + 4, -r + 4, (r - 4) * 2, (r - 4) * 2, 5);
  ctx.fill();
  ctx.strokeStyle = "#f7c948";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(0, 11);
  ctx.moveTo(-11, 0);
  ctx.lineTo(11, 0);
  ctx.stroke();
  ctx.fillStyle = "#ffdf78";
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
}

function drawForge(
  ctx: CanvasRenderingContext2D,
  building: Building,
  palette: FactionPalette,
  sideState: SkirmishState["sides"][Side],
): void {
  const r = building.radius;
  if (sideState.upgradeTier > 0 || sideState.upgrading) {
    ctx.strokeStyle = sideState.upgradeTier > 0 ? "rgba(213, 179, 255, 0.78)" : "rgba(247, 201, 72, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = "#3c3252";
  ctx.strokeStyle = "#bfb3ff";
  ctx.lineWidth = 2;
  roundRect(ctx, -r, -r, r * 2, r * 2, 6);
  ctx.fill();
  ctx.stroke();

  // Molten anvil core.
  ctx.fillStyle = palette.dark;
  roundRect(ctx, -r + 5, -r + 5, (r - 5) * 2, (r - 5) * 2, 4);
  ctx.fill();
  ctx.fillStyle = sideState.upgradeTier > 0 ? "#d5b3ff" : "#ff9b42";
  ctx.beginPath();
  ctx.moveTo(-9, 6);
  ctx.lineTo(-11, -3);
  ctx.lineTo(11, -3);
  ctx.lineTo(9, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fff1c2";
  ctx.beginPath();
  ctx.arc(0, -7, 4, 0, Math.PI * 2);
  ctx.fill();
}
