import { isRemix } from "../kit/remix";
import { createRandom } from "../kit/seed";
import { createRidge } from "./ridge";
import {
  avenues, charSeconds, crafts, flareFuelCost, flareSeconds, flareWindupSeconds, graceSeconds, guardSeconds,
  pitchFlareSeconds, preDawnHearthMultiplier, second, shelterFeats, sides, watchSeconds, winningFeats,
  type Action, type Avenue, type Clock, type Craft, type Milestone, type Night, type Player, type Side,
} from "./rules";
import { supply } from "./supply";

const watchTicks = watchSeconds * second;

export function watch(night: Night) {
  const number = Math.min(4, 1 + Math.floor(night.tick / watchTicks));
  const ticksToHorn = night.tutorial ? watchTicks - night.tick % watchTicks : number * watchTicks - night.tick;
  const warning = ticksToHorn > 0 && ticksToHorn <= 10 * second;
  const survived = Math.min(4, Math.floor(night.tick / watchTicks));
  return { number, ticksToHorn, warning, preDawnWarning: number === 3 && warning, survived };
}

// Keep both picks private until they can be revealed in one operation.
export function createNight(seed: string, picks?: [number, number], { tutorial = false } = {}): Night {
  const { candidates, hexes, hills } = createRidge(seed);
  const [west, east] = picks ?? [candidates[0][0], candidates[1][0]];
  if (!candidates[0].includes(west) || !candidates[1].includes(east)) {
    throw new RangeError("Choose each Camp from its First Spark candidates");
  }
  const clock = (): Clock => ({ readyAt: 0, tell: null });
  const player = (camp: number): Player => ({
    camp, fuel: 10, fuelTwelfthsPerSecond: 2, feats: 0, guard: null, controlled: 0, milestones: [],
    clocks: { Hearth: clock(), Torch: clock(), Forge: clock() },
  });
  const night: Night = {
    seed, tutorial, tick: 0, events: [], nextChange: Infinity, result: null, hills, sides: [player(west), player(east)],
    hexes: hexes.map(hex => ({
      ...hex, owner: null, linked: false, push: [0, 0], fire: null, craft: null, charredUntil: 0, flareUntil: 0,
    })),
  };
  for (const side of sides) {
    night.hexes[night.sides[side].camp].fire = { kind: "Camp", side, darkSince: null };
  }
  supply(night);
  scoreHearth(night);
  return night;
}

export function guarded(night: Night, side: Side, target: number) {
  const guard = night.sides[side]?.guard;
  if (!guard) return false;
  const site = night.hexes[target];
  if (!site) return false;
  return guard.target === target || (site.linked && site.owner === side && site.neighbors.includes(guard.target));
}

export type Refused =
  | { refused: "charred"; ticks: number }
  | { refused:
      | "invalid-order" | "night-ended" | "guard-ground" | "sheltered" | "own-fire"
      | "douse-camp" | "douse-bonfire" | "douse-craft" | "douse-ground"
      | "light-link" | "occupied-fire" | "camp-instead-of-watchfire"
      | "bonfire-instead-of-watchfire" | "watchfire-required"
      | "forge-link" | "occupied-craft" | "forge-camp" | "craft-built" };
export type Refusal = Refused["refused"];

type OrderTerms = { cost: number; windup: number; cooldown: number } &
  ({ clock: Exclude<Avenue, "Forge"> | "Guard" } | { clock: "Forge"; first: boolean });
export type TargetedOrder = Action | { kind: "guard"; target: number };
export type LegalOrder = OrderTerms & {
  wait: number;
  availableFuel: number;
  readiness: "ready" | "cooldown" | "fuel";
};
export type OrderDecision = Refused | LegalOrder;
type CraftAvailability = { first: boolean } | { refused: "invalid-order" | "craft-built" };

function previewCraft(night: Night, side: Side, craft: Craft): CraftAvailability {
  if ((side !== 0 && side !== 1) || !crafts.includes(craft)) return { refused: "invalid-order" };
  const built = night.hexes.filter(hex => hex.craft?.kind === craft);
  if (built.some(hex => hex.craft?.side === side)) return { refused: "craft-built" };
  return { first: built.length === 0 };
}

/** Previews an order on its hex, or a Craft choice before the player picks a hex. */
export function preview(night: Night, side: Side, action: Craft): CraftAvailability;
export function preview(night: Night, side: Side, action: TargetedOrder): OrderDecision;
export function preview(night: Night, side: Side, action: TargetedOrder | Craft): OrderDecision | CraftAvailability {
  return typeof action === "string" ? previewCraft(night, side, action) : evaluateOrder(night, side, action);
}

function evaluateOrder(night: Night, side: Side, action: TargetedOrder): OrderDecision {
  const terms = orderTerms(night, side, action);
  if ("refused" in terms) return terms;
  const { fuel: availableFuel, guard, clocks } = night.sides[side];
  const readyAt = terms.clock === "Guard" ? guard?.readyAt ?? 0 : clocks[terms.clock].readyAt;
  const wait = Math.max(0, readyAt - night.tick);
  const readiness = wait > 0 ? "cooldown" : availableFuel < terms.cost ? "fuel" : "ready";
  return { ...terms, wait, availableFuel, readiness };
}

/** The ground and price are also checked when a paid tell comes due. */
function orderTerms(night: Night, side: Side, action: TargetedOrder): OrderTerms | Refused {
  const terms = baseOrder(night, side, action);
  if (!("refused" in terms) && terms.clock === "Hearth" && isRemix(night.seed) && guarded(night, side, action.target)) {
    return { ...terms, cost: terms.cost / 2, cooldown: terms.cooldown / 2, windup: terms.windup / 2 };
  }
  return terms;
}

function baseOrder(night: Night, side: Side, action: TargetedOrder): OrderTerms | Refused {
  const site = action ? night.hexes[action.target] : undefined;
  if (!site || (side !== 0 && side !== 1)) return { refused: "invalid-order" };
  if (night.result) return { refused: "night-ended" };
  if (action.kind === "guard") {
    if (site.owner !== side) return { refused: "guard-ground" };
    return { clock: "Guard", cost: 0, windup: 0, cooldown: guardSeconds * second };
  }
  if (site.charredUntil > night.tick) return { refused: "charred", ticks: site.charredUntil - night.tick };
  const { fire } = site;
  if (action.kind === "douse") {
    const enemy = night.sides[1 - side];
    if (enemy.feats < shelterFeats && site.neighbors.includes(enemy.camp)) return { refused: "sheltered" };
    if (fire) {
      if (fire.side === side) return { refused: "own-fire" };
      if (fire.kind === "Camp") return { refused: "douse-camp" };
      if (fire.kind === "Bonfire") return { refused: "douse-bonfire" };
    } else {
      if (site.craft) return { refused: "douse-craft" };
      if (!site.linked || site.owner === side) return { refused: "douse-ground" };
    }
    const border = site.push[side] > 0 || site.neighbors.some(id => night.hexes[id].owner === side);
    const [cost, seconds] = site.owner === side ? [2, 3] : border ? [3, 5] : [4, 8];
    return { clock: "Torch", cost, windup: seconds * second, cooldown: 12 * second };
  }
  const linked = site.linked && site.owner === side;
  const hearth = night.tick >= 3 * watchTicks ? preDawnHearthMultiplier : 1;
  if (action.kind === "stoke" || action.kind === "flare") {
    if (fire?.side === side) {
      if (fire.kind === "Camp") return { refused: "camp-instead-of-watchfire" };
      if (fire.kind === "Bonfire") return { refused: "bonfire-instead-of-watchfire" };
    }
    if (!linked || fire?.kind !== "Watchfire" || fire.side !== side) return { refused: "watchfire-required" };
    if (action.kind === "flare") {
      return { clock: "Torch", cost: flareFuelCost, windup: flareWindupSeconds * second, cooldown: 10 * second };
    }
    return { clock: "Hearth", cost: 5 * hearth, windup: 8 * second, cooldown: 14 * second };
  }
  if (action.kind === "light") {
    if (!linked) return { refused: "light-link" };
    if (fire) return { refused: "occupied-fire" };
    return { clock: "Hearth", cost: 3 * hearth, windup: 4 * second, cooldown: 12 * second };
  }
  if (!linked) return { refused: "forge-link" };
  if (site.craft) return { refused: "occupied-craft" };
  if (fire?.kind === "Camp") return { refused: "forge-camp" };
  const availability = previewCraft(night, side, action.kind);
  if ("refused" in availability) return availability;
  const { first } = availability;
  return { clock: "Forge", first, cost: first ? 10 : 6, windup: 20 * second, cooldown: 24 * second };
}

export function isReadyOrder(decision: OrderDecision): decision is LegalOrder & { readiness: "ready" } {
  return !("refused" in decision) && decision.readiness === "ready";
}

/** Give the order on the current Night and return the decision used to give it. */
export function submitOrder(night: Night, side: Side, action: TargetedOrder): OrderDecision {
  const decision = evaluateOrder(night, side, action);
  if (!isReadyOrder(decision)) return decision;

  const player = night.sides[side];
  const { cost, windup, cooldown } = decision;
  const readyAt = night.tick + cooldown;
  if (decision.clock === "Guard" || action.kind === "guard") {
    player.guard = { target: action.target, readyAt };
    return decision;
  }

  const clock = player.clocks[decision.clock];
  player.fuel -= cost;
  clock.readyAt = readyAt;
  clock.tell = { ...action, start: night.tick, end: night.tick + windup, cost };
  night.nextChange = Math.min(night.nextChange, clock.tell.end);
  return decision;
}

export function order(night: Night, side: Side, action: Action) {
  return isReadyOrder(submitOrder(night, side, action));
}

export function postGuard(night: Night, side: Side, target: number) {
  return isReadyOrder(submitOrder(night, side, { kind: "guard", target }));
}

function activeCraft(night: Night, side: Side, kind: Craft) {
  return night.hexes.some(({ craft }) => craft?.side === side && craft.kind === kind && !craft.dark);
}

function scoreHearth(night: Night) {
  for (const side of sides) {
    const player = night.sides[side];
    player.controlled = night.hexes.filter(site => site.owner === side).length;
    const bonfires = night.hexes.filter(({ fire }) =>
      fire?.side === side && fire.kind === "Bonfire" && fire.darkSince === null,
    ).length;
    const awards: [Milestone, boolean][] = [
      ["12 hexes", player.controlled >= 12], ["18 hexes", player.controlled >= 18],
      ["2 Bonfires", bonfires >= 2], ["4 Bonfires", bonfires >= 4],
    ];
    for (const [milestone, earned] of awards) {
      if (earned && !player.milestones.includes(milestone)) {
        player.milestones.push(milestone);
        player.feats++;
        night.events.push({ type: "feat", side, by: milestone });
      }
    }
  }
}

function resolve(night: Night) {
  night.nextChange = Infinity;
  // Resolve both players' Hearth before Torch. Break same-tick Forge ties
  // with the Seed so command submission order never buys the premium.
  const priority = createRandom(`${night.seed}:forge:${night.tick}`).shuffle(sides);
  for (const avenue of avenues) {
    // An upstream Douse completing now can deny a Craft on this very tick.
    if (avenue === "Forge" && night.sides.some(player => player.clocks.Forge.tell?.end === night.tick)) {
      supply(night);
    }
    for (const side of avenue === "Forge" ? priority : sides) {
      const clock = night.sides[side].clocks[avenue];
      const tell = clock.tell;
      if (!tell) continue;
      if (tell.end > night.tick) {
        night.nextChange = Math.min(night.nextChange, tell.end);
        continue;
      }
      clock.tell = null;
      const terms = orderTerms(night, side, tell);
      const { kind, target } = tell;
      if ("refused" in terms) {
        night.events.push({ type: "fizzled", side, target, kind });
        continue;
      }
      const site = night.hexes[target];
      if (tell.kind === "douse") {
        const defender = side === 0 ? 1 : 0;
        if (guarded(night, defender, tell.target)) {
          const attacker = night.sides[side];
          const fine = activeCraft(night, defender, "Stone Rings") ? 4 : 2;
          attacker.fuel = Math.max(0, attacker.fuel - fine);
          night.events.push({ type: "caught", side, target, fine });
          continue;
        }
        site.fire = null;
        site.flareUntil = 0;
        site.charredUntil = night.tick + charSeconds * second;
        night.events.push({ type: "doused", side, target });
      } else if (tell.kind === "flare") {
        const duration = activeCraft(night, side, "Pitch") ? pitchFlareSeconds : flareSeconds;
        site.flareUntil = night.tick + duration * second;
        night.events.push({ type: "flared", side, target });
      } else if (tell.kind === "light" || tell.kind === "stoke") {
        const fire = tell.kind === "light" ? "Watchfire" : "Bonfire";
        site.flareUntil = 0;
        site.fire = { kind: fire, side, darkSince: null };
        night.events.push({ type: "lit", side, target, fire });
      } else {
        site.craft = { kind: tell.kind, side, dark: false };
        night.sides[side].fuel += tell.cost - terms.cost;
        night.events.push({ type: "crafted", side, target, craft: tell.kind });
        if (terms.clock === "Forge" && terms.first) {
          night.sides[side].feats++;
          night.events.push({ type: "feat", side, by: tell.kind });
        }
      }
    }
  }
  supply(night);
  scoreHearth(night);
  for (const site of night.hexes) {
    const fire = site.fire;
    if (fire?.kind === "Bonfire" && fire.darkSince !== null) {
      const collapse = fire.darkSince + graceSeconds * second;
      if (night.tick >= collapse) {
        const opponent = fire.side === 0 ? 1 : 0;
        night.sides[opponent].feats++;
        site.fire = null;
        night.events.push({ type: "collapsed", side: fire.side, target: site.id }, { type: "feat", side: opponent, by: "collapse" });
      } else night.nextChange = Math.min(night.nextChange, collapse);
    }
    if (site.charredUntil > night.tick) night.nextChange = Math.min(night.nextChange, site.charredUntil);
    if (site.flareUntil > night.tick) night.nextChange = Math.min(night.nextChange, site.flareUntil);
  }
}

// One Slice Kit step. Income is measured in twelfths of a Fuel per second.
export function step(night: Night) {
  if (night.result) return;
  night.events.length = 0;
  night.tick++;
  for (const player of night.sides) {
    player.fuel = (Math.round(player.fuel * 12 * second) + player.fuelTwelfthsPerSecond) / (12 * second);
  }
  if (night.tick === night.nextChange) resolve(night);
  if (night.tick % watchTicks === 0) {
    night.events.push({ type: "horn", watch: night.tick / watchTicks });
    for (const side of sides) {
      const held = night.hills.filter(id => night.hexes[id].owner === side);
      if (held.length >= 2) {
        night.sides[side].feats++;
        night.events.push({ type: "feat", side, by: "hills" });
      }
    }
  }
  // A Tutorial Night keeps its Horns and orders available until the checklist is done.
  if (night.tutorial) return;
  const [west, east] = night.sides;
  const won = west.feats >= winningFeats || east.feats >= winningFeats;
  if (won || night.tick === 4 * watchTicks) {
    const lead = west.feats - east.feats || west.controlled - east.controlled;
    night.result = { winner: lead > 0 ? 0 : lead < 0 ? 1 : null, reason: won ? "five Feats" : "Dawn" };
  }
}
