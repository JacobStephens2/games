import "./style.css";
import { audioFeedbackPrompt } from "../kit/audio";
import { mountScreen } from "../kit/dialogs";
import { mountHud } from "../kit/hud";
import { nextTake } from "../kit/takes";
import { mountVote } from "../kit/vote-controls";
import { mountShareCard } from "../kit/share";
import { charterSeal, holdingArt, mountArtDefs, plotArt, seasonEmblem } from "./art";
import { CHARTER_SLOTS, type Charter } from "./charters";
import { cascadePitch, CHARTER_CUE, CHARTER_SAMPLE, DRAFT_HAND_CUE, ORDER_CUES, ORDER_SAMPLES, samples, stemFor, takes } from "./cues";
import {
  breakdownLines, cascadeLine, cascadeValue, charterSwapPrompt, describeHolding, draftHandPrompt, EARLY_HARVEST_STATUS,
  formatHarvest, orderStatus, plotLabel, plotSummary, seasonChanges, seasonOpening, seasonReached, shareMetrics,
} from "./describe";
import { commandForKey, movePlot } from "./input";
import {
  advanceSeason, applyOrder, calculateHarvest, canApplyOrder, DRAFT_HAND_SIZE, endSeason, isProducer, ORDERS_PER_SEASON, outcomeOf, seasonAt, startRun, VALLEY_WIDTH, VICTORY_SEASON,
  type Harvest, type HoldingType, type Order, type Run,
} from "./simulation";

type BuildOrder = Extract<Order, { type: "Build" }>;
type PlotOrder = Extract<Order, { type: "Tend" | "Clear" }>;

const byId = (id: string) => document.getElementById(id)!;
const valley = byId("valley");
const hand = byId("draft-hand");
const status = byId("order-status");
const plotOrder = byId("plot-order");
const hint = byId("gameplay-hint");
const result = byId("harvest-result");
const resultTitle = byId("result-title");
const resultShare = byId("result-share");
const continueEndless = byId("continue-endless");
const charterSelection = byId("charter-selection");
const charterDraft = byId("charter-draft");
const charterReplacement = byId("charter-replacement");
const charterSlots = byId("charter-slots");
const cascade = byId("harvest-cascade");
const projectedHarvest = byId("projected-harvest");
const centerPlot = Math.floor(VALLEY_WIDTH ** 2 / 2);
const ledger = document.querySelector<HTMLElement>(".ledger")!;
const emblem = byId("season-emblem");
mountArtDefs(ledger);

let run: Run;
let selectedHolding: HoldingType | null = null;
let selectedPlot: number | null = null;
let selectedCharter: string | null = null;
// The Plot the arrow keys and WASD step from. It follows focus, so Tab and a click move it too.
let cursor = centerPlot;

function makeButton(parent: Element, className: string, onClick: (event: MouseEvent) => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.addEventListener("click", onClick);
  parent.append(button);
  return button;
}

function textElement(tag: "strong" | "small" | "span", text: string) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function keyHint(key: string) {
  const badge = document.createElement("kbd");
  badge.className = "hotkey";
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = key;
  return badge;
}

// A keyboard activation reports no click count. It marks the player who needs focus moved for them.
const byKeyboard = (event: MouseEvent) => event.detail === 0;

const plots = Array.from({ length: VALLEY_WIDTH ** 2 }, (_, index) => {
  const plot = makeButton(valley, "plot", event => inspectPlot(index, byKeyboard(event)));
  plot.addEventListener("focus", () => { cursor = index; });
  return plot;
});
const offers = Array.from({ length: DRAFT_HAND_SIZE }, (_, slot) => {
  const offer = makeButton(hand, "draft-offer", () => chooseHolding(run.draftHand[slot]));
  offer.setAttribute("aria-keyshortcuts", String(slot + 1));
  return offer;
});
const resultScreen = mountScreen(result, { returnFocus: offers[0] });

/** The Build the selected Holding allows on a Plot, if any. */
function buildOrder(plotIndex: number): BuildOrder | null {
  if (selectedHolding === null) return null;
  const order: BuildOrder = { type: "Build", plotIndex, holding: selectedHolding };
  return canApplyOrder(run, order) ? order : null;
}

/** The Order the inspected Plot offers: Tend its Holding, or Clear its Brambles. */
function inspectionOrder(): PlotOrder | null {
  if (selectedPlot === null) return null;
  const order: PlotOrder = { type: run.valley[selectedPlot].holding ? "Tend" : "Clear", plotIndex: selectedPlot };
  return canApplyOrder(run, order) ? order : null;
}

function inspectPlot(index: number, keyboard: boolean) {
  const build = buildOrder(index);
  if (build) {
    spend(build);
    return;
  }

  selectedPlot = index;
  selectedHolding = null;
  render(plotSummary(run, index));
  // Enter on a Plot offers its Order under the Valley. A second Enter confirms it there.
  if (keyboard && !plotOrder.hidden) plotOrder.focus();
}

function chooseHolding(type: HoldingType) {
  selectedPlot = null;
  selectedHolding = selectedHolding === type ? null : type;
  if (selectedHolding) void hud.playNotes(DRAFT_HAND_CUE);
  const producer = run.draftHand.find(isProducer);
  if (selectedHolding && !isProducer(selectedHolding) && producer && !run.valley.some(plot => plot.holding && isProducer(plot.holding.type))) {
    render(selectedHolding === "Mill" ? "Mills need a Farm or Orchard next door to add Harvest." :
      `${selectedHolding} needs a producer next door. Try building ${producer} first.`);
  } else {
    render(draftHandPrompt(selectedHolding));
  }
}

/** Adopts the Run an Order or an early Harvest returned: the open Season, or its Harvest Cascade. */
function continueWith(next: Run, message: string) {
  run = next;
  selectedPlot = null;
  selectedHolding = null;
  if (run.harvest) void showHarvest(run.harvest, message);
  else render(message);
}

function spend(order: Order) {
  const next = applyOrder(run, order);
  if (next === run) return;
  const sample = ORDER_SAMPLES[order.type];
  if (sample) void sampled.play(sample, ORDER_CUES[order.type]);
  else void hud.playNotes(ORDER_CUES[order.type]);
  continueWith(next, orderStatus(run, order));
}

function redraw() {
  spend({ type: "Redraw" });
}

function harvestNow() {
  if (!run.harvest) continueWith(endSeason(run), EARLY_HARVEST_STATUS);
}

const gainFormat = new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3, signDisplay: "always" });

function renderValley(harvest: Harvest) {
  const dormant = new Set(harvest.producerResults.filter(producer => producer.dormant).map(producer => producer.plotIndex));
  for (const [index, plot] of run.valley.entries()) {
    const { terrain, holding } = plot;
    const button = plots[index];
    button.dataset.terrain = terrain.toLowerCase();
    const build = buildOrder(index);
    button.classList.toggle("buildable", build !== null);
    button.removeAttribute("aria-description");
    button.classList.toggle("occupied", holding !== null);
    button.classList.remove("harvesting");
    button.disabled = run.harvest !== null;
    button.setAttribute("aria-pressed", String(selectedPlot === index));
    button.setAttribute("aria-label", plotLabel(plot, index, dormant.has(index)));
    button.toggleAttribute("data-dormant", dormant.has(index));
    button.replaceChildren(plotArt(terrain, holding), textElement("span", holding?.type ?? terrain));
    if (build) {
      const next = applyOrder(run, build);
      const gain = (next.harvest ?? calculateHarvest(next)).total - harvest.total;
      if (gain > 0) {
        const badge = textElement("small", gainFormat.format(gain));
        badge.className = "gain";
        button.append(badge);
      }
      button.setAttribute("aria-description", `${build.holding} adds ${formatHarvest(gain)} Harvest`);
    }
    if (holding) {
      // The terrain under a Holding still governs its bonuses, so it stays named, tucked into the corner.
      const ground = textElement("small", terrain);
      ground.className = "terrain-tag";
      button.append(textElement("small", dormant.has(index) ? "Dormant" : `Tier ${holding.tier}`), ground);
    }
  }
}

function renderDraftHand() {
  for (const [slot, type] of run.draftHand.entries()) {
    const offer = offers[slot];
    const description = describeHolding(type);
    offer.setAttribute("aria-pressed", String(selectedHolding === type));
    offer.setAttribute("aria-label", type);
    offer.setAttribute("aria-description", description);
    offer.replaceChildren(keyHint(String(slot + 1)), holdingArt(type), textElement("strong", type), textElement("span", description));
  }
}

function renderResult(harvest: Harvest) {
  const outcome = outcomeOf(run);
  const finished = outcome !== "Quota met";
  resultTitle.textContent = outcome;
  byId("result-total").textContent = `${formatHarvest(harvest.total)} / ${formatHarvest(run.season.quota)} Harvest`;
  byId("result-breakdown").replaceChildren(...breakdownLines(harvest).map(([label, value]) => {
    const item = document.createElement("li");
    item.append(label, textElement("strong", value));
    return item;
  }));
  (byId("harvest-breakdown") as HTMLDetailsElement).open = false;
  cascade.hidden = true;
  byId("run-summary").hidden = !finished;
  continueEndless.hidden = outcome !== "Victory";
  charterSelection.hidden = finished;
  if (finished) {
    byId("cumulative-harvest").textContent = formatHarvest(run.cumulativeHarvest);
    byId("season-reached").textContent = seasonReached(run.season);
    resultShare.replaceChildren();
    mountShareCard(resultShare, {
      won: outcome === "Victory",
      score: Number(run.cumulativeHarvest.toFixed(8)),
      title: "Order Ledger", seed: run.seed, metrics: shareMetrics(run), url: window.location.href,
    });
  } else {
    renderCharterDraft();
  }
  resultScreen.show();
}

function charterLabel(element: Element, charter: Charter) {
  element.append(charterSeal(charter.effects), textElement("strong", charter.name), textElement("small", charter.description));
}

function renderCharterDraft() {
  charterDraft.replaceChildren();
  charterReplacement.hidden = true;
  const slotsFull = run.charters.length === CHARTER_SLOTS;
  for (const charter of run.charterDraft) {
    const offer = makeButton(charterDraft, "charter-offer", () => {
      if (!slotsFull) {
        beginNextSeason({ charterId: charter.id });
        return;
      }
      selectedCharter = charter.id;
      for (const other of charterDraft.children) other.setAttribute("aria-pressed", String(other === offer));
      charterReplacement.textContent = charterSwapPrompt(charter);
      charterReplacement.hidden = false;
      renderActiveCharters();
      charterSlots.querySelector("button")!.focus();
    });
    if (slotsFull) offer.setAttribute("aria-pressed", "false");
    charterLabel(offer, charter);
  }
}

function renderActiveCharters() {
  charterSlots.replaceChildren();
  for (let slot = 0; slot < CHARTER_SLOTS; slot += 1) {
    const item = document.createElement("li");
    charterSlots.append(item);
    const charter = run.charters[slot];
    const replacing = selectedCharter;
    if (!charter) {
      item.textContent = "Empty";
    } else if (replacing) {
      const swap = makeButton(item, "charter-offer", () => beginNextSeason({ charterId: replacing, replaceSlot: slot }));
      swap.setAttribute("aria-label", `Replace ${charter.name}`);
      charterLabel(swap, charter);
    } else {
      charterLabel(item, charter);
    }
  }
}

/** Plays the sealed Harvest Plot by Plot, a semitone higher each step, then shows the result. */
async function showHarvest(harvest: Harvest, message: string) {
  const closedRun = run;
  const { steps, total } = harvest;
  render(message);
  const cascadeStep = byId("cascade-step");
  projectedHarvest.textContent = "0";
  cascadeStep.textContent = "";
  cascade.hidden = false;
  valley.scrollIntoView({ block: "nearest" });
  byId("cascade-title").focus({ preventScroll: true });
  let runningHarvest = 0;
  const stepTime = Math.min(380, 3200 / steps.length);

  for (const [index, step] of steps.entries()) {
    const plot = plots[step.plotIndex];
    const pop = textElement("span", cascadeValue(step));
    pop.className = "harvest-pop";
    pop.setAttribute("aria-hidden", "true");
    plot.append(pop);
    plot.classList.add("harvesting");
    cascadeStep.textContent = cascadeLine(step);
    runningHarvest += step.harvest;
    projectedHarvest.textContent = formatHarvest(runningHarvest);
    void hud.playPluck(cascadePitch(index));
    await new Promise(resolve => setTimeout(resolve, stepTime));
    // Replay or New Seed during the Cascade starts another Run. Leave its Valley alone.
    if (run !== closedRun) return;
    plot.classList.remove("harvesting");
    pop.remove();
  }
  projectedHarvest.textContent = formatHarvest(total);
  renderResult(harvest);
}

function render(message: string, harvest = run.harvest ?? calculateHarvest(run)) {
  const { season, orders } = run;
  const upcoming = seasonAt(season.number + 1, run.charters);
  byId("season").textContent = season.name;
  if (ledger.dataset.season !== season.name.toLowerCase()) {
    ledger.dataset.season = season.name.toLowerCase();
    emblem.replaceChildren(seasonEmblem(season.name));
  }
  byId("quota").textContent = formatHarvest(season.quota);
  byId("orders").textContent = `${orders} / ${ORDERS_PER_SEASON}`;
  projectedHarvest.textContent = formatHarvest(harvest.total);
  const forecast = byId("harvest-forecast");
  forecast.textContent = harvest.passed ? "Quota met" : `Short by ${formatHarvest(season.quota - harvest.total)}`;
  byId("end-season").classList.toggle("primary", harvest.passed);
  music?.select(stemFor(run, harvest.total));
  byId("season-year").textContent = season.number > VICTORY_SEASON ? `Endless · Year ${season.year}` : `Year ${season.year}`;
  byId("season-rule").textContent = season.modifier;
  byId("next-season").textContent = `Next ${upcoming.name}`;
  byId("next-rule").textContent = upcoming.modifier;
  byId("next-quota").textContent = `Quota ${formatHarvest(upcoming.quota)}.`;

  renderValley(harvest);
  renderActiveCharters();
  status.textContent = message;
  const order = inspectionOrder();
  plotOrder.hidden = !order;
  plotOrder.textContent = order?.type ?? "";
  cascade.hidden = true;
  byId("play-orders").hidden = run.harvest !== null;
  if (!run.harvest) renderDraftHand();
  resultScreen.hide();
}

plotOrder.addEventListener("click", () => {
  const order = inspectionOrder();
  if (!order) return;
  spend(order);
  if (!run.harvest) plots[order.plotIndex].focus({ preventScroll: true });
});

byId("redraw").addEventListener("click", redraw);
byId("end-season").addEventListener("click", harvestNow);

function beginNextSeason(choice: { charterId: string; replaceSlot?: number }) {
  const previous = run.harvest;
  if (!previous) return;
  const next = advanceSeason(run, choice);
  if (next === run) return;
  run = next;
  selectedCharter = null;
  void sampled.play(CHARTER_SAMPLE, CHARTER_CUE);
  const opening = calculateHarvest(run);
  render(seasonOpening(run.season), opening);
  const changes = seasonChanges(previous, opening);
  for (const [i, { plotIndex, from, to, multiplier }] of changes.entries()) {
    const plot = plots[plotIndex];
    const prefix = multiplier ? "×" : "";
    const badge = textElement("span", `${prefix}${formatHarvest(from)} → ${prefix}${formatHarvest(to)}`);
    badge.className = "season-change";
    badge.dataset.direction = to > from ? "up" : "down";
    badge.setAttribute("aria-hidden", "true");
    badge.style.animationDelay = `${i * 35}ms`;
    badge.addEventListener("animationend", () => badge.remove(), { once: true });
    plot.setAttribute("aria-description", `${multiplier ? "Multiplier" : "Harvest"} changed from ${formatHarvest(from)} to ${formatHarvest(to)}.`);
    plot.append(badge);
  }
  offers[0].focus({ preventScroll: changes.length > 0 });
  if (changes.length) valley.scrollIntoView({ block: "nearest" });
}

continueEndless.addEventListener("click", () => {
  continueEndless.hidden = true;
  charterSelection.hidden = false;
  renderCharterDraft();
  byId("charter-title").focus();
});

function dismissHint() {
  hint.hidden = true;
}

document.addEventListener("click", dismissHint, { capture: true, once: true });

// Enter on a Plot moves focus to its Order and back, so a held Enter would chain Build into Tend.
// One press activates one button; the repeats of a held Enter activate nothing.
window.addEventListener("keydown", event => {
  if (event.key === "Enter" && event.repeat && event.target instanceof HTMLButtonElement) event.preventDefault();
});

// The shortcuts work while a Season is open. A sealed Harvest leaves the keys to the result.
window.addEventListener("keydown", event => {
  if (run.harvest) return;
  const command = commandForKey(event);
  if (!command) return;
  event.preventDefault();
  dismissHint();
  switch (command.type) {
    case "draft":
      chooseHolding(run.draftHand[command.slot]);
      break;
    case "redraw":
      redraw();
      break;
    case "harvest":
      harvestNow();
      break;
    case "move":
      cursor = movePlot(cursor, command);
      plots[cursor].focus();
      break;
  }
});

/** The Run's soundtrack: calm while the Quota is in reach, intense when it is at risk. */
let music: { select(stem: "calm" | "intense"): void } | undefined;

const hud = mountHud(byId("ledger-header"), seed => {
  run = startRun(seed);
  // Runs alternate between two soundtracks; each opens on its Calm Stem.
  music = hud.playMusic(takes[nextTake("games:order-ledger-runs")], "calm");
  selectedPlot = null;
  selectedHolding = null;
  selectedCharter = null;
  cursor = centerPlot;
  render("");
});
hud.mountReplayControls(byId("result-actions"));
const sampled = hud.loadSamples(samples);
mountVote(byId("result-vote"), { slug: "order-ledger", title: "Order Ledger", feedbackPrompt: audioFeedbackPrompt });
