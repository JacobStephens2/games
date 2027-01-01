import "./breach-line.css";
import { sizeCanvas } from "../kit/canvas";
import { mountScreen } from "../kit/dialogs";
import { mountHud, releasePointerFocus } from "../kit/hud";
import { audioFeedbackPrompt } from "../kit/audio";
import { mountShareCard } from "../kit/share";
import { nextTake } from "../kit/takes";
import { mountVote } from "../kit/vote-controls";
import { drawBoard, tileAtPoint, type BoardView } from "./board-view";
import { cueEventFor, cueFor, cues, sampleFor, samples, stemFor, takes, type Cue } from "./cues";
import { describeEvents, describeTile, scorecardRows, sentences, shareMetrics, summarizeEvents } from "./describe";
import {
  abilities, abilityTargets, endTurn, forecastTurn, fullGridIntegrity, moveUnit, nameOf, reachableTiles,
  sameTile, squadRoleIds, squadRoles, squadUnit, swarmOf, turnLimit, undoMove, unitAt, useAbility,
  type AbilityId, type Encounter, type EncounterEvent, type Outcome, type SquadRole, type Tile,
} from "./encounter";
import { createOperation, draftPerk, encounterCount, progress, scorecard, type Operation } from "./operation";
import { perkNames, perks, type PerkId } from "./perks";
import { friendlyFireQuestion, friendlyHarm, type FriendlyHarm } from "./friendly-fire";
import { introFor, playbackFor, poseAt, type Command, type Playback } from "./timeline";

type Mode = "move" | AbilityId;

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = find<HTMLCanvasElement>("canvas");
const frame = find(".board");
const hint = find("#hint");
const undo = find<HTMLButtonElement>("#undo");
const end = find<HTMLButtonElement>("#end-turn");
const result = find<HTMLDialogElement>("#result");
const draftDialog = find<HTMLDialogElement>("#draft");
const command = find(".command");
const friendlyFire = find<HTMLDialogElement>("#friendly-fire");

const modes: Mode[] = ["move", ...Object.keys(abilities) as AbilityId[]];
const isOption = (options: Tile[], tile: Tile) => options.some(option => sameTile(option, tile));
const stillMotion = matchMedia("(prefers-reduced-motion: reduce)");
/** How long the board shows the blow that ended an Encounter before a dialog covers it. */
const settleMs = 600;

function addButtons<Key extends string>(group: HTMLElement, keys: readonly Key[], press: (key: Key) => void) {
  return new Map(keys.map(key => {
    const button = document.createElement("button");
    button.type = "button";
    button.addEventListener("click", () => press(key));
    group.append(button);
    return [key, button];
  }));
}

let operation: Operation;
const draftScreen = mountScreen(draftDialog, { isStillNeeded: () => !!operation.offer, returnFocus: canvas });
const resultScreen = mountScreen(result, { isStillNeeded: () => !!operation.outcome, returnFocus: canvas });
let selected: SquadRole | null = null;
let mode: Mode = "move";
/** The lit tile whose command is previewed on the board. Pressing it again confirms. */
let focus: Tile | null = null;
/** A tile pressed or hovered for a description rather than a command. */
let inspected: Tile | null = null;
/** What the latest confirmed command did, shown until the next press. */
let recent: EncounterEvent[] = [];
/** The Encounter before the latest confirmed command, which the board slides its units from. */
let before: Encounter | null = null;
/** Why the latest key press did nothing, shown until the next press. */
let notice = "";
let finger = false;
let context: CanvasRenderingContext2D;
let size = 0;
let view: BoardView | null = null;
/**
 * The Playback on the board, if one is running. The Encounter is already final, so a press or key
 * meanwhile skips to its end first.
 */
let playing: { playback: Playback; since: number; cue: Cue | null; cueAt: number; cued: boolean } | null = null;
/** Where the mouse went while a Playback held the board, to preview once it ends. */
let heldHover: Tile | null | undefined;

/** Clears what the board and the status line still show of the latest command or key press. */
function clearFeedback() {
  recent = [];
  before = null;
  notice = "";
}

const rosterButtons = addButtons(find(".roster"), squadRoleIds, role => {
  skipPlayback();
  notice = "";
  select(role);
  hud.playTone(...cues.select);
  render();
});
const modeButtons = addButtons(find(".modes"), modes, next => {
  skipPlayback();
  notice = "";
  mode = next;
  focus = inspected = null;
  render();
});

const selectedUnit = () => selected ? squadUnit(operation.encounter, selected) : undefined;

function options(): Tile[] {
  if (!selected) return [];
  const { encounter } = operation;
  return mode === "move" ? reachableTiles(encounter, selected) : abilityTargets(encounter, selected, mode);
}

/** The Encounter the focused command would produce. Commands are pure, so a preview is the real thing. */
function preview(tile: Tile) {
  const { encounter } = operation;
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
  select(squadRoleIds.find(role => squadUnit(operation.encounter, role)?.acted === false) ?? null);
}

/** Plays a cue's Sampled Cue once it has loaded, and its tone until then or under ?audio=classic. */
function playCue(cue: Cue) {
  const sample = sampleFor.get(cue);
  if (sample) void sampled.play(sample, () => hud.playTone(...cue));
  else void hud.playTone(...cue);
}

/** This Run's soundtrack, one of two takes. */
let music: { select(stem: ReturnType<typeof stemFor>): void } | undefined;

/**
 * Takes the Encounter a command produced and plays it out: a Playback of what the command did, with
 * its cue sounding as the event that decided it lands. Without motion, or for an Undo Move, the board
 * goes straight to the result. Then it opens whichever dialog the outcome calls for.
 */
function advance(next: Encounter, cue: Cue | null = cueFor(next.events), command: Command | null = null) {
  const from = operation.encounter;
  skipPlayback();
  operation = progress(operation, next);
  recent = next.events;
  music?.select(stemFor(operation));
  if (command && !stillMotion.matches) {
    before = null;
    const playback = playbackFor(from, next, command);
    const decider = cue === cueFor(next.events) ? cueEventFor(next.events) : -1;
    play(playback, cue, decider >= 0 ? playback.eventTimes[decider] : 0);
    return;
  }
  before = from;
  if (cue) playCue(cue);
  settle();
}

/** Opens the dialog an ended Encounter calls for, once the board has shown the last blow. */
function settle() {
  if (!operation.encounter.outcome) return;
  const settled = operation;
  // A restart in the meantime cancels it.
  setTimeout(() => {
    if (operation !== settled) return;
    if (settled.offer) showDraft(settled.offer);
    else showResult();
  }, stillMotion.matches ? 0 : settleMs);
}

function play(playback: Playback, cue: Cue | null, cueAt: number) {
  playing = { playback, since: performance.now(), cue, cueAt, cued: false };
  canvas.dataset.playback = "playing";
}

/** Ends the running Playback where it would have ended, cue and all. */
function skipPlayback() {
  if (!playing) return;
  const { cue, cued } = playing;
  playing = null;
  delete canvas.dataset.playback;
  if (cue && !cued) playCue(cue);
  settle();
  render();
  if (heldHover !== undefined) {
    const tile = heldHover;
    heldHover = undefined;
    hover(tile);
  }
}

function commit(next: Encounter, tile: Tile) {
  const acted = mode !== "move";
  const command: Command = mode === "move"
    ? { kind: "move", role: selected! }
    : { kind: "ability", role: selected!, ability: mode, target: tile };
  advance(next, cueFor(next.events), command);
  if (acted || !selectedUnit()) selectNextReady();
  else select(selected);
}

/** The command a lit tile has been pressed twice for, held while the player confirms its Friendly Fire. */
let pendingFire: (() => void) | null = null;

/** Commits the focused command, unless it would hurt the squad: then it asks first. */
function confirmFocused(tile: Tile) {
  const next = preview(tile);
  const harm = friendlyHarm(operation.encounter, next);
  if (!harm.length) return commit(next, tile);
  askFriendlyFire(harm, () => commit(next, tile));
}

function askFriendlyFire(harm: FriendlyHarm[], go: () => void) {
  find("#friendly-fire-question").textContent = friendlyFireQuestion(harm);
  pendingFire = go;
  friendlyFire.showModal();
  // Enter confirms and Escape cancels.
  find("#friendly-fire-confirm").focus();
}

function answerFriendlyFire(confirmed: boolean) {
  const go = pendingFire;
  pendingFire = null;
  if (friendlyFire.open) friendlyFire.close();
  if (confirmed && go) {
    clearFeedback();
    go();
  } else {
    // Cancelled, the command goes back to being a lit tile: it takes a fresh aim and press to ask again.
    focus = null;
  }
  render();
}

find("#friendly-fire-confirm").addEventListener("click", () => answerFriendlyFire(true));
find("#friendly-fire-cancel").addEventListener("click", () => answerFriendlyFire(false));
// Escape cancels, and so does anything else that closes the dialog.
friendlyFire.addEventListener("close", () => {
  if (pendingFire) answerFriendlyFire(false);
});

function press(tile: Tile) {
  // A press during a Playback skips to its end, then counts. It cannot confirm anything by itself: focus is clear.
  skipPlayback();
  clearFeedback();
  const { encounter } = operation;
  if (encounter.outcome) return;
  if (isOption(options(), tile)) {
    if (focus && sameTile(focus, tile)) confirmFocused(tile);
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
  if (playing) {
    heldHover = tile;
    return;
  }
  const lit = tile && isOption(options(), tile) ? tile : null;
  const described = lit ? null : tile;
  const unchanged = (now: Tile | null, earlier: Tile | null) => now && earlier ? sameTile(now, earlier) : now === earlier;
  if (unchanged(lit, focus) && unchanged(described, inspected)) return;
  // The status line now belongs to the tile under the pointer.
  notice = "";
  focus = lit;
  inspected = described;
  render();
}

/** Number keys reach only a unit that can still do something this turn. */
function selectByKey(role: SquadRole) {
  skipPlayback();
  const unit = squadUnit(operation.encounter, role);
  if (!unit || operation.encounter.outcome) return;
  recent = [];
  if (unit.acted) notice = `${nameOf(unit)} has already acted this turn.`;
  else {
    notice = "";
    select(role);
    hud.playTone(...cues.select);
  }
  render();
}

function undoLastMove() {
  skipPlayback();
  const { encounter } = operation;
  if (!encounter.undo || encounter.outcome) return;
  const moved = squadRoleIds.filter(role => squadUnit(encounter, role)?.moved);
  advance(undoMove(encounter), cues.undo);
  recent = [];
  notice = "";
  // Hand the selection back to the unit whose move was undone.
  const mover = moved.find(role => !squadUnit(operation.encounter, role)?.moved);
  if (mover) select(mover);
  else selectNextReady();
  render();
}

function finishTurn() {
  skipPlayback();
  if (operation.encounter.outcome) return;
  notice = "";
  const next = endTurn(operation.encounter);
  advance(next, cueFor(next.events) ?? cues.endTurn, { kind: "end-turn" });
  selectNextReady();
  render();
}

const outcomes: Record<Outcome, (turn: number) => string> = {
  routed: turn => `Swarm routed on turn ${turn}.`,
  held: () => `The line held for ${turnLimit} turns.`,
  "grid-lost": turn => `Grid Integrity collapsed on turn ${turn}.`,
  "squad-lost": turn => `The squad fell on turn ${turn}.`,
};
const outcomeLine = ({ outcome, turn }: Encounter) => outcome ? outcomes[outcome](turn) : "";

function showDraft(offer: PerkId[]) {
  const { encounter, encounterNumber } = operation;
  find("#draft-title").textContent = `Encounter ${encounterNumber} won`;
  find("#draft-summary").textContent = sentences([
    outcomeLine(encounter),
    `Grid Integrity ${encounter.gridIntegrity}/${fullGridIntegrity} and the squad's HP carry into Encounter ${encounterNumber + 1}.`,
    "Draft one Perk for the rest of the Operation.",
  ]);
  find("#draft-perks").replaceChildren(...offer.map(id => {
    const button = document.createElement("button");
    button.type = "button";
    const name = document.createElement("b");
    name.textContent = perks[id].name;
    const effect = document.createElement("small");
    effect.textContent = perks[id].effect;
    button.append(name, effect);
    button.addEventListener("click", () => {
      operation = draftPerk(operation, id);
      music?.select(stemFor(operation));
      draftScreen.hide();
      hud.playTone(...cues.perk);
      readyBoard();
    });
    return button;
  }));
  draftScreen.show();
}

function showResult() {
  const card = scorecard(operation);
  const title = card.outcome === "victory" ? "Victory" : "Defeat";
  const cue: Cue = card.outcome === "victory" ? cues.victory : cues.defeat;
  hud.playTone(...cue);
  result.dataset.result = title.toLowerCase();
  find("#result-title").textContent = title;
  find("#result-summary").textContent = sentences([
    card.outcome === "victory"
      ? `Operation complete: all ${encounterCount} Encounters won.`
      : `Operation lost at Encounter ${operation.encounterNumber} of ${encounterCount}.`,
    outcomeLine(operation.encounter),
  ]);
  find("#scorecard").replaceChildren(...scorecardRows(card).flatMap(([label, value]) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = value;
    return [term, detail];
  }));
  const share = find("#share");
  share.replaceChildren();
  mountShareCard(share, {
    won: operation.outcome === "victory",
    score: card.outcome === "victory" ? card.turnsUsed : card.encountersWon,
    title: "Breach Line",
    seed: operation.seed,
    metrics: shareMetrics(card),
    url: location.href,
  });
  resultScreen.show();
}

function hintText(previewed: Encounter | null) {
  const { encounter } = operation;
  if (encounter.outcome) return sentences([describeEvents(recent), outcomeLine(encounter)]);
  if (notice) return notice;
  const confirm = finger ? "Tap again to confirm." : "Click to confirm.";
  const unit = selectedUnit();
  if (previewed && unit) {
    const effect = describeEvents(previewed.events);
    if (mode === "move") return sentences([`Move ${nameOf(unit)} here.`, effect, confirm]);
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
  return key === "cover" ? `${name} ×${operation.encounter.coverCharges}` : name;
}

function render() {
  const { encounter } = operation;
  const over = encounter.outcome !== null;
  const unit = selectedUnit();
  const lit = options();
  const previewed = focus && isOption(lit, focus) ? preview(focus) : null;
  const shown = previewed ?? encounter;

  find("#encounter").textContent = `${operation.encounterNumber}/${encounterCount}`;
  find("#turn").textContent = `${encounter.turn}/${turnLimit}`;
  find("#grid").textContent = `${encounter.gridIntegrity}/${fullGridIntegrity}`;
  find("#swarm").textContent = `${swarmOf(encounter).length}`;
  hint.textContent = hintText(previewed);
  const owned = find("#perks");
  owned.hidden = !encounter.perks.length;
  owned.textContent = `Perks: ${perkNames(encounter.perks)}`;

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
  // End Turn always commits the current board. A hover is only a possibility.
  const current = forecastTurn(encounter);
  const projected = previewed ? forecastTurn(previewed) : current;
  const loss = encounter.gridIntegrity - current.gridIntegrity;
  find("#grid-risk").textContent = over ? "" : !current.gridIntegrity ? "Grid will fall" :
    loss ? `−${loss} Grid` : "Grid safe";
  end.classList.toggle("fatal", !over && !current.gridIntegrity);

  view = {
    encounter: shown,
    // A preview slides from the board as it stands. A confirmed command slides from the board before it.
    before: previewed ? encounter : before,
    since: performance.now(),
    previewing: previewed !== null,
    events: previewed?.events ?? recent,
    intents: projected.intents,
    callout: previewed && {
      title: mode === "move" ? "Move" : abilities[mode].name,
      lines: [
        ...summarizeEvents(previewed.events),
        ...(current.gridIntegrity === projected.gridIntegrity ? [] : [`Grid after turn: ${projected.gridIntegrity}/${fullGridIntegrity}`]),
      ],
    },
    selected,
    options: previewed ? [] : lit,
    optionKind: mode === "move" ? "move" : "target",
    focus,
    pose: null,
    endangered: previewed ? friendlyHarm(encounter, previewed)
      .map(({ role }) => squadUnit(previewed, role) ?? squadUnit(encounter, role)!) : [],
  };
  // The slide plays once: whatever redraws the board next finds the units where they stand.
  before = null;
  draw(view.since);
}

/** Draws the board at a moment in time. Without motion it draws every animation at rest. */
function draw(now: number) {
  if (!view) return;
  const shown = playing ? { ...view, pose: poseAt(playing.playback, now - playing.since) } : view;
  drawBoard(context, size, shown, stillMotion.matches ? null : now);
}

function animate(now: number) {
  if (playing) {
    const elapsed = now - playing.since;
    if (!playing.cued && elapsed >= playing.cueAt) {
      playing.cued = true;
      if (playing.cue) playCue(playing.cue);
    }
    if (elapsed >= playing.playback.duration) skipPlayback();
  }
  if (!stillMotion.matches) draw(now);
  requestAnimationFrame(animate);
}

function resize() {
  size = Math.floor(frame.clientWidth);
  context = sizeCanvas(canvas, size, size);
  if (operation) render();
}

/** Readies the board for the Encounter now in play: the first of a Run, or the next after a Perk Draft. */
function readyBoard() {
  // A restart drops whatever was still playing, and its cue with it.
  playing = null;
  heldHover = undefined;
  delete canvas.dataset.playback;
  clearFeedback();
  selectNextReady();
  // The swarm rises out of the breach.
  if (!stillMotion.matches) play(introFor(operation.encounter), null, 0);
  render();
}

new ResizeObserver(resize).observe(frame);
resize();

const hud = mountHud(document.body, seed => {
  operation = createOperation(seed);
  // Runs alternate between two soundtracks.
  music = hud.playMusic(takes[nextTake("games:breach-line-runs")], stemFor(operation));
  resultScreen.hide();
  draftScreen.hide();
  readyBoard();
});
hud.mountReplayControls(result);
const sampled = hud.loadSamples(samples);
mountVote(find("#vote"), { slug: "breach-line", title: "Breach Line", feedbackPrompt: audioFeedbackPrompt });
requestAnimationFrame(animate);

// As in the Run HUD: a button pressed with a mouse or finger gives focus back, so Space still ends
// the turn. Keyboard activation (detail 0) keeps focus.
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
// Canvas text is drawn once per frame at rest, so draw it again when the web font arrives.
document.fonts.ready.then(resize);

window.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || result.open || draftDialog.open || friendlyFire.open || !operation) return;
  // Any key skips a Playback, and then does what it does.
  if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) skipPlayback();
  const role = squadRoleIds[Number(event.key) - 1];
  if (role) {
    selectByKey(role);
  } else if (event.key.toLowerCase() === "z") {
    undoLastMove();
  } else if (event.key === " ") {
    // A focused control keeps Space for itself.
    if (event.target instanceof HTMLElement && event.target.closest("button, a, summary")) return;
    event.preventDefault();
    finishTurn();
  }
});
