import { createRandom } from "../shared/seed.js";

export const BOARD_SIZE = 7;
export const DAYLIGHT = 6;
export const CAMPFIRE_HEALTH = 3;
export const BUILD_COSTS = {
  Wall: { Wood: 1, Stone: 1 },
  Watchtower: { Wood: 2, Stone: 1 },
};

const CENTER = 24;
const APPROACHES = {
  North: [3, 10, 17, CENTER],
  East: [27, 26, 25, CENTER],
  South: [45, 38, 31, CENTER],
  West: [21, 22, 23, CENTER],
};
const TERRAIN = ["Meadow", "Meadow", "Forest", "Forest", "Quarry", "Relic Shrine"];
const HARVESTS = {
  Forest: { resource: "Wood", amount: 3 },
  Quarry: { resource: "Stone", amount: 2 },
  "Relic Shrine": { resource: "Relics", amount: 1 },
};

function neighbors(index) {
  const column = index % BOARD_SIZE;
  return [
    index - BOARD_SIZE,
    index + BOARD_SIZE,
    column > 0 ? index - 1 : -1,
    column < BOARD_SIZE - 1 ? index + 1 : -1,
  ];
}

export function startRun(seed) {
  const random = createRandom(seed);
  const edges = Object.keys(APPROACHES);
  const edge = edges[random.int(0, edges.length - 1)];
  const startingTiles = neighbors(CENTER);
  const startingTerrain = random.shuffle(["Meadow", "Forest", "Quarry", "Relic Shrine"]);
  const tiles = Array.from({ length: BOARD_SIZE ** 2 }, (_, index) => {
    const neighbor = startingTiles.indexOf(index);
    if (index === CENTER) return { terrain: "Campfire", revealed: true, building: null };
    if (neighbor >= 0) return { terrain: startingTerrain[neighbor], revealed: true, building: null };
    return { terrain: TERRAIN[random.int(0, TERRAIN.length - 1)], revealed: false, building: null };
  });

  return {
    phase: "Day",
    daylight: DAYLIGHT,
    campfireHealth: CAMPFIRE_HEALTH,
    resources: { Wood: 0, Stone: 0, Relics: 0 },
    tiles,
    raid: { edge, position: null, raiders: 3, wallHit: false, firingTowers: [] },
    message: "",
  };
}

export function tileAction(state, index, mode = "Gather") {
  const tile = state.tiles[index];
  if (state.phase !== "Day" || !tile || tile.building) return null;

  if (mode === "Gather") {
    if (tile.revealed) return HARVESTS[tile.terrain] ? "Harvest" : null;
    return neighbors(index).some((neighbor) => state.tiles[neighbor]?.revealed) ? "Explore" : null;
  }

  if (!tile.revealed || tile.terrain !== "Meadow" || !Object.hasOwn(BUILD_COSTS, mode)) return null;
  const cost = BUILD_COSTS[mode];
  return state.resources.Wood >= cost.Wood && state.resources.Stone >= cost.Stone ? "Build" : null;
}

export function act(state, index, mode = "Gather") {
  const action = tileAction(state, index, mode);
  if (!action) return state;

  const tiles = [...state.tiles];
  const tile = { ...tiles[index] };
  tiles[index] = tile;
  const resources = { ...state.resources };
  let message;
  if (action === "Explore") {
    tile.revealed = true;
    message = `Discovered ${tile.terrain}.`;
  } else if (action === "Harvest") {
    const { resource, amount } = HARVESTS[tile.terrain];
    resources[resource] += amount;
    tile.terrain = "Meadow";
    message = resource === "Relics" ? "Claimed 1 Relic." : `Gathered ${amount} ${resource}.`;
  } else {
    const cost = BUILD_COSTS[mode];
    resources.Wood -= cost.Wood;
    resources.Stone -= cost.Stone;
    tile.building = mode === "Wall" ? { kind: mode, health: 2 } : { kind: mode };
    message = `${mode} built.`;
  }

  const next = { ...state, tiles, resources, daylight: state.daylight - 1, message };
  return next.daylight === 0 ? endDay(next) : next;
}

export function endDay(state) {
  if (state.phase !== "Day") return state;
  return { ...state, phase: "Night", daylight: 0, message: `Night falls. Raiders approach from the ${state.raid.edge}.` };
}

function distance(from, to) {
  const rows = Math.abs(Math.floor(from / BOARD_SIZE) - Math.floor(to / BOARD_SIZE));
  const columns = Math.abs(from % BOARD_SIZE - to % BOARD_SIZE);
  return rows + columns;
}

export function tickNight(state) {
  if (state.phase !== "Night") return state;

  const path = APPROACHES[state.raid.edge];
  const waitingAtWall = state.tiles[state.raid.position]?.building?.kind === "Wall";
  const position = waitingAtWall ? state.raid.position : path[path.indexOf(state.raid.position) + 1];
  const tile = state.tiles[position];
  const wallHit = tile.building?.kind === "Wall";
  const tiles = [...state.tiles];
  const events = [];
  if (wallHit) {
    const health = tile.building.health - 1;
    tiles[position] = { ...tile, building: health > 0 ? { kind: "Wall", health } : null };
    events.push(health > 0 ? "Raiders strike the Wall." : "The Wall breaks.");
  } else if (state.raid.position === null) {
    events.push(`Raiders land on the ${state.raid.edge} shore.`);
  }

  let raiders = state.raid.raiders;
  const firingTowers = [];
  tiles.forEach((target, index) => {
    if (raiders > 0 && target.building?.kind === "Watchtower" && distance(position, index) <= 2) {
      firingTowers.push(index);
      raiders -= 1;
    }
  });
  if (firingTowers.length) events.push("Watchtower fire drives back raiders.");

  const breach = position === CENTER && raiders > 0;
  const campfireHealth = breach ? Math.max(0, state.campfireHealth - raiders) : state.campfireHealth;
  const complete = position === CENTER || raiders === 0;
  if (breach) events.push(`The Campfire takes ${raiders} damage.`);
  if (complete) events.push(campfireHealth > 0 ? "The Campfire held." : "The Campfire went out.");

  return {
    ...state,
    phase: complete ? "Complete" : "Night",
    tiles,
    campfireHealth,
    raid: { ...state.raid, position, raiders, wallHit, firingTowers },
    message: events.join(" ") || "Raiders march toward the Campfire.",
  };
}
