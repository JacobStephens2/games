import { createRandom } from "../kit/seed";
import { distance } from "./ridge";
import { crafts, second, type Action, type Night, type Side, type Site } from "./rules";
import { guarded, order, postGuard, preview, watch } from "./simulation";

export const strategies = ["Sprawl", "Bonfires", "Night Raid", "The Spike", "Banked Night"] as const;
export const temperaments = [...strategies, "The Mirror"] as const;
export type Temperament = typeof temperaments[number];

/** The Tutorial Night starts with a Camp, then lights a sheltered Link to one Douse target. */
export function createTutorialRival() {
  // Column 6, hex 2 sits beside the Camp at 34. From there the rival can Light column 5, hex 2.
  const watchfires = [29, 23];
  let next = 0;
  return {
    play(night: Night) {
      const target = watchfires[next];
      if (target !== undefined && order(night, 1, { kind: "light", target })) next++;
    },
  };
}

function choose(night: Night, side: Side, style: Temperament, vie: boolean): Action | undefined {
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

  function best(kind: Action["kind"], score: (site: Site, windup: number) => number) {
    let action: Action | undefined;
    let high = -Infinity;
    for (const site of hexes) {
      const move = { kind, target: site.id };
      const terms = preview(night, side, move);
      if ("refused" in terms) continue;
      const value = score(site, terms.windup) + random.range(0, 2);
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
  // A player Guards any Douse they see coming, so a vying rival strikes only while their Guard is
  // busy elsewhere and cannot be re-posted before the Douse lands.
  const guardFree = night.sides[enemy].guard?.readyAt ?? 0;
  const raid = () => best("douse", (site, windup) => {
    if (guarded(night, enemy, site.id)) return -Infinity;
    if (vie && guardFree <= night.tick + windup) return -Infinity;
    if (!site.fire && !site.craft && !hills.includes(site.id)) return -Infinity;
    return (site.fire ? 6 : 0) + (site.craft ? 3 : 0) - distance(site, hexes[night.sides[enemy].camp]);
  });
  const forge = () => {
    // A vying rival builds only the Crafts still worth a Feat.
    const craft = crafts.find(kind => !hexes.some(site => (vie || site.craft?.side === side) && site.craft?.kind === kind));
    return craft && best(craft, site => -distance(site, camp));
  };
  const ready = (avenue: keyof typeof player.clocks) => player.clocks[avenue].readyAt <= night.tick;

  const rival = night.sides[enemy];
  const unclaimed = crafts.filter(kind => !hexes.some(site => site.craft?.kind === kind));
  const kind = unclaimed.find(craft => craft !== rival.clocks.Forge.tell?.kind);
  // It gives the player a human reaction time before racing the first Craft. Banked Night races
  // only once the player starts forging, and otherwise keeps its Fuel for Watch 4.
  const racing = rival.clocks.Forge.tell !== null || hexes.some(site => site.craft?.side === enemy);
  if (vie && kind && night.tick >= 3 * second && (style !== "Banked Night" || racing)) {
    if (ready("Forge") && player.fuel >= 10) {
      const build = best(kind, site => -distance(site, camp));
      if (build) return build;
    }
  }
  // Before Watch 4 Banked Night plays thin: two Watchfires for its Link, a Flare for the Hills,
  // and the rest banked, unless the player reaches match point first.
  if (style === "Banked Night" && watch(night).number < 4 && rival.feats < 3) {
    if (ready("Hearth") && fires < 2) return grow();
    if (ready("Torch") && watch(night).ticksToHorn <= 14 * second) return best("flare", towardHills);
    return undefined;
  }
  if (vie && ready("Torch") && rival.feats >= 3) {
    const cut = raid();
    if (cut) return cut;
  }
  if (vie && ready("Hearth") && player.controlled >= 12 && tall < 2 && fires > tall) {
    const bonfire = stoke();
    if (bonfire) return bonfire;
  }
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

/**
 * A Temperament bot. `vie` makes it read its opponent and contest the player's winning lines;
 * the balance tournament leaves it off so each Temperament plays its pure line against the others.
 */
export function createBot(seed: string, side: Side, practice?: Temperament, { vie = false } = {}) {
  const choice = practice ?? createRandom(`${seed}:temperament:${side}`).pick(temperaments);
  return {
    /** This side's hidden Camp pick. Practice changes the Temperament, never the opening. */
    firstSpark(candidates: readonly number[]) {
      return createRandom(`${seed}:first-spark:${side}`).pick(candidates);
    },
    play(night: Night) {
      // A rival vying with the player reads the ridge every second, as quickly as a player can.
      if (night.result || night.tick % ((vie ? 1 : 4) * second) !== 0) return;
      const player = night.sides[side];
      if (choice === "The Mirror") {
        const enemy = side === 0 ? 1 : 0;
        const { Torch, Forge } = night.sides[enemy].clocks;
        if (Torch.tell?.kind === "douse") postGuard(night, side, Torch.tell.target);
        // Charring the hex under the player's Craft fizzles it before it can earn a Feat.
        const target = Forge.tell?.target;
        if (target !== undefined && !guarded(night, enemy, target) &&
            order(night, side, { kind: "douse", target })) return;
      }
      const anchor = night.hexes.find(site => site.fire?.side === side &&
        site.owner === side && distance(site, night.hexes[player.camp]) === 2);
      if (anchor && !player.guard) postGuard(night, side, anchor.id);
      const action = choose(night, side, choice, vie);
      if (action) order(night, side, action);
    },
    temperament(night: Night) {
      return night.result ? choice : practice ?? null;
    },
  };
}
