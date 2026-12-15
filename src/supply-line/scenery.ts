// The painted campaign map under the battle: grass, the dirt road, trees, rocks, the compass rose and the
// map's inked border. None of it moves with the simulation, so it is painted once per Seed and size into
// an offscreen canvas and copied onto the lane each frame.

export const MAP = {
  grass: "#7daa4f",
  grassDeep: "#5f8f3d",
  grassLight: "#9cc464",
  grassBlade: "#4c7a30",
  road: "#d8b46e",
  roadDeep: "#b98d4a",
  roadEdge: "#8a6634",
  pebble: "#efd9a6",
  ink: "#2b2116",
  parchment: "#f3e8c8",
  parchmentDeep: "#d9c79a",
  stone: "#cfc8b4",
  stoneDeep: "#8e8673",
  wood: "#a0703f",
  woodDeep: "#5f3f20",
  foliage: "#3f7a37",
  foliageLight: "#5d9a45",
  foliageDeep: "#2a5427",
} as const;

export interface LaneLayout {
  width: number;
  height: number;
  centerX: number;
  roadWidth: number;
  laneTop: number;
  laneBottom: number;
  laneSpan: number;
}

export function computeLayout(width: number, height: number): LaneLayout {
  const topMargin = Math.max(62, Math.min(78, height * 0.125));
  const bottomMargin = Math.max(62, Math.min(78, height * 0.125));
  const laneTop = topMargin;
  const laneBottom = Math.max(laneTop + 120, height - bottomMargin);
  return {
    width,
    height,
    centerX: width / 2,
    roadWidth: Math.max(92, Math.min(136, width * 0.3)),
    laneTop,
    laneBottom,
    laneSpan: laneBottom - laneTop,
  };
}

export function posToY(layout: LaneLayout, position: number): number {
  return layout.laneBottom - position * layout.laneSpan;
}

/** A steady pseudo-random stream from a string, so a Seed always paints the same map. */
export function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i += 1) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** How far the road's edge wanders from straight at a height, so the road reads as trodden dirt. */
export function roadWobble(y: number, side: -1 | 1): number {
  return Math.sin(y * 0.045 + side * 1.3) * 2.2 + Math.sin(y * 0.11 + side * 4.1) * 1.1;
}

/** A tuft of grass the renderer sways in the wind each frame. */
export interface Tuft {
  x: number;
  y: number;
  size: number;
  phase: number;
}

export interface Scenery {
  canvas: HTMLCanvasElement;
  tufts: Tuft[];
}

interface Obstacle {
  x: number;
  y: number;
  r: number;
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, wobble: number, rand: () => number) {
  const points = 9;
  ctx.beginPath();
  for (let i = 0; i <= points; i += 1) {
    const angle = (i / points) * Math.PI * 2;
    const radius = r * (1 - wobble / 2 + rand() * wobble);
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius * 0.92;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function paintGrass(ctx: CanvasRenderingContext2D, layout: LaneLayout, rand: () => number) {
  const { width, height } = layout;
  ctx.fillStyle = MAP.grass;
  ctx.fillRect(0, 0, width, height);

  // Painted meadow patches, dark and light, like a brush going over the board twice.
  for (let i = 0; i < Math.round((width * height) / 2600); i += 1) {
    ctx.globalAlpha = 0.18 + rand() * 0.18;
    ctx.fillStyle = rand() < 0.55 ? MAP.grassDeep : MAP.grassLight;
    blob(ctx, rand() * width, rand() * height, 10 + rand() * 34, 0.5, rand);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Fine stipple so the grass has tooth at phone sizes.
  for (let i = 0; i < Math.round((width * height) / 110); i += 1) {
    ctx.fillStyle = rand() < 0.5 ? "rgba(43, 70, 25, 0.22)" : "rgba(214, 235, 160, 0.18)";
    ctx.fillRect(rand() * width, rand() * height, 1.4, 1.4);
  }
}

function paintRoad(ctx: CanvasRenderingContext2D, layout: LaneLayout, rand: () => number) {
  const { centerX, roadWidth, laneTop, laneBottom } = layout;
  const top = laneTop - 18;
  const bottom = laneBottom + 18;
  const half = roadWidth / 2;

  const edge = (side: -1 | 1, inset: number) => {
    for (let y = top; y <= bottom; y += 4) {
      const x = centerX + side * (half - inset + roadWobble(y, side));
      if (y === top) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };
  const roadPath = (inset: number) => {
    ctx.beginPath();
    edge(-1, inset);
    for (let y = bottom; y >= top; y -= 4) ctx.lineTo(centerX + half - inset + roadWobble(y, 1), y);
    ctx.closePath();
  };

  // Grass shadow along the verge, then the dirt, then its inked edge.
  ctx.save();
  ctx.shadowColor = "rgba(40, 52, 20, 0.45)";
  ctx.shadowBlur = 8;
  roadPath(0);
  ctx.fillStyle = MAP.road;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roadPath(0);
  ctx.clip();
  const sheen = ctx.createLinearGradient(centerX - half, 0, centerX + half, 0);
  sheen.addColorStop(0, "rgba(120, 82, 36, 0.35)");
  sheen.addColorStop(0.22, "rgba(255, 236, 180, 0)");
  sheen.addColorStop(0.78, "rgba(255, 236, 180, 0)");
  sheen.addColorStop(1, "rgba(120, 82, 36, 0.35)");
  ctx.fillStyle = sheen;
  ctx.fillRect(centerX - half - 4, top, roadWidth + 8, bottom - top);

  // Two cart ruts, each a darker groove with a lit lip.
  for (const offset of [-0.24, 0.24]) {
    ctx.beginPath();
    for (let y = top; y <= bottom; y += 6) {
      const x = centerX + offset * roadWidth + Math.sin(y * 0.03 + offset * 9) * 1.6;
      if (y === top) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(140, 98, 46, 0.55)";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.translate(1.5, 0);
    ctx.strokeStyle = "rgba(255, 238, 190, 0.35)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.translate(-1.5, 0);
  }

  // Pebbles and dirt clods.
  for (let i = 0; i < Math.round((bottom - top) / 3.2); i += 1) {
    const x = centerX + (rand() - 0.5) * roadWidth * 0.92;
    const y = top + rand() * (bottom - top);
    const r = 0.8 + rand() * 1.8;
    ctx.fillStyle = rand() < 0.5 ? MAP.pebble : MAP.roadDeep;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.75, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = MAP.roadEdge;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  edge(-1, 0);
  ctx.stroke();
  ctx.beginPath();
  edge(1, 0);
  ctx.stroke();
}

function paintTree(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rand: () => number) {
  // Shadow falls down-right, as if lit from the top-left of the table.
  ctx.fillStyle = "rgba(30, 50, 18, 0.35)";
  ctx.beginPath();
  ctx.ellipse(x + r * 0.45, y + r * 0.55, r * 1.05, r * 0.8, 0.3, 0, Math.PI * 2);
  ctx.fill();

  if (rand() < 0.3) {
    // A pine, seen from above: a star of dark needles.
    const spikes = 8;
    ctx.beginPath();
    for (let i = 0; i <= spikes * 2; i += 1) {
      const angle = (i / (spikes * 2)) * Math.PI * 2;
      const radius = i % 2 === 0 ? r * 1.05 : r * 0.62;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = MAP.foliageDeep;
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = MAP.foliage;
    ctx.beginPath();
    ctx.arc(x - r * 0.12, y - r * 0.12, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // A broadleaf: an inked crown with two lighter dabs of paint.
  blob(ctx, x, y, r, 0.28, rand);
  ctx.fillStyle = MAP.foliage;
  ctx.fill();
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = MAP.foliageLight;
  blob(ctx, x - r * 0.25, y - r * 0.28, r * 0.52, 0.3, rand);
  ctx.fill();
  ctx.fillStyle = "rgba(200, 230, 140, 0.55)";
  ctx.beginPath();
  ctx.arc(x - r * 0.38, y - r * 0.42, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

function paintRock(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rand: () => number) {
  ctx.fillStyle = "rgba(30, 50, 18, 0.3)";
  ctx.beginPath();
  ctx.ellipse(x + r * 0.35, y + r * 0.4, r, r * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();
  blob(ctx, x, y, r, 0.45, rand);
  ctx.fillStyle = MAP.stone;
  ctx.fill();
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = MAP.stoneDeep;
  blob(ctx, x + r * 0.22, y + r * 0.2, r * 0.5, 0.4, rand);
  ctx.fill();
}

function paintCompass(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(243, 232, 200, 0.82)";
  ctx.strokeStyle = MAP.ink;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
  ctx.stroke();

  // Eight points: the cardinals long, the diagonals short, each split light and dark like an engraving.
  for (let i = 0; i < 8; i += 1) {
    const long = i % 2 === 0;
    const length = long ? r : r * 0.58;
    const wing = long ? r * 0.16 : r * 0.11;
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.moveTo(0, -length);
    ctx.lineTo(wing, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = i === 0 ? "#b8392c" : MAP.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -length);
    ctx.lineTo(-wing, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = MAP.parchment;
    ctx.fill();
    ctx.strokeStyle = MAP.ink;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = MAP.ink;
  ctx.font = `700 ${Math.round(r * 0.5)}px "Jersey 10", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText("N", 0, -r - 1);
  ctx.restore();
}

function paintFrame(ctx: CanvasRenderingContext2D, layout: LaneLayout) {
  const { width, height } = layout;
  // Vignette, like light falling off toward the edge of the table.
  const vignette = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.hypot(width, height) * 0.62);
  vignette.addColorStop(0, "rgba(40, 28, 10, 0)");
  vignette.addColorStop(1, "rgba(40, 28, 10, 0.38)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // Double inked map border.
  ctx.strokeStyle = "rgba(43, 33, 22, 0.75)";
  ctx.lineWidth = 2;
  ctx.strokeRect(5, 5, width - 10, height - 10);
  ctx.lineWidth = 0.8;
  ctx.strokeRect(9, 9, width - 18, height - 18);
}

/** Places trees and rocks on the grass, clear of the road, the strongholds and the flag callouts. */
function placeScenery(layout: LaneLayout, rand: () => number, flagPositions: readonly number[]) {
  const { width, height, centerX, roadWidth } = layout;
  const placed: Obstacle[] = [];
  const keepClear = (x: number, y: number, r: number) => {
    if (Math.abs(x - centerX) < roadWidth / 2 + r + 6) return false;
    if (x < 14 + r || x > width - 14 - r || y < 14 + r || y > height - 14 - r) return false;
    // Stronghold footprints straddle the road at either end.
    const strongholdHalf = Math.min(120, Math.max(86, width * 0.3));
    for (const sy of [posToY(layout, 1), posToY(layout, 0)]) {
      if (Math.abs(y - sy) < 44 + r && Math.abs(x - centerX) < strongholdHalf + r) return false;
    }
    // The flag callouts on the left and fort tags on the right.
    for (const position of flagPositions) {
      const fy = posToY(layout, position);
      if (Math.abs(y - fy) < 26 + r && Math.abs(x - centerX) < roadWidth / 2 + 78 + r) return false;
    }
    // Leave the compass corner bare.
    if (x > width - 64 && y > height - 64) return false;
    return placed.every(other => Math.hypot(other.x - x, other.y - y) > other.r + r + 2);
  };

  const trees: Obstacle[] = [];
  const rocks: Obstacle[] = [];
  const treeTarget = Math.round((width * height) / 5200);
  for (let attempt = 0; attempt < treeTarget * 8 && trees.length < treeTarget; attempt += 1) {
    // Trees gather into copses: half of them settle near an earlier one.
    const anchor = trees.length && rand() < 0.5 ? trees[Math.floor(rand() * trees.length)]! : null;
    const r = 7 + rand() * 9;
    const x = anchor ? anchor.x + (rand() - 0.5) * 50 : rand() * width;
    const y = anchor ? anchor.y + (rand() - 0.5) * 50 : rand() * height;
    if (!keepClear(x, y, r)) continue;
    const tree = { x, y, r };
    trees.push(tree);
    placed.push(tree);
  }
  for (let attempt = 0; attempt < 60 && rocks.length < 7; attempt += 1) {
    const r = 3 + rand() * 4;
    const x = rand() * width;
    const y = rand() * height;
    if (!keepClear(x, y, r)) continue;
    const rock = { x, y, r };
    rocks.push(rock);
    placed.push(rock);
  }
  return { trees, rocks };
}

export function paintScenery(
  layout: LaneLayout,
  seed: string,
  flagPositions: readonly number[],
  scale: number,
): Scenery {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  const rand = seededRandom(`supply-line:${seed}`);
  paintGrass(ctx, layout, rand);
  paintRoad(ctx, layout, rand);
  const { trees, rocks } = placeScenery(layout, rand, flagPositions);
  rocks.forEach(rock => paintRock(ctx, rock.x, rock.y, rock.r, rand));
  [...trees].sort((a, b) => a.y - b.y).forEach(tree => paintTree(ctx, tree.x, tree.y, tree.r, rand));
  paintCompass(ctx, layout.width - 34, layout.height - 34, 17);
  paintFrame(ctx, layout);

  const tufts: Tuft[] = [];
  for (let attempt = 0; attempt < 400 && tufts.length < 46; attempt += 1) {
    const x = 14 + rand() * (layout.width - 28);
    const y = 14 + rand() * (layout.height - 28);
    if (Math.abs(x - layout.centerX) < layout.roadWidth / 2 + 6) continue;
    if ([...trees, ...rocks].some(item => Math.hypot(item.x - x, item.y - y) < item.r + 5)) continue;
    tufts.push({ x, y, size: 3 + rand() * 3, phase: rand() * Math.PI * 2 });
  }

  return { canvas, tufts };
}
