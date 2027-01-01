import { isRemix } from "../kit/remix";
import "../kit/keys.css";
import "./watchfires.css";
import { audioFeedbackPrompt } from "../kit/audio";
import { sizeCanvas } from "../kit/canvas";
import { mountScreen } from "../kit/dialogs";
import { mountHud, releasePointerFocus } from "../kit/hud";
import { isArrowKey, isConfirmKey, prependHotkeyBadge, shouldIgnoreHotkey, shouldIgnoreKeyRepeat } from "../kit/keys";
import { mountShareCard } from "../kit/share";
import { nextTake } from "../kit/takes";
import { createStepper } from "../kit/timestep";
import { markTutorialSeen, tutorialSeen } from "../kit/tutorial";
import { mountVote } from "../kit/vote-controls";
import { createBot, createTutorialRival, temperaments, type Temperament } from "./bots";
import { cueFor, cues, samples, stemFor, takes, type Cue, type Stem } from "./cues";
import {
  campName, clockText, describeEvents, describeHex, featNews, holdUp, orderHelp, ordered, outcome, scorecardRows, shareMetrics,
  toolLine, watchNote, watchText, whyNot,
} from "./describe";
import { digitFor, issue, nextCraft, player, rival, toolNames, tools, type Hand, type Tool } from "./input";
import { hexAtPoint, layoutFor, stepFrom, type Layout } from "./layout";
import { drawRidge } from "./render";
import { createRidge } from "./ridge";
import { avenues, second, winningFeats, type Night, type Side } from "./rules";
import { createNight, isReadyOrder, step, watch } from "./simulation";
import { mountTutorial, tutorialCamps, tutorialSeed } from "./tutorial";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const main = find("main");
const canvas = find<HTMLCanvasElement>("canvas");
const frame = find(".board");
const firstSpark = find("#first-spark");
const inspect = find("#inspect");
const toolBar = find(".tools");
const temperament = find<HTMLSelectElement>("#temperament");
const result = find<HTMLDialogElement>("#result");
const tutorialButton = find("#start-tutorial");
const tutorialOffer = find("#tutorial-offer");
const declineTutorial = find("#decline-tutorial");
const tutorialGuide = find("#tutorial-guide");
const tutorialPanel = find("#tutorial");
const tutorialSteps = find("#tutorial-steps");
const playReal = find("#play-real");
const practiceSpeed = find("#practice-speed");
let fastPractice = false;
function setPracticeSpeed(fast: boolean) {
  fastPractice = fast;
  practiceSpeed.setAttribute("aria-pressed", String(fast));
}
practiceSpeed.addEventListener("click", () => setPracticeSpeed(!fastPractice));
if (!tutorialSeen("watchfires")) {
  tutorialOffer.hidden = declineTutorial.hidden = false;
  markTutorialSeen("watchfires");
}
function dismissTutorialOffer() {
  tutorialOffer.hidden = declineTutorial.hidden = true;
}
declineTutorial.addEventListener("click", () => {
  dismissTutorialOffer();
  tutorialButton.focus();
});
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
  tutorialHint: writer(find("#tutorial-hint")),
};

const seats = [[player, "you", "You", "Your"], [rival, "rival", "Rival", "Rival"]] as const;
find(".standing tbody").innerHTML = seats.map(([, seat, name, whose]) => `
  <tr data-side="${seat}">
    <th scope="row">${name}</th>
    <td><output aria-label="${whose} Fuel"></output></td>
    <td><output aria-label="${whose} Feats"></output><span class="feats" aria-hidden="true">${"<i></i>".repeat(winningFeats)}</span></td>
    <td><output aria-label="${whose} hexes"></output></td>
    ${avenues.map(avenue => `<td><output aria-label="${whose} ${avenue} clock"></output></td>`).join("")}
  </tr>`).join("");
const standing = seats.map(([side, seat]) => {
  const row = find(`.standing [data-side="${seat}"]`);
  const [fuel, feats, hexes, ...clocks] = Array.from(row.querySelectorAll("output"), output => ({ output, set: writer(output) }));
  return { side, fuel, feats, hexes, clocks, pips: Array.from(row.querySelectorAll(".feats i")) };
});

/** How long a Feat's banner stays up, in seconds of Night. */
const featBannerSeconds = 5;
const featBanner = find("#feat-news");
/** The Feat banners still up, each with the tick it comes down. */
let featsShown: { line: HTMLElement; side: Side; until: number }[] = [];
/** Raises a banner for each Feat the latest step earned, colored by side. The live region reads each one once. */
function showFeats(night: Night) {
  for (const { side, text } of featNews(night)) {
    const line = document.createElement("p");
    line.dataset.side = side === player ? "you" : "rival";
    line.textContent = text;
    featBanner.append(line);
    featsShown.push({ line, side, until: night.tick + featBannerSeconds * second });
  }
}
/** Takes down the Feat banners whose time is up, or all of them, and lights the Feat counts still being announced. */
function settleFeats(tick: number | null) {
  featsShown = featsShown.filter(shown => {
    if (tick !== null && tick < shown.until) return true;
    shown.line.remove();
    return false;
  });
  for (const { side, feats } of standing) {
    feats.output.parentElement!.classList.toggle("fresh", featsShown.some(shown => shown.side === side));
  }
}

for (const choice of temperaments) temperament.add(new Option(choice, choice));

const toolButtons = new Map(tools.map((tool, index) => {
  const button = document.createElement("button");
  button.type = "button";
  const detail = document.createElement("small");
  button.append(toolNames[tool], detail);
  prependHotkeyBadge(button, String(index + 1));
  button.addEventListener("click", () => selectTool(tool));
  // What the order does, shown on mouse hover and keyboard focus. It sits beside the button, not inside it,
  // so it describes the button without joining its name.
  const help = document.createElement("span");
  help.id = `order-help-${tool}`;
  help.className = "order-help";
  help.setAttribute("role", "tooltip");
  help.textContent = orderHelp[tool];
  button.setAttribute("aria-describedby", help.id);
  const slot = document.createElement("span");
  slot.className = "order";
  slot.append(button, help);
  toolBar.append(slot);
  return [tool, { button, line: writer(detail) }];
}));
// Escape puts a shown popover away until the pointer or focus moves on.
const hideHelp = () => toolBar.classList.remove("help-dismissed");
toolBar.addEventListener("keydown", event => {
  if (event.key === "Escape") toolBar.classList.add("help-dismissed");
});
toolBar.addEventListener("pointerleave", hideHelp);
toolBar.addEventListener("focusout", hideHelp);

let seed: string;
let ridge: ReturnType<typeof createRidge>;
/** Null through First Spark: the Night begins when both Camps are revealed together. */
let night: Night | null = null;
const resultScreen = mountScreen(result, { isStillNeeded: () => !!night?.result, returnFocus: canvas });
let bot: ReturnType<typeof createBot> | ReturnType<typeof createTutorialRival>;
let tutorial: ReturnType<typeof mountTutorial> | null = null;
let tutorialTarget: number | undefined;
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
  dismissTutorialOffer();
  practice = temperaments.find(choice => choice === temperament.value);
  const rivalBot = createBot(seed, rival, practice, { vie: true });
  bot = rivalBot;
  night = createNight(seed, [pick, rivalBot.firstSpark(ridge.candidates[rival])]);
  beginNight();
}

function startTutorial() {
  if (night) return;
  dismissTutorialOffer();
  ridge = createRidge(tutorialSeed);
  bot = createTutorialRival();
  night = createNight(tutorialSeed, tutorialCamps, { tutorial: true });
  cursor = tutorialCamps[player];
  setPracticeSpeed(false);
  practiceSpeed.hidden = false;
  tutorial = mountTutorial(tutorialSteps, () => {
    practiceSpeed.hidden = true;
    quietRidge();
    playReal.hidden = false;
    playReal.focus();
  });
  tutorialGuide.hidden = tutorialPanel.hidden = false;
  canvas.focus();
  updateTutorial(night);
  beginNight();
}

function updateTutorial(night: Night) {
  if (!tutorial) return;
  const hint = tutorial.update(night);
  tutorialTarget = hint.target ?? undefined;
  write.tutorialHint(hint.text);
}

function beginNight() {
  quietRidge();
  stopAmbience = sampled.loop("ridge-ambience", { volume: 2.5 });
  report = "Both Camps are lit. Watch 1 begins: pick an order, then a hex.";
  notice = "";
  play(cues.spark);
  // The orders are on the page as soon as the Night begins, not a frame later.
  render();
}

function selectTool(tool: Tool) {
  if (!night || night.result || tutorial?.finished) return;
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
  if (night.result || tutorial?.finished) return;
  const decision = issue(night, hand, target);
  if (isReadyOrder(decision)) {
    notice = "";
    report = ordered(hand, decision);
    play(hand.tool === "guard" ? cues.guard : cues.order);
    updateTutorial(night);
  } else {
    notice = "refused" in decision ? whyNot(decision, hand) : holdUp(decision);
    play(cues.refuse);
  }
}

function showResult(finished: Night) {
  if (!("temperament" in bot)) return;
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
  mountShareCard(share, {
    won: finished.result?.winner === player, score: practice ? null : finished.sides[0].feats,
    title: "Watchfires", seed, metrics: shareMetrics(finished, revealed), url: location.href,
  });
  resultScreen.show();
}

/** One fixed step: the rival reads the ridge and orders, then the Night advances. */
const advance = createStepper(() => {
  if (!night || night.result || tutorial?.finished) return;
  bot.play(night);
  step(night);
  updateTutorial(night);
  if (!night.events.length && !night.result) return;
  const news = describeEvents(night.events, night.tutorial);
  if (news) {
    report = news;
    // What the ridge just did outranks why the last press did nothing; the cursor line still says why.
    notice = "";
  }
  showFeats(night);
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
  settleFeats(night.tick);
  const { title, clock } = watchText(night);
  write.watch(title);
  write.horn(clock);
  write.note(watchNote(night));
  write.report(notice || report);
  write.inspect(inspectText(night));
  for (const { side, fuel, feats, hexes, clocks, pips } of standing) {
    const seat = night.sides[side];
    const precision = isRemix(night.seed) ? 2 : 1;
    fuel.set(String(Math.floor(seat.fuel * precision) / precision));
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
    button.disabled = night.result !== null || tutorial?.finished === true;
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
    button.textContent = campName(ridge.hexes[choice]);
    prependHotkeyBadge(button, String(index + 1));
    button.addEventListener("click", () => chooseCamp(choice));
    return [choice, button] as const;
  });
  find(".camps").replaceChildren(...campButtons.map(([, button]) => button));
}

/** Draws the ridge at a moment in time. Without motion it draws every animation at rest. */
function draw(now: number) {
  if (!ridge || !context) return;
  const spark = night ? null : { candidates: camps, rivalCandidates: ridge.candidates[rival], pick };
  drawRidge(context, layout, { hexes: ridge.hexes, hills: ridge.hills, night, spark, hand, cursor, tutorialTarget }, stillMotion.matches ? null : now / 1000);
}

let lastFrame = performance.now();
function animate(now: number) {
  if (ridge) {
    advance((now - lastFrame) / 1000, tutorial && fastPractice ? 4 : 1);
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

function resetFirstSpark() {
  ridge = createRidge(seed);
  night = null;
  tutorial = null;
  tutorialTarget = undefined;
  tutorialGuide.hidden = tutorialPanel.hidden = playReal.hidden = true;
  tutorialSteps.replaceChildren();
  pick = ridge.candidates[player][0];
  hand = { tool: "light", craft: "Bellows" };
  cursor = null;
  report = notice = "";
  settleFeats(null);
  quietRidge();
  for (const { fuel, feats, hexes, clocks, pips } of standing) {
    fuel.set("");
    feats.set("");
    hexes.set("");
    for (const clock of clocks) clock.set("");
    for (const pip of pips) pip.classList.remove("earned");
  }
  dealCamps();
  render();
  resultScreen.hide();
}

const hud = mountHud(document.body, next => {
  seed = next;
  resetFirstSpark();
  // Runs alternate between two soundtracks; each opens on its calm stem.
  music = hud.playMusic(takes[nextTake("games:watchfires-runs")], "calm");
});
hud.mountReplayControls(find("#restart"));
const sampled = hud.loadSamples(samples);
requestAnimationFrame(animate);

// As in the Run HUD: a button pressed with a mouse or finger gives focus back, so Space and Enter still
// act on the cursor hex and never press the order again. Keyboard activation (detail 0) keeps focus.
// The Temperament list is left out: a clicked list keeps its focus, and with it its own arrows and Enter.
const lightButton = find("#light-camp");
for (const buttons of [toolBar, find(".camps"), lightButton, tutorialButton, practiceSpeed]) releasePointerFocus(buttons);
lightButton.addEventListener("click", lightCamp);
tutorialButton.addEventListener("click", startTutorial);
playReal.addEventListener("click", () => {
  resetFirstSpark();
  music?.select("calm");
  lightButton.focus();
});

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
  if (result.open || !ridge || shouldIgnoreHotkey(event) || shouldIgnoreKeyRepeat(event)) return;
  const key = event.key;
  if (!night) {
    const camp = digitFor(key, camps.length);
    if (camp) chooseCamp(camps[camp - 1]);
    else if (key === "Enter") lightCamp();
    return;
  }
  const order = digitFor(key, tools.length);
  if (order) {
    selectTool(tools[order - 1]);
  } else if (isArrowKey(key)) {
    // Arrow keys would otherwise scroll the page.
    event.preventDefault();
    cursor = stepFrom(night.hexes, cursor ?? night.sides[player].camp, key);
    notice = "";
  } else if (isConfirmKey(key) && cursor !== null) {
    event.preventDefault();
    press(cursor);
  }
});
