import {
  boardSize, coverHp, fullHp, isShove, nameOf, sameTile, terrainAt,
  type Encounter, type EncounterEvent, type IntentForecast, type SquadRole, type Tile, type Unit,
} from "./encounter";
import { coverIn, type Pose } from "./timeline";

export interface BoardView {
  /** The board to draw: the Encounter, or the outcome of the command being previewed. */
  encounter: Encounter;
  /** The board this one came from. Units slide from where they stood on it. Null draws them at rest. */
  before: Encounter | null;
  /** When this view was first shown, in the clock `drawBoard` is given. */
  since: number;
  previewing: boolean;
  /** What the previewed or latest command did, drawn over the board. */
  events: EncounterEvent[];
  /** What End Turn will do on this board, Intent by Intent. */
  intents: IntentForecast[];
  /** The preview's name and projected effects, drawn beside the focused tile. */
  callout: { title: string; lines: string[] } | null;
  selected: SquadRole | null;
  options: Tile[];
  optionKind: "move" | "target";
  focus: Tile | null;
  /**
   * A command's Playback at the moment being drawn. While it plays the board shows its units, Cover and
   * effects instead of the Encounter's, and holds back the Intents and the event marks until it ends.
   */
  pose: Pose | null;
  /** Squad units the previewed command would hurt: its Friendly Fire, ringed in warning red. */
  endangered: Tile[];
}

const font = '"Space Grotesk Variable", system-ui, sans-serif';
const intentColour = "#ff5d73";
const pushColour = "#ffb347";
const lime = "#c7fa69";
const slideMs = 220;
const popMs = 240;
const calloutMs = 160;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** Eases past 1 and settles back, so a damage number lands with a bounce. */
const overshoot = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

/**
 * Draws the board as it looks at `now`, on the clock `view.since` was read from. Units slide from
 * `view.before`, damage numbers pop in after them and Intents march. A null `now` draws it all at rest.
 */
export function drawBoard(context: CanvasRenderingContext2D, size: number, view: BoardView, now: number | null) {
  const tile = size / boardSize;
  const centre = ({ x, y }: Tile) => ({ x: (x + 0.5) * tile, y: (y + 0.5) * tile });
  const { encounter } = view;
  // Only a view that came from another board has anything to play.
  const elapsed = now === null || !view.before ? Infinity : now - view.since;
  const slide = easeOut(clamp(elapsed / slideMs));
  const pop = clamp((elapsed - slideMs / 2) / popMs);
  const clock = now ?? 0;
  /** A slow swell between 0 and 1 for whatever is waiting on the player. */
  const pulse = 0.5 + 0.5 * Math.sin(clock / 260);
  const march = -(clock / 45) % (tile * 0.22);

  function arrow(from: Tile, to: Tile, colour: string, { dashed = false, inset = 0.34, stub = false } = {}) {
    const a = centre(from);
    const b = centre(to);
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / length;
    const uy = (b.y - a.y) / length;
    // A blocked push stops at the tile edge instead of reaching the far centre.
    const end = stub
      ? { x: a.x + ux * tile * 0.5, y: a.y + uy * tile * 0.5 }
      : { x: b.x - ux * tile * 0.12, y: b.y - uy * tile * 0.12 };
    const head = tile * 0.16;
    context.save();
    context.strokeStyle = context.fillStyle = colour;
    context.lineWidth = Math.max(2, tile * 0.06);
    context.lineCap = "round";
    if (dashed) {
      context.setLineDash([tile * 0.12, tile * 0.1]);
      context.lineDashOffset = march;
    }
    context.beginPath();
    context.moveTo(a.x + ux * tile * inset, a.y + uy * tile * inset);
    context.lineTo(end.x - ux * head * 0.6, end.y - uy * head * 0.6);
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    if (stub) {
      context.moveTo(end.x - uy * head, end.y + ux * head);
      context.lineTo(end.x + uy * head, end.y - ux * head);
      context.stroke();
    } else {
      context.moveTo(end.x, end.y);
      context.lineTo(end.x - ux * head - uy * head * 0.7, end.y - uy * head + ux * head * 0.7);
      context.lineTo(end.x - ux * head + uy * head * 0.7, end.y - uy * head - ux * head * 0.7);
      context.fill();
    }
    context.restore();
  }

  function badge(at: Tile, text: string, fill: string, ink: string, slot: number) {
    if (!pop) return;
    const radius = tile * 0.19 * overshoot(pop);
    const x = (at.x + 1) * tile - tile * 0.19 - 2 - slot * tile * 0.32;
    const y = at.y * tile + tile * 0.19 + 2;
    context.fillStyle = fill;
    context.strokeStyle = "#0b1024";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = ink;
    context.font = `700 ${radius * 1.35}px ${font}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, x, y + radius * 0.08);
  }

  function cross(at: Tile, colour: string) {
    const { x, y } = centre(at);
    const reach = tile * 0.24;
    context.save();
    context.globalAlpha = pop;
    context.strokeStyle = colour;
    context.lineWidth = Math.max(3, tile * 0.09);
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(x - reach, y - reach);
    context.lineTo(x + reach, y + reach);
    context.moveTo(x + reach, y - reach);
    context.lineTo(x - reach, y + reach);
    context.stroke();
    context.restore();
  }

  /** Damage numbers, push arrows and neutralized marks for a list of events. */
  function drawEvents(events: EncounterEvent[], fill: string, ink: string, slots: Map<string, number>) {
    for (const event of events) {
      if (isShove(event)) arrow(event.from, event.to, pushColour, { stub: event.blocked, inset: 0.2 });
      if (event.type === "move") arrow(event.from, event.to, "#ffffffb0", { dashed: true });
      if (event.type === "down") cross(event.at, fill);
      if (event.type === "hit") {
        const key = `${event.at.x},${event.at.y}`;
        const slot = slots.get(key) ?? 0;
        slots.set(key, slot + 1);
        // Bump and fire damage comes on top of the attack, so it reads as a bonus in the push colour.
        if (event.cause === "attack") badge(event.at, `${event.amount}`, fill, ink, slot);
        else badge(event.at, `+${event.amount}`, pushColour, "#2a1700", slot);
      }
    }
  }

  /** A flash that fades over every tile the command hit. */
  function flash(events: EncounterEvent[]) {
    const fade = 1 - clamp((elapsed - slideMs / 2) / (popMs * 1.5));
    if (!fade || elapsed < slideMs / 2) return;
    context.fillStyle = `rgba(255, 246, 214, ${0.45 * fade})`;
    for (const event of events) {
      if (event.type === "hit") context.fillRect(event.at.x * tile, event.at.y * tile, tile, tile);
    }
  }

  function drawTerrain(at: Tile) {
    const terrain = terrainAt(encounter, at);
    const cover = view.pose ? coverIn(view.pose, at) : terrain.cover;
    const left = at.x * tile;
    const top = at.y * tile;
    context.fillStyle = (at.x + at.y) % 2 ? "#1d2745" : "#212c4f";
    context.fillRect(left, top, tile, tile);
    if (terrain.high) {
      // A lit top and a dark south face make the plateau read as raised.
      context.fillStyle = "#3b5290";
      context.fillRect(left, top, tile, tile);
      context.fillStyle = "#5670b8";
      context.fillRect(left, top, tile, tile * 0.07);
      context.fillStyle = "#141b3a";
      context.fillRect(left, top + tile * 0.88, tile, tile * 0.12);
    }
    if (terrain.hazard === "pit") {
      context.fillStyle = "#05060c";
      context.beginPath();
      context.roundRect(left + tile * 0.1, top + tile * 0.1, tile * 0.8, tile * 0.8, tile * 0.16);
      context.fill();
      context.strokeStyle = "#0d1226";
      context.lineWidth = tile * 0.06;
      context.stroke();
    }
    if (terrain.hazard === "fire") {
      context.fillStyle = "#4a1f1f";
      context.fillRect(left, top, tile, tile);
      const flames = [[0.3, 0.3, "#ff8a3c"], [0.68, 0.24, "#ff8a3c"], [0.5, 0.2, "#ffd166"]] as const;
      for (const [dx, scale, colour] of flames) {
        const x = left + tile * dx;
        const base = top + tile * 0.82;
        context.fillStyle = colour;
        context.beginPath();
        context.moveTo(x, base - tile * scale * 2);
        context.quadraticCurveTo(x + tile * scale, base - tile * scale * 0.6, x, base);
        context.quadraticCurveTo(x - tile * scale, base - tile * scale * 0.6, x, base - tile * scale * 2);
        context.fill();
      }
    }
    if (cover) {
      // Cover just deployed grows up out of the ground.
      const grown = view.pose?.rising.find(rising => sameTile(rising.at, at))?.progress ?? 1;
      const height = tile * 0.56 * grown;
      context.fillStyle = "#8a93b8";
      context.beginPath();
      context.roundRect(left + tile * 0.14, top + tile * 0.8 - height, tile * 0.72, height, tile * 0.08);
      context.fill();
      context.fillStyle = "#5c6690";
      if (grown === 1) context.fillRect(left + tile * 0.14, top + tile * 0.48, tile * 0.72, tile * 0.07);
      pips(at, cover, coverHp, "#e9ecff");
    }
    if (terrain.relay) {
      const { x, y } = centre(at);
      context.fillStyle = "#0f3a4a";
      context.beginPath();
      context.roundRect(left + tile * 0.12, top + tile * 0.12, tile * 0.76, tile * 0.76, tile * 0.12);
      context.fill();
      context.strokeStyle = "#6efbf7";
      context.lineWidth = Math.max(2, tile * 0.05);
      context.stroke();
      context.fillStyle = "#6efbf7";
      context.beginPath();
      context.moveTo(x, y - tile * 0.26);
      context.lineTo(x + tile * 0.2, y);
      context.lineTo(x, y + tile * 0.26);
      context.lineTo(x - tile * 0.2, y);
      context.fill();
      context.fillStyle = "#0f3a4a";
      context.beginPath();
      context.arc(x, y, tile * 0.07, 0, Math.PI * 2);
      context.fill();
    }
  }

  function pips(at: Tile, filled: number, total: number, colour: string) {
    const width = Math.min(tile * 0.13, (tile * 0.8) / total - 2);
    const start = (at.x + 0.5) * tile - (total * (width + 2) - 2) / 2;
    for (let i = 0; i < total; i++) {
      context.fillStyle = i < filled ? colour : "#0b1024";
      context.fillRect(start + i * (width + 2), (at.y + 1) * tile - tile * 0.13, width, tile * 0.08);
    }
  }

  /** Draws a unit at a tile position, which is fractional while the unit slides. */
  function drawUnit(unit: Unit, at: Tile, alpha = 1, scale = 1) {
    const { x, y } = centre(at);
    const r = tile * 0.3 * scale;
    const squad = unit.side === "squad";
    context.save();
    context.globalAlpha = alpha * (squad && unit.acted ? 0.55 : 1);
    context.fillStyle = squad ? "#428aff" : "#b23d66";
    context.strokeStyle = squad ? "#98ebff" : "#f95f78";
    context.lineWidth = Math.max(2, tile * 0.05);
    context.beginPath();
    if (unit.role === "vanguard") {
      context.moveTo(x - r, y - r);
      context.lineTo(x + r, y - r);
      context.lineTo(x + r, y + r * 0.2);
      context.lineTo(x, y + r * 1.05);
      context.lineTo(x - r, y + r * 0.2);
    } else if (unit.role === "marksman") {
      context.arc(x, y, r, 0, Math.PI * 2);
    } else if (unit.role === "tactician") {
      context.moveTo(x, y - r * 1.1);
      context.lineTo(x + r * 1.1, y);
      context.lineTo(x, y + r * 1.1);
      context.lineTo(x - r * 1.1, y);
    } else if (unit.role === "skitter") {
      for (let i = 0; i < 8; i++) {
        const reach = i % 2 ? r * 0.5 : r * 1.15;
        const angle = (i * Math.PI) / 4 - Math.PI / 2;
        context.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
      }
    } else if (unit.role === "ram") {
      context.roundRect(x - r, y - r * 0.8, r * 2, r * 1.7, r * 0.25);
    } else {
      for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI) / 3;
        context.lineTo(x + Math.cos(angle) * r * 1.05, y + Math.sin(angle) * r * 1.05);
      }
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = squad ? "#071433" : "#2b0716";
    context.font = `700 ${r * 1.15}px ${font}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const name = nameOf(unit);
    context.fillText(squad ? name[0] : name.slice(0, 2), x, y + r * 0.08);
    pips(at, unit.hp, fullHp(encounter, unit), squad ? "#98ebff" : "#ff9fb0");
    context.restore();
    if (unit.id === view.selected && !view.pose) {
      context.strokeStyle = lime;
      context.globalAlpha = 0.65 + 0.35 * pulse;
      context.lineWidth = Math.max(2, tile * 0.05);
      context.strokeRect(at.x * tile + 2, at.y * tile + 2, tile - 4, tile - 4);
      context.globalAlpha = 1;
    }
  }

  /** Each unit slides from where it stood on the board before, and one that went down fades where it fell. */
  function drawUnits() {
    const stoodAt = (unit: Unit) => view.before?.units.find(earlier => earlier.id === unit.id) ?? unit;
    const between = (from: Tile, to: Tile): Tile => (
      { x: from.x + (to.x - from.x) * slide, y: from.y + (to.y - from.y) * slide }
    );
    for (const unit of encounter.units) drawUnit(unit, between(stoodAt(unit), unit));
    if (slide === 1) return;
    for (const unit of view.before?.units ?? []) {
      if (encounter.units.some(standing => standing.id === unit.id)) continue;
      const fell = view.events.flatMap(event => event.type === "down" && event.id === unit.id ? [event.at] : [])[0] ?? unit;
      drawUnit(unit, between(unit, fell), 1 - slide);
    }
  }

  /** A Playback frame: flashes under the units, then the units, then streaks and damage numbers over them. */
  function drawPose({ figures, streaks, flashes, floaters }: Pose) {
    for (const { at, strength, relay } of flashes) {
      context.fillStyle = relay ? `rgba(110, 251, 247, ${0.6 * strength})` : `rgba(255, 246, 214, ${0.55 * strength})`;
      context.fillRect(at.x * tile, at.y * tile, tile, tile);
    }
    for (const figure of figures) drawUnit(figure.unit, figure.at, figure.alpha, figure.scale);
    for (const { style, from, to, head, fade } of streaks) {
      const a = centre(from);
      const b = centre(to);
      const tip = { x: a.x + (b.x - a.x) * head, y: a.y + (b.y - a.y) * head };
      const colour = { shot: "#fff6d6", spit: intentColour, tether: "#98ebff" }[style];
      context.save();
      context.globalAlpha = fade;
      context.strokeStyle = context.fillStyle = colour;
      context.lineCap = "round";
      if (style === "tether") {
        context.lineWidth = Math.max(2, tile * 0.05);
        context.setLineDash([tile * 0.1, tile * 0.08]);
        context.lineDashOffset = march;
      } else {
        // A glow under a bright core.
        context.shadowColor = colour;
        context.shadowBlur = tile * 0.3;
        context.lineWidth = Math.max(3, tile * (style === "shot" ? 0.09 : 0.12));
      }
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(tip.x, tip.y);
      context.stroke();
      context.setLineDash([]);
      context.beginPath();
      context.arc(tip.x, tip.y, tile * (style === "tether" ? 0.07 : 0.12), 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    for (const { at, text, cause, progress } of floaters) {
      const { x, y } = centre(at);
      const colours = { attack: "#fff6d6", bump: pushColour, fire: pushColour, relay: "#6efbf7" };
      context.save();
      context.globalAlpha = 1 - progress ** 2;
      context.font = `800 ${tile * 0.4 * overshoot(Math.min(1, progress * 3))}px ${font}`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.lineWidth = Math.max(3, tile * 0.08);
      context.strokeStyle = "#0b1024";
      const lift = y - tile * 0.2 - tile * 0.4 * progress;
      context.strokeText(text, x, lift);
      context.fillStyle = colours[cause];
      context.fillText(text, x, lift);
      context.restore();
    }
  }

  function drawIntent({ from, path }: IntentForecast) {
    const end = path.at(-1);
    if (!end) return;
    arrow(from, end, intentColour, { dashed: path.length > 1 });
    context.strokeStyle = intentColour;
    context.globalAlpha = 0.55 + 0.45 * pulse;
    context.lineWidth = Math.max(2, tile * 0.04);
    context.strokeRect(end.x * tile + 3, end.y * tile + 3, tile - 6, tile - 6);
    context.globalAlpha = 1;
  }

  /**
   * The preview's name and projected effects in a box beside the focused tile, on whichever side covers
   * the fewest tiles the preview is about.
   */
  function drawCallout(at: Tile, { title, lines }: NonNullable<BoardView["callout"]>) {
    const arrived = easeOut(clamp(elapsed / calloutMs));
    const textSize = Math.max(11, tile * 0.19);
    const pad = textSize * 0.55;
    context.font = `700 ${textSize}px ${font}`;
    const width = Math.max(...[title, ...lines].map(line => context.measureText(line).width)) + pad * 2;
    const height = (lines.length + 1) * textSize * 1.3 + pad * 1.4;
    const inside = (start: number, length: number) => Math.min(size - length - 3, Math.max(3, start));
    const across = (at.x + 0.5) * tile - width / 2;
    const down = (at.y + 0.5) * tile - height / 2;
    const spots = [
      { left: across, top: at.y * tile - height - 4 },
      { left: across, top: (at.y + 1) * tile + 4 },
      { left: (at.x + 1) * tile + 4, top: down },
      { left: at.x * tile - width - 4, top: down },
    ].map(spot => ({ left: inside(spot.left, width), top: inside(spot.top, height) }));
    const actor = encounter.units.find(unit => unit.id === view.selected);
    // What the preview does, and what the Intents it leaves standing will then do.
    const shown = [...view.events, ...view.intents.flatMap(intent => intent.events)];
    const busy = [at, ...(actor ? [actor] : []), ...shown.flatMap(event => (
      isShove(event) || event.type === "move" ? [event.from, event.to] : [event.at]
    ))];
    const covered = (spot: { left: number; top: number }) => busy.filter(({ x, y }) => (
      x * tile < spot.left + width && (x + 1) * tile > spot.left
      && y * tile < spot.top + height && (y + 1) * tile > spot.top
    )).length;
    const spot = spots.reduce((best, each) => covered(each) < covered(best) ? each : best);
    const { left } = spot;
    const top = spot.top + (1 - arrived) * textSize * 0.5;
    context.save();
    context.globalAlpha = arrived;
    context.fillStyle = "#0b1024f0";
    context.strokeStyle = "#fff6d6";
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(left, top, width, height, textSize * 0.4);
    context.fill();
    context.stroke();
    context.textAlign = "left";
    context.textBaseline = "top";
    context.fillStyle = "#fff6d6";
    context.fillText(title, left + pad, top + pad * 0.8);
    context.font = `500 ${textSize}px ${font}`;
    context.fillStyle = "#e9ecff";
    lines.forEach((line, i) => context.fillText(line, left + pad, top + pad * 0.8 + (i + 1) * textSize * 1.3));
    context.restore();
  }

  context.clearRect(0, 0, size, size);
  for (let y = 0; y < boardSize; y++) {
    for (let x = 0; x < boardSize; x++) drawTerrain({ x, y });
  }

  // The lit tiles wait for the board to settle.
  for (const option of view.pose ? [] : view.options) {
    const left = option.x * tile;
    const top = option.y * tile;
    context.globalAlpha = 0.7 + 0.3 * pulse;
    if (view.optionKind === "move") {
      context.fillStyle = "#c7fa6930";
      context.fillRect(left + 2, top + 2, tile - 4, tile - 4);
      context.fillStyle = lime;
      context.beginPath();
      context.arc(left + tile / 2, top + tile / 2, tile * 0.07, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillStyle = "#ffd16638";
      context.fillRect(left + 2, top + 2, tile - 4, tile - 4);
      context.strokeStyle = "#ffd166";
      context.lineWidth = Math.max(2, tile * 0.05);
      context.setLineDash([tile * 0.22, tile * 0.56]);
      context.lineDashOffset = tile * 0.11;
      context.strokeRect(left + 3, top + 3, tile - 6, tile - 6);
      context.setLineDash([]);
    }
    context.globalAlpha = 1;
  }

  if (view.pose) drawPose(view.pose);
  else {
    view.intents.forEach(drawIntent);
    flash(view.events);
    drawUnits();
    const slots = new Map<string, number>();
    for (const intent of view.intents) drawEvents(intent.events, intentColour, "#2b0716", slots);
    drawEvents(view.events, "#fff6d6", "#2a2203", slots);
  }

  for (const at of view.endangered) {
    context.save();
    context.strokeStyle = intentColour;
    context.globalAlpha = 0.6 + 0.4 * pulse;
    context.lineWidth = Math.max(3, tile * 0.08);
    context.beginPath();
    context.arc((at.x + 0.5) * tile, (at.y + 0.5) * tile, tile * 0.46, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  if (view.focus) {
    context.strokeStyle = "#ffffff";
    context.lineWidth = Math.max(2, tile * 0.05);
    // Marching ants mark the tile a second press will confirm.
    context.setLineDash([tile * 0.14, tile * 0.08]);
    context.lineDashOffset = march;
    context.strokeRect(view.focus.x * tile + 1, view.focus.y * tile + 1, tile - 2, tile - 2);
    context.setLineDash([]);
  }
  if (view.previewing) {
    context.font = `700 ${Math.max(11, tile * 0.2)}px ${font}`;
    context.textAlign = "left";
    context.textBaseline = "top";
    const label = "PREVIEW";
    const width = context.measureText(label).width + 12;
    context.fillStyle = "#fff6d6";
    context.fillRect(4, 4, width, Math.max(11, tile * 0.2) + 8);
    context.fillStyle = "#2a2203";
    context.fillText(label, 10, 9);
  }
  if (view.focus && view.callout) drawCallout(view.focus, view.callout);
}

/** The tile under a pointer, for a square board drawn edge to edge on its canvas. */
export function tileAtPoint(canvas: HTMLCanvasElement, clientX: number, clientY: number): Tile {
  const bounds = canvas.getBoundingClientRect();
  const along = (offset: number, length: number) =>
    Math.min(boardSize - 1, Math.max(0, Math.floor((offset / length) * boardSize)));
  return { x: along(clientX - bounds.left, bounds.width), y: along(clientY - bounds.top, bounds.height) };
}
