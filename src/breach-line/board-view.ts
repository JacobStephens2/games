import {
  BOARD_SIZE, COVER_HP, SQUAD, SWARM, forecastIntents, sameTile, terrainAt,
  type BattleEvent, type Encounter, type IntentForecast, type Tile, type Unit,
} from "./encounter";

export interface BoardView {
  /** The board to draw: the Encounter, or the outcome of the command being previewed. */
  encounter: Encounter;
  previewing: boolean;
  /** What the previewed or latest command did, drawn over the board. */
  events: BattleEvent[];
  selected: string | null;
  options: Tile[];
  optionKind: "move" | "target";
  focus: Tile | null;
}

const FONT = '"Space Grotesk Variable", system-ui, sans-serif';
const INTENT = "#ff5d73";
const PUSH = "#ffb347";
const LIME = "#c7fa69";

export function drawBoard(context: CanvasRenderingContext2D, size: number, view: BoardView) {
  const tile = size / BOARD_SIZE;
  const centre = ({ x, y }: Tile) => ({ x: (x + 0.5) * tile, y: (y + 0.5) * tile });
  const { encounter } = view;

  function arrow(from: Tile, to: Tile, colour: string, { dashed = false, inset = 0.34, stub = false } = {}) {
    const a = centre(from);
    const b = centre(to);
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / length;
    const uy = (b.y - a.y) / length;
    // A blocked push stops at the tile edge instead of reaching the far centre.
    const end = stub ? { x: a.x + ux * tile * 0.5, y: a.y + uy * tile * 0.5 } : { x: b.x - ux * tile * 0.12, y: b.y - uy * tile * 0.12 };
    const head = tile * 0.16;
    context.save();
    context.strokeStyle = context.fillStyle = colour;
    context.lineWidth = Math.max(2, tile * 0.06);
    context.lineCap = "round";
    if (dashed) context.setLineDash([tile * 0.12, tile * 0.1]);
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
    const radius = tile * 0.19;
    const x = (at.x + 1) * tile - radius - 2 - slot * radius * 1.7;
    const y = at.y * tile + radius + 2;
    context.fillStyle = fill;
    context.strokeStyle = "#0b1024";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = ink;
    context.font = `700 ${radius * 1.35}px ${FONT}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, x, y + radius * 0.08);
  }

  function cross(at: Tile, colour: string) {
    const { x, y } = centre(at);
    const reach = tile * 0.24;
    context.save();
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
  function drawEvents(events: BattleEvent[], fill: string, ink: string, slots: Map<number, number>) {
    for (const event of events) {
      if (event.type === "push") arrow(event.from, event.to, PUSH, { stub: event.blocked, inset: 0.2 });
      if (event.type === "move") arrow(event.from, event.to, "#ffffffb0", { dashed: true });
      if (event.type === "down") cross(event.at, fill);
      if (event.type === "hit") {
        const key = event.at.y * BOARD_SIZE + event.at.x;
        const slot = slots.get(key) ?? 0;
        slots.set(key, slot + 1);
        badge(event.at, `${event.amount}`, fill, ink, slot);
      }
    }
  }

  function drawTerrain(at: Tile) {
    const terrain = terrainAt(encounter, at);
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
      for (const [dx, scale, colour] of [[0.3, 0.3, "#ff8a3c"], [0.68, 0.24, "#ff8a3c"], [0.5, 0.2, "#ffd166"]] as const) {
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
    if (terrain.cover) {
      context.fillStyle = "#8a93b8";
      context.beginPath();
      context.roundRect(left + tile * 0.14, top + tile * 0.24, tile * 0.72, tile * 0.56, tile * 0.08);
      context.fill();
      context.fillStyle = "#5c6690";
      context.fillRect(left + tile * 0.14, top + tile * 0.48, tile * 0.72, tile * 0.07);
      pips(at, terrain.cover, COVER_HP, "#e9ecff");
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

  function drawUnit(unit: Unit) {
    const { x, y } = centre(unit);
    const r = tile * 0.3;
    const squad = unit.side === "squad";
    context.save();
    if (squad && unit.acted) context.globalAlpha = 0.55;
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
    context.font = `700 ${r * 1.15}px ${FONT}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const names = squad ? SQUAD[unit.role] : SWARM[unit.role];
    context.fillText(squad ? names.name[0] : names.name.slice(0, 2), x, y + r * 0.08);
    pips(unit, unit.hp, names.hp, squad ? "#98ebff" : "#ff9fb0");
    context.restore();
    if (unit.id === view.selected) {
      context.strokeStyle = LIME;
      context.lineWidth = Math.max(2, tile * 0.05);
      context.strokeRect(unit.x * tile + 2, unit.y * tile + 2, tile - 4, tile - 4);
    }
  }

  function drawIntent({ from, path }: IntentForecast) {
    const end = path.at(-1);
    if (!end) return;
    arrow(from, end, INTENT, { dashed: path.length > 1 });
    context.strokeStyle = INTENT;
    context.lineWidth = Math.max(2, tile * 0.04);
    context.strokeRect(end.x * tile + 3, end.y * tile + 3, tile - 6, tile - 6);
  }

  context.clearRect(0, 0, size, size);
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) drawTerrain({ x, y });
  }

  for (const option of view.options) {
    const left = option.x * tile;
    const top = option.y * tile;
    if (view.optionKind === "move") {
      context.fillStyle = "#c7fa6930";
      context.fillRect(left + 2, top + 2, tile - 4, tile - 4);
      context.fillStyle = LIME;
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
  }

  const forecast = encounter.outcome ? [] : forecastIntents(encounter);
  forecast.forEach(drawIntent);
  encounter.units.forEach(drawUnit);
  const slots = new Map<number, number>();
  for (const intent of forecast) drawEvents(intent.events, INTENT, "#2b0716", slots);
  drawEvents(view.events, "#fff6d6", "#2a2203", slots);

  if (view.focus) {
    context.strokeStyle = "#ffffff";
    context.lineWidth = Math.max(2, tile * 0.05);
    context.strokeRect(view.focus.x * tile + 1, view.focus.y * tile + 1, tile - 2, tile - 2);
  }
  if (view.previewing) {
    context.font = `700 ${Math.max(11, tile * 0.2)}px ${FONT}`;
    context.textAlign = "left";
    context.textBaseline = "top";
    const label = "PREVIEW";
    const width = context.measureText(label).width + 12;
    context.fillStyle = "#fff6d6";
    context.fillRect(4, 4, width, Math.max(11, tile * 0.2) + 8);
    context.fillStyle = "#2a2203";
    context.fillText(label, 10, 9);
  }
}

/** The tile under a pointer, for a square board drawn edge to edge on its canvas. */
export function tileAtPoint(canvas: HTMLCanvasElement, clientX: number, clientY: number): Tile {
  const bounds = canvas.getBoundingClientRect();
  const along = (offset: number, length: number) =>
    Math.min(BOARD_SIZE - 1, Math.max(0, Math.floor((offset / length) * BOARD_SIZE)));
  return { x: along(clientX - bounds.left, bounds.width), y: along(clientY - bounds.top, bounds.height) };
}

export const isOption = (options: Tile[], tile: Tile) => options.some(option => sameTile(option, tile));
