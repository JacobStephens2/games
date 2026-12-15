import {
  disc, drawCampfire, drawFog, drawStructure, drawTerrain, line, polygon, ray, roundedRect, terrainGround,
  type Context, type Plot, type Point,
} from "./art";
import {
  campfireTile, isLit, raidTile, structureRule, tileAction, tilesAround, walk, type Island, type IslandEvent,
  type Raid, type Tool,
} from "./island";
import { tileCenter, type Layout } from "./layout";
import { boardSize, columnOf, rowOf, type RaiderKind, type StructureKind } from "./rules";

export interface IslandView {
  island: Island;
  /** The island before the latest Night tick, which the raids slide from. */
  before: Island | null;
  /** When the island last changed, on the clock `drawIsland` is given. */
  since: number;
  tool: Tool;
  cursor: number;
  /** 0 under the Daylight sunset, 1 at midnight. */
  dusk: number;
}

const raiderColors: Record<RaiderKind, string> = { Skirmisher: "#ffb347", Ram: "#ff5d73" };
const slideMs = 320;

function mix(from: string, to: string, amount: number) {
  const channel = (color: string, at: number) => parseInt(color.slice(at, at + 2), 16);
  const blend = (at: number) => Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * amount);
  return `rgb(${blend(1)} ${blend(3)} ${blend(5)})`;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (progress: number) => 1 - (1 - progress) ** 3;

/** The tiles a structure reaches from a tile in this Run: a Watchtower's volley range or a Brazier's light. */
function reachOf(island: Island, kind: StructureKind, tile: number) {
  const { range, aura } = structureRule(island, kind);
  if (!range) return tilesAround(tile, aura);
  return Array.from({ length: boardSize ** 2 }, (_, other) => other)
    .filter(other => other !== tile && walk(tile, other) <= range);
}

/** Where a raid waits before it lands: just off its landing tile, out to sea. */
function offshore(layout: Layout, landing: number): Point {
  const [x, y] = tileCenter(layout, landing);
  const last = boardSize - 1;
  const row = rowOf(landing);
  const column = columnOf(landing);
  const reach = layout.tile * 0.5 + Math.min(layout.shore * 0.55, layout.tile * 0.3);
  return [
    x + (column === 0 ? -reach : column === last ? reach : 0),
    y + (row === 0 ? -reach : row === last ? reach : 0),
  ];
}

const raidPoint = (layout: Layout, raid: Raid): Point => {
  const tile = raidTile(raid);
  return tile === null ? offshore(layout, raid.path[0]) : tileCenter(layout, tile);
};

/** Raids that share tiles are drawn side by side instead of on top of each other. */
function sidestep(layout: Layout, index: number, total: number): Point {
  const offset = (index - (total - 1) / 2) * layout.tile * 0.17;
  return [offset, offset * 0.6];
}

/** The archetype's mark, pointing the way it marches: twin chevrons for Skirmishers, a wedge for a Ram. */
function drawMark(context: Context, kind: RaiderKind, at: Point, heading: number, size: number, color: string) {
  context.save();
  context.translate(...at);
  context.rotate(heading);
  if (kind === "Skirmisher") {
    context.strokeStyle = color;
    context.lineWidth = size * 0.26;
    context.lineJoin = "miter";
    context.lineCap = "butt";
    for (const shift of [-0.42, 0.22]) {
      context.beginPath();
      context.moveTo(size * (shift - 0.3), -size * 0.6);
      context.lineTo(size * (shift + 0.3), 0);
      context.lineTo(size * (shift - 0.3), size * 0.6);
      context.stroke();
    }
  } else {
    context.fillStyle = color;
    const [back, shoulder, half] = [-size * 0.75, size * 0.1, size * 0.5];
    polygon(context, [[back, -half], [shoulder, -half], [size * 0.8, 0], [shoulder, half], [back, half]]);
    context.fill();
  }
  context.restore();
}

/** Dots for the raiders left in a group, set beside it so its heading and the shore stay clear. */
function drawPips(context: Context, at: Point, count: number, heading: number, radius: number, color: string) {
  for (let pip = 0; pip < count; pip++) {
    const angle = heading + Math.PI / 2 + (pip - (count - 1) / 2) * 0.62;
    const pipAt: Point = [at[0] + Math.cos(angle) * radius * 1.45, at[1] + Math.sin(angle) * radius * 1.45];
    context.fillStyle = "#1a0f18";
    disc(context, pipAt, radius * 0.3);
    context.fill();
    context.fillStyle = color;
    disc(context, pipAt, radius * 0.2);
    context.fill();
  }
}

/** Tonight's attack vectors: a dashed line from each landing to the Campfire with the raid's badge at sea. */
function drawVectors(context: Context, layout: Layout, { island }: IslandView, seconds: number | null) {
  const { tile: size } = layout;
  const raids = island.raids.filter(raid => raid.count);
  const night = island.phase !== "Daylight";
  raids.forEach((raid, index) => {
    const color = raiderColors[raid.kind];
    const [dx, dy] = sidestep(layout, index, raids.length);
    const ram = raid.kind === "Ram";
    const sea = offshore(layout, raid.path[0]);
    const points = [sea, ...raid.path.map(tile => tileCenter(layout, tile))].map(([x, y]): Point => [x + dx, y + dy]);
    // The last leg stops short, so the Campfire stays readable under several vectors.
    const [endX, endY] = points.at(-1)!;
    const [priorX, priorY] = points.at(-2)!;
    points[points.length - 1] = [endX + (priorX - endX) * 0.42, endY + (priorY - endY) * 0.42];

    context.save();
    context.globalAlpha = night ? 0.4 : 0.95;
    context.lineJoin = "round";
    context.lineCap = "butt";
    const dash = ram ? [size * 0.26, size * 0.14] : [size * 0.1, size * 0.1];
    for (const [stroke, width] of [["#1a0f18", ram ? 0.15 : 0.1], [color, ram ? 0.09 : 0.05]] as const) {
      context.strokeStyle = stroke;
      context.lineWidth = size * width;
      context.setLineDash(dash);
      // The dashes crawl toward the Campfire.
      context.lineDashOffset = -(seconds ?? 0) * size * (ram ? 0.35 : 0.8);
      context.beginPath();
      points.forEach(([x, y], point) => point ? context.lineTo(x, y) : context.moveTo(x, y));
      context.stroke();
    }
    context.setLineDash([]);
    const [tipX, tipY] = points.at(-1)!;
    const [fromX, fromY] = points.at(-2)!;
    drawMark(context, raid.kind, [tipX, tipY], Math.atan2(tipY - fromY, tipX - fromX), size * 0.13, color);
    context.restore();

    if (night) return;
    // In Daylight the raid is still at sea: a hollow badge that says who lands here and how many.
    const heading = Math.atan2(points[1][1] - points[0][1], points[1][0] - points[0][0]);
    // A narrow shore has no room for the whole badge, so it sits as far out as the board allows.
    const edge = size * 0.24;
    const ashore = (along: number) => Math.min(layout.size - edge, Math.max(edge, along));
    drawBadge(context, raid, [ashore(sea[0] + dx), ashore(sea[1] + dy)], heading, size, false);
  });
}

function drawBadge(context: Context, raid: Raid, at: Point, heading: number, size: number, landed: boolean) {
  const color = raiderColors[raid.kind];
  const radius = size * 0.2;
  context.fillStyle = landed ? color : "#1a0f18";
  context.strokeStyle = landed ? "#1a0f18" : color;
  context.lineWidth = size * 0.04;
  disc(context, at, radius);
  context.fill();
  context.stroke();
  drawMark(context, raid.kind, at, heading, radius * 0.62, landed ? "#1a0f18" : color);
  drawPips(context, at, raid.count, heading, radius, color);
}

/** The raiders on the island at Night, sliding from where the last tick left them. */
function drawRaids(context: Context, layout: Layout, { island, before }: IslandView, elapsed: number | null) {
  if (island.phase === "Daylight") return;
  const slide = elapsed === null ? 1 : easeOut(clamp(elapsed / slideMs));
  const marching = island.raids.flatMap((raid, index) => raid.count ? [index] : []);
  marching.forEach((index, order) => {
    const raid = island.raids[index];
    const earlier = before?.phase === "Nightfall" ? before.raids[index] : undefined;
    const to = raidPoint(layout, raid);
    const from = earlier ? raidPoint(layout, earlier) : to;
    const [dx, dy] = sidestep(layout, order, marching.length);
    const at: Point = [from[0] + (to[0] - from[0]) * slide + dx, from[1] + (to[1] - from[1]) * slide + dy];
    const next = tileCenter(layout, raid.path[Math.min(raid.step + 1, raid.path.length - 1)]);
    const heading = Math.atan2(next[1] - to[1], next[0] - to[0]);
    drawBadge(context, raid, at, heading, layout.tile, true);
  });
}

/** Night laid over the island, cut away by every fire and lantern. */
function drawNight(context: Context, shade: Context, layout: Layout, view: IslandView, seconds: number | null) {
  const { size, tile } = layout;
  const { island, dusk } = view;
  const time = seconds ?? 0;
  const lights: { at: Point; radius: number }[] = [];
  island.tiles.forEach(({ structure, revealed }, index) => {
    const flicker = 1 + 0.04 * Math.sin(time * 9 + index) + 0.03 * Math.sin(time * 21 + index * 2);
    const at = tileCenter(layout, index);
    if (index === campfireTile) {
      if (island.campfire) lights.push({ at, radius: tile * (1.5 + 0.3 * island.campfire) * flicker });
    } else if (structure) {
      // A structure with an aura burns like a Brazier. One with a range carries a Watchtower's lantern.
      const { aura, range } = structureRule(island, structure.kind);
      if (aura) lights.push({ at, radius: tile * (1 + aura) * flicker });
      else if (range) lights.push({ at, radius: tile * (isLit(island, index) ? 1.1 : 0.7) });
    } else if (revealed && island.tiles[index].terrain === "Relic Shrine") lights.push({ at, radius: tile * 0.55 });
  });

  shade.save();
  shade.clearRect(0, 0, size, size);
  shade.fillStyle = `rgb(7 11 30 / ${0.8 * dusk})`;
  shade.fillRect(0, 0, size, size);
  shade.globalCompositeOperation = "destination-out";
  for (const { at, radius } of lights) {
    const hole = shade.createRadialGradient(...at, radius * 0.15, ...at, radius);
    hole.addColorStop(0, "rgb(0 0 0 / 0.95)");
    hole.addColorStop(1, "rgb(0 0 0 / 0)");
    shade.fillStyle = hole;
    disc(shade, at, radius);
    shade.fill();
  }
  shade.restore();
  context.drawImage(shade.canvas, 0, 0, size, size);

  // Firelight warms what it touches, faintly at sunset and strongly at night.
  context.save();
  context.globalCompositeOperation = "lighter";
  for (const { at, radius } of lights) {
    const glow = context.createRadialGradient(...at, 0, ...at, radius);
    glow.addColorStop(0, `rgb(255 150 60 / ${0.1 + 0.24 * dusk})`);
    glow.addColorStop(1, "rgb(255 150 60 / 0)");
    context.fillStyle = glow;
    disc(context, at, radius);
    context.fill();
  }
  context.restore();
}

/** What the latest Night tick did: shot traces, embers, blows on structures and the Campfire taking damage. */
function drawEffects(context: Context, layout: Layout, { island }: IslandView, elapsed: number | null) {
  const { tile: size } = layout;
  // At rest every effect holds the frame that reads best.
  const age = elapsed ?? 240;
  const draw: { [Type in IslandEvent["type"]]?: (event: Extract<IslandEvent, { type: Type }>) => void } = {
    volley({ watchtower, tile, routed }) {
      const [fromX, fromY] = tileCenter(layout, watchtower);
      const from: Point = [fromX, fromY - size * 0.14];
      const to = tileCenter(layout, tile);
      const flight = clamp(age / 200);
      const fade = 1 - clamp((age - 200) / 420);
      if (fade <= 0) return;
      const head: Point = [from[0] + (to[0] - from[0]) * flight, from[1] + (to[1] - from[1]) * flight];
      const trace = context.createLinearGradient(...from, ...head);
      trace.addColorStop(0, "rgb(255 224 138 / 0)");
      trace.addColorStop(1, `rgb(255 240 190 / ${fade})`);
      context.strokeStyle = trace;
      context.lineWidth = size * 0.05;
      context.lineCap = "round";
      line(context, from, head);
      if (flight < 1) return;
      // A hit bursts orange. A volley turned by armor throws pale sparks and no more.
      const burst = clamp((age - 200) / 420);
      context.strokeStyle = routed ? `rgb(255 122 46 / ${fade})` : `rgb(205 220 255 / ${fade})`;
      context.lineWidth = size * (routed ? 0.05 : 0.03);
      const sparks = routed ? 8 : 5;
      for (let spark = 0; spark < sparks; spark++) {
        const angle = spark / sparks * Math.PI * 2 + tile;
        ray(context, to, angle, size * (0.12 + 0.1 * burst), size * (0.2 + (routed ? 0.26 : 0.14) * burst));
      }
    },
    embers({ tile }) {
      const fade = 1 - clamp(age / 620);
      if (fade <= 0) return;
      // Sparks that climb off the raid and burn out.
      const [x, y] = tileCenter(layout, tile);
      context.fillStyle = `rgb(255 170 70 / ${fade})`;
      for (let spark = 0; spark < 6; spark++) {
        const across = (spark / 5 - 0.5) * size * 0.6;
        const rise = size * (0.1 + 0.35 * (1 - fade)) * (0.6 + 0.4 * ((spark * 7 + tile) % 3) / 2);
        disc(context, [x + across, y - rise], size * 0.035);
        context.fill();
      }
    },
    strike({ tile, broke }) {
      const fade = 1 - clamp(age / (broke ? 700 : 450));
      if (fade <= 0) return;
      const at = tileCenter(layout, tile);
      const [x, y] = at;
      context.fillStyle = `rgb(255 136 114 / ${0.5 * fade})`;
      roundedRect(context, x - size / 2 + 1, y - size / 2 + 1, size - 2, size - 2, size * 0.12);
      context.fill();
      if (!broke) return;
      context.strokeStyle = `rgb(154 106 60 / ${fade})`;
      context.lineWidth = size * 0.05;
      context.lineCap = "round";
      for (let splinter = 0; splinter < 7; splinter++) {
        const angle = splinter / 7 * Math.PI * 2 + tile;
        const near = size * (0.1 + 0.3 * (1 - fade));
        ray(context, at, angle, near, near + size * 0.14);
      }
    },
    breach() {
      const fade = 1 - clamp(age / 650);
      if (fade <= 0) return;
      const at = tileCenter(layout, campfireTile);
      context.strokeStyle = `rgb(255 93 115 / ${fade})`;
      context.lineWidth = size * 0.09;
      disc(context, at, size * (0.45 + 0.75 * (1 - fade)));
      context.stroke();
    },
  };
  for (const event of island.events) (draw[event.type] as ((event: IslandEvent) => void) | undefined)?.(event);
}

/**
 * Draws the island at a moment in time, in CSS pixels. `shade` is a scratch canvas of the same size for the
 * shade of night. Pass `null` for the time and every animation is drawn at rest, which is what
 * `prefers-reduced-motion` gets.
 */
export function drawIsland(context: Context, shade: Context, layout: Layout, view: IslandView, now: number | null) {
  const { size, tile: tileSize, shore } = layout;
  const { island, dusk, tool, cursor } = view;
  const seconds = now === null ? null : now / 1000;
  const elapsed = now === null ? null : now - view.since;
  const daylight = island.phase === "Daylight";
  context.save();
  context.clearRect(0, 0, size, size);
  context.setLineDash([]);

  // Sea and sand, from sunset to midnight.
  const sea = context.createLinearGradient(0, 0, 0, size);
  sea.addColorStop(0, mix("#ffb27a", "#1a2447", dusk));
  sea.addColorStop(1, mix("#c2556b", "#0b1026", dusk));
  context.fillStyle = sea;
  context.fillRect(0, 0, size, size);
  const surf = Math.min(shore * 0.5, tileSize * 0.16);
  context.strokeStyle = `rgb(255 240 214 / ${0.3 + 0.12 * Math.sin((seconds ?? 0) * 1.3)})`;
  context.lineWidth = Math.max(1, surf * 0.3);
  // The island's square, grown outward by `margin` on every side.
  const beach = (margin: number, radius: number) =>
    roundedRect(context, shore - margin, shore - margin, size - 2 * (shore - margin), size - 2 * (shore - margin), radius);
  beach(surf * 1.6, tileSize * 0.3);
  context.stroke();
  context.fillStyle = mix("#e9c98d", "#4a4a66", dusk);
  beach(surf, tileSize * 0.22);
  context.fill();

  const gap = Math.max(1, tileSize * 0.025);
  const inner = tileSize - gap * 2;
  const corner = (index: number): Point => {
    const [x, y] = tileCenter(layout, index);
    return [x - tileSize / 2 + gap, y - tileSize / 2 + gap];
  };

  island.tiles.forEach(({ terrain, revealed, structure }, index) => {
    const [x, y] = corner(index);
    const plot: Plot = { context, tile: index, x, y, size: inner, seconds };
    if (!revealed) {
      drawFog(plot);
      return;
    }
    context.fillStyle = terrainGround[terrain];
    roundedRect(context, x, y, inner, inner, inner * 0.12);
    context.fill();
    context.save();
    context.clip();
    // A band of shadow along the foot of each tile gives the ground some relief.
    context.fillStyle = "rgb(20 12 30 / 0.14)";
    context.fillRect(x, y + inner * 0.88, inner, inner * 0.12);
    if (terrain === "Campfire") drawCampfire(plot, island.campfire);
    else if (structure) {
      const worn = structure.health < structureRule(island, structure.kind).health;
      drawStructure(plot, structure.kind, { lit: isLit(island, index), worn });
    }
    else drawTerrain(plot, terrain);
    context.restore();
  });

  // Where the tool in hand can act, and what the structure under the cursor reaches.
  if (daylight) {
    context.strokeStyle = "rgb(255 236 170 / 0.8)";
    context.lineWidth = Math.max(1.5, tileSize * 0.03);
    context.setLineDash([tileSize * 0.09, tileSize * 0.07]);
    island.tiles.forEach((_, index) => {
      if (!tileAction(island, index, tool)) return;
      const [x, y] = corner(index);
      roundedRect(context, x + 1.5, y + 1.5, inner - 3, inner - 3, inner * 0.1);
      context.stroke();
    });
    context.setLineDash([]);
  }
  const standing = island.tiles[cursor].structure?.kind;
  const planned = tool !== "Gather" && tileAction(island, cursor, tool) ? tool : undefined;
  const reaching = standing ?? planned;
  if (reaching) {
    // Firelight previews warm and a volley's range cool. A Palisade reaches nothing.
    context.fillStyle = structureRule(island, reaching).aura ? "rgb(255 190 90 / 0.24)" : "rgb(150 225 255 / 0.22)";
    for (const index of reachOf(island, reaching, cursor)) {
      const [x, y] = corner(index);
      roundedRect(context, x, y, inner, inner, inner * 0.12);
      context.fill();
    }
  }

  // The sunset leaves as the night comes on.
  const sunset = context.createLinearGradient(0, 0, 0, size);
  sunset.addColorStop(0, `rgb(255 140 70 / ${0.16 * (1 - dusk)})`);
  sunset.addColorStop(1, `rgb(190 70 120 / ${0.14 * (1 - dusk)})`);
  context.fillStyle = sunset;
  context.fillRect(0, 0, size, size);
  drawNight(context, shade, layout, view, seconds);

  drawVectors(context, layout, view, seconds);
  drawRaids(context, layout, view, elapsed);
  drawEffects(context, layout, view, elapsed);

  // The cursor the pointer and the keyboard share.
  const [x, y] = corner(cursor);
  const live = daylight && tileAction(island, cursor, tool) !== null;
  context.strokeStyle = "#1a0f18";
  context.lineWidth = Math.max(4, tileSize * 0.08);
  roundedRect(context, x, y, inner, inner, inner * 0.12);
  context.stroke();
  context.strokeStyle = live ? "#fff3b0" : "#d9cfc0";
  context.lineWidth = Math.max(2, tileSize * 0.04);
  roundedRect(context, x, y, inner, inner, inner * 0.12);
  context.stroke();
  context.restore();
}
