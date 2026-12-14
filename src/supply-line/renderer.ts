import { sizeCanvas } from "../kit/canvas";
import type { BattleEffects } from "./effects";
import { CAPTURE_GOAL, type Fort, type Match, type MilepostFlag, type SideId, type SideState, type Unit } from "./simulation";

const PALETTE = {
  bg: "#263423",
  road: "#172018",
  roadBorder: "#6b7d60",
  roadSeam: "#cbd0ab38",
  roadTick: "#cbd0ab1e",
  ink: "#f4efdb",
  muted: "#bcc8b0",
  supply: "#efc77f",
  player: "#bce690",
  playerDark: "#3e612d",
  playerGlow: "rgba(113, 158, 75, 0.28)",
  enemy: "#ff9b80",
  enemyDark: "#783226",
  enemyGlow: "rgba(176, 78, 56, 0.30)",
  neutral: "#e6dbb8",
  armor: "#dce8ef",
  armorEdge: "#7a95a8",
  barTrack: "#101711",
  turretBeam: "#ffe7a5",
  turretGlow: "#ffbe55",
} as const;

const FORMATION_COLUMNS = 4;
const FORMATION_GAP = 0.036;

interface UnitFormation {
  unit: Unit;
  column: number;
  count: number;
  hp: number;
  maxHp: number;
}

interface LaneLayout {
  width: number;
  height: number;
  centerX: number;
  roadWidth: number;
  laneTop: number;
  laneBottom: number;
  laneSpan: number;
}

function computeLayout(width: number, height: number): LaneLayout {
  const topMargin = Math.max(54, Math.min(68, height * 0.11));
  const bottomMargin = Math.max(54, Math.min(68, height * 0.11));
  const laneTop = topMargin;
  const laneBottom = Math.max(laneTop + 120, height - bottomMargin);
  return {
    width,
    height,
    centerX: width / 2,
    roadWidth: Math.max(98, Math.min(148, width * 0.34)),
    laneTop,
    laneBottom,
    laneSpan: laneBottom - laneTop,
  };
}

function posToY(layout: LaneLayout, position: number): number {
  return layout.laneBottom - position * layout.laneSpan;
}

function teamColor(side: SideId | null): string {
  if (side === "player") return PALETTE.player;
  if (side === "enemy") return PALETTE.enemy;
  return PALETTE.neutral;
}

function placeUnitFormations(units: readonly Unit[]): UnitFormation[] {
  const columns: Record<SideId, Array<UnitFormation | null>> = {
    player: Array(FORMATION_COLUMNS).fill(null),
    enemy: Array(FORMATION_COLUMNS).fill(null),
  };
  const placements: UnitFormation[] = [];
  const sorted = [...units].sort((a, b) => a.position - b.position);

  for (const unit of sorted) {
    const sideCols = columns[unit.side];
    const col = sideCols.findIndex(entry => !entry || unit.position - entry.unit.position >= FORMATION_GAP);
    if (col === -1) {
      const stack = sideCols[FORMATION_COLUMNS - 1]!;
      stack.count += 1;
      stack.hp += unit.hp;
      stack.maxHp += unit.maxHp;
    } else {
      const placement: UnitFormation = { unit, column: col, count: 1, hp: unit.hp, maxHp: unit.maxHp };
      sideCols[col] = placement;
      placements.push(placement);
    }
  }
  return placements;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTerrain(ctx: CanvasRenderingContext2D, layout: LaneLayout, match: Match): void {
  const { width, height, centerX, roadWidth, laneTop, laneBottom, laneSpan } = layout;

  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle territorial radial glows
  const enemyGlow = ctx.createRadialGradient(centerX, 0, 12, centerX, 0, height * 0.48);
  enemyGlow.addColorStop(0, PALETTE.enemyGlow);
  enemyGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = enemyGlow;
  ctx.fillRect(0, 0, width, height * 0.55);

  const playerGlow = ctx.createRadialGradient(centerX, height, 12, centerX, height, height * 0.48);
  playerGlow.addColorStop(0, PALETTE.playerGlow);
  playerGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = playerGlow;
  ctx.fillRect(0, height * 0.45, width, height * 0.55);

  // Subtle diagonal contour stripes
  ctx.save();
  ctx.strokeStyle = "rgba(166, 188, 148, 0.06)";
  ctx.lineWidth = 1.5;
  for (let offset = -height; offset < width + height; offset += 38) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + height * 0.42, height);
    ctx.stroke();
  }
  ctx.restore();

  // Territory wash along owned Milepost Flag bands
  for (const flag of match.flags) {
    if (!flag.owner) continue;
    const fy = posToY(layout, flag.position);
    const bandHalf = laneSpan * 0.11;
    const grad = ctx.createLinearGradient(0, fy - bandHalf, 0, fy + bandHalf);
    const tint = flag.owner === "player" ? "rgba(188, 230, 144, 0.10)" : "rgba(255, 155, 128, 0.10)";
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(0.5, tint);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, fy - bandHalf, width, bandHalf * 2);
  }

  // Central Supply road
  const roadLeft = centerX - roadWidth / 2;
  ctx.fillStyle = PALETTE.road;
  ctx.fillRect(roadLeft, laneTop - 6, roadWidth, laneSpan + 12);

  // Road distance ticks
  ctx.strokeStyle = PALETTE.roadTick;
  ctx.lineWidth = 1;
  for (let step = 1; step < 16; step += 1) {
    const y = posToY(layout, step / 16);
    ctx.beginPath();
    ctx.moveTo(roadLeft + 4, y);
    ctx.lineTo(roadLeft + roadWidth - 4, y);
    ctx.stroke();
  }

  // Road center seam
  ctx.save();
  ctx.setLineDash([7, 7]);
  ctx.strokeStyle = PALETTE.roadSeam;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centerX, laneTop);
  ctx.lineTo(centerX, laneBottom);
  ctx.stroke();
  ctx.restore();

  // Road stone curbs
  ctx.strokeStyle = PALETTE.roadBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(roadLeft, laneTop - 6);
  ctx.lineTo(roadLeft, laneBottom + 6);
  ctx.moveTo(roadLeft + roadWidth, laneTop - 6);
  ctx.lineTo(roadLeft + roadWidth, laneBottom + 6);
  ctx.stroke();
}

function drawBarricade(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: SideId,
  fort: Fort,
  roadWidth: number,
  compact: boolean,
): void {
  const color = teamColor(side);
  const ratio = Math.max(0, Math.min(1, fort.hp / fort.maxHp));
  const dir = side === "player" ? -1 : 1;

  // Palisade shield wall across the road edge
  const wallWidth = Math.min(roadWidth - 10, 86);
  const wallY = y + dir * (compact ? 18 : 26);

  ctx.save();
  roundedRect(ctx, x - wallWidth / 2, wallY - 4, wallWidth, 8, 3);
  ctx.fillStyle = "#2b372c";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Crenelation posts + center turret notch
  ctx.fillStyle = color;
  const posts = 5;
  for (let i = 0; i < posts; i += 1) {
    const px = x - wallWidth / 2 + 5 + (i * (wallWidth - 14)) / (posts - 1);
    ctx.fillRect(px, wallY - 5, 4, 10);
  }
  // Turret emitter diamond
  ctx.fillStyle = PALETTE.supply;
  ctx.beginPath();
  ctx.moveTo(x, wallY + dir * 8);
  ctx.lineTo(x + 5, wallY);
  ctx.lineTo(x, wallY - dir * 5);
  ctx.lineTo(x - 5, wallY);
  ctx.closePath();
  ctx.fill();

  // Barricade HP bar + tag on the right flank, aligned with the palisade wall for strongholds
  const badgeX = x + roadWidth / 2 + 10;
  const badgeY = compact ? y : wallY;
  const badgeW = 54;
  const badgeH = 22;
  roundedRect(ctx, badgeX, badgeY - badgeH / 2, badgeW, badgeH, 4);
  ctx.fillStyle = "#19241b";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '700 9px "Space Grotesk Variable", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(`FORT ${Math.ceil(fort.hp)}`, badgeX + badgeW / 2, badgeY - badgeH / 2 + 3);

  const barX = badgeX + 5;
  const barY = badgeY + 4;
  const barW = badgeW - 10;
  ctx.fillStyle = PALETTE.barTrack;
  ctx.fillRect(barX, barY, barW, 4);
  ctx.fillStyle = PALETTE.supply;
  ctx.fillRect(barX, barY, barW * ratio, 4);
  ctx.restore();
}

function drawMillWheels(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  y: number,
  side: SideId,
  mills: number,
  cardHalfW: number,
  nowMs: number,
  reducedMotion: boolean,
): void {
  if (mills <= 0) return;
  const color = teamColor(side);
  const startX = centerX - cardHalfW - 14;
  const spin = reducedMotion ? 0.35 : (nowMs * 0.0022) % (Math.PI * 2);

  for (let i = 0; i < mills; i += 1) {
    const mx = startX - i * 16;
    if (mx < 10) break;
    ctx.save();
    ctx.translate(mx, y);
    ctx.fillStyle = "#1b261c";
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.rotate(spin + i * 0.7);
    ctx.strokeStyle = PALETTE.supply;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4.5, 0);
    ctx.lineTo(4.5, 0);
    ctx.moveTo(0, -4.5);
    ctx.lineTo(0, 4.5);
    ctx.stroke();
    ctx.restore();
  }
}

function drawStronghold(
  ctx: CanvasRenderingContext2D,
  layout: LaneLayout,
  side: SideId,
  state: SideState,
  flash: number,
  nowMs: number,
  reducedMotion: boolean,
): void {
  const isPlayer = side === "player";
  const y = posToY(layout, state.position);
  const color = teamColor(side);
  const cardW = Math.min(220, Math.max(158, layout.width * 0.54));
  const cardH = 38;
  const cardX = layout.centerX - cardW / 2;
  const cardY = isPlayer ? y - cardH / 2 + 8 : y - cardH / 2 - 8;

  ctx.save();
  // Battlement notches facing the battlefield
  const merlonY = isPlayer ? cardY - 4 : cardY + cardH;
  ctx.fillStyle = color;
  for (let i = 0; i < 6; i += 1) {
    const mx = cardX + 12 + (i * (cardW - 34)) / 5;
    ctx.fillRect(mx, merlonY, 10, 4);
  }

  roundedRect(ctx, cardX, cardY, cardW, cardH, 7);
  ctx.fillStyle = flash > 0.05 ? `rgba(255, 226, 158, ${0.22 + flash * 0.35})` : "#1b261d";
  ctx.fill();
  ctx.strokeStyle = flash > 0.05 ? "#fff4cc" : color;
  ctx.lineWidth = flash > 0.05 ? 2.2 : 1.6;
  ctx.stroke();

  // Title + HP readout
  ctx.fillStyle = color;
  ctx.font = '700 12px "Space Grotesk Variable", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(isPlayer ? "Player Base" : "Enemy Keep", cardX + 10, cardY + 6);

  ctx.fillStyle = PALETTE.ink;
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.textAlign = "right";
  ctx.fillText(`${Math.ceil(state.hp)} HP`, cardX + cardW - 10, cardY + 7);

  // Health bar
  const barX = cardX + 10;
  const barY = cardY + 24;
  const barW = cardW - 20;
  const barH = 7;
  const ratio = Math.max(0, Math.min(1, state.hp / state.maxHp));
  roundedRect(ctx, barX, barY, barW, barH, 4);
  ctx.fillStyle = PALETTE.barTrack;
  ctx.fill();
  if (ratio > 0) {
    roundedRect(ctx, barX, barY, Math.max(4, barW * ratio), barH, 4);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();

  drawMillWheels(ctx, layout.centerX, cardY + cardH / 2, side, state.mills, cardW / 2, nowMs, reducedMotion);

  if (state.fort) {
    drawBarricade(ctx, layout.centerX, y, side, state.fort, layout.roadWidth, false);
  }
}

function drawMilepostFlag(
  ctx: CanvasRenderingContext2D,
  layout: LaneLayout,
  flag: MilepostFlag,
  nowMs: number,
  reducedMotion: boolean,
): void {
  const y = posToY(layout, flag.position);
  const { centerX, roadWidth } = layout;
  const color = teamColor(flag.owner);

  ctx.save();
  // Horizontal milestone guide line
  ctx.strokeStyle = "rgba(203, 208, 171, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(centerX - roadWidth / 2 - 8, y);
  ctx.lineTo(centerX + roadWidth / 2 + 8, y);
  ctx.stroke();

  // Stone plinth disc
  ctx.fillStyle = "#182219";
  ctx.strokeStyle = flag.owner ? color : "#65745b";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(centerX, y, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Smooth 60Hz capture progress arc
  if (flag.capture) {
    const pct = Math.max(0, Math.min(1, flag.capture.progress / CAPTURE_GOAL));
    const captureColor = teamColor(flag.capture.side);
    ctx.strokeStyle = "rgba(16, 23, 17, 0.85)";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(centerX, y, 20.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = captureColor;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(centerX, y, 20.5, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.stroke();
  }

  // Flag pole & pennant
  const flutter = reducedMotion ? 0 : Math.sin(nowMs * 0.006 + flag.index * 1.8) * 1.4;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - 5, y + 9);
  ctx.lineTo(centerX - 5, y - 10);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(centerX - 4, y - 10);
  ctx.lineTo(centerX + 10, y - 9 + flutter * 0.5);
  ctx.lineTo(centerX + 6, y - 4 + flutter * 0.3);
  ctx.lineTo(centerX + 10, y + 1 + flutter * 0.6);
  ctx.lineTo(centerX - 4, y + 1);
  ctx.closePath();
  ctx.fill();

  // Left-flank callout
  const labelX = centerX - roadWidth / 2 - 12;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = color;
  ctx.font = '700 11px "Space Grotesk Variable", system-ui, sans-serif';
  ctx.fillText(`Flag ${flag.index + 1}`, labelX, y - 1);

  let status = flag.owner === null ? "Neutral" : flag.owner === "player" ? "Player" : "Enemy";
  if (flag.capture) {
    const pct = Math.floor((100 * flag.capture.progress) / CAPTURE_GOAL);
    status = `${flag.capture.side === "player" ? "You" : "Foe"} ${pct}%`;
  }
  ctx.textBaseline = "top";
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '500 10px "Space Grotesk Variable", system-ui, sans-serif';
  ctx.fillText(status, labelX, y + 2);
  ctx.restore();

  if (flag.fort && flag.owner) {
    drawBarricade(ctx, centerX, y, flag.owner, flag.fort, roadWidth, true);
  }
}

function drawUnit(
  ctx: CanvasRenderingContext2D,
  layout: LaneLayout,
  formation: UnitFormation,
  flash: number,
  nowMs: number,
  reducedMotion: boolean,
): void {
  const { unit, column, count, hp, maxHp } = formation;
  const isPlayer = unit.side === "player";
  const dir = isPlayer ? -1 : 1; // Player marches upward (-y), enemy downward (+y)
  const laneSpread = Math.min(13, (layout.roadWidth * 0.42) / FORMATION_COLUMNS);
  const x = layout.centerX + (isPlayer ? -1 : 1) * (10 + column * laneSpread);
  const bob = reducedMotion ? 0 : Math.sin(nowMs * (unit.type === "Skirmisher" ? 0.02 : 0.012) + unit.id * 1.7) * 1.4;
  const y = posToY(layout, unit.position) + bob;
  const color = flash > 0.05 ? "#fff6d6" : teamColor(unit.side);
  const dark = isPlayer ? PALETTE.playerDark : PALETTE.enemyDark;

  ctx.save();
  ctx.translate(x, y);

  // Subtle drop shadow
  ctx.fillStyle = "rgba(8, 12, 9, 0.55)";
  ctx.beginPath();
  ctx.ellipse(0, 3, unit.type === "Vanguard" ? 10 : 7, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  if (unit.type === "Skirmisher") {
    // Agile chevron + spear silhouette
    ctx.fillStyle = color;
    ctx.strokeStyle = "#121a13";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, dir * 9);
    ctx.lineTo(6.5, -dir * 5.5);
    ctx.lineTo(0, -dir * 2.5);
    ctx.lineTo(-6.5, -dir * 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Spear tip highlight
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, dir * 5);
    ctx.lineTo(0, dir * 11.5);
    ctx.stroke();
  } else {
    // Heavy armored Vanguard tower-shield silhouette
    ctx.fillStyle = color;
    ctx.strokeStyle = "#121a13";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-8.5, -dir * 7);
    ctx.lineTo(8.5, -dir * 7);
    ctx.lineTo(9.5, dir * 2.5);
    ctx.lineTo(0, dir * 10);
    ctx.lineTo(-9.5, dir * 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Metallic armor plate & shield trim indicator (visual cue for 0.5 armor mitigation)
    ctx.fillStyle = flash > 0.05 ? "#ffffff" : PALETTE.armor;
    ctx.strokeStyle = PALETTE.armorEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-6, dir * 2);
    ctx.lineTo(6, dir * 2);
    ctx.lineTo(0, dir * 8.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Core emblem bar
    ctx.fillStyle = dark;
    ctx.fillRect(-4, -dir * 4.5, 8, 2.6);
  }

  // Health bar underneath unit
  const barW = unit.type === "Vanguard" ? 20 : 14;
  const barH = 3.2;
  const barY = 11.5;
  const hpRatio = Math.max(0, Math.min(1, hp / maxHp));
  ctx.fillStyle = PALETTE.barTrack;
  ctx.fillRect(-barW / 2, barY, barW, barH);
  ctx.fillStyle = teamColor(unit.side);
  ctx.fillRect(-barW / 2, barY, barW * hpRatio, barH);

  // Stack count badge when dense formations merge
  if (count > 1) {
    ctx.fillStyle = "#141c15";
    ctx.strokeStyle = teamColor(unit.side);
    ctx.lineWidth = 1;
    roundedRect(ctx, -10, -21, 20, 12, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = teamColor(unit.side);
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`×${count}`, 0, -15);
  }

  ctx.restore();
}

function drawEffects(ctx: CanvasRenderingContext2D, layout: LaneLayout, effects: BattleEffects, nowMs: number): void {
  // Turret fire beams
  for (const beam of effects.beams) {
    const age = (nowMs - beam.startMs) / beam.durationMs;
    if (age < 0 || age >= 1) continue;
    const alpha = 1 - age;
    const x = layout.centerX + (beam.side === "player" ? -10 : 10);
    const y1 = posToY(layout, beam.from);
    const y2 = posToY(layout, beam.to);

    ctx.save();
    ctx.globalAlpha = alpha;
    const grad = ctx.createLinearGradient(x, y1, x, y2);
    grad.addColorStop(0, "rgba(255, 210, 110, 0.15)");
    grad.addColorStop(0.7, PALETTE.turretGlow);
    grad.addColorStop(1, PALETTE.turretBeam);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 4.5 * alpha + 1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();

    // Bright inner core
    ctx.strokeStyle = "#fff8dc";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();

    // Muzzle flash
    ctx.fillStyle = PALETTE.turretBeam;
    ctx.beginPath();
    ctx.arc(x, y1, 4.5 * alpha, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Impact & capture rings
  for (const ring of effects.rings) {
    const age = (nowMs - ring.startMs) / ring.durationMs;
    if (age < 0 || age >= 1) continue;
    const ease = 1 - (1 - age) * (1 - age);
    const y = posToY(layout, ring.position);

    ctx.save();
    ctx.globalAlpha = (1 - age) * 0.9;
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.stronghold ? 2.6 : 2;
    ctx.beginPath();
    if (ring.stronghold) {
      ctx.ellipse(layout.centerX, y, ring.radius * (0.45 + 0.85 * ease), 14 * (0.5 + 0.6 * ease), 0, 0, Math.PI * 2);
    } else {
      ctx.arc(layout.centerX, y, ring.radius * (0.35 + 0.75 * ease), 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Clash sparks
  for (const spark of effects.sparks) {
    const age = (nowMs - spark.startMs) / spark.durationMs;
    if (age < 0 || age >= 1) continue;
    const travel = 1 - (1 - age) * (1 - age);
    const sx = layout.centerX + spark.offsetX + spark.vx * travel;
    const sy = posToY(layout, spark.position) + spark.vy * travel;
    const size = spark.size * (1 - age * 0.65);

    ctx.save();
    ctx.globalAlpha = 1 - age;
    ctx.fillStyle = age < 0.25 ? "#ffffff" : spark.color;
    ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
    ctx.restore();
  }
}

export interface LaneRenderer {
  resize(width: number, height: number): void;
  draw(match: Match, effects: BattleEffects, nowMs: number, reducedMotion: boolean): void;
}

export function createLaneRenderer(canvas: HTMLCanvasElement): LaneRenderer {
  let width = 360;
  let height = 520;
  let ctx = sizeCanvas(canvas, width, height);

  return {
    resize(nextWidth, nextHeight) {
      width = Math.max(240, Math.floor(nextWidth));
      height = Math.max(240, Math.floor(nextHeight));
      ctx = sizeCanvas(canvas, width, height);
    },

    draw(match, effects, nowMs, reducedMotion) {
      effects.prune(nowMs);
      const layout = computeLayout(width, height);
      const shake = effects.getShakeOffset(nowMs, reducedMotion);

      ctx.save();
      ctx.clearRect(0, 0, width, height);
      ctx.translate(shake.x, shake.y);

      drawTerrain(ctx, layout, match);
      for (const flag of match.flags) {
        drawMilepostFlag(ctx, layout, flag, nowMs, reducedMotion);
      }
      drawStronghold(
        ctx,
        layout,
        "enemy",
        match.sides.enemy,
        effects.getStrongholdFlash("enemy", nowMs),
        nowMs,
        reducedMotion,
      );
      drawStronghold(
        ctx,
        layout,
        "player",
        match.sides.player,
        effects.getStrongholdFlash("player", nowMs),
        nowMs,
        reducedMotion,
      );

      for (const formation of placeUnitFormations(match.units)) {
        drawUnit(
          ctx,
          layout,
          formation,
          effects.getUnitFlash(formation.unit.id, nowMs),
          nowMs,
          reducedMotion,
        );
      }

      drawEffects(ctx, layout, effects, nowMs);
      ctx.restore();
    },
  };
}
