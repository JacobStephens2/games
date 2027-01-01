import { sizeCanvas } from "../kit/canvas";
import type { BattleEffects } from "./effects";
import {
  CAPTURE_GOAL,
  formatFlagStatus,
  type Fort,
  type MilepostFlag,
  type Run,
  type SideId,
  type SideState,
  type Unit,
} from "./simulation";
import { computeLayout, type LaneLayout, MAP, paintScenery, posToY, type Scenery } from "./scenery";

// Supply Line is drawn as a painted tabletop campaign map: a dirt road through meadow, a stone castle for
// the Keep, a log fort for the Base, and the armies as miniature soldiers on bases. The player is blue
// with round bases and square banners; the rival is red with square bases and swallowtail pennants, so the
// sides differ in shape as well as colour.

export const TEAM = {
  player: { fill: "#2f6fd6", light: "#9cc4f8", dark: "#173a78", cloth: "#3d7fe0" },
  enemy: { fill: "#d6452f", light: "#ffb09a", dark: "#741d12", cloth: "#e0503a" },
} as const;

const SKIN = "#f0c8a0";
const STEEL = "#d3dbe0";
const STEEL_DEEP = "#7d8b95";
const TURRET_BEAM = "#ffe7a5";
const TURRET_GLOW = "#ffbe55";
const LABEL_FONT = '"Space Grotesk Variable", system-ui, sans-serif';

const FORMATION_COLUMNS = 4;
const FORMATION_GAP = 0.036;

interface UnitFormation {
  unit: Unit;
  column: number;
  count: number;
  hp: number;
  maxHp: number;
}

interface DrawContext {
  ctx: CanvasRenderingContext2D;
  layout: LaneLayout;
  nowMs: number;
  reducedMotion: boolean;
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

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** Text with a parchment halo, so labels stay legible over grass, road or trees. */
function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string) {
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(243, 232, 200, 0.92)";
  ctx.lineWidth = 3.2;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** A thin inked health bar: dark track, coloured fill. */
function healthBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ratio: number, fill: string) {
  roundedRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = "rgba(43, 33, 22, 0.85)";
  ctx.fill();
  if (ratio > 0) {
    roundedRect(ctx, x + 0.8, y + 0.8, Math.max(h - 1.6, (w - 1.6) * ratio), h - 1.6, (h - 1.6) / 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }
}

function drawTerritory({ ctx, layout }: DrawContext, run: Run): void {
  for (const flag of run.flags) {
    if (!flag.owner) continue;
    const fy = posToY(layout, flag.position);
    const bandHalf = layout.laneSpan * 0.12;
    const grad = ctx.createLinearGradient(0, fy - bandHalf, 0, fy + bandHalf);
    const tint = flag.owner === "player" ? "rgba(47, 111, 214, 0.16)" : "rgba(214, 69, 47, 0.16)";
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(0.5, tint);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, fy - bandHalf, layout.width, bandHalf * 2);
  }
}

function drawAmbient({ ctx, layout, nowMs, reducedMotion }: DrawContext, scenery: Scenery): void {
  // Grass tufts lean with the wind; under reduced motion they stand still.
  const t = nowMs * 0.0016;
  ctx.strokeStyle = MAP.grassBlade;
  ctx.lineWidth = 1.1;
  ctx.lineCap = "round";
  for (const tuft of scenery.tufts) {
    const sway = reducedMotion ? 0.6 : Math.sin(t + tuft.phase + tuft.x * 0.012) * 1.6 + 0.6;
    ctx.beginPath();
    for (const lean of [-0.6, 0, 0.6]) {
      ctx.moveTo(tuft.x + lean * 2, tuft.y);
      ctx.quadraticCurveTo(tuft.x + lean * 2.6, tuft.y - tuft.size * 0.6, tuft.x + lean * 3 + sway, tuft.y - tuft.size);
    }
    ctx.stroke();
  }

  if (reducedMotion) return;
  // Two slow cloud shadows drift across the table.
  for (const [index, speed] of [[0, 0.011], [1, 0.0075]] as const) {
    const span = layout.height + 260;
    const y = ((nowMs * speed + index * span * 0.55) % span) - 130;
    const x = layout.width * (index ? 0.72 : 0.28) + Math.sin(nowMs * 0.0002 + index) * 30;
    const r = Math.max(layout.width, 260) * 0.42;
    const shade = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    shade.addColorStop(0, "rgba(28, 40, 30, 0.13)");
    shade.addColorStop(1, "rgba(28, 40, 30, 0)");
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A wooden palisade with a little turret tower, thrown across the road. */
function drawBarricade({ ctx, layout }: DrawContext, y: number, side: SideId, fort: Fort, compact: boolean): void {
  const { centerX: x, roadWidth } = layout;
  const team = TEAM[side];
  const ratio = Math.max(0, Math.min(1, fort.hp / fort.maxHp));
  const dir = side === "player" ? -1 : 1;
  const wallWidth = Math.min(roadWidth - 6, 92);
  const wallY = y + dir * (compact ? 20 : 30);

  ctx.save();
  // Shadow, then a row of sharpened logs.
  ctx.fillStyle = "rgba(40, 30, 10, 0.35)";
  roundedRect(ctx, x - wallWidth / 2 + 2, wallY - 2, wallWidth, 9, 3);
  ctx.fill();
  const logs = Math.max(7, Math.round(wallWidth / 7.5));
  const logW = wallWidth / logs;
  for (let i = 0; i < logs; i += 1) {
    const lx = x - wallWidth / 2 + i * logW;
    const lean = (i % 3) * 0.6;
    ctx.beginPath();
    ctx.moveTo(lx + 0.4, wallY + 4);
    ctx.lineTo(lx + 0.4, wallY - 3 + lean);
    ctx.lineTo(lx + logW / 2, wallY - 6 + lean);
    ctx.lineTo(lx + logW - 0.4, wallY - 3 + lean);
    ctx.lineTo(lx + logW - 0.4, wallY + 4);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? MAP.wood : "#b27d48";
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  // Team-coloured lashing across the logs.
  ctx.strokeStyle = team.fill;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - wallWidth / 2, wallY + 1);
  ctx.lineTo(x + wallWidth / 2, wallY + 1);
  ctx.stroke();

  // The turret: a square timber tower with a team roof.
  const towerY = wallY - dir * 2;
  roundedRect(ctx, x - 7, towerY - 7, 14, 14, 2);
  ctx.fillStyle = MAP.woodDeep;
  ctx.fill();
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 6, towerY - 6);
  ctx.lineTo(x + 6, towerY + 6);
  ctx.moveTo(x + 6, towerY - 6);
  ctx.lineTo(x - 6, towerY + 6);
  ctx.strokeStyle = team.fill;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = TURRET_BEAM;
  ctx.beginPath();
  ctx.arc(x, towerY, 2, 0, Math.PI * 2);
  ctx.fill();

  // A parchment tag on the right flank with the barricade's hit points.
  const tagX = x + roadWidth / 2 + 10;
  const tagY = compact ? y : wallY;
  const tagW = 56;
  const tagH = 24;
  roundedRect(ctx, tagX, tagY - tagH / 2, tagW, tagH, 4);
  ctx.fillStyle = MAP.parchment;
  ctx.fill();
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = team.dark;
  ctx.font = `700 9px ${LABEL_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(`FORT ${Math.ceil(fort.hp)}`, tagX + tagW / 2, tagY - tagH / 2 + 3);
  healthBar(ctx, tagX + 5, tagY + 3, tagW - 10, 5, ratio, team.fill);
  ctx.restore();
}

/** One windmill per Mill, beside its stronghold, sails turning with the Supply they grind. */
function drawWindmills({ ctx, layout, nowMs, reducedMotion }: DrawContext, y: number, side: SideId, mills: number, halfWidth: number): void {
  const team = TEAM[side];
  const spin = reducedMotion ? 0.4 : (nowMs * 0.0024) % (Math.PI * 2);
  for (let i = 0; i < mills; i += 1) {
    const mx = layout.centerX - halfWidth - 24 - i * 21;
    if (mx < 14) break;
    ctx.save();
    ctx.translate(mx, y);
    ctx.fillStyle = "rgba(40, 30, 10, 0.35)";
    ctx.beginPath();
    ctx.ellipse(2, 3, 8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = MAP.stone;
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = team.fill;
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.rotate(spin + i * 0.7);
    for (let s = 0; s < 4; s += 1) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = MAP.parchment;
      ctx.fillRect(1, -1.8, 9.5, 3.6);
      ctx.strokeStyle = MAP.woodDeep;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(1, -1.8, 9.5, 3.6);
      ctx.beginPath();
      ctx.moveTo(1, 0);
      ctx.lineTo(10.5, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function crenellations(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, size: number) {
  const count = Math.max(3, Math.floor(w / (size * 2)));
  const gap = w / count;
  for (let i = 0; i < count; i += 1) {
    ctx.fillRect(x + i * gap + (gap - size) / 2, y, size, size * 0.8);
    ctx.strokeRect(x + i * gap + (gap - size) / 2, y, size, size * 0.8);
  }
}

/** A top-down cone roof: a disc cut into lit and shaded wedges. */
function coneRoof(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, dark: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, r, Math.PI * 0.15, Math.PI * 0.95);
  ctx.closePath();
  ctx.fillStyle = dark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
}

function waveFlag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, wave: number, fill: string, swallowtail: boolean) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x + w * 0.35, y - wave, x + w * 0.65, y + wave, x + w, y + wave * 0.4);
  if (swallowtail) {
    ctx.lineTo(x + w * 0.7, y + h / 2 + wave * 0.3);
    ctx.lineTo(x + w, y + h + wave * 0.4);
  } else {
    ctx.lineTo(x + w, y + h + wave * 0.4);
  }
  ctx.bezierCurveTo(x + w * 0.65, y + h + wave, x + w * 0.35, y + h - wave, x, y + h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawKeep(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, wave: number) {
  const team = TEAM.enemy;
  const wallTop = cy - 14;
  const wallH = 26;
  ctx.fillStyle = "rgba(40, 30, 10, 0.38)";
  roundedRect(ctx, cx - w / 2 + 4, wallTop + 4, w, wallH + 4, 6);
  ctx.fill();

  // Curtain wall with coursed stone.
  roundedRect(ctx, cx - w / 2, wallTop, w, wallH, 4);
  ctx.fillStyle = MAP.stone;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(110, 100, 80, 0.55)";
  ctx.lineWidth = 0.7;
  for (let row = 0; row < 4; row += 1) {
    const ry = wallTop + 6.5 * (row + 1);
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, ry);
    ctx.lineTo(cx + w / 2, ry);
    ctx.stroke();
    for (let bx = cx - w / 2 + (row % 2) * 7; bx < cx + w / 2; bx += 14) {
      ctx.beginPath();
      ctx.moveTo(bx, ry - 6.5);
      ctx.lineTo(bx, ry);
      ctx.stroke();
    }
  }
  ctx.restore();
  roundedRect(ctx, cx - w / 2, wallTop, w, wallH, 4);
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Battlements along the front, facing the road.
  ctx.fillStyle = MAP.stone;
  ctx.lineWidth = 0.9;
  crenellations(ctx, cx - w / 2 + 16, wallTop + wallH - 1, w - 32, 6);

  // Gatehouse where the road enters.
  roundedRect(ctx, cx - 11, wallTop + wallH - 12, 22, 14, 6);
  ctx.fillStyle = "#3a2a1c";
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = "#8a6a3c";
  ctx.lineWidth = 0.8;
  for (let gx = -7; gx <= 7; gx += 3.5) {
    ctx.beginPath();
    ctx.moveTo(cx + gx, wallTop + wallH - 10);
    ctx.lineTo(cx + gx, wallTop + wallH + 1);
    ctx.stroke();
  }

  // Corner towers with red cone roofs, and the central keep.
  for (const side of [-1, 1]) coneRoof(ctx, cx + side * (w / 2 - 4), cy, 15, team.fill, team.dark);
  roundedRect(ctx, cx - 16, wallTop - 10, 32, 24, 3);
  ctx.fillStyle = "#bdb6a2";
  ctx.fill();
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  coneRoof(ctx, cx, wallTop + 2, 10, team.fill, team.dark);

  // A swallowtail pennant above the keep.
  ctx.strokeStyle = MAP.woodDeep;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, wallTop + 2);
  ctx.lineTo(cx, wallTop - 20);
  ctx.stroke();
  waveFlag(ctx, cx + 0.5, wallTop - 20, 18, 10, wave, team.cloth, true);
}

function drawBase(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, wave: number) {
  const team = TEAM.player;
  const top = cy - 12;
  const h = 26;
  ctx.fillStyle = "rgba(40, 30, 10, 0.38)";
  roundedRect(ctx, cx - w / 2 + 4, top + 4, w, h + 4, 8);
  ctx.fill();

  // Trampled yard inside the stockade.
  roundedRect(ctx, cx - w / 2, top, w, h, 8);
  ctx.fillStyle = "#c9a565";
  ctx.fill();

  // Tents: little ridged triangles in blue and canvas white.
  const tents = Math.max(3, Math.floor((w - 48) / 26));
  for (let i = 0; i < tents; i += 1) {
    const tx = cx - (w - 52) / 2 + (i * (w - 52)) / Math.max(1, tents - 1);
    const ty = top + h * 0.55;
    if (Math.abs(tx - cx) < 28) continue;
    ctx.beginPath();
    ctx.moveTo(tx - 9, ty + 5);
    ctx.lineTo(tx, ty - 6);
    ctx.lineTo(tx + 9, ty + 5);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? MAP.parchment : team.fill;
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx, ty - 6);
    ctx.lineTo(tx, ty + 5);
    ctx.stroke();
  }

  // Log stockade ring.
  roundedRect(ctx, cx - w / 2, top, w, h, 8);
  ctx.strokeStyle = MAP.woodDeep;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.setLineDash([3, 2]);
  ctx.strokeStyle = MAP.wood;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);
  roundedRect(ctx, cx - w / 2 - 2.5, top - 2.5, w + 5, h + 5, 10);
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Gate facing the road, flanked by square watchtowers with blue roofs.
  ctx.fillStyle = "#c9a565";
  ctx.fillRect(cx - 9, top - 4, 18, 8);
  for (const side of [-1, 1]) {
    const tx = cx + side * 16;
    roundedRect(ctx, tx - 7, top - 7, 14, 14, 2);
    ctx.fillStyle = team.fill;
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tx - 7, top - 7);
    ctx.lineTo(tx + 7, top + 7);
    ctx.moveTo(tx + 7, top - 7);
    ctx.lineTo(tx - 7, top + 7);
    ctx.strokeStyle = team.dark;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    const tx = cx + side * (w / 2 - 2);
    roundedRect(ctx, tx - 8, cy - 8, 16, 16, 2);
    ctx.fillStyle = MAP.wood;
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = team.dark;
    ctx.fillRect(tx - 4, cy - 4, 8, 8);
  }

  // A square banner on the gate.
  ctx.strokeStyle = MAP.woodDeep;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, top + 2);
  ctx.lineTo(cx, top - 20);
  ctx.stroke();
  waveFlag(ctx, cx + 0.5, top - 20, 16, 11, wave, team.cloth, false);
}

/** The stronghold's name plate: a parchment ribbon hung on the far side of the walls. */
function drawNamePlate(ctx: CanvasRenderingContext2D, cx: number, cy: number, side: SideId, state: SideState, flash: number) {
  const team = TEAM[side];
  const w = 150;
  const h = 28;
  const x = cx - w / 2;
  const y = cy - h / 2;
  const notch = 7;
  ctx.beginPath();
  ctx.moveTo(x - notch, y);
  ctx.lineTo(x + w + notch, y);
  ctx.lineTo(x + w + 1, y + h / 2);
  ctx.lineTo(x + w + notch, y + h);
  ctx.lineTo(x - notch, y + h);
  ctx.lineTo(x - 1, y + h / 2);
  ctx.closePath();
  ctx.fillStyle = flash > 0.05 ? "#fff6d8" : MAP.parchment;
  ctx.fill();
  ctx.strokeStyle = flash > 0.05 ? TURRET_GLOW : team.dark;
  ctx.lineWidth = flash > 0.05 ? 2 : 1.3;
  ctx.stroke();

  ctx.fillStyle = team.dark;
  ctx.font = `700 11px ${LABEL_FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(side === "player" ? "Player Base" : "Enemy Keep", x + 6, y + 4);
  ctx.fillStyle = MAP.ink;
  ctx.font = "700 10px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(`${Math.ceil(state.hp)} HP`, x + w - 6, y + 5);
  healthBar(ctx, x + 6, y + 18, w - 12, 6, Math.max(0, Math.min(1, state.hp / state.maxHp)), team.fill);
}

function drawStronghold(dc: DrawContext, side: SideId, state: SideState, flash: number): void {
  const { ctx, layout, nowMs, reducedMotion } = dc;
  const isPlayer = side === "player";
  const y = posToY(layout, state.position);
  const w = Math.min(220, Math.max(150, layout.width * 0.5));
  const bodyY = isPlayer ? y + 10 : y - 10;
  const wave = reducedMotion ? 1 : Math.sin(nowMs * 0.006 + (isPlayer ? 0 : 2)) * 2;
  const shake = flash > 0.05 && !reducedMotion ? Math.sin(nowMs * 0.09) * flash * 1.5 : 0;

  ctx.save();
  ctx.translate(shake, 0);
  if (isPlayer) drawBase(ctx, layout.centerX, bodyY, w, wave);
  else drawKeep(ctx, layout.centerX, bodyY, w, wave);
  if (flash > 0.05) {
    roundedRect(ctx, layout.centerX - w / 2 - 4, bodyY - 26, w + 8, 46, 8);
    ctx.fillStyle = `rgba(255, 236, 190, ${flash * 0.45})`;
    ctx.fill();
  }
  ctx.restore();

  const plateY = isPlayer ? bodyY + 34 : bodyY - 34;
  drawNamePlate(ctx, layout.centerX, plateY, side, state, flash);
  drawWindmills(dc, bodyY, side, state.mills, w / 2);
  if (state.fort) drawBarricade(dc, y, side, state.fort, false);
}

function drawMilepostFlag(dc: DrawContext, flag: MilepostFlag): void {
  const { ctx, layout, nowMs, reducedMotion } = dc;
  const y = posToY(layout, flag.position);
  const { centerX, roadWidth } = layout;
  const team = flag.owner ? TEAM[flag.owner] : null;

  ctx.save();
  // Milestone plinth: a round cut stone set in the road.
  ctx.fillStyle = "rgba(60, 40, 15, 0.35)";
  ctx.beginPath();
  ctx.ellipse(centerX + 2, y + 3, 14, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = MAP.stone;
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(centerX, y, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = team ? team.fill : MAP.stoneDeep;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(centerX, y, 9.5, 0, Math.PI * 2);
  ctx.stroke();

  // Capture progress rings the plinth.
  if (flag.capture) {
    const pct = Math.max(0, Math.min(1, flag.capture.progress / CAPTURE_GOAL));
    ctx.strokeStyle = "rgba(43, 33, 22, 0.75)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(centerX, y, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = TEAM[flag.capture.side].light;
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(centerX, y, 18, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.stroke();
    ctx.lineCap = "butt";
  }

  // Flagpole and cloth: square banner for the player, swallowtail for the rival, plain pennant when neutral.
  const wave = reducedMotion ? 1 : Math.sin(nowMs * 0.006 + flag.index * 1.8) * 2.2;
  ctx.strokeStyle = MAP.woodDeep;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX, y + 2);
  ctx.lineTo(centerX, y - 24);
  ctx.stroke();
  ctx.fillStyle = "#e7c15a";
  ctx.beginPath();
  ctx.arc(centerX, y - 25, 1.8, 0, Math.PI * 2);
  ctx.fill();
  if (flag.owner === "player") {
    waveFlag(ctx, centerX + 1, y - 23, 17, 11, wave, TEAM.player.cloth, false);
    ctx.fillStyle = MAP.parchment;
    ctx.beginPath();
    ctx.arc(centerX + 9, y - 17.5 + wave * 0.2, 2.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (flag.owner === "enemy") {
    waveFlag(ctx, centerX + 1, y - 23, 19, 11, wave, TEAM.enemy.cloth, true);
  } else {
    ctx.beginPath();
    ctx.moveTo(centerX + 1, y - 23);
    ctx.quadraticCurveTo(centerX + 9, y - 20 + wave, centerX + 17, y - 18 + wave * 0.5);
    ctx.quadraticCurveTo(centerX + 9, y - 15 + wave, centerX + 1, y - 13);
    ctx.closePath();
    ctx.fillStyle = MAP.parchment;
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Left-flank callout.
  const labelX = centerX - roadWidth / 2 - 12;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.font = `700 11px ${LABEL_FONT}`;
  haloText(ctx, `Flag ${flag.index + 1}`, labelX, y - 1, team ? team.dark : MAP.ink);
  ctx.textBaseline = "top";
  ctx.font = `600 10px ${LABEL_FONT}`;
  haloText(ctx, formatFlagStatus(flag), labelX, y + 2, "#4a3c28");
  ctx.restore();

  if (flag.fort && flag.owner) drawBarricade(dc, y, flag.owner, flag.fort, true);
}

function drawDust({ ctx, nowMs }: DrawContext, dir: number, id: number): void {
  for (let i = 0; i < 2; i += 1) {
    const phase = ((nowMs * 0.0016 + id * 0.37 + i * 0.5) % 1 + 1) % 1;
    ctx.fillStyle = `rgba(214, 186, 128, ${0.42 * (1 - phase)})`;
    ctx.beginPath();
    ctx.arc((i ? 3 : -3) * (0.5 + phase), -dir * (8 + phase * 8), 1.5 + phase * 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A miniature on its base. Player bases are round, rival bases square, and the figure faces the march. */
function drawUnit(dc: DrawContext, formation: UnitFormation, flash: number): void {
  const { ctx, layout, nowMs, reducedMotion } = dc;
  const { unit, column, count, hp, maxHp } = formation;
  const isPlayer = unit.side === "player";
  const team = TEAM[unit.side];
  const dir = isPlayer ? -1 : 1; // Player marches upward (-y), enemy downward (+y)
  const laneSpread = Math.min(13, (layout.roadWidth * 0.42) / FORMATION_COLUMNS);
  const x = layout.centerX + (isPlayer ? -1 : 1) * (10 + column * laneSpread);
  const heavy = unit.type === "Vanguard";
  const bob = reducedMotion ? 0 : Math.abs(Math.sin(nowMs * (heavy ? 0.011 : 0.018) + unit.id * 1.7)) * -1.6;
  const y = posToY(layout, unit.position);
  const baseR = heavy ? 9.5 : 7;

  ctx.save();
  ctx.translate(x, y);
  // Miniatures grow a little on wide maps so they keep their presence on a laptop.
  const scale = Math.max(1.12, Math.min(1.35, layout.width / 380));
  ctx.scale(scale, scale);
  if (!reducedMotion) drawDust(dc, dir, unit.id);

  // Shadow and base.
  ctx.fillStyle = "rgba(40, 30, 10, 0.4)";
  ctx.beginPath();
  ctx.ellipse(1.5, 2.5, baseR + 1, baseR * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  if (isPlayer) {
    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, Math.PI * 2);
  } else {
    roundedRect(ctx, -baseR, -baseR, baseR * 2, baseR * 2, 2.5);
  }
  ctx.fillStyle = "#3d4a2a";
  ctx.fill();
  // An ink edge on both sides of the team rim keeps it readable on grass and dirt (WCAG 1.4.11).
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = team.fill;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.translate(0, bob);
  const body = flash > 0.05 ? "#fff6d6" : team.fill;
  if (!heavy) {
    // Skirmisher: a light runner with a spear angled forward.
    ctx.strokeStyle = MAP.woodDeep;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-3.5, -dir * 4);
    ctx.lineTo(2.5, dir * 9);
    ctx.stroke();
    ctx.fillStyle = STEEL;
    ctx.beginPath();
    ctx.moveTo(2.5, dir * 12);
    ctx.lineTo(1.2, dir * 8.4);
    ctx.lineTo(3.8, dir * 8.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 0.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(0, 0, 4.6, 3.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, dir * 1.2, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = SKIN;
    ctx.fill();
    ctx.stroke();
  } else {
    // Vanguard: an armoured figure behind a tall kite shield bearing the side's mark.
    ctx.beginPath();
    ctx.ellipse(0, -dir * 1.5, 6.5, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = STEEL_DEEP;
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -dir * 2.5, 3.3, 0, Math.PI * 2);
    ctx.fillStyle = flash > 0.05 ? "#ffffff" : STEEL;
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-7.5, dir * 2);
    ctx.lineTo(7.5, dir * 2);
    ctx.lineTo(6.5, dir * 6.5);
    ctx.lineTo(0, dir * 11);
    ctx.lineTo(-6.5, dir * 6.5);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = STEEL;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    // Player shields carry a pale cross, rival shields a chevron.
    ctx.strokeStyle = MAP.parchment;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (isPlayer) {
      ctx.moveTo(0, dir * 3);
      ctx.lineTo(0, dir * 9.2);
      ctx.moveTo(-4, dir * 5);
      ctx.lineTo(4, dir * 5);
    } else {
      ctx.moveTo(-4.5, dir * 3.5);
      ctx.lineTo(0, dir * 7.5);
      ctx.lineTo(4.5, dir * 3.5);
    }
    ctx.stroke();
  }
  ctx.translate(0, -bob);

  // Health bar under the base.
  const barW = heavy ? 22 : 16;
  healthBar(ctx, -barW / 2, baseR + 3, barW, 4, Math.max(0, Math.min(1, hp / maxHp)), team.fill);

  // Stack count when dense formations merge.
  if (count > 1) {
    const by = -baseR - 9;
    ctx.beginPath();
    ctx.arc(0, by, 7, 0, Math.PI * 2);
    ctx.fillStyle = MAP.parchment;
    ctx.fill();
    ctx.strokeStyle = team.dark;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = team.dark;
    ctx.font = "700 8px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`×${count}`, 0, by + 0.5);
  }
  ctx.restore();
}

function drawEffects({ ctx, layout, nowMs }: DrawContext, effects: BattleEffects): void {
  // Turret bolts.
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
    grad.addColorStop(0.7, TURRET_GLOW);
    grad.addColorStop(1, TURRET_BEAM);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 4.5 * alpha + 1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();
    ctx.strokeStyle = "#fff8dc";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = TURRET_BEAM;
    ctx.beginPath();
    ctx.arc(x, y1, 4.5 * alpha, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Impact and capture rings.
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

  // Clash sparks, outlined so they read on bright grass and dirt.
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
    ctx.strokeStyle = "rgba(43, 33, 22, 0.6)";
    ctx.lineWidth = 0.8;
    ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
    ctx.strokeRect(sx - size / 2, sy - size / 2, size, size);
    ctx.restore();
  }
}

export interface LaneRenderer {
  resize(width: number, height: number): LaneLayout;
  draw(run: Run, effects: BattleEffects, nowMs: number, reducedMotion: boolean): void;
}

export function createLaneRenderer(canvas: HTMLCanvasElement): LaneRenderer {
  let width = 360;
  let height = 520;
  let layout = computeLayout(width, height);
  let ctx = sizeCanvas(canvas, width, height);
  let scenery: Scenery | null = null;
  let sceneryKey = "";

  return {
    resize(nextWidth, nextHeight) {
      width = Math.max(240, Math.floor(nextWidth));
      height = Math.max(240, Math.floor(nextHeight));
      ctx = sizeCanvas(canvas, width, height);
      layout = computeLayout(width, height);
      return layout;
    },

    draw(run, effects, nowMs, reducedMotion) {
      effects.prune(nowMs);
      const scale = window.devicePixelRatio || 1;
      const key = `${run.seed}|${width}x${height}@${scale}`;
      if (!scenery || key !== sceneryKey) {
        scenery = paintScenery(layout, run.seed, run.flags.map(flag => flag.position), scale);
        sceneryKey = key;
      }

      const dc: DrawContext = { ctx, layout, nowMs, reducedMotion };
      const shake = effects.getShakeOffset(nowMs, reducedMotion);

      ctx.save();
      ctx.fillStyle = MAP.grassDeep;
      ctx.fillRect(0, 0, width, height);
      ctx.translate(shake.x, shake.y);
      ctx.drawImage(scenery.canvas, 0, 0, width, height);
      drawTerritory(dc, run);
      drawAmbient(dc, scenery);

      for (const flag of run.flags) drawMilepostFlag(dc, flag);
      drawStronghold(dc, "enemy", run.sides.enemy, effects.getStrongholdFlash("enemy", nowMs));
      drawStronghold(dc, "player", run.sides.player, effects.getStrongholdFlash("player", nowMs));
      for (const formation of placeUnitFormations(run.units)) {
        drawUnit(dc, formation, effects.getUnitFlash(formation.unit.id, nowMs));
      }
      drawEffects(dc, effects);
      ctx.restore();
    },
  };
}
