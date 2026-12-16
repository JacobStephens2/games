import "./watchfires.css";
import { audioFeedbackPrompt } from "../kit/audio";
import { sizeCanvas } from "../kit/canvas";
import { mountHud, releasePointerFocus } from "../kit/hud";
import { mountShareCard } from "../kit/share";
import { nextTake } from "../kit/takes";
import { createStepper } from "../kit/timestep";
import { mountVote } from "../kit/vote-controls";
import { createBot, temperaments, type Temperament } from "./bots";
import { cueFor, cues, samples, stemFor, takes, type Cue, type Stem } from "./cues";
import {
  campName, clockText, describeEvents, describeHex, holdUp, ordered, outcome, scorecardRows, shareMetrics, toolLine,
  watchNote, watchText, whyNot,
} from "./describe";
import { digitFor, issue, nextCraft, player, quote, rival, tools, type Hand, type Tool } from "./input";
import { hexAtPoint, isArrowKey, layoutFor, stepFrom, type Layout } from "./layout";
import { drawRidge } from "./render";
import { createRidge } from "./ridge";
import { avenues, type Night } from "./rules";
import { createNight, step, watch } from "./simulation";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const main = find("main");
const canvas = find<HTMLCanvasElement>("canvas");
const frame = find(".board");
const firstSpark = find("#first-spark");
const inspect = find("#inspect");
const toolBar = find(".tools");
const temperament = find<HTMLSelectElement>("#temperament");
const result = find<HTMLDialogElement>("#result");
mountVote(find("#vote"), { slug: "watchfires", title: "Watchfires", feedbackPrompt: audioFeedbackPrompt });
const stillMotion = matchMedia("(prefers-reduced-motion: reduce)");

/** Sets an element's text only when it changes, so a status line is announced once per change. */
function writer(element: Element) {
  let shown: string | null = null;
  return (text: string) => {
    if (text !== shown) element.textContent = shown = text;
  };
}
const write = {
  watch: writer(find("#watch")),
  horn: writer(find("#horn")),
  note: writer(find("#note")),
  report: writer(find("#report")),
  inspect: writer(inspect),
};

const seats = [[player, "you", "You", "Your"], [rival, "rival", "Rival", "Rival"]] as const;
find(".standing tbody").innerHTML = seats.map(([, seat, name, whose]) => `
  <tr data-side="${seat}">
    <th scope="row">${name}</th>
    <td><output aria-label="${whose} Fuel"></output></td>
    <td><output aria-label="${whose} Feats"></output><span class="feats" aria-hidden="true">${"<i></i>".repeat(5)}</span></td>
    <td><output aria-label="${whose} hexes"></output></td>
    ${avenues.map(avenue => `<td><output aria-label="${whose} ${avenue} clock"></output></td>`).join("")}
  </tr>`).join("");
const standing = seats.map(([side, seat]) => {
  const row = find(`.standing [data-side="${seat}"]`);
  const [fuel, feats, hexes, ...clocks] = Array.from(row.querySelectorAll("output"), output => ({ output, set: writer(output) }));
  return { side, fuel, feats, hexes, clocks, pips: Array.from(row.querySelectorAll(".feats i")) };
});

for (const choice of temperaments) temperament.add(new Option(choice, choice));

const toolNames: Record<Tool, string> = {
  light: "Light", stoke: "Stoke", douse: "Douse", flare: "Flare", forge: "Forge", guard: "Guard",
};
const toolButtons = new Map(tools.map((tool, index) => {
  const button = document.createElement("button");
  button.type = "button";
  const key = String(index + 1);
  button.setAttribute("aria-keyshortcuts", key);
  button.innerHTML = `<kbd aria-hidden="true">${key}</kbd> ${toolNames[tool]}<small></small>`;
  button.addEventListener("click", () => selectTool(tool));
  toolBar.append(button);
  return [tool, { button, line: writer(button.querySelector("small")!) }];
}));

let seed: string;
let ridge: ReturnType<typeof createRidge>;
/** Null through First Spark: the Night begins when both Camps are revealed together. */
let night: Night | null = null;
let bot: ReturnType<typeof createBot>;
/** The Temperament the player chose to practice against, or undefined for the Seed's hidden one. */
let practice: Temperament | undefined;
/** The player's First Spark candidate. */
let pick: number;
let hand: Hand;
/** The hex the pointer and the keyboard act on. */
let cursor: number | null;
/** The latest step or order in words, shown until the next one. */
let report = "";
/** Why the latest press did nothing, shown until the next command or the next thing to happen on the ridge. */
let notice = "";
let layout: Layout;
let context: CanvasRenderingContext2D;

function play(cue: Cue | null) {
  if (!cue) return;
  if ("pluck" in cue) void hud.playPluck(cue.pluck);
  else if (cue.sample && sampled.has(cue.sample)) {
    void sampled.play(cue.sample, cue.notes, { volume: cue.volume });
    if (cue.withSample) void hud.playNotes(cue.withSample);
  } else void hud.playNotes(cue.notes);
}

/** The Night's soundtrack this Run, and the ridge wind under it while the Night is on. */
let music: { select(stem: Stem): void; stop(): void } | undefined;
let stopAmbience: (() => void) | undefined;
function quietRidge() {
  stopAmbience?.();
  stopAmbience = undefined;
}

function chooseCamp(target: number) {
  pick = cursor = target;
  play(cues.tool);
}

/** Reveals both First Spark picks together and starts Watch 1. */
function lightCamp() {
  if (night) return;
  practice = temperaments.find(choice => choice === temperament.value);
  bot = createBot(seed, rival, practice);
  night = createNight(seed, [pick, bot.firstSpark(ridge.candidates[rival])]);
  quietRidge();
  stopAmbience = sampled.loop("ridge-ambience", { volume: 2.5 });
  report = "Both Camps are lit. Watch 1 begins: pick an order, then a hex.";
  notice = "";
  play(cues.spark);
  // The orders are on the page as soon as the Night begins, not a frame later.
  render();
}

function selectTool(tool: Tool) {
  if (!night || night.result) return;
  // The Forge in hand again turns to the next Craft.
  if (tool === "forge" && hand.tool === "forge") hand.craft = nextCraft(night, hand.craft);
  hand.tool = tool;
  notice = "";
  play(cues.tool);
}

/** Gives the order in hand on a hex, or says why nothing happened. */
function press(target: number) {
  if (!night) {
    if (camps.includes(target)) chooseCamp(target);
    return;
  }
  cursor = target;
  if (night.result) return;
  const terms = quote(night, hand, target);
  const refusal = terms ? holdUp(night, terms) : whyNot(night, hand, target);
  if (terms && !refusal && issue(night, hand, target)) {
    notice = "";
    report = ordered(hand, terms);
    play(hand.tool === "guard" ? cues.guard : cues.order);
  } else {
    notice = refusal;
    play(cues.refuse);
  }
}

function showResult(finished: Night) {
  const { heading, summary } = outcome(finished);
  const revealed = { temperament: bot.temperament(finished)!, practice: practice !== undefined };
  result.dataset.result = heading.toLowerCase();
  find("#result-title").textContent = heading;
  find("#result-summary").textContent = summary;
  find("#scorecard").replaceChildren(...scorecardRows(finished, revealed).flatMap(([label, value]) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = value;
    return [term, detail];
  }));
  const share = find("#share");
  share.replaceChildren();
  mountShareCard(share, { title: "Watchfires", seed, metrics: shareMetrics(finished, revealed), url: location.href });
  result.showModal();
}

/** One fixed step: the rival reads the ridge and orders, then the Night advances. */
const advance = createStepper(() => {
  if (!night || night.result) return;
  bot.play(night);
  step(night);
  if (!night.events.length && !night.result) return;
  const news = describeEvents(night.events);
  if (news) {
    report = news;
    // What the ridge just did outranks why the last press did nothing; the cursor line still says why.
    notice = "";
  }
  play(cueFor(night));
  music?.select(stemFor(night, watch(night).number));
  // The Forge moves on once the Craft in hand stands.
  const built = night.events.some(event => event.type === "crafted" && event.side === player && event.craft === hand.craft);
  if (built) hand.craft = nextCraft(night, hand.craft);
  if (night.result) {
    quietRidge();
    showResult(night);
  }
});

function inspectText(night: Night) {
  if (cursor !== null) return describeHex(night, cursor, hand);
  return hand.tool === "forge" ? `The Forge builds the ${hand.craft}. Press Forge again for the next Craft.` : "";
}

/** Brings the page in line with the Run. Each line is written only when its words change. */
function render() {
  main.dataset.watch = night ? String(watch(night).number) : "0";
  firstSpark.hidden = night !== null;
  toolBar.hidden = inspect.hidden = night === null;
  if (!night) {
    write.watch("First Spark");
    write.horn("1:30");
    write.note("");
    write.inspect("");
    write.report(`${campName(ridge.hexes[pick])} is your Camp. The rival picks in secret, and both Camps are lit together.`);
    for (const [choice, button] of campButtons) button.setAttribute("aria-pressed", String(choice === pick));
    return;
  }
  const { title, clock } = watchText(night);
  write.watch(title);
  write.horn(clock);
  write.note(watchNote(night));
  write.report(notice || report);
  write.inspect(inspectText(night));
  for (const { side, fuel, feats, hexes, clocks, pips } of standing) {
    const seat = night.sides[side];
    fuel.set(String(Math.floor(seat.fuel)));
    feats.set(String(seat.feats));
    hexes.set(String(seat.controlled));
    pips.forEach((pip, index) => pip.classList.toggle("earned", index < seat.feats));
    avenues.forEach((avenue, index) => {
      const text = clockText(seat.clocks[avenue], night!.tick);
      clocks[index].set(text);
      clocks[index].output.classList.toggle("busy", text !== "Ready");
    });
  }
  for (const [tool, { button, line }] of toolButtons) {
    const { text, ready } = toolLine(night, { ...hand, tool });
    line(text);
    button.disabled = night.result !== null;
    button.setAttribute("aria-pressed", String(tool === hand.tool));
    button.classList.toggle("short", !ready);
  }
}

/** The player's Camp candidates down the west edge, north to south: First Spark's `1` to `3`. */
let camps: number[] = [];
let campButtons: (readonly [number, HTMLButtonElement])[] = [];

/** Deals the First Spark candidates for a new Seed. */
function dealCamps() {
  camps = [...ridge.candidates[player]].sort((a, b) => ridge.hexes[a].r - ridge.hexes[b].r);
  campButtons = camps.map((choice, index) => {
    const button = document.createElement("button");
    button.type = "button";
    const key = String(index + 1);
    button.setAttribute("aria-keyshortcuts", key);
    button.innerHTML = `<kbd aria-hidden="true">${key}</kbd> ${campName(ridge.hexes[choice])}`;
    button.addEventListener("click", () => chooseCamp(choice));
    return [choice, button] as const;
  });
  find(".camps").replaceChildren(...campButtons.map(([, button]) => button));
}

/** Draws the ridge at a moment in time. Without motion it draws every animation at rest. */
function draw(now: number) {
  if (!ridge || !context) return;
  const spark = night ? null : { candidates: camps, rivalCandidates: ridge.candidates[rival], pick };
  drawRidge(context, layout, { hexes: ridge.hexes, hills: ridge.hills, night, spark, hand, cursor }, stillMotion.matches ? null : now / 1000);
}

let lastFrame = performance.now();
function animate(now: number) {
  if (ridge) {
    advance((now - lastFrame) / 1000);
    render();
  }
  lastFrame = now;
  draw(now);
  requestAnimationFrame(animate);
}

function resize() {
  const [width, height] = [frame.clientWidth, frame.clientHeight];
  layout = layoutFor(width, height);
  context = sizeCanvas(canvas, width, height);
  draw(performance.now());
}

new ResizeObserver(resize).observe(frame);
resize();

const hud = mountHud(document.body, next => {
  seed = next;
  ridge = createRidge(seed);
  night = null;
  pick = ridge.candidates[player][0];
  hand = { tool: "light", craft: "Bellows" };
  cursor = null;
  report = notice = "";
  quietRidge();
  // Runs alternate between two soundtracks; each opens on its calm stem.
  music = hud.playMusic(takes[nextTake("games:watchfires-runs")], "calm");
  dealCamps();
  render();
  // After the new Run is dealt, so the close handler below sees a Run that is no longer over.
  result.close();
});
hud.mountReplayControls(find("#restart"));
const sampled = hud.loadSamples(samples);
// The result holds the Run's only scorecard and Share Card, so Escape must not put it away. A browser lets a
// second Escape through without asking, so a result that closes while its Run is still over opens again.
result.addEventListener("cancel", event => event.preventDefault());
result.addEventListener("close", () => {
  if (night?.result) result.showModal();
});
requestAnimationFrame(animate);

// As in the Run HUD: a button pressed with a mouse or finger gives focus back, so Space and Enter still
// act on the cursor hex and never press the order again. Keyboard activation (detail 0) keeps focus.
// The Temperament list is left out: a clicked list keeps its focus, and with it its own arrows and Enter.
const lightButton = find("#light-camp");
for (const buttons of [toolBar, find(".camps"), lightButton]) releasePointerFocus(buttons);
lightButton.addEventListener("click", lightCamp);

const hexUnder = (event: MouseEvent) => {
  const bounds = canvas.getBoundingClientRect();
  return hexAtPoint(layout, ridge.hexes, event.clientX - bounds.left, event.clientY - bounds.top);
};
canvas.addEventListener("pointermove", event => {
  if (event.pointerType !== "mouse" || !ridge) return;
  const target = hexUnder(event);
  if (target === cursor) return;
  cursor = target;
  notice = "";
});
// A mouse that leaves the ridge takes its preview with it, so Enter or Space gives no order on a hex left behind.
canvas.addEventListener("pointerleave", event => {
  if (event.pointerType !== "mouse") return;
  cursor = null;
  notice = "";
});
canvas.addEventListener("click", event => {
  const target = ridge ? hexUnder(event) : null;
  if (target !== null) press(target);
});

window.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || result.open || !ridge) return;
  const control = event.target instanceof HTMLElement ? event.target.closest("button, a, summary, select") : null;
  // The Temperament list keeps its own digits, arrows and Enter.
  if (control instanceof HTMLSelectElement) return;
  const confirms = (event.key === "Enter" || event.key === " ") && !event.repeat && !control;
  if (!night) {
    const camp = digitFor(event, camps.length);
    if (camp) chooseCamp(camps[camp - 1]);
    else if (confirms && event.key === "Enter") lightCamp();
    return;
  }
  const order = digitFor(event, tools.length);
  if (order) {
    selectTool(tools[order - 1]);
  } else if (isArrowKey(event.key)) {
    // Arrow keys would otherwise scroll the page.
    event.preventDefault();
    cursor = stepFrom(night.hexes, cursor ?? night.sides[player].camp, event.key);
    notice = "";
  } else if (confirms && cursor !== null) {
    event.preventDefault();
    press(cursor);
  }
});
