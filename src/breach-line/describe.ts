import {
  attacks, forecastIntents, nameOf, swarmRoles, terrainAt, unitAt,
  type Encounter, type EncounterEvent, type Tile,
} from "./encounter";

const sentences = (parts: string[]) => parts.filter(Boolean).join(" ");

/** The status-line account of what a command did or would do. Empty when it changed nothing worth saying. */
export function describeEvents(events: EncounterEvent[]) {
  const moves = events.filter(event => event.type === "move");
  return sentences(events.map(event => {
    if (event.type === "hit" && event.target === "Relay Node") return "Relay Node hit, Grid Integrity −1.";
    if (event.type === "hit") {
      const cause = { attack: "", bump: " from the bump", fire: " from fire" }[event.cause];
      return `${event.target} takes ${event.amount}${cause}.`;
    }
    if (event.type === "push") return `${event.unit} is pushed${event.blocked ? " but blocked" : ""}.`;
    if (event.type === "down") {
      return event.cause === "pit" ? `${event.unit} falls into the pit.` : `${event.unit} is neutralized.`;
    }
    if (event.type === "deploy") return "Cover goes up.";
    // Two moves in one command are a Swap. A lone move needs no words: the board shows it.
    return moves.length === 2 && event === moves[0] ? `${moves[0].unit} and ${moves[1].unit} trade places.` : "";
  }));
}

/** What stands on a tile and what the ground does, for a press or hover that is not a command. */
export function describeTile(encounter: Encounter, tile: Tile) {
  const unit = unitAt(encounter, tile);
  const terrain = terrainAt(encounter, tile);
  const ground = sentences([
    terrain.high ? "High ground: climbing costs 2 and pushes cannot go up it." : "",
    terrain.hazard === "pit" ? "Pit: neutralizes any unit pushed in." : "",
    terrain.hazard === "fire" ? "Fire: burns 1 when a unit lands in it." : "",
  ]);
  if (unit?.side === "squad") {
    const state = unit.acted ? "Has acted this turn." : unit.moved ? "Has moved and can still act." : "Ready.";
    return sentences([`${nameOf(unit)}, ${unit.hp} HP.`, state, ground]);
  }
  if (unit) {
    const intent = forecastIntents(encounter).find(intent => intent.id === unit.id);
    const attack = `Intent: ${attacks[swarmRoles[unit.role].attack].name} ${unit.intent}.`;
    const effect = !intent
      ? "It is neutralized before it can attack."
      : describeEvents(intent.events) || "It hits nothing as things stand.";
    return sentences([`${nameOf(unit)}, ${unit.hp} HP.`, attack, effect, ground]);
  }
  if (terrain.relay) return "Relay Node. Every hit on it costs 1 Grid Integrity.";
  if (terrain.cover) return sentences([`Cover, ${terrain.cover} HP. Blocks moves, pushes and shots.`, ground]);
  return ground || "Open ground.";
}
