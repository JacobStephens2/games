import { mountAudio } from "../shared/audio.js";
import { mountSeedControls } from "../shared/seed-controls.js";
import { copyWhatsAppResult, formatWhatsAppResult } from "../shared/share.js";
import { CHARTER_SLOTS } from "./charters.js";
import {
  advanceSeason, applyOrder, calculateHarvest, canApplyOrder, clearHarvestBonus,
  endSeason, holdingEffect, ORDERS_PER_SEASON, seasonAt, startRun, VALLEY_WIDTH, VICTORY_SEASON,
} from "./simulation.js";

const HOLDING_DETAILS = {
  Farm: ({ base, bonus, terrain }) => `${base} + ${bonus} per ${terrain}`,
  Orchard: ({ base, bonus, targets }) => `${base} + ${bonus} per ${targets.join(" or ")}`,
  Quarry: ({ base, bonus, terrain }) => `${base} + ${bonus} near ${terrain}`,
  Mill: ({ bonus, targets }) => `×${1 + bonus} ${targets.join(" & ")}`,
  Market: ({ bonus }) => `+${bonus}× per neighbor type`,
  Hearth: ({ bonus }) => `×${1 + bonus} & Winter warmth`,
};
const TERRAIN_DETAILS = {
  Meadow: "Choose a Holding to build on this Meadow.",
  Hill: "Choose a Holding to build on this Hill. Quarries gain Harvest here.",
  River: "This River boosts Harvest for adjacent Farms.",
};
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 8 });
const byId = (id) => document.getElementById(id);
const valley = byId("valley");
const hand = byId("draft-hand");
const status = byId("order-status");
const plotOrder = byId("plot-order");
const resultTitle = byId("result-title");
const charterDraft = byId("charter-draft");
const charterSlots = byId("charter-slots");
const seedControls = byId("seed-controls");
const shareStatus = byId("share-status");
const shareFallback = byId("share-fallback");
const audio = mountAudio(byId("ledger-tools"));

let run;
let selectedHolding = null;
let selectedPlot = null;
let selectedCharter = null;

function makeButton(parent, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.addEventListener("click", onClick);
  parent.append(button);
  return button;
}

function plotName(index) {
  const column = "ABCDE"[index % VALLEY_WIDTH];
  return `Plot ${column}${Math.floor(index / VALLEY_WIDTH) + 1}`;
}

function describeHolding(type, tier) {
  return HOLDING_DETAILS[type](holdingEffect(type, tier));
}

function inspectionOrder() {
  if (selectedPlot === null) return null;
  const type = run.valley[selectedPlot].holding ? "Tend" : "Clear";
  const order = { type, plotIndex: selectedPlot };
  return canApplyOrder(run, order) ? order : null;
}

function inspectPlot(index) {
  const order = { type: "Build", plotIndex: index, holding: selectedHolding };
  if (canApplyOrder(run, order)) {
    spend(order, `Built ${selectedHolding} on ${plotName(index)}.`);
    return;
  }

  const { terrain, holding } = run.valley[index];
  selectedPlot = index;
  selectedHolding = null;
  let summary = TERRAIN_DETAILS[terrain];
  if (holding) summary = `${holding.type}, Tier ${holding.tier}. ${describeHolding(holding.type, holding.tier)}.`;
  else if (terrain === "Brambles") summary = `Clear these Brambles for +${clearHarvestBonus(run)} Harvest.`;
  render(summary);
}

function chooseHolding(type) {
  selectedPlot = null;
  selectedHolding = selectedHolding === type ? null : type;
  render(selectedHolding ? `Build ${type} on a free Meadow or Hill.` : "Choose a Holding or inspect a Plot.");
}

function spend(order, message, focusPlot = false) {
  const next = applyOrder(run, order);
  if (next === run) return;
  run = next;
  selectedPlot = null;
  selectedHolding = null;
  if (run.harvest) {
    void showHarvest(message);
    return;
  }
  render(message);
  if (focusPlot) valley.children[order.plotIndex].focus({ preventScroll: true });
}

function renderValley(harvest) {
  const dormant = new Set(harvest.producerResults.filter((result) => result.dormant).map((result) => result.plotIndex));
  for (const [index, { terrain, holding }] of run.valley.entries()) {
    const button = valley.children[index] ?? makeButton(valley, "plot", () => inspectPlot(index));
    const buildable = canApplyOrder(run, { type: "Build", plotIndex: index, holding: selectedHolding });
    button.dataset.terrain = terrain.toLowerCase();
    button.classList.toggle("buildable", buildable);
    button.classList.toggle("occupied", Boolean(holding));
    button.classList.remove("harvesting");
    button.disabled = Boolean(run.harvest);
    button.setAttribute("aria-pressed", String(selectedPlot === index));
    button.setAttribute("aria-label", holding
      ? `${plotName(index)}, ${terrain}, ${holding.type}, Tier ${holding.tier}${dormant.has(index) ? ", dormant" : ""}`
      : `${plotName(index)}, ${terrain}`);

    const label = document.createElement("span");
    label.textContent = holding?.type ?? terrain;
    button.replaceChildren(label);
    if (holding) {
      const detail = document.createElement("small");
      detail.textContent = dormant.has(index) ? "Dormant" : `Tier ${holding.tier}`;
      const terrainLabel = document.createElement("small");
      terrainLabel.textContent = terrain;
      button.append(detail, terrainLabel);
    }
  }
}

function renderDraft() {
  for (const [index, type] of run.draftHand.entries()) {
    const button = hand.children[index] ?? makeButton(hand, "draft-offer", () => chooseHolding(run.draftHand[index]));
    const description = describeHolding(type, 1);
    button.setAttribute("aria-pressed", String(selectedHolding === type));
    button.setAttribute("aria-label", type);
    button.setAttribute("aria-description", description);
    const title = document.createElement("strong");
    title.textContent = type;
    const detail = document.createElement("span");
    detail.textContent = description;
    button.replaceChildren(title, detail);
  }
}

function holdingValue(step) {
  if (step.dormant) return "Dormant";
  if (step.kind === "Producer") {
    const yieldText = `+${number.format(step.total)}`;
    return step.multiplier > 1 ? `${yieldText} (×${number.format(step.multiplier)})` : yieldText;
  }
  const bonus = step.bonusFactor ? `×${number.format(step.bonusFactor)} Multiplier bonus` : "";
  if (step.applies) return `×${number.format(step.factor)}${bonus ? ` & ${bonus}` : ""}`;
  return bonus || "No boost";
}

function seasonReached() {
  const { number, year, name } = run.season;
  return `${number} (Year ${year} ${name})`;
}

function renderResult() {
  const { steps, clearBonus, total, passed } = run.harvest;
  const victory = passed && run.season.number === VICTORY_SEASON;
  const finished = victory || !passed;
  resultTitle.textContent = victory ? "Victory" : passed ? "Quota met" : "Quota missed";
  byId("result-total").textContent = `${number.format(total)} / ${number.format(run.season.quota)} Harvest`;
  const lines = steps.filter(({ kind }) => kind !== "Clear").map((step) => (
    [`${step.type} · ${plotName(step.plotIndex)} · Tier ${step.tier}`, holdingValue(step)]
  ));
  if (clearBonus) lines.push(["Cleared Brambles", `+${number.format(clearBonus)}`]);
  if (!lines.length) lines.push(["No Producers or cleared Brambles", "0"]);
  byId("result-breakdown").replaceChildren(...lines.map(([label, value]) => {
    const item = document.createElement("li");
    const amount = document.createElement("strong");
    amount.textContent = value;
    item.append(label, amount);
    return item;
  }));
  byId("harvest-breakdown").open = false;
  byId("harvest-cascade").hidden = true;
  byId("run-summary").hidden = !finished;
  byId("continue-endless").hidden = !victory;
  byId("charter-selection").hidden = finished;
  if (finished) {
    byId("cumulative-harvest").textContent = number.format(run.cumulativeHarvest);
    byId("season-reached").textContent = seasonReached();
    shareStatus.textContent = "";
    shareFallback.hidden = true;
    byId("run-summary").append(seedControls);
  } else {
    renderCharterDraft();
  }
  byId("harvest-result").hidden = false;
  resultTitle.focus();
}

function charterLabel(element, charter) {
  const name = document.createElement("strong");
  const description = document.createElement("small");
  name.textContent = charter.name;
  description.textContent = charter.description;
  element.append(name, description);
}

function renderCharterDraft() {
  charterDraft.replaceChildren();
  byId("charter-replacement").hidden = true;
  for (const charter of run.charterDraft) {
    const button = makeButton(charterDraft, "charter-offer", () => {
      if (run.charters.length < CHARTER_SLOTS) {
        beginNextSeason({ charterId: charter.id });
        return;
      }
      selectedCharter = charter.id;
      for (const offer of charterDraft.children) offer.setAttribute("aria-pressed", String(offer === button));
      const instruction = byId("charter-replacement");
      instruction.textContent = `Choose which Charter to replace with ${charter.name}.`;
      instruction.hidden = false;
      renderActiveCharters();
      charterSlots.querySelector("button").focus();
    });
    if (run.charters.length === CHARTER_SLOTS) button.setAttribute("aria-pressed", "false");
    charterLabel(button, charter);
  }
}

function renderActiveCharters() {
  charterSlots.replaceChildren();
  for (let slot = 0; slot < CHARTER_SLOTS; slot += 1) {
    const item = document.createElement("li");
    charterSlots.append(item);
    const charter = run.charters[slot];
    if (!charter) {
      item.textContent = "Empty";
    } else if (selectedCharter) {
      const button = makeButton(item, "charter-offer", () => {
        beginNextSeason({ charterId: selectedCharter, replaceSlot: slot });
      });
      button.setAttribute("aria-label", `Replace ${charter.name}`);
      charterLabel(button, charter);
    } else {
      charterLabel(item, charter);
    }
  }
}

async function showHarvest(message) {
  const closedRun = run;
  const { steps, total } = closedRun.harvest;
  render(message);
  const harvestHud = byId("projected-harvest");
  const cascadeStep = byId("cascade-step");
  harvestHud.textContent = "0";
  cascadeStep.textContent = "";
  byId("harvest-cascade").hidden = false;
  valley.scrollIntoView({ block: "nearest" });
  byId("cascade-title").focus({ preventScroll: true });
  let runningHarvest = 0;
  const stepTime = Math.min(380, 3200 / steps.length);
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  for (const [index, step] of steps.entries()) {
    const plot = valley.children[step.plotIndex];
    const clearValue = step.clearedHarvest ? `+${number.format(step.clearedHarvest)} Clear` : "";
    const value = step.kind === "Clear" ? clearValue : [holdingValue(step), clearValue].filter(Boolean).join(" · ");
    const pop = document.createElement("span");
    pop.className = "harvest-pop";
    pop.setAttribute("aria-hidden", "true");
    pop.textContent = value;
    plot.append(pop);
    plot.classList.add("harvesting");
    cascadeStep.textContent = `${step.type ?? "Cleared Brambles"} · ${plotName(step.plotIndex)} · ${value}`;
    runningHarvest += step.harvest;
    harvestHud.textContent = number.format(runningHarvest);
    void audio.playPluck(220 * 2 ** (index / 12));
    await pause(stepTime);
    if (run !== closedRun) return;
    plot.classList.remove("harvesting");
    pop.remove();
  }
  harvestHud.textContent = number.format(total);
  renderResult();
}

function render(message) {
  const harvest = run.harvest ?? calculateHarvest(run);
  const { season, orders } = run;
  const upcoming = seasonAt(season.number + 1, run.charters);
  byId("season").textContent = season.name;
  byId("quota").textContent = number.format(season.quota);
  byId("orders").textContent = `${orders} / ${ORDERS_PER_SEASON}`;
  byId("projected-harvest").textContent = number.format(harvest.total);
  byId("season-year").textContent = season.number > VICTORY_SEASON ? `Endless · Year ${season.year}` : `Year ${season.year}`;
  byId("season-rule").textContent = season.modifier;
  byId("next-season").textContent = `Next ${upcoming.name}`;
  byId("next-rule").textContent = upcoming.modifier;

  renderValley(harvest);
  renderActiveCharters();
  status.textContent = message;
  const order = inspectionOrder();
  plotOrder.hidden = !order;
  plotOrder.textContent = order?.type ?? "";
  byId("harvest-result").hidden = true;
  byId("harvest-cascade").hidden = true;
  byId("play-orders").hidden = Boolean(run.harvest);
  if (!run.harvest) {
    const seedSwitcher = byId("seed-switcher");
    if (seedControls.parentElement !== seedSwitcher) seedSwitcher.append(seedControls);
    renderDraft();
  }
}

plotOrder.addEventListener("click", () => {
  const order = inspectionOrder();
  if (!order) return;
  const { holding } = run.valley[order.plotIndex];
  const message = order.type === "Tend"
    ? `Tended ${holding.type} to Tier ${holding.tier + 1}.`
    : `${plotName(order.plotIndex)} cleared. +${clearHarvestBonus(run)} Harvest.`;
  spend(order, message, true);
});

byId("redraw").addEventListener("click", () => spend({ type: "Redraw" }, "Draft Hand redrawn."));
byId("end-season").addEventListener("click", () => {
  if (run.harvest) return;
  run = endSeason(run);
  selectedPlot = null;
  selectedHolding = null;
  void showHarvest("Season ended.");
});

function beginNextSeason(choice) {
  const next = advanceSeason(run, choice);
  if (next === run) return;
  run = next;
  selectedCharter = null;
  render(`${run.season.name} begins. Choose a Holding or inspect a Plot.`);
  hand.firstElementChild.focus();
}

byId("continue-endless").addEventListener("click", () => {
  byId("continue-endless").hidden = true;
  byId("charter-selection").hidden = false;
  renderCharterDraft();
  byId("charter-title").focus();
});
byId("share-result").addEventListener("click", () => {
  const result = formatWhatsAppResult({
    title: "Order Ledger",
    seed: run.seed,
    scores: [`Cumulative Harvest: ${number.format(run.cumulativeHarvest)}`, `Season reached: ${seasonReached()}`],
    url: window.location.href,
  });
  void copyWhatsAppResult(result, { status: shareStatus, fallback: shareFallback });
});

document.addEventListener("click", () => { byId("gameplay-hint").hidden = true; }, { capture: true, once: true });

mountSeedControls(seedControls, (seed) => {
  const restarting = Boolean(run);
  run = startRun(seed);
  selectedPlot = null;
  selectedHolding = null;
  selectedCharter = null;
  render("");
  if (restarting) hand.firstElementChild.focus();
});
