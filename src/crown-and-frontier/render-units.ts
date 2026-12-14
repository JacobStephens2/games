import { type RenderOverlay } from "./render-overlay";
import { drawBar, FACTION_PALETTE, type FactionPalette } from "./render-primitives";
import { type Projectile, type SkirmishState, type Unit } from "./rules";

export function drawUnits(ctx: CanvasRenderingContext2D, state: SkirmishState, overlay: RenderOverlay): void {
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

    // Tech-upgraded unit aura tell.
    if (unit.kind !== "villager" && state.sides[unit.side].upgradeTier > 0) {
      ctx.strokeStyle = "rgba(247, 201, 72, 0.82)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, unit.radius + 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }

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

export function drawProjectiles(ctx: CanvasRenderingContext2D, projectiles: readonly Projectile[]): void {
  for (const proj of projectiles) {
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
