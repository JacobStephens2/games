import "./breach-line.css";
import { sizeCanvas } from "../kit/canvas";
import { mountHud } from "../kit/hud";
import { drawBoard, tileAtPoint } from "./board-view";
import { describeEvents, describeTile } from "./describe";
import {
  abilities, abilityTargets, createEncounter, endTurn, fullGridIntegrity, moveUnit, nameOf, reachableTiles,
  sameTile, squadRoles, squadUnit, swarmOf, turnLimit, undoMove, unitAt, useAbility,
  type AbilityId, type Encounter, type EncounterEvent, type Outcome, type SquadRole, type Tile,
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

const roles = Object.keys(squadRoles) as SquadRole[];
const modes: Mode[] = ["move", ...Object.keys(abilities) as AbilityId[]];
const isOption = (options: Tile[], tile: Tile) => options.some(option => sameTile(option, tile));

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
let recent: EncounterEvent[] = [];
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

const selectedUnit = () => selected ? squadUnit(encounter, selected) : undefined;

function options(): Tile[] {
  if (!selected) return [];
  return mode === "move" ? reachableTiles(encounter, selected) : abilityTargets(encounter, selected, mode);
}

/** The Encounter the focused command would produce. Commands are pure, so a preview is the real thing. */
function preview(tile: Tile) {
  return mode === "move" ? moveUnit(encounter, selected!, tile) : useAbility(encounter, selected!, mode, tile);
}

function select(role: SquadRole | null) {
  selected = role;
  focus = inspected = null;
  const unit = selectedUnit();
  // A unit that has moved can only act, so arm its first ability.
  mode = unit?.moved && !unit.acted ? squadRoles[unit.role].abilities[0] : "move";
}

function selectNextReady() {
  select(roles.find(role => squadUnit(encounter, role)?.acted === false) ?? null);
}

function commit(next: Encounter) {
  const acted = mode !== "move";
  encounter = next;
  recent = next.events;
  if (acted || !selectedUnit()) selectNextReady();
  else select(selected);
  if (encounter.outcome) showResult(encounter.outcome);
}

function press(tile: Tile) {
  recent = [];
  if (encounter.outcome) return;
  if (isOption(options(), tile)) {
    if (focus && sameTile(focus, tile)) commit(preview(tile));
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
  const unchanged = (now: Tile | null, before: Tile | null) => now && before ? sameTile(now, before) : now === before;
  if (unchanged(lit, focus) && unchanged(described, inspected)) return;
  focus = lit;
  inspected = described;
  render();
}

function undoLastMove() {
  if (!encounter.undo || encounter.outcome) return;
  const moved = roles.filter(role => squadUnit(encounter, role)?.moved);
  encounter = undoMove(encounter);
  recent = [];
  // Hand the selection back to the unit whose move was undone.
  const mover = moved.find(role => !squadUnit(encounter, role)?.moved);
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

const outcomes: Record<Outcome, { title: string; line: (turn: number) => string }> = {
  routed: { title: "Victory", line: turn => `Swarm routed on turn ${turn}.` },
  held: { title: "Victory", line: () => `The line held for ${turnLimit} turns.` },
  "grid-lost": { title: "Defeat", line: turn => `Grid Integrity collapsed on turn ${turn}.` },
  "squad-lost": { title: "Defeat", line: turn => `The squad fell on turn ${turn}.` },
};

function showResult(outcome: Outcome) {
  const { title, line } = outcomes[outcome];
  const neutralized = swarmSize - swarmOf(encounter).length;
  result.dataset.result = title.toLowerCase();
  find("#result-title").textContent = title;
  find("#result-summary").textContent = [
    line(encounter.turn),
    `Grid Integrity ${encounter.gridIntegrity}/${fullGridIntegrity} · Swarm neutralized ${neutralized}/${swarmSize}`,
  ].join("\n");
  result.showModal();
}

function hintText(previewed: Encounter | null) {
  if (encounter.outcome) return outcomes[encounter.outcome].line(encounter.turn);
  const confirm = finger ? "Tap again to confirm." : "Click to confirm.";
  const unit = selectedUnit();
  if (previewed && unit) {
    const effect = describeEvents(previewed.events);
    if (mode === "move") return [`Move ${nameOf(unit)} here.`, effect, confirm].filter(Boolean).join(" ");
    return `${abilities[mode].name}: ${effect || "no effect."} ${confirm}`;
  }
  if (inspected) return describeTile(encounter, inspected);
  const latest = describeEvents(recent);
  if (latest) return latest;
  if (!unit) return "Every squad unit has acted. End the turn.";
  if (mode === "move") {
    return options().length
      ? `${nameOf(unit)}: pick a lit tile to preview a move, or choose an ability.`
      : `${nameOf(unit)} cannot move. Choose an ability or end the turn.`;
  }
  return options().length
    ? `${abilities[mode].name}: pick a marked target to preview it.`
    : `${abilities[mode].name}: nothing in reach.`;
}

function modeLabel(key: Mode) {
  if (key === "move") return "Move";
  const { name } = abilities[key];
  return key === "cover" ? `${name} ×${encounter.coverCharges}` : name;
}

function render() {
  const over = encounter.outcome !== null;
  const unit = selectedUnit();
  const lit = options();
  const previewed = focus && isOption(lit, focus) ? preview(focus) : null;

  find("#turn").textContent = `${encounter.turn}/${turnLimit}`;
  find("#grid").textContent = `${encounter.gridIntegrity}/${fullGridIntegrity}`;
  find("#swarm").textContent = `${swarmOf(encounter).length}`;
  hint.textContent = hintText(previewed);

  for (const [role, button] of rosterButtons) {
    const member = squadUnit(encounter, role);
    const state = !member ? "down" : member.acted ? "acted" : `${member.hp} HP`;
    button.innerHTML = `${squadRoles[role].name}<small>${state}</small>`;
    button.disabled = over || !member || member.acted;
    button.setAttribute("aria-pressed", String(role === selected));
  }
  for (const [key, button] of modeButtons) {
    const offered: readonly Mode[] = unit ? ["move", ...squadRoles[unit.role].abilities] : [];
    button.hidden = !offered.includes(key);
    button.textContent = modeLabel(key);
    // An ability with nothing in reach stays pressable: the status line says why it does nothing.
    button.disabled = over || !unit || unit.acted || (key === "move" && unit.moved);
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
  swarmSize = swarmOf(encounter).length;
  recent = [];
  selectNextReady();
  render();
});
hud.mountReplayControls(result);

// As in the Run HUD: a button pressed with a mouse or finger gives focus back, so Space still ends
// the turn. Keyboard activation (detail 0) keeps focus.
command.addEventListener("click", event => {
  const active = document.activeElement;
  if (event.detail > 0 && active instanceof HTMLElement && command.contains(active)) active.blur();
});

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
  if (role && squadUnit(encounter, role)) {
    select(role);
    render();
  } else if (event.key.toLowerCase() === "z") {
    undoLastMove();
  } else if (event.key === " ") {
    // A focused control keeps Space for itself.
    if (event.target instanceof HTMLElement && event.target.closest("button, a, summary")) return;
    event.preventDefault();
    finishTurn();
  }
});
