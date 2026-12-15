import { type StructureKind, type Terrain } from "./rules";

// How each thing on the island looks. Every shape is drawn in CSS pixels with no text and no glyphs, so the
// art is the same on every device.

export type Context = CanvasRenderingContext2D;
export type Point = [x: number, y: number];

/** One tile's square of canvas at a moment in time. `seconds` is null when the art must hold still. */
export interface Plot {
  context: Context;
  tile: number;
  x: number;
  y: number;
  size: number;
  seconds: number | null;
}

/** A point inside a plot, in fractions of its size from its top-left corner. */
const within = ({ x, y, size }: Plot, across: number, down: number): Point => [x + size * across, y + size * down];

/** A steady pseudo-random number in [0, 1) for a tile's detail, so the art never shifts between frames. */
function grain(tile: number, salt: number) {
  const value = Math.sin(tile * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export function roundedRect(context: Context, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

export function polygon(context: Context, points: readonly Point[]) {
  context.beginPath();
  points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.closePath();
}

export function disc(context: Context, [x, y]: Point, radius: number) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
}

export function line(context: Context, from: Point, to: Point) {
  context.beginPath();
  context.moveTo(...from);
  context.lineTo(...to);
  context.stroke();
}

/** A stroke pointing away from a centre, from `near` to `far`: one spark of a burst. */
export function ray(context: Context, [x, y]: Point, angle: number, near: number, far: number) {
  const [across, down] = [Math.cos(angle), Math.sin(angle)];
  line(context, [x + across * near, y + down * near], [x + across * far, y + down * far]);
}

/** A flame of three nested tongues that lean and stretch with the clock. */
function drawFlame(context: Context, [x, base]: Point, size: number, seconds: number | null, seed: number) {
  const time = seconds ?? 0;
  const stretch = 1 + 0.12 * Math.sin(time * 11 + seed) + 0.06 * Math.sin(time * 23 + seed * 2);
  const lean = Math.sin(time * 7 + seed) * 0.16;
  for (const [scale, color] of [[1, "#ff6a2b"], [0.68, "#ffb347"], [0.38, "#fff3b0"]] as const) {
    const width = size * 0.34 * scale;
    const height = size * scale * stretch;
    const tip = x + lean * size * scale;
    const waist = base - height * 0.55;
    const neck = base - height * 0.7;
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x - width, base);
    context.bezierCurveTo(x - width * 1.25, waist, tip - width * 0.2, neck, tip, base - height);
    context.bezierCurveTo(tip + width * 0.2, neck, x + width * 1.25, waist, x + width, base);
    context.quadraticCurveTo(x, base + width * 0.7, x - width, base);
    context.fill();
  }
}

function drawPine(context: Context, [x, base]: Point, size: number) {
  context.fillStyle = "#5f3d22";
  context.fillRect(x - size * 0.07, base - size * 0.2, size * 0.14, size * 0.2);
  for (const [lift, spread] of [[0.14, 0.42], [0.42, 0.33], [0.68, 0.23]]) {
    const foot = base - size * lift;
    const crown: Point = [x, foot - size * 0.42];
    context.fillStyle = "#2c5a37";
    polygon(context, [[x - size * spread, foot], crown, [x + size * spread, foot]]);
    context.fill();
    // The sunset side of each bough.
    context.fillStyle = "#5c9a4e";
    polygon(context, [[x - size * spread, foot], crown, [x - size * 0.04, foot]]);
    context.fill();
  }
}

function drawRock(context: Context, [x, y]: Point, radius: number, seed: number) {
  const corners: Point[] = Array.from({ length: 7 }, (_, corner) => {
    const angle = corner / 7 * Math.PI * 2;
    const reach = radius * (0.78 + 0.3 * grain(seed, corner));
    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach * 0.82];
  });
  context.fillStyle = "#c4bdad";
  polygon(context, corners);
  context.fill();
  // The face turned from the sun.
  context.fillStyle = "#77705f";
  polygon(context, [...corners.slice(0, 4), [x - radius * 0.1, y + radius * 0.12], [x + radius * 0.3, y - radius * 0.1]]);
  context.fill();
  context.strokeStyle = "#ece6d6";
  context.lineWidth = Math.max(1, radius * 0.1);
  line(context, corners[4], corners[5]);
}

export const terrainGround: Record<Terrain, string> = {
  Campfire: "#7d5b3a",
  Meadow: "#7c9a4b",
  Forest: "#4f7a3f",
  Quarry: "#8d8778",
  "Relic Shrine": "#6a5a86",
};

function drawMeadow(plot: Plot) {
  const { context, tile, size } = plot;
  context.lineWidth = Math.max(1, size * 0.03);
  context.lineCap = "round";
  for (let tuft = 0; tuft < 5; tuft++) {
    const [left, foot] = within(plot, 0.14 + 0.72 * grain(tile, tuft), 0.24 + 0.62 * grain(tile, tuft + 9));
    context.strokeStyle = tuft % 2 ? "#a3c267" : "#5f7d3a";
    for (const lean of [-0.05, 0, 0.05]) line(context, [left, foot], [left + size * lean, foot - size * 0.09]);
  }
  context.fillStyle = "#ffe08a";
  disc(context, within(plot, 0.2 + 0.6 * grain(tile, 21), 0.2 + 0.6 * grain(tile, 22)), size * 0.028);
  context.fill();
}

/** A trilithon with the Relic hanging in its gate. */
function drawShrine(plot: Plot) {
  const { context, tile, x, y, size, seconds } = plot;
  for (const pillar of [0.24, 0.63]) {
    context.fillStyle = "#8f8370";
    context.fillRect(x + size * pillar, y + size * 0.36, size * 0.13, size * 0.46);
    context.fillStyle = "#cfc3ab";
    context.fillRect(x + size * pillar, y + size * 0.36, size * 0.07, size * 0.46);
  }
  context.fillRect(x + size * 0.18, y + size * 0.24, size * 0.64, size * 0.13);
  const pulse = 0.5 + 0.5 * Math.sin((seconds ?? 0) * 2.4 + tile);
  context.fillStyle = `rgb(255 224 138 / ${0.2 + 0.2 * pulse})`;
  disc(context, within(plot, 0.5, 0.6), size * 0.2);
  context.fill();
  const [top, right] = [within(plot, 0.5, 0.47), within(plot, 0.585, 0.6)];
  context.fillStyle = "#ffe08a";
  polygon(context, [top, right, within(plot, 0.5, 0.73), within(plot, 0.415, 0.6)]);
  context.fill();
  context.fillStyle = "#fff8dc";
  polygon(context, [top, right, within(plot, 0.5, 0.6)]);
  context.fill();
}

/** What grows or stands on a revealed tile with no structure. The Campfire has its own drawing. */
export function drawTerrain(plot: Plot, terrain: Terrain) {
  const { context, tile, size } = plot;
  if (terrain === "Meadow") drawMeadow(plot);
  else if (terrain === "Relic Shrine") drawShrine(plot);
  else if (terrain === "Forest") {
    const pines: Point[] = [[0.3, 0.62], [0.7, 0.58], [0.5, 0.9]];
    pines.forEach(([across, down], pine) => drawPine(
      context, within(plot, across + 0.06 * (grain(tile, pine) - 0.5), down), size * (0.44 + 0.08 * grain(tile, pine + 5)),
    ));
  } else if (terrain === "Quarry") {
    drawRock(context, within(plot, 0.36, 0.42), size * 0.22, tile);
    drawRock(context, within(plot, 0.66, 0.62), size * 0.19, tile + 60);
    drawRock(context, within(plot, 0.3, 0.74), size * 0.1, tile + 120);
  }
}

/** The Campfire in its ring of stones. Its flame shrinks with its health and leaves embers at zero. */
export function drawCampfire(plot: Plot, health: number) {
  const { context, size, seconds } = plot;
  const [x, y] = within(plot, 0.5, 0.6);
  for (let stone = 0; stone < 9; stone++) {
    const angle = stone / 9 * Math.PI * 2;
    context.fillStyle = stone % 2 ? "#a69d90" : "#847b6f";
    disc(context, [x + Math.cos(angle) * size * 0.3, y + Math.sin(angle) * size * 0.2], size * 0.06);
    context.fill();
  }
  context.strokeStyle = "#4f3220";
  context.lineWidth = size * 0.09;
  context.lineCap = "round";
  line(context, [x - size * 0.2, y + size * 0.07], [x + size * 0.2, y - size * 0.05]);
  line(context, [x - size * 0.2, y - size * 0.05], [x + size * 0.2, y + size * 0.07]);
  if (health > 0) {
    drawFlame(context, [x, y + size * 0.04], size * (0.3 + 0.12 * health), seconds, 1);
    return;
  }
  context.fillStyle = "#3c3a3f";
  disc(context, [x, y], size * 0.12);
  context.fill();
  context.fillStyle = "#b5432e";
  for (const [across, down] of [[-0.06, 0.01], [0.05, -0.02], [0.01, 0.04]]) {
    disc(context, [x + size * across, y + size * down], size * 0.02);
    context.fill();
  }
}

/** A row of sharpened stakes. A strike splinters every other stake. */
function drawPalisade(plot: Plot, worn: boolean) {
  const { context, tile, x, y, size } = plot;
  const width = size * 0.13;
  const foot = y + size * 0.84;
  for (let stake = 0; stake < 5; stake++) {
    const left = x + size * (0.13 + stake * 0.15);
    const right = left + width;
    const broken = worn && stake % 2 === 1;
    const top = y + size * (broken ? 0.52 : 0.2 + 0.05 * grain(tile, stake));
    const shoulder = top + size * 0.1;
    context.fillStyle = "#9a6a3c";
    polygon(context, broken
      ? [[left, foot], [left, top], [left + width * 0.4, top + size * 0.06], [right, top - size * 0.03], [right, foot]]
      : [[left, foot], [left, shoulder], [left + width / 2, top], [right, shoulder], [right, foot]]);
    context.fill();
    context.fillStyle = "#6b4424";
    context.fillRect(left + width * 0.62, shoulder, width * 0.38, foot - shoulder);
  }
  context.fillStyle = "#57371d";
  context.fillRect(x + size * 0.1, y + size * 0.56, size * 0.8, size * 0.07);
}

/** A braced timber frame under a red roof. Its lantern burns as a flame while a Brazier lights it. */
function drawWatchtower(plot: Plot, lit: boolean) {
  const { context, tile, x, y, size, seconds } = plot;
  context.strokeStyle = "#6b4424";
  context.lineWidth = size * 0.06;
  line(context, within(plot, 0.28, 0.86), within(plot, 0.4, 0.48));
  line(context, within(plot, 0.72, 0.86), within(plot, 0.6, 0.48));
  context.lineWidth = size * 0.035;
  line(context, within(plot, 0.32, 0.74), within(plot, 0.66, 0.6));
  line(context, within(plot, 0.68, 0.74), within(plot, 0.34, 0.6));
  context.fillStyle = "#a9774a";
  context.fillRect(x + size * 0.26, y + size * 0.4, size * 0.48, size * 0.1);
  context.fillStyle = "#6b4424";
  context.fillRect(x + size * 0.3, y + size * 0.28, size * 0.05, size * 0.13);
  context.fillRect(x + size * 0.65, y + size * 0.28, size * 0.05, size * 0.13);
  const [eave, ridge] = [within(plot, 0.2, 0.3), within(plot, 0.5, 0.1)];
  context.fillStyle = "#93382f";
  polygon(context, [eave, ridge, within(plot, 0.8, 0.3)]);
  context.fill();
  context.fillStyle = "#c45a43";
  polygon(context, [eave, ridge, within(plot, 0.46, 0.3)]);
  context.fill();
  const lantern = within(plot, 0.5, 0.36);
  if (!lit) {
    context.fillStyle = "#ffd98a";
    disc(context, lantern, size * 0.045);
    context.fill();
    return;
  }
  context.fillStyle = "rgb(255 179 71 / 0.45)";
  disc(context, lantern, size * 0.13);
  context.fill();
  drawFlame(context, within(plot, 0.5, 0.4), size * 0.16, seconds, tile);
}

/** An iron bowl of fire on three legs. */
function drawBrazier(plot: Plot) {
  const { context, tile, x, y, size, seconds } = plot;
  context.strokeStyle = "#2b2c3a";
  context.lineWidth = size * 0.05;
  for (const foot of [0.3, 0.5, 0.7]) line(context, within(plot, 0.5, 0.6), within(plot, foot, 0.86));
  context.fillStyle = "#3a3c4e";
  context.beginPath();
  context.ellipse(x + size * 0.5, y + size * 0.54, size * 0.26, size * 0.15, 0, 0, Math.PI);
  context.fill();
  context.strokeStyle = "#a9adc2";
  context.lineWidth = size * 0.035;
  line(context, within(plot, 0.24, 0.54), within(plot, 0.76, 0.54));
  drawFlame(context, within(plot, 0.5, 0.53), size * 0.34, seconds, tile);
}

/** How a structure stands, beyond its kind. */
export interface StructureState {
  /** A Brazier's light is on it. */
  lit: boolean;
  /** Raiders have struck it and it still stands. */
  worn: boolean;
}

/** One drawing for every row of `structures`. */
const structureArt: Record<StructureKind, (plot: Plot, state: StructureState) => void> = {
  Palisade: (plot, { worn }) => drawPalisade(plot, worn),
  Watchtower: (plot, { lit }) => drawWatchtower(plot, lit),
  Brazier: drawBrazier,
};

export function drawStructure(plot: Plot, kind: StructureKind, state: StructureState) {
  plot.context.lineCap = "round";
  structureArt[kind](plot, state);
}

/** A tile still in the Fog: banks of mist that drift a little each way. */
export function drawFog({ context, tile, x, y, size, seconds }: Plot) {
  context.fillStyle = "#394350";
  roundedRect(context, x, y, size, size, size * 0.12);
  context.fill();
  for (let bank = 0; bank < 3; bank++) {
    const drift = Math.sin((seconds ?? 0) * 0.45 + tile * 1.7 + bank * 2.1) * size * 0.07;
    context.fillStyle = bank % 2 ? "rgb(126 142 160 / 0.3)" : "rgb(88 102 120 / 0.55)";
    context.beginPath();
    context.ellipse(
      x + size * (0.34 + 0.32 * grain(tile, bank + 30)) + drift, y + size * (0.28 + bank * 0.22),
      size * (0.3 + 0.1 * grain(tile, bank + 40)), size * 0.1, 0, 0, Math.PI * 2,
    );
    context.fill();
  }
}
