import { createRandom } from "../shared/seed.js";

export const BOARD_SIZE = 7;
export const DAYLIGHT = 6;
export const CAMPFIRE_HEALTH = 3;
export const BUILD_COSTS = {
  Wall: { Wood: 1, Stone: 1 },
  Watchtower: { Wood: 2, Stone: 1 },
};

const MIDDLE = Math.floor(BOARD_SIZE / 2);
const CENTER = MIDDLE * BOARD_SIZE + MIDDLE;
const APPROACHES = {
  North: { entry: CENTER - MIDDLE * BOARD_SIZE, step: BOARD_SIZE },
  East: { entry: CENTER + MIDDLE, step: -1 },
  South: { entry: CENTER + MIDDLE * BOARD_SIZE, step: -BOARD_SIZE },
  West: { entry: CENTER - MIDDLE, step: 1 },
};
const WAVES_BY_DAY = [
  [3],
  [3, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3, 2],
];
export const RUN_DAYS = WAVES_BY_DAY.length;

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

function planRaids(edges, day) {
  return WAVES_BY_DAY[day - 1].map((raiders, index) => ({ edge: edges[index], position: null, raiders }));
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
  const raidEdges = [edge, ...random.shuffle(edges.filter((candidate) => candidate !== edge))];

  return {
    seed,
    phase: "Day",
    day: 1,
    daysSurvived: 0,
    daylight: DAYLIGHT,
    campfireHealth: CAMPFIRE_HEALTH,
    resources: { Wood: 0, Stone: 0, Relics: 0 },
    tiles,
    raidEdges,
    raids: planRaids(raidEdges, 1),
    events: [],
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
  const affordable = Object.entries(BUILD_COSTS[mode])
    .every(([resource, amount]) => state.resources[resource] >= amount);
  return affordable ? "Build" : null;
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
    for (const [resource, amount] of Object.entries(BUILD_COSTS[mode])) {
      resources[resource] -= amount;
    }
    tile.building = mode === "Wall" ? { kind: mode, health: 2 } : { kind: mode };
    message = `${mode} built.`;
  }

  const next = { ...state, tiles, resources, daylight: state.daylight - 1, message };
  return next.daylight === 0 ? endDay(next) : next;
}

export function endDay(state) {
  if (state.phase !== "Day") return state;
  return { ...state, phase: "Night", daylight: 0, message: "Night falls. Raiders approach the island." };
}

function distance(from, to) {
  const rows = Math.abs(Math.floor(from / BOARD_SIZE) - Math.floor(to / BOARD_SIZE));
  const columns = Math.abs(from % BOARD_SIZE - to % BOARD_SIZE);
  return rows + columns;
}

function advanceRaid(raid, tiles, events) {
  const { entry, step } = APPROACHES[raid.edge];
  let position = raid.position;
  if (position === null) position = entry;
  else if (tiles[position].building?.kind !== "Wall") position += step;
  const tile = tiles[position];
  if (tile.building?.kind === "Wall") {
    const health = tile.building.health - 1;
    tiles[position] = { ...tile, building: health > 0 ? { kind: "Wall", health } : null };
    events.push({ kind: health > 0 ? "WallHit" : "WallBreak", position });
  }

  let raiders = raid.raiders;
  tiles.forEach(({ building }, tower) => {
    if (raiders > 0 && building?.kind === "Watchtower" && distance(position, tower) <= 2) {
      events.push({ kind: "TowerFire", position, tower });
      raiders -= 1;
    }
  });
  return { ...raid, position, raiders };
}

function stillMarching(raid) {
  return raid.raiders > 0 && raid.position !== CENTER;
}

function finishNight(state) {
  const survived = state.campfireHealth > 0;
  const daysSurvived = state.daysSurvived + Number(survived);
  if (survived && state.day < RUN_DAYS) {
    const day = state.day + 1;
    return {
      ...state,
      day,
      daysSurvived,
      phase: "Day",
      daylight: DAYLIGHT,
      raids: planRaids(state.raidEdges, day),
      events: [],
      message: "The Campfire held.",
    };
  }

  const relics = state.resources.Relics;
  const structures = state.tiles.filter((tile) => tile.building).length;
  const score = relics * 100 + daysSurvived * 50 + structures * 10 + (survived ? 100 : 0);
  return {
    ...state,
    daysSurvived,
    phase: survived ? "Victory" : "Defeat",
    events: [],
    message: survived ? "The Campfire held through all five Nights." : "The Campfire went out.",
    result: { relics, daysSurvived, score },
  };
}

export function tickNight(state) {
  if (state.phase !== "Night") return state;
  if (state.campfireHealth === 0 || !state.raids.some(stillMarching)) return finishNight(state);

  const tiles = [...state.tiles];
  const events = [];
  let damage = 0;
  const raids = state.raids.map((raid) => {
    if (!stillMarching(raid)) return raid;
    const advanced = advanceRaid(raid, tiles, events);
    if (advanced.position === CENTER) damage += advanced.raiders;
    return advanced;
  });
  if (damage) events.push({ kind: "CampfireHit", position: CENTER });
  const messages = new Set(events.map(({ kind }) => {
    if (kind === "WallHit") return "Raiders strike the Wall.";
    if (kind === "WallBreak") return "The Wall breaks.";
    if (kind === "TowerFire") return "Watchtower fire drives back raiders.";
    return `The Campfire takes ${damage} damage.`;
  }));
  return {
    ...state,
    tiles,
    campfireHealth: Math.max(0, state.campfireHealth - damage),
    raids,
    events,
    message: [...messages].join(" ") || "Raiders march toward the Campfire.",
  };
}
