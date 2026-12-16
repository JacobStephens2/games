import { expect, test } from "vitest";
import { createBot, temperaments } from "./bots";
import { crafts, second, type Action, type Night, type Side } from "./rules";
import { createRidge, distance } from "./ridge";
import { createNight, order, postGuard, preview, step, watch } from "./simulation";

type Style = "forge rush" | "grow first" | "balanced";
/** A quick player: acts the moment a clock is ready and Guards any Douse it sees coming. */
function human(night: Night, side: Side, style: Style) {
  const p = night.sides[side];
  const tell = night.sides[1 - side].clocks.Torch.tell;
  if (tell?.kind === "douse") postGuard(night, side, tell.target);
  const ready = (a: keyof typeof p.clocks) => p.clocks[a].readyAt <= night.tick;
  const hexes = night.hexes;
  const hillScore = (id: number) => 2 * night.hills.filter(h => distance(hexes[h], hexes[id]) <= 1).length - distance(hexes[night.hills[0]], hexes[id]);
  const best = (kind: Action["kind"], score: (id: number) => number) => {
    let move: Action | undefined; let high = -Infinity;
    for (const site of hexes) { const m = { kind, target: site.id }; if ("refused" in preview(night, side, m)) continue; const v = score(site.id); if (v > high) { high = v; move = m; } }
    return move;
  };
  const fires = hexes.filter(s => s.fire?.side === side && s.fire.kind === "Watchfire").length;
  const forgeOk = style === "forge rush" || (style === "balanced" ? fires >= 2 : p.controlled >= 12);
  if (forgeOk && ready("Forge")) {
    const craft = crafts.find(k => !hexes.some(s => s.craft?.kind === k));
    const m = craft && best(craft, id => -distance(hexes[id], hexes[p.camp]));
    if (m && order(night, side, m)) return;
  }
  if (ready("Hearth")) {
    const bon = hexes.filter(s => s.fire?.side === side && s.fire.kind === "Bonfire").length;
    const m = (p.controlled >= 12 && bon < 2 && fires > 0 ? best("stoke", hillScore) : undefined)
      ?? best("light", id => hillScore(id) + hexes[id].neighbors.filter(n => hexes[n].owner !== side).length);
    if (m) order(night, side, m);
  }
  if (ready("Torch") && watch(night).ticksToHorn <= 14 * second) {
    const m = best("flare", hillScore); if (m) order(night, side, m);
  }
}

/** Each vying Temperament against each quick-player style, over the same Seeds. */
function challenge(seeds: number) {
  return temperaments.map(temperament => {
    let playerWins = 0, ticks = 0, nights = 0;
    for (const style of ["forge rush", "grow first", "balanced"] as Style[]) {
      for (let i = 0; i < seeds; i++) {
        const seed = `challenge-${i}`;
        const { candidates } = createRidge(seed);
        const bot = createBot(seed, 1, temperament, { vie: true });
        const night = createNight(seed, [candidates[0][0], bot.firstSpark(candidates[1])]);
        while (!night.result) {
          bot.play(night);
          human(night, 0, style);
          step(night);
        }
        if (night.result.winner === 0) playerWins++;
        ticks += night.tick;
        nights++;
      }
    }
    return { temperament, playerWins: playerWins / nights, seconds: ticks / nights / second };
  });
}

test("the rival vies for the win against a quick player: no Temperament is a walkover (#208)", () => {
  for (const { temperament, playerWins, seconds } of challenge(20)) {
    expect(playerWins, temperament).toBeLessThanOrEqual(0.75);
    // A quick player used to close the Night out inside two minutes; it now runs past the first Horn.
    expect(seconds, temperament).toBeGreaterThan(90);
  }
}, 120_000);
