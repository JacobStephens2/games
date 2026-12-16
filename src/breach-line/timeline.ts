import {
  boardSize, coverHp, forecastIntents, sameTile, statsOf, swarmOf, terrainAt,
  type AbilityId, type AttackId, type Encounter, type EncounterEvent, type SquadRole, type Terrain, type Tile, type Unit,
} from "./encounter";

/**
 * A command's Playback: the events it logged, laid out in time so the board can show them one after
 * another. The Encounter is already final when a Playback starts. It only decides how the board gets there.
 */

/** What produced the events a Playback lays out. */
export type Command =
  | { kind: "move"; role: SquadRole }
  | { kind: "ability"; role: SquadRole; ability: AbilityId; target: Tile }
  | { kind: "end-turn" };

/** The look of a streak across the board: the Marksman's shot, the Spitter's spit, or the Tactician's tether. */
export type Streak = "shot" | "spit" | "tether";

interface Span { start: number; end: number }
/** One thing the board shows over a span of milliseconds from the start of the Playback. */
export type Beat = Span & (
  | { kind: "glide"; id: string; path: Tile[] }
  | { kind: "lunge"; id: string; toward: Tile; depth: number }
  | { kind: "streak"; style: Streak; from: Tile; to: Tile }
  | { kind: "hit"; id: string | null; at: Tile; amount: number; target: string; cause: "attack" | "bump" | "fire" }
  | { kind: "down"; id: string; at: Tile; cause: "damage" | "pit" }
  | { kind: "deploy"; at: Tile }
  | { kind: "spawn"; id: string }
);

export interface Playback {
  /** The units as they stood when the command began. */
  units: Unit[];
  /** The board as it stood when the command began: Cover changes as the Playback hits or deploys it. */
  board: Terrain[];
  beats: Beat[];
  /** When each of the command's events lands, by its index in the event list. */
  eventTimes: number[];
  duration: number;
}

/** Longest a squad command or a swarm turn plays, however much happens in it. */
export const squadBudgetMs = 900;
export const swarmBudgetMs = 1800;
const stepMs = 85;
const shoveStepMs = 120;
const lungeMs = 190;
const nudgeMs = 130;
const hitMs = 320;
const hitStaggerMs = 70;
const downMs = 300;
const downLeadMs = 110;
const deployMs = 260;
const tetherMs = 150;
const streakTileMs = 45;
const spawnMs = 320;
const spawnStaggerMs = 90;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const onBoard = ({ x, y }: Tile) => x >= 0 && x < boardSize && y >= 0 && y < boardSize;
const distance = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const unitStep = (from: Tile, to: Tile): Tile => ({ x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) });

/** The tiles from one to another in a row or column, both ends included. */
function straight(from: Tile, to: Tile): Tile[] {
  const step = unitStep(from, to);
  const line = [from];
  for (let at = from; !sameTile(at, to);) {
    at = { x: at.x + step.x, y: at.y + step.y };
    line.push(at);
  }
  return line;
}

/**
 * The shortest walk between two tiles around pits, Cover, Relay Nodes and the units in `blocked`. It
 * shows the way a unit went, so where no walk exists it goes straight.
 */
function walk(board: Terrain[], from: Tile, to: Tile, blocked: Tile[]): Tile[] {
  const key = ({ x, y }: Tile) => y * boardSize + x;
  const cameFrom = new Map<number, Tile | null>([[key(from), null]]);
  const queue = [from];
  for (const at of queue) {
    if (sameTile(at, to)) break;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const next = { x: at.x + dx, y: at.y + dy };
      if (!onBoard(next) || cameFrom.has(key(next))) continue;
      const terrain = board[key(next)];
      const open = !terrain.cover && !terrain.relay && terrain.hazard !== "pit"
        && !blocked.some(tile => sameTile(tile, next));
      if (!open && !sameTile(next, to)) continue;
      cameFrom.set(key(next), at);
      queue.push(next);
    }
  }
  if (!cameFrom.has(key(to))) return from.x === to.x || from.y === to.y ? straight(from, to) : [from, to];
  const path = [to];
  for (let at = cameFrom.get(key(to)); at; at = cameFrom.get(key(at))) path.unshift(at);
  return path;
}

/** The last tile on the board from one tile, going toward another. */
function edgeFrom(from: Tile, toward: Tile): Tile {
  const step = unitStep(from, toward);
  let at = from;
  while (onBoard({ x: at.x + step.x, y: at.y + step.y })) at = { x: at.x + step.x, y: at.y + step.y };
  return at;
}

/** Lays out a Playback beat by beat, keeping track of where every unit stands as it goes. */
class Layout {
  beats: Beat[] = [];
  eventTimes: number[] = [];
  cursor = 0;
  readonly at = new Map<string, Tile>();

  constructor(units: Unit[]) {
    for (const unit of units) this.at.set(unit.id, { x: unit.x, y: unit.y });
  }

  idAt(tile: Tile, except: ReadonlySet<string> = new Set()) {
    return [...this.at].find(([id, at]) => sameTile(at, tile) && !except.has(id))?.[0] ?? null;
  }

  add(beat: Beat) {
    this.beats.push(beat);
    return beat;
  }

  /** The time the next event lands. */
  get end() {
    return Math.max(this.cursor, ...this.beats.map(beat => beat.end));
  }

  /**
   * Lays out events in the order the simulation logged them. A hit lands at the moment in `lands`
   * if one is given, such as when a shot reaches its tile.
   */
  play(events: EncounterEvent[], offset: number, lands = new Map<number, number>()) {
    // Moves start together, and whatever follows them waits for them to arrive.
    let moving = 0;
    const moved = new Set<string>();
    events.forEach((event, i) => {
      const index = offset + i;
      if (event.type !== "move") this.cursor = Math.max(this.cursor, moving);
      this.cursor = Math.max(this.cursor, lands.get(index) ?? 0);
      const start = this.cursor;
      this.eventTimes[index] = start;
      if (event.type === "push" || event.type === "pull") {
        const id = this.idAt(event.from);
        if (!id) return;
        if (event.blocked) {
          this.add({ kind: "lunge", id, toward: event.to, depth: 0.22, start, end: start + nudgeMs });
          this.cursor += nudgeMs / 2;
        } else {
          const path = straight(event.from, event.to);
          const end = start + shoveStepMs * (path.length - 1);
          this.add({ kind: "glide", id, path, start, end });
          this.at.set(id, event.to);
          this.cursor = end;
        }
      } else if (event.type === "hit") {
        const unit = event.target !== "Cover" && event.target !== "Relay Node";
        this.add({
          kind: "hit", id: unit ? this.idAt(event.at) : null, at: event.at, amount: event.amount,
          target: event.target, cause: event.cause, start, end: start + hitMs,
        });
        this.cursor += hitStaggerMs;
      } else if (event.type === "down") {
        this.add({ kind: "down", id: event.id, at: event.at, cause: event.cause, start, end: start + downMs });
        this.at.delete(event.id);
        this.cursor += downLeadMs;
      } else if (event.type === "deploy") {
        this.add({ kind: "deploy", at: event.at, start, end: start + deployMs });
        this.cursor += deployMs * 0.6;
      } else if (event.type === "move") {
        // Only a Swap logs moves here, two at once, and its units cross each other.
        // The first unit of a Swap already stands on the second one's tile.
        const id = this.idAt(event.from, moved);
        if (!id) return;
        moved.add(id);
        const end = start + 2 * stepMs + 60;
        this.add({ kind: "glide", id, path: [event.from, event.to], start, end });
        this.at.set(id, event.to);
        moving = Math.max(moving, end);
      } else {
        event satisfies never;
      }
    });
    this.cursor = Math.max(this.cursor, moving);
  }

  /** A streak from one tile to another, and the moment it reaches each tile on its way. */
  streak(style: Streak, from: Tile, to: Tile) {
    const start = this.cursor;
    const tiles = Math.max(1, distance(from, to));
    const travel = style === "tether" ? tetherMs : clamp(streakTileMs * tiles, 110, 260);
    this.add({ kind: "streak", style, from, to, start, end: start + travel + 140 });
    this.cursor = start + travel;
    return (tile: Tile) => start + travel * Math.min(1, distance(from, tile) / tiles);
  }

  /** A melee blow: the attacker lunges, and what it does lands at the height of the lunge. */
  lunge(id: string, toward: Tile) {
    this.add({ kind: "lunge", id, toward, depth: 0.38, start: this.cursor, end: this.cursor + lungeMs });
    this.cursor += lungeMs / 2;
  }

  finish(units: Unit[], board: Terrain[], budget: number): Playback {
    const duration = this.end;
    // A busy command plays faster rather than longer.
    const scale = duration > budget ? budget / duration : 1;
    const fit = (time: number) => Math.round(time * scale);
    return {
      units: structuredClone(units),
      board: structuredClone(board),
      beats: this.beats.map(beat => ({ ...beat, start: fit(beat.start), end: fit(beat.end) })),
      eventTimes: this.eventTimes.map(fit),
      duration: fit(duration),
    };
  }
}

/** The indexes of the hits an attack deals directly, as opposed to the Bumps and burns that follow. */
function attackHits(events: EncounterEvent[], offset: number) {
  return events.flatMap((event, i) => event.type === "hit" && event.cause === "attack" ? [{ index: offset + i, at: event.at }] : []);
}

/** A shot or spit: the streak reaches the far end, and each hit lands as the streak gets to it. */
function fire(layout: Layout, style: Streak, from: Tile, events: EncounterEvent[], offset: number, aim: Tile, piercing: boolean) {
  const hits = attackHits(events, offset);
  const relayHit = events.some(event => event.type === "hit" && event.cause === "attack" && event.target === "Relay Node");
  const farthest = [aim, ...hits.map(hit => hit.at)].reduce((a, b) => distance(from, b) > distance(from, a) ? b : a);
  // A piercing shot carries on to the board edge unless a Relay Node stopped it.
  const to = piercing && !relayHit ? edgeFrom(from, aim) : farthest;
  const reach = layout.streak(style, from, to);
  layout.play(events, offset, new Map(hits.map(hit => [hit.index, reach(hit.at)])));
}

const lunges: readonly (AbilityId | AttackId)[] = ["bash", "strike", "slam"];

/** Lays out a squad command or an End Turn, from the Encounter before it to the one it produced. */
export function playbackFor(before: Encounter, after: Encounter, command: Command): Playback {
  const layout = new Layout(before.units);
  const { events } = after;
  if (command.kind === "move") {
    const [move, ...rest] = events;
    if (move?.type === "move") {
      const others = before.units.filter(unit => unit.id !== command.role);
      const path = walk(before.board, move.from, move.to, others);
      const end = clamp(stepMs * (path.length - 1), 150, 400);
      layout.add({ kind: "glide", id: command.role, path, start: 0, end });
      layout.eventTimes[0] = 0;
      layout.at.set(command.role, move.to);
      layout.cursor = end;
      layout.play(rest, 1);
    } else layout.play(events, 0);
    return layout.finish(before.units, before.board, squadBudgetMs);
  }

  if (command.kind === "ability") {
    const from = layout.at.get(command.role)!;
    const { ability, target } = command;
    if (ability === "bash") {
      layout.lunge(command.role, target);
      layout.play(events, 0);
    } else if (ability === "shot") {
      fire(layout, "shot", from, events, 0, target, terrainAt(before, from).high);
    } else {
      // Swap, Pull and Deploy Cover all reach out from the Tactician first.
      layout.streak("tether", from, target);
      layout.play(events, 0);
    }
    return layout.finish(before.units, before.board, squadBudgetMs);
  }

  // End Turn: each Intent in order, then the swarm advances to declare the next ones.
  let offset = 0;
  const intents = forecastIntents(before);
  const total = intents.reduce((sum, intent) => sum + intent.events.length, 0);
  if (total > events.length) layout.play(events, 0);
  else {
    for (const intent of intents) {
      const slice = events.slice(offset, offset + intent.events.length);
      const owner = swarmOf(before).find(unit => unit.id === intent.id)!;
      const attack: AttackId = statsOf(owner).attack;
      const aim = intent.path[0];
      if (aim && lunges.includes(attack)) {
        layout.lunge(intent.id, aim);
        layout.play(slice, offset);
      } else if (aim) {
        fire(layout, "spit", intent.from, slice, offset, intent.path.at(-1)!, false);
      } else layout.play(slice, offset);
      layout.cursor = layout.end - hitMs / 2;
      offset += slice.length;
    }
    layout.play(events.slice(offset), offset);
  }
  const advance = layout.cursor;
  for (const unit of after.units) {
    const stood = layout.at.get(unit.id);
    if (!stood || sameTile(stood, unit)) continue;
    const others = after.units.filter(other => other.id !== unit.id);
    const path = walk(after.board, stood, unit, others);
    layout.add({ kind: "glide", id: unit.id, path, start: advance, end: advance + clamp(stepMs * (path.length - 1), 180, 380) });
    layout.at.set(unit.id, { x: unit.x, y: unit.y });
  }
  return layout.finish(before.units, before.board, swarmBudgetMs);
}

/** A fresh Encounter: the squad stands ready and the swarm rises out of the breach one unit after another. */
export function introFor(encounter: Encounter): Playback {
  const layout = new Layout(encounter.units);
  encounter.units.filter(unit => unit.side === "swarm").forEach((unit, i) => {
    const start = i * spawnStaggerMs;
    layout.add({ kind: "spawn", id: unit.id, start, end: start + spawnMs });
  });
  return layout.finish(encounter.units, encounter.board, squadBudgetMs);
}

/** A unit as the board shows it at one moment of a Playback. */
export interface Figure {
  unit: Unit;
  /** Fractional tile position, offsets for lunges and shakes included. */
  at: Tile;
  alpha: number;
  scale: number;
}

/** A damage number floating up from where a hit landed. */
export interface Floater { at: Tile; text: string; cause: "attack" | "bump" | "fire" | "relay"; progress: number }

export interface Pose {
  figures: Figure[];
  /** Remaining Cover HP by tile index, as hits and deploys so far have left it. */
  cover: number[];
  /** Tiles a just-deployed Cover is growing on, and how far it has grown. */
  rising: { at: Tile; progress: number }[];
  streaks: { style: Streak; from: Tile; to: Tile; head: number; fade: number }[];
  flashes: { at: Tile; strength: number; relay: boolean }[];
  floaters: Floater[];
}

const progressOf = (beat: Span, time: number) => clamp((time - beat.start) / Math.max(1, beat.end - beat.start), 0, 1);
const easeInOut = (t: number) => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

/** Where a path has got to, a fraction of the way along it. */
function along(path: Tile[], fraction: number): Tile {
  const legs = path.length - 1;
  if (legs <= 0) return path[0];
  const position = fraction * legs;
  const leg = Math.min(legs - 1, Math.floor(position));
  const part = position - leg;
  return { x: path[leg].x + (path[leg + 1].x - path[leg].x) * part, y: path[leg].y + (path[leg + 1].y - path[leg].y) * part };
}

/** The board at a moment of a Playback, in milliseconds from its start. Pure: the same time draws the same frame. */
export function poseAt(playback: Playback, time: number): Pose {
  const figures = new Map(playback.units.map(unit => [unit.id, {
    unit: { ...unit }, at: { x: unit.x, y: unit.y }, alpha: 1, scale: 1,
  } satisfies Figure]));
  const cover = playback.board.map(terrain => terrain.cover);
  const pose: Pose = { figures: [], cover, rising: [], streaks: [], flashes: [], floaters: [] };
  const offsets = new Map<string, Tile>();
  const nudge = (id: string, dx: number, dy: number) => {
    const offset = offsets.get(id) ?? { x: 0, y: 0 };
    offsets.set(id, { x: offset.x + dx, y: offset.y + dy });
  };
  const beats = [...playback.beats].sort((a, b) => a.start - b.start);
  for (const beat of beats) {
    if (time < beat.start && beat.kind !== "spawn") continue;
    const progress = progressOf(beat, time);
    const live = time < beat.end;
    if (beat.kind === "glide") {
      const figure = figures.get(beat.id);
      if (figure) figure.at = along(beat.path, easeInOut(progress));
    } else if (beat.kind === "lunge") {
      const figure = figures.get(beat.id);
      if (figure && live) {
        const step = unitStep(figure.at, beat.toward);
        const reach = Math.sin(Math.PI * progress) * beat.depth;
        nudge(beat.id, step.x * reach, step.y * reach);
      }
    } else if (beat.kind === "streak") {
      if (live) pose.streaks.push({ style: beat.style, from: beat.from, to: beat.to, head: clamp(progress * 1.6, 0, 1), fade: clamp((1 - progress) * 2.5, 0, 1) });
    } else if (beat.kind === "hit") {
      const figure = beat.id ? figures.get(beat.id) : undefined;
      if (figure) {
        figure.unit.hp = Math.max(0, figure.unit.hp - beat.amount);
        if (live) {
          const shake = Math.sin(progress * Math.PI * 7) * 0.08 * (1 - progress);
          const step = beat.cause === "bump" ? { x: 0, y: 1 } : { x: 1, y: 0 };
          nudge(beat.id!, step.x * shake, step.y * shake);
        }
      } else if (beat.target === "Cover") {
        const i = beat.at.y * boardSize + beat.at.x;
        cover[i] = Math.max(0, cover[i] - beat.amount);
      }
      if (live) {
        const relay = beat.target === "Relay Node";
        pose.flashes.push({ at: beat.at, strength: 1 - progress, relay });
        pose.floaters.push({
          at: beat.at, progress, cause: relay ? "relay" : beat.cause,
          text: beat.cause === "attack" || relay ? `−${beat.amount}` : `+${beat.amount}`,
        });
      }
    } else if (beat.kind === "down") {
      const figure = figures.get(beat.id);
      if (!figure) continue;
      if (!live) figures.delete(beat.id);
      else {
        figure.alpha = 1 - progress;
        figure.scale = beat.cause === "pit" ? 1 - progress * 0.9 : 1 - progress * 0.45;
      }
    } else if (beat.kind === "deploy") {
      cover[beat.at.y * boardSize + beat.at.x] = coverHp;
      if (live) pose.rising.push({ at: beat.at, progress: easeInOut(progress) });
    } else if (beat.kind === "spawn") {
      const figure = figures.get(beat.id);
      if (!figure) continue;
      figure.alpha = progress;
      figure.scale = 0.55 + 0.45 * progress;
      nudge(beat.id, 0, (1 - easeInOut(progress)) * 0.45);
    }
  }
  pose.figures = [...figures.values()].map(figure => {
    const offset = offsets.get(figure.unit.id);
    return offset ? { ...figure, at: { x: figure.at.x + offset.x, y: figure.at.y + offset.y } } : figure;
  });
  return pose;
}

/** A tile's Cover HP at one moment of a Playback. */
export const coverIn = (pose: Pose, tile: Tile) => pose.cover[tile.y * boardSize + tile.x];
