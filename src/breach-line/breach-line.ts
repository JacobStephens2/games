import "./breach-line.css";
import { sizeCanvas } from "../kit/canvas";
import { mountHud, releasePointerFocus } from "../kit/hud";
import { drawBoard, isOption, tileAtPoint } from "./board-view";
import {
  ABILITIES, ATTACKS, FULL_GRID_INTEGRITY, SQUAD, SWARM, TURN_LIMIT, abilityTargets, createEncounter,
  endTurn, forecastIntents, moveUnit, nameOf, reachableTiles, terrainAt, undoMove, unitAt, useAbility,
  type AbilityId, type BattleEvent, type Encounter, type Outcome, type SquadRole, type SquadUnit,
  type Tile,
} from "./encounter";

type Mode = "move" | AbilityId;

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = find<HTMLCanvasElement>("canvas");
const frame = find(".board");
const hint = find("#hint");
const undo = find<HTMLButtonElement>("#undo");
const end = find<HTMLButtonElement>("#end-turn");
const result = find<HTMLDialogElement>("dialog");
const command = find(".command");

const roles = Object.keys(SQUAD) as SquadRole[];
const modes: Mode[] = ["move", ...Object.keys(ABILITIES) as AbilityId[]];

function addButtons<Key extends string>(group: HTMLElement, keys: readonly Key[], press: (key: Key) => void) {
  return new Map(keys.map(key => {
    const button = document.createElement("button");
    button.type = "button";
    button.addEventListener("click", () => press(key));
    group.append(button);
    return [key, button];
  }));
}

let encounter: Encounter;
let swarmSize = 0;
let selected: SquadRole | null = null;
let mode: Mode = "move";
/** The lit tile whose command is previewed on the board. Pressing it again confirms. */
let focus: Tile | null = null;
/** A tile pressed or hovered for a description rather than a command. */
let inspected: Tile | null = null;
/** What the latest confirmed command did, shown until the next press. */
let recent: BattleEvent[] = [];
let finger = false;
let context: CanvasRenderingContext2D;
let size = 0;

const rosterButtons = addButtons(find(".roster"), roles, role => {
  select(role);
  render();
});
const modeButtons = addButtons(find(".modes"), modes, next => {
  mode = next;
  focus = inspected = null;
  render();
});

const squadUnit = (role: SquadRole | null) =>
  encounter.units.find(unit => unit.id === role) as SquadUnit | undefined;

function options(): Tile[] {
  if (!selected || !squadUnit(selected)) return [];
  return mode === "move" ? reachableTiles(encounter, selected) : abilityTargets(encounter, selected, mode);
}

/** The Encounter the focused command would produce. Commands are pure, so a preview is the real thing. */
function preview(tile: Tile) {
  return mode === "move" ? moveUnit(encounter, selected!, tile) : useAbility(encounter, selected!, mode, tile);
}

function select(role: SquadRole | null) {
  selected = role;
  focus = inspected = null;
  const unit = squadUnit(role);
  // A unit that has moved can only act, so arm its first ability.
  mode = unit?.moved && !unit.acted ? SQUAD[unit.role].abilities[0] : "move";
}

function selectNextReady() {
  select(roles.find(role => squadUnit(role)?.acted === false) ?? null);
}

function commit(next: Encounter) {
  const acted = mode !== "move";
  encounter = next;
  recent = next.events;
  if (acted || !squadUnit(selected)) selectNextReady();
  else select(selected);
  if (encounter.outcome) showResult(encounter.outcome);
}

function press(tile: Tile) {
  recent = [];
  if (encounter.outcome) return;
  if (isOption(options(), tile)) {
    if (focus && isOption([focus], tile)) commit(preview(tile));
    else focus = tile;
    inspected = null;
  } else {
    const unit = unitAt(encounter, tile);
    if (unit?.side === "squad") select(unit.role);
    focus = null;
    inspected = tile;
  }
  render();
}

function hover(tile: Tile | null) {
  const lit = tile && isOption(options(), tile) ? tile : null;
  const described = lit ? null : tile;
  if (lit?.x === focus?.x && lit?.y === focus?.y && described?.x === inspected?.x && described?.y === inspected?.y) return;
  focus = lit;
  inspected = described;
  render();
}

function undoLastMove() {
  if (!encounter.undo || encounter.outcome) return;
  const moved = roles.filter(role => squadUnit(role)?.moved);
  encounter = undoMove(encounter);
  recent = [];
  // Hand the selection back to the unit whose move was undone.
  const mover = moved.find(role => !squadUnit(role)?.moved);
  if (mover) select(mover);
  else selectNextReady();
  render();
}

function finishTurn() {
  if (encounter.outcome) return;
  encounter = endTurn(encounter);
  recent = encounter.events;
  selectNextReady();
  if (encounter.outcome) showResult(encounter.outcome);
  render();
}

const OUTCOMES: Record<Outcome, { title: string; line: (turn: number) => string }> = {
  routed: { title: "Victory", line: turn => `Swarm routed on turn ${turn}.` },
  held: { title: "Victory", line: () => `The line held for ${TURN_LIMIT} turns.` },
  "grid-lost": { title: "Defeat", line: turn => `Grid Integrity collapsed on turn ${turn}.` },
  "squad-lost": { title: "Defeat", line: turn => `The squad fell on turn ${turn}.` },
};

function showResult(outcome: Outcome) {
  const { title, line } = OUTCOMES[outcome];
  const neutralized = swarmSize - encounter.units.filter(unit => unit.side === "swarm").length;
  result.dataset.result = title.toLowerCase();
  find("#result-title").textContent = title;
  find("#result-summary").textContent = [
    line(encounter.turn),
    `Grid Integrity ${encounter.gridIntegrity}/${FULL_GRID_INTEGRITY} · Swarm neutralized ${neutralized}/${swarmSize}`,
  ].join("\n");
  result.showModal();
}

function describeEvents(events: BattleEvent[]) {
  const swapped = events.filter(event => event.type === "move");
  const lines = events.flatMap(event => {
    if (event.type === "hit" && event.target === "Relay Node") return "Relay Node hit, Grid Integrity −1";
    if (event.type === "hit") {
      const cause = { attack: "", bump: " from the bump", fire: " from fire" }[event.cause];
      return `${event.target} takes ${event.amount}${cause}`;
    }
    if (event.type === "push") return `${event.unit} is pushed${event.blocked ? " but blocked" : ""}`;
    if (event.type === "down") return event.cause === "pit" ? `${event.unit} falls into the pit` : `${event.unit} is neutralized`;
    if (event.type === "deploy") return "Cover goes up";
    return swapped.length === 2 && event === swapped[0] ? `${swapped[0].unit} and ${swapped[1].unit} trade places` : [];
  });
  return lines.length ? `${lines.join(". ")}.` : "";
}

function describeTile(tile: Tile) {
  const unit = unitAt(encounter, tile);
  const terrain = terrainAt(encounter, tile);
  const ground = [
    terrain.high ? "High ground: climbing costs 2 and pushes cannot go up it." : "",
    terrain.hazard === "pit" ? "Pit: neutralizes any unit pushed in." : "",
    terrain.hazard === "fire" ? "Fire: burns 1 when a unit lands in it." : "",
  ].filter(Boolean).join(" ");
  if (unit?.side === "squad") {
    const state = unit.acted ? "Has acted this turn." : unit.moved ? "Has moved and can still act." : "Ready.";
    return `${nameOf(unit)}, ${unit.hp} HP. ${state} ${ground}`;
  }
  if (unit) {
    const intent = forecastIntents(encounter).find(intent => intent.id === unit.id)!;
    const effect = describeEvents(intent.events) || "It hits nothing as things stand.";
    return `${nameOf(unit)}, ${unit.hp} HP. Intent: ${ATTACKS[SWARM[unit.role].attack].name} ${intent.direction}. ${effect} ${ground}`;
  }
  if (terrain.relay) return "Relay Node. Every hit on it costs 1 Grid Integrity.";
  if (terrain.cover) return `Cover, ${terrain.cover} HP. Blocks moves, pushes and shots. ${ground}`;
  return ground || "Open ground.";
}

function hintText(previewed: Encounter | null) {
  if (encounter.outcome) return OUTCOMES[encounter.outcome].line(encounter.turn);
  const confirm = finger ? "Tap again to confirm." : "Click to confirm.";
  const unit = squadUnit(selected);
  if (previewed && unit) {
    const effect = describeEvents(previewed.events.filter(event => mode !== "move" || event.type !== "move"));
    if (mode === "move") return `Move ${nameOf(unit)} here. ${effect} ${confirm}`.replace("  ", " ");
    return `${ABILITIES[mode].name}: ${effect || "no effect."} ${confirm}`;
  }
  if (inspected) return describeTile(inspected);
  const latest = describeEvents(recent);
  if (latest) return latest;
  if (!unit) return "Every squad unit has acted. End the turn.";
  if (mode === "move") {
    return options().length
      ? `${nameOf(unit)}: pick a lit tile to preview a move, or choose an ability.`
      : `${nameOf(unit)} cannot move. Choose an ability or end the turn.`;
  }
  return options().length
    ? `${ABILITIES[mode].name}: pick a marked target to preview it.`
    : `${ABILITIES[mode].name}: nothing in reach.`;
}

function render() {
  const over = encounter.outcome !== null;
  const unit = squadUnit(selected);
  const lit = options();
  const previewed = focus && isOption(lit, focus) ? preview(focus) : null;

  find("#turn").textContent = `${encounter.turn}/${TURN_LIMIT}`;
  find("#grid").textContent = `${encounter.gridIntegrity}/${FULL_GRID_INTEGRITY}`;
  find("#swarm").textContent = `${encounter.units.filter(unit => unit.side === "swarm").length}`;
  hint.textContent = hintText(previewed);

  for (const [role, button] of rosterButtons) {
    const member = squadUnit(role);
    const state = !member ? "down" : member.acted ? "acted" : `${member.hp} HP`;
    button.innerHTML = `${SQUAD[role].name}<small>${state}</small>`;
    button.disabled = over || !member || member.acted;
    button.setAttribute("aria-pressed", String(role === selected));
  }
  for (const [key, button] of modeButtons) {
    const offered = unit !== undefined && (key === "move" || (SQUAD[unit.role].abilities as readonly Mode[]).includes(key));
    button.hidden = !offered;
    button.textContent = key === "move" ? "Move" : key === "cover"
      ? `${ABILITIES.cover.name} ×${encounter.coverCharges}`
      : ABILITIES[key].name;
    button.disabled = over || !unit || unit.acted || (key === "move" ? unit.moved : key === "cover" && !encounter.coverCharges);
    button.setAttribute("aria-pressed", String(key === mode));
  }
  undo.disabled = over || !encounter.undo;
  end.disabled = over;

  drawBoard(context, size, {
    encounter: previewed ?? encounter,
    previewing: previewed !== null,
    events: previewed?.events ?? recent,
    selected,
    options: previewed ? [] : lit,
    optionKind: mode === "move" ? "move" : "target",
    focus,
  });
}

function resize() {
  size = Math.floor(frame.clientWidth);
  context = sizeCanvas(canvas, size, size);
  if (encounter) render();
}

new ResizeObserver(resize).observe(frame);
resize();

const hud = mountHud(document.body, seed => {
  result.close();
  encounter = createEncounter(seed);
  swarmSize = encounter.units.filter(unit => unit.side === "swarm").length;
  recent = [];
  selectNextReady();
  render();
});
hud.mountReplayControls(result);
releasePointerFocus(command);

canvas.addEventListener("pointerdown", event => { finger = event.pointerType !== "mouse"; });
canvas.addEventListener("pointermove", event => {
  if (event.pointerType === "mouse") hover(tileAtPoint(canvas, event.clientX, event.clientY));
});
canvas.addEventListener("pointerleave", event => {
  if (event.pointerType === "mouse") hover(null);
});
canvas.addEventListener("click", event => press(tileAtPoint(canvas, event.clientX, event.clientY)));
undo.addEventListener("click", undoLastMove);
end.addEventListener("click", finishTurn);
// Canvas text is drawn once, so draw it again when the web font arrives.
document.fonts.ready.then(resize);

window.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || result.open || !encounter) return;
  const role = roles[Number(event.key) - 1];
  if (role && squadUnit(role)) {
    select(role);
    render();
  } else if (event.key.toLowerCase() === "z") {
    undoLastMove();
  } else if (event.key === " " && !(event.target instanceof HTMLElement && event.target.closest("button, a, summary"))) {
    // A focused control keeps Space for itself.
    event.preventDefault();
    finishTurn();
  }
});
