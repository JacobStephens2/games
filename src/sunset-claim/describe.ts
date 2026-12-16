import { isRemix } from "../kit/remix";
import {
  campfireLimit, campfireTile, harvestOf, isLit, structureRule, tileAction, volleyStrength, type Island,
  type IslandEvent, type Raid, type Tool,
} from "./island";
import { boardSize, columnOf, dawnBoons, nightCount, rowOf, structures, type StructureKind } from "./rules";

/** Joins the sentences that have something to say. */
const sentences = (parts: readonly string[]) => parts.filter(Boolean).join(" ");

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const place = (tile: number) => `row ${rowOf(tile) + 1}, column ${columnOf(tile) + 1}`;

/** Where on the shore a raid lands: its corner, or its shore and the row or column it lands in. */
export function landing(tile: number) {
  const last = boardSize - 1;
  const row = rowOf(tile);
  const column = columnOf(tile);
  const vertical = row === 0 ? "north" : row === last ? "south" : "";
  const horizontal = column === 0 ? "west" : column === last ? "east" : "";
  if (vertical && horizontal) return `${vertical}-${horizontal} corner`;
  return vertical ? `${vertical} shore, column ${column + 1}` : `${horizontal} shore, row ${row + 1}`;
}

/** Tonight's raids, one line each, for the forecast list beside the board. */
export function forecast({ raids }: Island) {
  return raids.filter(raid => raid.count).map(({ kind, count, path }) =>
    `${plural(count, kind)} from the ${landing(path[0])}`);
}

function costOf(kind: StructureKind) {
  const { Wood, Stone } = structures[kind].cost;
  return `${Wood} Wood and ${Stone} Stone`;
}
const article = (kind: StructureKind) => `a ${kind}`;
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

function describeStructure(island: Island, tile: number) {
  const { kind, health } = island.tiles[tile].structure!;
  const { range, empower, splash } = structureRule(island, kind);
  if (range) {
    const where = `${kind} at ${place(tile)}${isLit(island, tile) ? ", lit by a Brazier" : ""}.`;
    return [where, `Volleys rout ${plural(volleyStrength(island, tile), "raider")} within ${range} tiles.`];
  }
  if (empower) {
    const embers = splash ? `Its embers rout ${plural(splash, "raider")} of every raid in its light.` : "";
    return [`${kind} at ${place(tile)}.`, "Lights the Watchtowers around it.", embers];
  }
  return [`${kind} at ${place(tile)}.`, `Stands ${plural(health, "more strike")}.`];
}

/** What stands on a tile and what the tool in hand would do there. */
export function describeTile(island: Island, tile: number, tool: Tool) {
  const { terrain, revealed, structure } = island.tiles[tile];
  const vector = tile === campfireTile ? undefined : island.raids.find(raid => raid.count && raid.path.includes(tile));
  const onVector = vector ? `On tonight's ${vector.kind} vector.` : "";
  if (structure) return sentences([...describeStructure(island, tile), onVector]);
  if (tile === campfireTile) {
    return `Campfire at ${place(tile)}, ${island.campfire} of ${campfireLimit(island)} health. Raiders march here.`;
  }
  const action = tileAction(island, tile, tool);
  if (!revealed) {
    const explore = tool !== "Gather" ? "" : action ? "Explore it." : "Too deep to explore yet.";
    return sentences([`Fog at ${place(tile)}.`, explore, onVector]);
  }
  let effect = "";
  if (tool === "Gather") {
    const harvest = harvestOf(island, terrain);
    if (harvest?.resource === "Relics") effect = "Claim its Relic.";
    else if (harvest) effect = `Harvest it for ${harvest.amount} ${harvest.resource}.`;
  } else if (action) effect = `Build ${article(tool)} here.`;
  else if (terrain !== "Meadow") effect = `${capital(article(tool))} needs open Meadow.`;
  else effect = `${capital(article(tool))} costs ${costOf(tool)}.`;
  return sentences([`${terrain} at ${place(tile)}.`, effect, onVector]);
}

/** What a structure costs against what the island holds, for a player who cannot yet afford it. */
export function shortfall({ stock }: Island, kind: StructureKind) {
  return `${capital(article(kind))} costs ${costOf(kind)}. You hold ${stock.Wood} Wood and ${stock.Stone} Stone.`;
}

/** Why pressing a tile with the tool in hand did nothing. */
export function whyNot(island: Island, tile: number, tool: Tool) {
  const { terrain, revealed, structure } = island.tiles[tile];
  if (island.phase === "Nightfall") return "Night has fallen. The island waits for dawn.";
  if (island.phase !== "Daylight") return "The Run is over. Replay this Seed or try a new one.";
  if (island.offer) return "Draft a Dawn Boon to start the day.";
  if (tool === "Gather") {
    if (!revealed) return "That Fog is too deep to explore yet. Explore beside revealed land.";
    return `Nothing to gather on ${structure ? article(structure.kind) : terrain}.`;
  }
  if (structure || !revealed || terrain !== "Meadow") return `${capital(article(tool))} needs open Meadow.`;
  return shortfall(island, tool);
}

/** A raid as the subject of a sentence, with the verb agreeing: "A Ram smashes", "Skirmishers strike". */
function raidDoes({ kind, count }: Raid, verb: string, singular = `${verb}s`) {
  return count === 1 ? `A ${kind} ${singular}` : `${kind}s ${verb}`;
}

function describeEvent(island: Island, event: IslandEvent) {
  const raid = "raid" in event ? island.raids[event.raid] : undefined;
  switch (event.type) {
    case "explore": return `Explored the Fog: ${event.terrain}.`;
    case "harvest":
      if (event.resource !== "Relics") return `Gathered ${event.amount} ${event.resource}.`;
      return isRemix(island.seed) ? "Claimed a Relic. Daylight refilled!" : "Claimed a Relic.";
    case "build": return sentences([
      `${event.structure} built.`,
      event.structure === "Watchtower" && island.night === 1 && island.daylight > 0
        ? "Explore the raid path. Towers can’t see through Fog." : "",
      event.cleared.length ? `Its light lifts the Fog from ${plural(event.cleared.length, "tile")}.` : "",
    ]);
    case "nightfall": return "Night falls. Raiders make for the shore.";
    case "strike": {
      const target = article(event.structure);
      if (!event.broke) return `${raidDoes(raid!, "strike")} ${target}.`;
      if (raid!.kind === "Ram") return `${raidDoes(raid!, "smash", "smashes")} ${target}.`;
      return `${raidDoes(raid!, "break")} ${target}.`;
    }
    case "volley": {
      const { kind, count } = raid!;
      if (!event.routed) return `A volley glances off the ${count === 1 ? `${kind}'s` : `${kind}s'`} armor.`;
      return `A ${event.lit ? "lit " : ""}volley routs ${plural(event.routed, kind)}.`;
    }
    case "salvage": return `Salvaged ${costOf(event.structure)}.`;
    case "embers": return `Embers rout ${plural(event.routed, raid!.kind)}.`;
    case "breach": return `The Campfire takes ${event.damage} damage.`;
    case "dawn": return `The Campfire held. Daylight ${island.night} of ${nightCount}.`;
    case "draft": return `Drafted ${event.boon}. ${dawnBoons[event.boon].effect}`;
  }
}

/** What the latest command or Night tick did, as the field report reads it. */
export function describeEvents(island: Island) {
  if (!island.events.length) return island.phase === "Nightfall" ? "Raiders march on the Campfire." : "";
  // Several Watchtowers can say the same thing in one tick. Say it once.
  return [...new Set(island.events.map(event => describeEvent(island, event)))].join(" ");
}

/** How the Run ended, for the result dialog. */
export function outcomeLine({ phase, night, result }: Island) {
  if (!result) return "";
  return phase === "Victory"
    ? `The Campfire held through all ${nightCount} Nights.`
    : `The Campfire went out on Night ${night}.`;
}

/** The heading of a Dawn Boon draft: the Night just survived. */
export const draftTitle = ({ night }: Island) => `Night ${night - 1} survived`;

/** What a Dawn Boon draft asks of the player, under its heading. */
export function draftSummary(island: Island) {
  return sentences([
    `The Campfire holds at ${island.campfire} of ${campfireLimit(island)} health.`,
    `Draft 1 of ${island.offer?.length ?? 0} Dawn Boons for the rest of the Run.`,
  ]);
}

/** A finished Run's scorecard as label and value rows. */
export function scorecardRows(island: Island): [label: string, value: string][] {
  const { campfire, boons, result } = island;
  if (!result) return [];
  return [
    ["Nights survived", `${result.nightsSurvived}/${nightCount}`],
    ["Relics", `${result.relics}`],
    ["Structures standing", `${result.structures}`],
    ["Campfire", `${campfire}/${campfireLimit(island)}`],
    ["Dawn Boons", boons.join(", ") || "None"],
    ["Score", `${result.score}`],
  ];
}

/** The Share Card's metric lines for a finished Run: how it ended, then the scorecard a line per row. */
export function shareMetrics(island: Island) {
  if (!island.result) return [];
  const outcome = island.phase === "Victory" ? "Victory" : `Defeat on Night ${island.night}`;
  return [outcome, ...scorecardRows(island).map(([label, value]) => `${label}: ${value}`)];
}
