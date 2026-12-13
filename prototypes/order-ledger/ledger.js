import { mountSeedControls } from "../shared/seed-controls.js";
import {
  advanceSeason, applyOrder, calculateHarvest, canApplyOrder, CLEAR_BONUS,
  endSeason, holdingEffect, ORDERS_PER_SEASON, startRun, VALLEY_WIDTH,
} from "./simulation.js";

const HOLDING_DETAILS = {
  Farm: ({ base, bonus }) => `${base} + ${bonus} per River`,
  Orchard: ({ base, bonus }) => `${base} + ${bonus} per Farm or Orchard`,
  Quarry: ({ base, bonus }) => `${base} + ${bonus} near Hill`,
  Mill: ({ bonus }) => `×${1 + bonus} Farm & Orchard`,
  Market: ({ bonus }) => `+${bonus}× per neighbor type`,
  Hearth: ({ bonus }) => `×${1 + bonus} & Winter warmth`,
};
const TERRAIN_DETAILS = {
  Meadow: "Choose a Holding to build on this Meadow.",
  Hill: "Choose a Holding to build on this Hill. Quarries gain Harvest here.",
  River: "This River boosts Harvest for adjacent Farms.",
  Brambles: `Clear these Brambles for +${CLEAR_BONUS} Harvest.`,
};
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 8 });
const byId = (id) => document.getElementById(id);
const valley = byId("valley");
const hand = byId("draft-hand");
const status = byId("order-status");
const plotOrder = byId("plot-order");
const resultTitle = byId("result-title");
const nextSeason = byId("next-season");

let run;
let selectedHolding = null;
let selectedPlot = null;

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
  const summary = holding
    ? `${holding.type}, Tier ${holding.tier}. ${describeHolding(holding.type, holding.tier)}.`
    : TERRAIN_DETAILS[terrain];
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
  render(message);
  if (run.harvest) resultTitle.focus();
  else if (focusPlot) valley.children[order.plotIndex].focus({ preventScroll: true });
}

function renderValley(harvest) {
  const dormant = new Set(harvest.producerResults.filter((result) => result.dormant).map((result) => result.plotIndex));
  for (const [index, { terrain, holding }] of run.valley.entries()) {
    const button = valley.children[index] ?? makeButton(valley, "plot", () => inspectPlot(index));
    const buildable = canApplyOrder(run, { type: "Build", plotIndex: index, holding: selectedHolding });
    button.dataset.terrain = terrain.toLowerCase();
    button.classList.toggle("buildable", buildable);
    button.classList.toggle("occupied", Boolean(holding));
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

function renderResult(harvest) {
  const { producerResults, clearBonus, total, passed } = harvest;
  resultTitle.textContent = passed ? "Quota met" : "Quota missed";
  byId("result-total").textContent = `${number.format(total)} / ${number.format(run.season.quota)} Harvest`;
  const lines = producerResults.map(({ plotIndex, type, tier, dormant, total }) => (
    [`${type} · ${plotName(plotIndex)} · Tier ${tier}`, dormant ? "Dormant" : number.format(total)]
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
  nextSeason.hidden = !passed;
}

function render(message) {
  const harvest = run.harvest ?? calculateHarvest(run);
  const { season, orders } = run;
  byId("season").textContent = season.name;
  byId("quota").textContent = number.format(season.quota);
  byId("orders").textContent = `${orders} / ${ORDERS_PER_SEASON}`;
  byId("projected-harvest").textContent = number.format(harvest.total);
  const winter = season.name === "Winter";
  byId("season-note").hidden = !winter;
  byId("season-note").textContent = "Hearth warms Farms and Orchards. Mill warms Farms.";

  renderValley(harvest);
  status.textContent = message;
  const order = inspectionOrder();
  plotOrder.hidden = !order;
  plotOrder.textContent = order?.type ?? "";
  byId("harvest-result").hidden = !run.harvest;
  byId("play-orders").hidden = Boolean(run.harvest);
  if (run.harvest) renderResult(harvest);
  else renderDraft();
}

plotOrder.addEventListener("click", () => {
  const order = inspectionOrder();
  if (!order) return;
  const { holding } = run.valley[order.plotIndex];
  const message = order.type === "Tend"
    ? `Tended ${holding.type} to Tier ${holding.tier + 1}.`
    : `${plotName(order.plotIndex)} cleared. +${CLEAR_BONUS} Harvest.`;
  spend(order, message, true);
});

byId("redraw").addEventListener("click", () => spend({ type: "Redraw" }, "Draft Hand redrawn."));
byId("end-season").addEventListener("click", () => {
  run = endSeason(run);
  selectedPlot = null;
  selectedHolding = null;
  render("Season ended.");
  resultTitle.focus();
});
nextSeason.addEventListener("click", () => {
  run = advanceSeason(run);
  render(`${run.season.name} begins. Choose a Holding or inspect a Plot.`);
  hand.firstElementChild.focus({ preventScroll: true });
});

mountSeedControls(byId("seed-controls"), (seed) => {
  run = startRun(seed);
  selectedPlot = null;
  selectedHolding = null;
  render("Choose a Holding to build, or inspect a Plot.");
});
