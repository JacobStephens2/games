import {
  attackOf, distance, forecastIntents, fullGridIntegrity, isShove, nameOf, terrainAt, unitAt,
  type Encounter, type EncounterEvent, type Tile,
} from "./encounter";
import { encounterCount, type Scorecard } from "./operation";
import { perkNames } from "./perks";

/** Joins the sentences that have something to say into one status line. */
export const sentences = (parts: string[]) => parts.filter(Boolean).join(" ");

/** The status-line account of what a command did or would do. Empty when it changed nothing worth saying. */
export function describeEvents(events: EncounterEvent[]) {
  const moves = events.filter(event => event.type === "move");
  return sentences(events.map(event => {
    if (event.type === "hit" && event.target === "Relay Node") return "Relay Node hit, Grid Integrity −1.";
    if (event.type === "hit") {
      const cause = { attack: "", bump: " from the Bump", fire: " from fire" }[event.cause];
      return `${event.target} takes ${event.amount}${cause}.`;
    }
    if (isShove(event)) {
      const verb = event.type === "push" ? "pushed" : "pulled";
      const tiles = distance(event.from, event.to);
      if (event.blocked) return `${event.unit} is ${verb} but blocked.`;
      return tiles > 1 ? `${event.unit} is ${verb} ${tiles} tiles.` : `${event.unit} is ${verb}.`;
    }
    if (event.type === "down") {
      return event.cause === "pit" ? `${event.unit} falls into the pit.` : `${event.unit} is neutralized.`;
    }
    if (event.type === "deploy") return "Cover goes up.";
    if (event.type === "move") {
      // Two moves in one command are a Swap. A lone move needs no words: the board shows it.
      return moves.length === 2 && event === moves[0] ? `${moves[0].unit} and ${moves[1].unit} trade places.` : "";
    }
    return event satisfies never;
  }));
}

/** The board callout's account of a command: total damage per target, then what else it does. Empty for a plain move. */
export function summarizeEvents(events: EncounterEvent[]) {
  const key = ({ x, y }: Tile) => `${x},${y}`;
  // Damage by the tile its target stands on, following a unit as it is pushed or pulled.
  const damage = new Map<string, { target: string; amount: number }>();
  let gridLoss = 0;
  const others: string[] = [];
  const moves = events.filter(event => event.type === "move");
  if (moves.length === 2) others.push(`${moves[0].unit} ⇄ ${moves[1].unit}`);
  for (const event of events) {
    if (event.type === "hit" && event.target === "Relay Node") gridLoss += event.amount;
    else if (event.type === "hit") {
      const total = damage.get(key(event.at)) ?? { target: event.target, amount: 0 };
      total.amount += event.amount;
      damage.set(key(event.at), total);
    } else if (isShove(event) && !event.blocked) {
      const total = damage.get(key(event.from));
      damage.delete(key(event.from));
      if (total) damage.set(key(event.to), total);
      else if (event.type === "pull") others.push(`${event.unit} pulled`);
    } else if (event.type === "down") {
      others.push(event.cause === "pit" ? `${event.unit} falls` : `${event.unit} neutralized`);
    } else if (event.type === "deploy") others.push("Cover up");
  }
  return [
    ...[...damage.values()].map(({ target, amount }) => `${target} −${amount}`),
    ...(gridLoss ? [`Grid Integrity −${gridLoss}`] : []),
    ...others,
  ];
}

/** The Run scorecard as label and value rows. */
export function scorecardRows(card: Scorecard): [label: string, value: string][] {
  return [
    ["Encounters won", `${card.encountersWon}/${encounterCount}`],
    ["Grid Integrity", `${card.gridIntegrity}/${fullGridIntegrity}`],
    ["Turns used", `${card.turnsUsed}`],
    ["Swarm neutralized", `${card.neutralized}/${card.swarmFaced}`],
    ["Perks", perkNames(card.perks) || "None"],
  ];
}

/** The Share Card's metric lines: the result, then the scorecard a line per row. */
export function shareMetrics(card: Scorecard) {
  const result = card.outcome === "victory" ? "Victory" : "Defeat";
  return [result, ...scorecardRows(card).map(([label, value]) => `${label}: ${value}`)];
}

/** What stands on a tile and what the ground does, for a press or hover that is not a command. */
export function describeTile(encounter: Encounter, tile: Tile) {
  const unit = unitAt(encounter, tile);
  const terrain = terrainAt(encounter, tile);
  const ground = sentences([
    terrain.high ? "High ground: climbing costs 2, and no push or Pull goes up it." : "",
    terrain.hazard === "pit" ? "Pit: neutralizes any unit pushed or pulled in." : "",
    terrain.hazard === "fire" ? "Fire: burns 1 when a unit lands in it." : "",
  ]);
  if (!unit) {
    if (terrain.relay) return "Relay Node. Every hit on it costs 1 Grid Integrity.";
    if (terrain.cover) return sentences([`Cover, ${terrain.cover} HP. Blocks moves, pushes and shots.`, ground]);
    return ground || "Open ground.";
  }
  const standing = `${nameOf(unit)}, ${unit.hp} HP.`;
  if (unit.side === "squad") {
    const state = unit.acted ? "Has acted this turn." : unit.moved ? "Has moved and can still act." : "Ready.";
    return sentences([standing, state, ground]);
  }
  const forecast = forecastIntents(encounter).find(each => each.id === unit.id);
  const attack = `Intent: ${attackOf(unit).name} ${unit.intent}.`;
  const effect = !forecast
    ? "It is neutralized before it can attack."
    : describeEvents(forecast.events) || "It hits nothing as things stand.";
  return sentences([standing, attack, effect, ground]);
}
