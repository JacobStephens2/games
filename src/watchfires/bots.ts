import { createRandom } from "../kit/seed";
import { distance } from "./ridge";
import { crafts, second, type Action, type Night, type Side, type Site } from "./rules";
import { guarded, order, postGuard, preview, watch } from "./simulation";

export const strategies = ["Sprawl", "Bonfires", "Night Raid", "The Spike", "Banked Night"] as const;
export const temperaments = [...strategies, "Rival"] as const;
export type Temperament = typeof temperaments[number];

function choose(night: Night, side: Side, style: Temperament): Action | undefined {
  const { hexes, hills } = night;
  const player = night.sides[side];
  const enemy = side === 0 ? 1 : 0;
  const random = createRandom(`${night.seed}:decide:${side}:${night.tick}`);
  const camp = hexes[player.camp];
  const active = hexes.filter(site => site.fire?.side === side && site.fire.darkSince === null);
  const fires = active.length - 1;
  const tall = active.filter(site => site.fire?.kind === "Bonfire").length;
  const towardHills = (site: Site) => {
    const nearby = hills.filter(id => distance(hexes[id], site) <= 1).length;
    return 2 * nearby - distance(hexes[hills[0]], site);
  };

  function best(kind: Action["kind"], score: (site: Site) => number) {
    let action: Action | undefined;
    let high = -Infinity;
    for (const site of hexes) {
      const move = { kind, target: site.id };
      if (!preview(night, side, move)) continue;
      const value = score(site) + random.range(0, 2);
      if (value > high) {
        high = value;
        action = move;
      }
    }
    return action;
  }

  const grow = () => best("light", site => {
    const frontier = site.neighbors.filter(id => hexes[id].owner !== side).length;
    return towardHills(site) + frontier;
  });
  const stoke = () => best("stoke", towardHills);
  const raid = () => best("douse", site => {
    if (guarded(night, enemy, site.id)) return -Infinity;
    if (!site.fire && !site.craft && !hills.includes(site.id)) return -Infinity;
    return (site.fire ? 6 : 0) + (site.craft ? 3 : 0) - distance(site, hexes[night.sides[enemy].camp]);
  });
  const forge = () => {
    const craft = crafts.find(kind => !hexes.some(site => site.craft?.side === side && site.craft.kind === kind));
    return craft && best(craft, site => -distance(site, camp));
  };
  const ready = (avenue: keyof typeof player.clocks) => player.clocks[avenue].readyAt <= night.tick;

  if (style === "Night Raid" && ready("Torch")) {
    const cut = raid();
    if (cut) return cut;
  }
  if (style === "The Spike" && ready("Forge") && (fires >= 2 || player.feats === 0)) {
    const craft = forge();
    if (craft) return craft;
  }
  if (ready("Hearth")) {
    if (style === "Bonfires" && tall < 4 && fires > tall) return stoke();
    if (fires < 5 || player.controlled < 12) return grow() ?? stoke();
  }
  if (ready("Torch") && watch(night).ticksToHorn <= 14 * second) {
    const flare = best("flare", towardHills);
    if (flare) return flare;
  }
  const established = fires >= 5 || (style === "Bonfires" && fires >= 3 && tall >= 2 && player.fuel >= 18);
  if (established && ready("Forge")) {
    return forge() ?? (ready("Hearth") ? stoke() ?? grow() : raid());
  }
}

export function createBot(seed: string, side: Side, practice?: Temperament) {
  const choice = practice ?? createRandom(`${seed}:temperament:${side}`).pick(temperaments);
  return {
    /** This side's hidden Camp pick. Practice changes the Temperament, never the opening. */
    firstSpark(candidates: readonly number[]) {
      return createRandom(`${seed}:first-spark:${side}`).pick(candidates);
    },
    play(night: Night) {
      if (night.result || night.tick % (4 * second) !== 0) return;
      if (choice === "Banked Night" && watch(night).number < 4) return;
      const player = night.sides[side];
      if (choice === "Rival") {
        const enemy = side === 0 ? 1 : 0;
        const { Torch, Forge, Hearth } = night.sides[enemy].clocks;
        if (Torch.tell?.kind === "douse") postGuard(night, side, Torch.tell.target);
        const target = Forge.tell?.target ?? Hearth.tell?.target;
        if (target !== undefined && !guarded(night, enemy, target) &&
            order(night, side, { kind: "douse", target })) return;
      }
      const anchor = night.hexes.find(site => site.fire?.side === side &&
        site.owner === side && distance(site, night.hexes[player.camp]) === 2);
      if (anchor && !player.guard) postGuard(night, side, anchor.id);
      const action = choose(night, side, choice);
      if (action) order(night, side, action);
    },
    temperament(night: Night) {
      return night.result ? choice : practice ?? null;
    },
  };
}
