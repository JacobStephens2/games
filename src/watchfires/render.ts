import { player, quote, rival, type Hand } from "./input";
import { hexCenter, type Layout } from "./layout";
import type { Hex } from "./ridge";
import { avenues, charSeconds, graceSeconds, second, sides, type Action, type Craft, type Night, type Side, type Site } from "./rules";
import { watch } from "./simulation";

type Context = CanvasRenderingContext2D;
type Point = [x: number, y: number];

/** First Spark, before the Night exists: the Camp candidates on both edges and the player's pick. */
export interface SparkView {
  /** The player's candidates in hotkey order: the first is `1`. */
  candidates: readonly number[];
  rivalCandidates: readonly number[];
  pick: number;
}

export interface RidgeView {
  hexes: readonly Hex[];
  hills: readonly number[];
  /** Null until First Spark reveals both Camps. */
  night: Night | null;
  spark: SparkView | null;
  hand: Hand;
  /** The hex the pointer or the keyboard is on. */
  cursor: number | null;
  tutorialTarget?: number;
}

/** Amber for the player's fires, blue-white for the rival's. */
const palette = {
  [player]: { flame: "#ff9a3c", core: "#ffe9a8", glow: "255, 170, 72", thread: "#ffb655" },
  [rival]: { flame: "#6fb4ff", core: "#f1f8ff", glow: "140, 196, 255", thread: "#9fd0ff" },
} as const;
const ground = "#161a2e";
const seam = "#2b3154";
const charred = "#08080d";
const ink = "#0b0d18";
const valid = "#d1ff65";
const refused = "#ff8f8f";

const tau = Math.PI * 2;

function hexPath(context: Context, [x, y]: Point, radius: number) {
  context.beginPath();
  for (let corner = 0; corner < 6; corner++) {
    const angle = corner * tau / 6;
    context.lineTo(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
  }
  context.closePath();
}

function disc(context: Context, [x, y]: Point, radius: number) {
  context.beginPath();
  context.arc(x, y, radius, 0, tau);
}

function glow(context: Context, at: Point, radius: number, rgb: string, alpha: number) {
  const gradient = context.createRadialGradient(...at, 0, ...at, radius);
  gradient.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  gradient.addColorStop(1, `rgba(${rgb}, 0)`);
  context.fillStyle = gradient;
  disc(context, at, radius);
  context.fill();
}

/** A flame: a teardrop on its base, with a paler core. */
function flame(context: Context, [x, y]: Point, height: number, colors: { flame: string; core: string }) {
  for (const [scale, color] of [[1, colors.flame], [0.55, colors.core]] as const) {
    const tall = height * scale;
    const wide = tall * 0.42;
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x, y - tall);
    context.bezierCurveTo(x + wide * 1.5, y - tall * 0.35, x + wide, y, x, y);
    context.bezierCurveTo(x - wide, y, x - wide * 1.5, y - tall * 0.35, x, y - tall);
    context.fill();
  }
}

const fireHeights = { Camp: 0.62, Watchfire: 0.46, Bonfire: 0.82 } as const;

function drawFire(context: Context, at: Point, size: number, site: Site, night: Night, seconds: number | null) {
  const fire = site.fire!;
  const colors = palette[fire.side];
  const [x, y] = at;
  const base: Point = [x, y + size * 0.3];
  const height = size * fireHeights[fire.kind];
  if (fire.darkSince !== null) {
    // A Dark fire is a cold bed of coals. A Bonfire shows how much of its 10s grace is left.
    context.fillStyle = "#4a4f63";
    disc(context, base, size * 0.16);
    context.fill();
    context.setLineDash([size * 0.1, size * 0.08]);
    context.strokeStyle = colors.thread;
    context.lineWidth = size * 0.05;
    disc(context, at, size * 0.5);
    context.stroke();
    context.setLineDash([]);
    if (fire.kind === "Bonfire") {
      const left = 1 - (night.tick - fire.darkSince) / (graceSeconds * second);
      context.strokeStyle = refused;
      context.lineWidth = size * 0.09;
      context.beginPath();
      context.arc(x, y, size * 0.62, -tau / 4, -tau / 4 + tau * Math.max(0, left));
      context.stroke();
    }
    return;
  }
  const flaring = site.flareUntil > night.tick;
  const flicker = seconds === null ? 1 : 1 + 0.07 * Math.sin(seconds * 9 + site.id * 1.7);
  glow(context, at, size * (flaring ? 1.5 : fire.kind === "Bonfire" ? 1.25 : 1), colors.glow, flaring ? 0.6 : 0.4);
  if (fire.kind === "Camp") {
    // The Camp's ring of stones.
    context.strokeStyle = colors.thread;
    context.lineWidth = size * 0.08;
    disc(context, at, size * 0.56);
    context.stroke();
  } else if (fire.kind === "Bonfire") {
    context.strokeStyle = "#6b4a2f";
    context.lineWidth = size * 0.11;
    context.lineCap = "round";
    for (const lean of [-1, 1]) {
      context.beginPath();
      context.moveTo(x - lean * size * 0.36, y + size * 0.36);
      context.lineTo(x + lean * size * 0.3, y + size * 0.14);
      context.stroke();
    }
  }
  if (flaring) {
    context.strokeStyle = colors.core;
    context.lineWidth = size * 0.05;
    const spin = seconds === null ? 0 : seconds * 1.4;
    for (let ray = 0; ray < 8; ray++) {
      const angle = spin + ray * tau / 8;
      context.beginPath();
      context.moveTo(x + Math.cos(angle) * size * 0.58, y + Math.sin(angle) * size * 0.58);
      context.lineTo(x + Math.cos(angle) * size * 0.8, y + Math.sin(angle) * size * 0.8);
      context.stroke();
    }
  }
  flame(context, base, height * flicker, colors);
}

const craftArt: Record<Craft, (context: Context, radius: number) => void> = {
  // Two handles over a pleated bag that narrows to its nozzle.
  Bellows(context, radius) {
    context.fillRect(-radius * 0.7, -radius * 0.8, radius * 0.3, radius * 0.3);
    context.fillRect(radius * 0.4, -radius * 0.8, radius * 0.3, radius * 0.3);
    context.beginPath();
    context.moveTo(-radius * 0.7, -radius * 0.4);
    context.lineTo(radius * 0.7, -radius * 0.4);
    context.lineTo(radius * 0.14, radius * 0.85);
    context.lineTo(-radius * 0.14, radius * 0.85);
    context.closePath();
    context.fill();
    context.fillStyle = ink;
    context.fillRect(-radius * 0.5, -radius * 0.05, radius, radius * 0.14);
  },
  // A ring of six stones.
  "Stone Rings"(context, radius) {
    for (let stone = 0; stone < 6; stone++) {
      const angle = stone * tau / 6;
      disc(context, [Math.cos(angle) * radius * 0.58, Math.sin(angle) * radius * 0.58], radius * 0.22);
      context.fill();
    }
  },
  // A pot of pitch under its drop.
  Pitch(context, radius) {
    context.fillRect(-radius * 0.55, -radius * 0.05, radius * 1.1, radius * 0.65);
    disc(context, [0, -radius * 0.45], radius * 0.24);
    context.fill();
  },
};

function drawCraft(context: Context, [x, y]: Point, size: number, site: Site) {
  const craft = site.craft!;
  // Beside a fire on the same hex, or in the middle of a bare Link.
  const at: Point = site.fire ? [x + size * 0.46, y - size * 0.34] : [x, y];
  const radius = size * (site.fire ? 0.2 : 0.3);
  context.fillStyle = ink;
  disc(context, at, radius * 1.35);
  context.fill();
  context.strokeStyle = craft.dark ? "#5b607a" : palette[craft.side].thread;
  context.lineWidth = size * 0.045;
  if (craft.dark) context.setLineDash([size * 0.08, size * 0.06]);
  context.stroke();
  context.setLineDash([]);
  context.save();
  context.translate(...at);
  context.fillStyle = craft.dark ? "#5b607a" : palette[craft.side].core;
  craftArt[craft.kind](context, radius);
  context.restore();
}

/** The Guard: a shield in its side's color on the corner of the hex it holds. */
function drawGuard(context: Context, [x, y]: Point, size: number, side: Side) {
  const [left, top, wide] = [x - size * 0.64, y - size * 0.56, size * 0.36];
  context.beginPath();
  context.moveTo(left, top);
  context.lineTo(left + wide, top);
  context.lineTo(left + wide, top + wide * 0.6);
  context.lineTo(left + wide / 2, top + wide * 1.15);
  context.lineTo(left, top + wide * 0.6);
  context.closePath();
  context.fillStyle = palette[side].thread;
  context.fill();
  context.strokeStyle = ink;
  context.lineWidth = size * 0.05;
  context.stroke();
}

/** A Beacon Hill: a hex-shaped crest over twin peaks, in the color of the side that holds it. */
function drawHill(context: Context, at: Point, size: number, owner: Side | null, pulse: number | null) {
  const [x, y] = at;
  const color = owner === null ? "#bfb3ff" : palette[owner].thread;
  context.strokeStyle = color;
  context.lineWidth = size * 0.07;
  hexPath(context, at, size * 0.8);
  context.stroke();
  context.lineCap = "round";
  for (const rise of [0, 0.14]) {
    context.beginPath();
    context.moveTo(x - size * 0.2, y + size * (0.62 - rise));
    context.lineTo(x, y + size * (0.5 - rise));
    context.lineTo(x + size * 0.2, y + size * (0.62 - rise));
    context.stroke();
  }
  if (pulse === null) return;
  // The 10s before a Horn: the crest swells and fades once a second.
  context.globalAlpha = 1 - pulse;
  context.lineWidth = size * 0.12;
  hexPath(context, at, size * (0.8 + 0.32 * pulse));
  context.stroke();
  context.globalAlpha = 1;
}

/** The side's Link as glowing threads: every lit fire and Craft traced back to the Camp. */
function drawThreads(context: Context, layout: Layout, night: Night, side: Side, seconds: number | null) {
  const camp = night.sides[side].camp;
  const toward = new Map<number, number>([[camp, camp]]);
  const queue = [camp];
  for (const id of queue) {
    for (const next of night.hexes[id].neighbors) {
      const site = night.hexes[next];
      if (toward.has(next) || !site.linked || site.owner !== side) continue;
      toward.set(next, id);
      queue.push(next);
    }
  }
  const threads = new Set<number>();
  for (const site of night.hexes) {
    const holds = (site.fire?.side === side && site.fire.darkSince === null) || (site.craft?.side === side && !site.craft.dark);
    for (let id = site.id; holds && toward.has(id) && id !== camp && !threads.has(id); id = toward.get(id)!) threads.add(id);
  }
  context.save();
  context.strokeStyle = palette[side].thread;
  context.lineWidth = layout.size * 0.07;
  context.lineCap = "round";
  context.shadowColor = palette[side].flame;
  context.shadowBlur = layout.size * 0.3;
  context.globalAlpha = 0.85;
  context.setLineDash([layout.size * 0.22, layout.size * 0.14]);
  // The dashes run out from the Camp.
  context.lineDashOffset = (seconds ?? 0) * layout.size * 0.5;
  context.beginPath();
  for (const id of threads) {
    context.moveTo(...hexCenter(layout, night.hexes[id]));
    context.lineTo(...hexCenter(layout, night.hexes[toward.get(id)!]));
  }
  context.stroke();
  context.restore();
}

/** The edge two neighbouring hexes share. */
function sharedEdge(layout: Layout, a: Hex, b: Hex): [Point, Point] {
  const [ax, ay] = hexCenter(layout, a);
  const [bx, by] = hexCenter(layout, b);
  const [midX, midY] = [(ax + bx) / 2, (ay + by) / 2];
  const span = Math.hypot(bx - ax, by - ay);
  const [alongX, alongY] = [-(by - ay) / span * layout.size / 2, (bx - ax) / span * layout.size / 2];
  return [[midX - alongX, midY - alongY], [midX + alongX, midY + alongY]];
}

const tellMarks: Record<Action["kind"], string> = {
  light: "▲", stoke: "▲", douse: "✕", flare: "✦", Bellows: "■", "Stone Rings": "■", Pitch: "■",
};

/** Every wind-up in progress, on its target hex: a ring that closes as the tell runs, wider for a dearer order. */
function drawTells(context: Context, layout: Layout, night: Night) {
  const { size } = layout;
  for (const side of sides) {
    for (const avenue of avenues) {
      const tell = night.sides[side].clocks[avenue].tell;
      if (!tell || tell.end <= night.tick) continue;
      const at = hexCenter(layout, night.hexes[tell.target]);
      const progress = (night.tick - tell.start) / (tell.end - tell.start);
      const weight = Math.min(1, tell.cost / 10);
      const radius = size * (0.5 + 0.28 * weight);
      glow(context, at, radius * 1.5, palette[side].glow, 0.12 + (0.2 + 0.3 * weight) * progress);
      context.strokeStyle = palette[side].core;
      context.lineWidth = size * (0.06 + 0.06 * weight);
      context.lineCap = "round";
      context.beginPath();
      context.arc(...at, radius, -tau / 4, -tau / 4 + tau * progress);
      context.stroke();
      context.fillStyle = palette[side].core;
      context.font = `700 ${size * 0.3}px "Space Grotesk Variable", system-ui, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(tellMarks[tell.kind], at[0], at[1] - radius);
    }
  }
}

function drawGround(context: Context, layout: Layout, { hexes, night }: RidgeView) {
  const { size } = layout;
  for (const hex of hexes) {
    const at = hexCenter(layout, hex);
    const site = night?.hexes[hex.id];
    hexPath(context, at, size * 0.95);
    context.fillStyle = site && site.charredUntil > night!.tick ? charred : ground;
    context.fill();
    if (site && site.owner !== null) {
      context.fillStyle = `rgba(${palette[site.owner].glow}, ${site.linked ? 0.2 : 0.08})`;
      context.fill();
    }
    context.strokeStyle = seam;
    context.lineWidth = Math.max(1, size * 0.03);
    context.stroke();
    if (!site || site.charredUntil <= night!.tick) continue;
    // Charred ground: embers in a dead hex, with the 15s left as a closing ring.
    context.strokeStyle = "#7a3b2e";
    context.lineWidth = size * 0.05;
    for (const lean of [-1, 1]) {
      context.beginPath();
      context.moveTo(at[0] - size * 0.3, at[1] - lean * size * 0.3);
      context.lineTo(at[0] + size * 0.3, at[1] + lean * size * 0.3);
      context.stroke();
    }
    context.beginPath();
    context.arc(...at, size * 0.56, -tau / 4, -tau / 4 + tau * (site.charredUntil - night!.tick) / (charSeconds * second));
    context.stroke();
  }
}

/** Where the two sides' ground meets, and the hexes both push on equally. */
function drawBorders(context: Context, layout: Layout, night: Night, seconds: number | null) {
  const { size } = layout;
  context.save();
  context.strokeStyle = "#ffffff";
  context.lineWidth = size * 0.07;
  context.lineCap = "round";
  context.shadowColor = "#ffffff";
  context.shadowBlur = size * 0.25;
  context.beginPath();
  for (const site of night.hexes) {
    for (const id of site.neighbors) {
      const other = night.hexes[id];
      if (id < site.id || site.owner === null || other.owner === null || site.owner === other.owner) continue;
      const [from, to] = sharedEdge(layout, site, other);
      context.moveTo(...from);
      context.lineTo(...to);
    }
  }
  context.stroke();
  context.restore();
  const breath = seconds === null ? 0.7 : 0.55 + 0.25 * Math.sin(seconds * 4);
  for (const site of night.hexes) {
    if (site.owner !== null || site.charredUntil > night.tick || !site.push.every(push => push > 0)) continue;
    hexPath(context, hexCenter(layout, site), size * 0.84);
    context.setLineDash([size * 0.16, size * 0.12]);
    context.strokeStyle = `rgba(255, 255, 255, ${breath})`;
    context.lineWidth = size * 0.05;
    context.stroke();
    context.setLineDash([]);
  }
}

function drawSpark(context: Context, layout: Layout, { hexes }: RidgeView, spark: SparkView) {
  const { size } = layout;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `700 ${size * 0.6}px "Space Grotesk Variable", system-ui, sans-serif`;
  spark.candidates.forEach((id, index) => {
    const at = hexCenter(layout, hexes[id]);
    const picked = id === spark.pick;
    if (picked) glow(context, at, size * 1.2, palette[player].glow, 0.5);
    hexPath(context, at, size * 0.84);
    context.strokeStyle = picked ? palette[player].core : palette[player].thread;
    context.lineWidth = size * (picked ? 0.12 : 0.06);
    context.stroke();
    context.fillStyle = picked ? palette[player].core : palette[player].thread;
    context.fillText(String(index + 1), at[0], at[1] + size * 0.04);
  });
  // The rival's candidates mirror the player's. Its pick stays hidden until both Camps are lit.
  for (const id of spark.rivalCandidates) {
    const at = hexCenter(layout, hexes[id]);
    hexPath(context, at, size * 0.84);
    context.setLineDash([size * 0.14, size * 0.1]);
    context.strokeStyle = palette[rival].thread;
    context.lineWidth = size * 0.05;
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = palette[rival].thread;
    context.fillText("?", at[0], at[1] + size * 0.04);
  }
}

/** The hexes the order in hand may go to, and the cursor: green where the order fits, red where it does not. */
function drawHand(context: Context, layout: Layout, { hexes, night, hand, cursor }: RidgeView) {
  const { size } = layout;
  if (night && !night.result) {
    context.setLineDash([size * 0.08, size * 0.1]);
    context.strokeStyle = "rgba(209, 255, 101, 0.55)";
    context.lineWidth = size * 0.045;
    for (const hex of hexes) {
      if (hex.id === cursor || "refused" in quote(night, hand, hex.id)) continue;
      hexPath(context, hexCenter(layout, hex), size * 0.86);
      context.stroke();
    }
    context.setLineDash([]);
  }
  if (cursor === null) return;
  hexPath(context, hexCenter(layout, hexes[cursor]), size * 0.9);
  context.strokeStyle = !night || night.result ? "#faf8ff" : "refused" in quote(night, hand, cursor) ? refused : valid;
  context.lineWidth = size * 0.09;
  context.stroke();
}

/** Draws the ridge at a moment in time. Pass null for the time and every animation rests. */
export function drawRidge(context: Context, layout: Layout, view: RidgeView, seconds: number | null) {
  const { hexes, hills, night, spark } = view;
  const { size } = layout;
  context.clearRect(0, 0, layout.width, layout.height);
  context.lineJoin = "round";
  drawGround(context, layout, view);
  if (night) {
    drawBorders(context, layout, night, seconds);
    for (const side of sides) drawThreads(context, layout, night, side, seconds);
  }
  const warned = night && !night.result && watch(night).warning;
  for (const id of hills) {
    const pulse = !warned ? null : seconds === null ? 0.5 : seconds % 1;
    drawHill(context, hexCenter(layout, hexes[id]), size, night?.hexes[id].owner ?? null, pulse);
  }
  if (spark) drawSpark(context, layout, view, spark);
  if (night) {
    for (const site of night.hexes) {
      const at = hexCenter(layout, site);
      if (site.fire) drawFire(context, at, size, site, night, seconds);
      if (site.craft) drawCraft(context, at, size, site);
    }
    for (const side of sides) {
      const guard = night.sides[side].guard;
      if (guard) drawGuard(context, hexCenter(layout, night.hexes[guard.target]), size, side);
    }
    if (!night.result) drawTells(context, layout, night);
  }
  drawHand(context, layout, view);
  if (view.tutorialTarget !== undefined) {
    hexPath(context, hexCenter(layout, hexes[view.tutorialTarget]), size * 0.72);
    context.lineWidth = size * 0.09;
    context.strokeStyle = "#f4a6ff";
    context.stroke();
  }
}
