import { expect, test } from "vitest";
import { createRidge } from "./ridge";
import type { Night, Side } from "./rules";
import { createNight, order, postGuard, preview, step, submitOrder, watch, type Refused, type TargetedOrder } from "./simulation";

test("submission rechecks a ready preview after another order spends the Fuel and starts the clock", () => {
  const night = createNight("gold");
  const first = { kind: "light", target: 5 } as const;
  const second = { kind: "light", target: 1 } as const;
  night.sides[0].fuel = 3;
  const before = structuredClone(night);
  const ready = { clock: "Hearth", wait: 0, cost: 3, windup: 240, cooldown: 720, readiness: "ready" };
  expect(preview(night, 0, first)).toMatchObject(ready);
  expect(preview(night, 0, second)).toMatchObject(ready);
  expect(night).toEqual(before);

  expect(submitOrder(night, 0, first)).toMatchObject(ready);
  expect(night.sides[0].fuel).toBe(0);
  expect(night.sides[0].clocks.Hearth).toEqual({
    readyAt: 720, tell: { ...first, start: 0, end: 240, cost: 3 },
  });
  const after = structuredClone(night);
  const blocked = { ...ready, readiness: "cooldown", wait: 720, availableFuel: 0 };
  expect(preview(night, 0, second)).toMatchObject(blocked);
  expect(submitOrder(night, 0, second)).toMatchObject(blocked);
  expect(night).toEqual(after);
});

test("an Avenue opens on its ready tick", () => {
  const night = createNight("gold");
  expect(order(night, 0, { kind: "light", target: 5 })).toBe(true);
  ticks(night, 719);
  const stoke = { kind: "stoke", target: 5 } as const;

  const before = structuredClone(night);
  const busy = { clock: "Hearth", readiness: "cooldown", wait: 1 };
  expect(preview(night, 0, stoke)).toMatchObject(busy);
  expect(submitOrder(night, 0, stoke)).toMatchObject(busy);
  expect(night).toEqual(before);

  step(night);
  const ready = { clock: "Hearth", readiness: "ready", wait: 0 };
  expect(preview(night, 0, stoke)).toMatchObject(ready);
  expect(submitOrder(night, 0, stoke)).toMatchObject(ready);
});

test("refusals take precedence over readiness and leave the Night untouched", () => {
  const night = createNight("gold");
  const camp = { kind: "light", target: 0 } as const;
  night.sides[0].fuel = 0;
  night.sides[0].clocks.Hearth.readyAt = 720;
  const check = (expected: Refused, side: Side = 0, action: TargetedOrder = camp) => {
    const before = structuredClone(night);
    expect(preview(night, side, action)).toEqual(expected);
    expect(submitOrder(night, side, action)).toEqual(expected);
    expect(night).toEqual(before);
  };

  check({ refused: "invalid-order" }, 0, { kind: "light", target: -1 });
  check({ refused: "invalid-order" }, 2 as Side);
  check({ refused: "occupied-fire" });
  check({ refused: "guard-ground" }, 1, { kind: "guard", target: 0 });
  night.hexes[camp.target].charredUntil = 60;
  check({ refused: "charred", ticks: 60 });
  night.result = { winner: null, reason: "Dawn" };
  check({ refused: "night-ended" });
});

test("targeted submission refuses the bare Craft name accepted by the Forge lookup", () => {
  const night = createNight("gold");
  const before = structuredClone(night);
  expect(preview(night, 0, "Bellows")).toEqual({ first: true });
  expect(submitOrder(night, 0, "Bellows" as unknown as TargetedOrder)).toEqual({ refused: "invalid-order" });
  expect(night).toEqual(before);
});

test("a Guard preview and submission report that Dawn has ended the Night", () => {
  const night = createNight("gold");
  while (!night.result) step(night);

  const target = night.sides[0].camp;
  expect(night.hexes[target].owner).toBe(0);
  const action = { kind: "guard", target } as const;
  const before = structuredClone(night);
  expect(preview(night, 0, action)).toEqual({ refused: "night-ended" });
  expect(submitOrder(night, 0, action)).toEqual({ refused: "night-ended" });
  expect(night).toEqual(before);
});

test("First Spark offers seeded, mirrored Camp picks around three central Beacon Hills", () => {
  const ridge = createRidge("sundown");
  expect(createRidge("sundown")).toEqual(ridge);
  expect(createRidge("blue")).not.toEqual(ridge);
  expect(ridge.hexes).toHaveLength(37);
  expect(new Set(ridge.hills).size).toBe(3);
  for (const id of ridge.hills) {
    const { q, r } = ridge.hexes[id];
    expect(Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r))).toBeLessThanOrEqual(1);
  }
  const [west, east] = ridge.candidates;
  expect(new Set(west).size).toBe(3);
  expect(east).toHaveLength(west.length);
  west.forEach((id, i) => {
    const a = ridge.hexes[id];
    const b = ridge.hexes[east[i]];
    expect([a.q, b.q, a.r + b.r]).toEqual([-3, 3, 0]);
  });
});

function ticks(night: Night, count: number) {
  for (let i = 0; i < count; i++) step(night);
}

test("First Spark reveals both legal picks together and Camps supply Fuel at 60Hz", () => {
  expect(() => createNight("gold", [1, 36])).toThrow();
  const night = createNight("gold", [2, 36]);
  expect(night.sides.map(side => side.camp)).toEqual([2, 36]);
  for (const id of night.hexes[2].neighbors) {
    expect(night.hexes[id]).toMatchObject({ owner: 0, linked: true });
  }
  ticks(night, 360);
  expect(night.tick).toBe(360);
  expect(night.sides.map(side => side.fuel)).toEqual([11, 11]);
});

test("a Hearth tell spends Fuel up front, lights on time and expands the Camp's Link", () => {
  const night = createNight("gold");
  const west = night.sides[0];
  expect(order(night, 0, { kind: "light", target: 11 })).toBe(false);
  expect(order(night, 0, { kind: "light", target: 5 })).toBe(true);
  expect(west.clocks.Hearth).toMatchObject({
    readyAt: 12 * 60, tell: { target: 5, start: 0, end: 4 * 60 },
  });
  expect(west.fuel).toBe(7);
  ticks(night, 239);
  expect(night.hexes[5].fire).toBeNull();
  step(night);
  expect(night.hexes[5].fire).toMatchObject({ kind: "Watchfire", side: 0 });
  expect(night.hexes[11]).toMatchObject({ owner: 0, linked: true });
  expect(order(night, 0, { kind: "light", target: 11 })).toBe(false);
  ticks(night, 480);
  expect(order(night, 0, { kind: "light", target: 11 })).toBe(true);
});

function at(night: Night, q: number, r: number) {
  return night.hexes.find(hex => hex.q === q && hex.r === r)!;
}

function light(night: Night, side: Side, q: number, r: number) {
  const target = at(night, q, r).id;
  expect(order(night, side, { kind: "light", target })).toBe(true);
  ticks(night, 12 * 60);
  expect(night.hexes[target].fire?.side).toBe(side);
}

test("two Watchfires cannot stack against one, and a stoked Bonfire wins the tie", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  light(night, 0, 0, -1);
  light(night, 1, 2, 0);
  light(night, 1, 1, 0);
  const hill = at(night, 0, 0);
  expect(hill.push).toEqual([2, 2]);
  expect(hill.owner).toBeNull();
  const stoke = { kind: "stoke", target: at(night, 1, 0).id } as const;
  expect(preview(night, 1, stoke)).toMatchObject({ windup: 8 * 60, cost: 5 });
  expect(order(night, 1, stoke)).toBe(true);
  ticks(night, 8 * 60);
  expect(hill.owner).toBe(1);
});

test("Watchfire push loses one step exactly five hexes from Camp", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  light(night, 0, 0, -1);
  light(night, 0, 1, -2);
  expect(at(night, 2, -3).push[0]).toBe(2);
  light(night, 0, 2, -3);
  expect(at(night, 3, -3).push[0]).toBe(1);
});

test("Torch quenches an empty Link for precisely 15s and leaves sheltered ground alone", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  const link = at(night, -1, 0);
  const cut = { kind: "douse", target: link.id } as const;
  expect(preview(night, 1, { kind: "douse", target: 5 })).toEqual({ refused: "sheltered" });
  expect(preview(night, 1, cut)).toMatchObject({ cost: 4, windup: 8 * 60 });
  expect(order(night, 1, cut)).toBe(true);
  ticks(night, 479);
  expect(link.linked).toBe(true);
  step(night);
  expect(link).toMatchObject({ owner: null, linked: false, charredUntil: 35 * 60 });
  ticks(night, 899);
  expect(order(night, 0, { kind: "light", target: link.id })).toBe(false);
  step(night);
  expect(link).toMatchObject({ owner: 0, linked: true });
  expect(order(night, 0, { kind: "light", target: link.id })).toBe(true);
});

test("Home-Ground Douse follows a contested border into a Flare and back", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  light(night, 1, 2, 0);
  const west = at(night, 0, 0);
  const east = at(night, 1, 0);
  order(night, 0, { kind: "light", target: west.id });
  order(night, 1, { kind: "light", target: east.id });
  ticks(night, 4 * 60);
  const cut = { kind: "douse", target: west.id } as const;
  expect(preview(night, 1, cut)).toMatchObject({ windup: 5 * 60, cost: 3 });
  expect(order(night, 1, { kind: "flare", target: east.id })).toBe(true);
  ticks(night, 3 * 60);
  expect(west.push[1]).toBe(4);
  expect(preview(night, 1, cut)).toMatchObject({ windup: 3 * 60, cost: 2 });
  ticks(night, 12 * 60);
  expect(west.push[1]).toBe(2);
  expect(preview(night, 1, cut)).toMatchObject({ windup: 5 * 60, cost: 3 });
});

test("a Flare doubles Push on a neighboring hex without reaching farther", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  const fire = at(night, -2, 0);
  const neighbor = at(night, -1, 0);
  const beyond = at(night, 0, 0);
  expect(neighbor.push[0]).toBe(2);
  expect(beyond.push[0]).toBe(0);
  expect(order(night, 0, { kind: "flare", target: fire.id })).toBe(true);
  ticks(night, 3 * 60);
  expect(neighbor.push[0]).toBe(4);
  expect(beyond.push[0]).toBe(0);
});

test("Flare adds to Push on the Watchfire's own hex while retaining its home advantage", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  const fire = at(night, -2, 0);
  const before = fire.push[0];
  expect(before).toBe(3);
  expect(order(night, 0, { kind: "flare", target: fire.id })).toBe(true);
  ticks(night, 3 * 60);
  expect(fire.push[0]).toBe(5);
});

function severBonfire() {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  light(night, 0, 0, 0);
  const peak = at(night, 0, 0);
  expect(order(night, 0, { kind: "stoke", target: peak.id })).toBe(true);
  ticks(night, 8 * 60);
  expect(preview(night, 1, { kind: "douse", target: peak.id })).toEqual({ refused: "douse-bonfire" });
  expect(preview(night, 0, { kind: "flare", target: peak.id })).toEqual({ refused: "bonfire-instead-of-watchfire" });
  expect(order(night, 1, { kind: "douse", target: at(night, -1, 0).id })).toBe(true);
  ticks(night, 8 * 60);
  return { night, peak };
}

test("a Charred Watchfire cuts off the Bonfire's push and income, then collapse awards a Torch Feat", () => {
  const { night, peak } = severBonfire();
  expect(peak.linked).toBe(false);
  expect(peak.fire?.darkSince).toBe(night.tick);
  expect(at(night, 1, 0).push[0]).toBe(0);
  const fuel = night.sides[0].fuel;
  ticks(night, 599);
  expect(peak.fire?.kind).toBe("Bonfire");
  expect(night.sides[1].feats).toBe(0);
  step(night);
  expect(night.sides[0].fuel - fuel).toBeCloseTo(2.5);
  expect(peak.fire).toBeNull();
  expect(night.sides[1].feats).toBe(1);
});

test("a bypass restores a Dark Bonfire inside its grace window", () => {
  const { night, peak } = severBonfire();
  ticks(night, 359);
  expect(order(night, 0, { kind: "light", target: at(night, -2, 1).id })).toBe(true);
  ticks(night, 240);
  expect(peak.fire?.darkSince).toBeNull();
  ticks(night, 600);
  expect(peak.fire?.kind).toBe("Bonfire");
  expect(night.sides[1].feats).toBe(0);
});

test("the one Guard can move after 10s and catch a Douse mid-tell on an adjacent Link", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  const attacker = night.sides[1];
  const link = at(night, -1, 0);
  expect(postGuard(night, 0, 36)).toBe(false);
  expect(postGuard(night, 0, 0)).toBe(true);
  ticks(night, 5 * 60);
  expect(order(night, 1, { kind: "douse", target: link.id })).toBe(true);
  ticks(night, 299);
  expect(postGuard(night, 0, 5)).toBe(false);
  step(night);
  expect(postGuard(night, 0, 5)).toBe(true);
  const fuel = attacker.fuel;
  ticks(night, 180);
  expect(link.charredUntil).toBe(0);
  expect(attacker.fuel).toBeCloseTo(fuel + 0.5 - 2);
});

test("Forge reserves the premium, then refunds the runner-up when the first Bellows completes", () => {
  const night = createNight("gold");
  const bellows = { kind: "Bellows", target: 5 } as const;
  const second = { kind: "Bellows", target: 31 } as const;
  expect(preview(night, 0, bellows)).toMatchObject({ clock: "Forge", first: true, cost: 10, windup: 1200 });
  expect(order(night, 0, bellows)).toBe(true);
  expect(order(night, 0, { kind: "light", target: 1 })).toBe(false);
  ticks(night, 60);
  expect(order(night, 1, second)).toBe(true);
  ticks(night, 1139);
  expect(night.sides[0].feats).toBe(0);
  step(night);
  expect(night.hexes[5].craft).toMatchObject({ kind: "Bellows", side: 0, dark: false });
  expect(night.sides[0].feats).toBe(1);
  expect(preview(night, 0, { kind: "Bellows", target: 1 })).toEqual({ refused: "craft-built" });
  expect(preview(night, 1, second)).toMatchObject({ cost: 6 });
  ticks(night, 60);
  expect(night.sides[1].feats).toBe(0);
  expect(night.sides[1].fuel).toBeCloseTo(7.5);
});

test("cut Bellows stay on the map, suspend their Fuel bonus and recover with the Link", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  const site = at(night, -1, 0);
  expect(order(night, 0, { kind: "Bellows", target: site.id })).toBe(true);
  ticks(night, 1200);
  const cut = { kind: "douse", target: site.id } as const;
  expect(order(night, 1, cut)).toBe(true);
  ticks(night, 480);
  expect(site.craft).toEqual({ kind: "Bellows", side: 0, dark: true });
  const fuel = night.sides[0].fuel;
  ticks(night, 900);
  expect(night.sides[0].fuel - fuel).toBeCloseTo(3.75);
  expect(site.craft?.dark).toBe(false);
  ticks(night, 720);
  expect(night.sides[0].fuel - fuel).toBeCloseTo(7.75);
});

test("Stone Rings raise a Guard fine and Pitch sustains a Flare", () => {
  const night = createNight("gold");
  expect(order(night, 0, { kind: "Stone Rings", target: 5 })).toBe(true);
  expect(order(night, 1, { kind: "Pitch", target: 31 })).toBe(true);
  ticks(night, 20 * 60);
  light(night, 0, -2, 0);
  light(night, 1, 2, 0);
  ticks(night, 12 * 60);
  const link = at(night, -1, 0);
  expect(postGuard(night, 0, link.id)).toBe(true);
  expect(order(night, 1, { kind: "douse", target: link.id })).toBe(true);
  const fuel = night.sides[1].fuel;
  ticks(night, 12 * 60);
  expect(night.sides[1].fuel).toBeCloseTo(fuel + 3 - 4);
  expect(order(night, 1, { kind: "flare", target: 31 })).toBe(true);
  ticks(night, 15 * 60);
  expect(at(night, 1, 0).push[1]).toBe(4);
  ticks(night, 6 * 60);
  expect(at(night, 1, 0).push[1]).toBe(2);
});

test("Hearth awards 12 and 18 controlled hexes once, lifting shelter at two Feats", () => {
  const night = createNight("gold");
  const west = night.sides[0];
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  expect(west.feats).toBe(0);
  light(night, 0, 0, 0);
  expect(west.feats).toBe(1);
  const cut = { kind: "douse", target: 5 } as const;
  expect(preview(night, 1, cut)).toEqual({ refused: "sheltered" });
  light(night, 0, -1, 1);
  light(night, 0, -1, 2);
  expect(west.controlled).toBe(18);
  expect(west.feats).toBe(2);
  expect(order(night, 1, cut)).toBe(true);
  ticks(night, 8 * 60);
  expect(west.controlled).toBeLessThan(18);
  expect(west.feats).toBe(2);
  ticks(night, 15 * 60);
  expect(west.controlled).toBe(18);
  expect(west.feats).toBe(2);
});

test("only the second and fourth active Bonfires earn Hearth Feats", () => {
  const night = createNight("gold");
  const ring = [[-2, 0], [-3, 1], [-2, -1], [-2, 1]];
  for (const [q, r] of ring) light(night, 0, q, r);
  const before = night.sides[0].feats;
  for (const [index, [q, r]] of ring.entries()) {
    expect(order(night, 0, { kind: "stoke", target: at(night, q, r).id })).toBe(true);
    ticks(night, 14 * 60);
    expect(night.sides[0].feats - before).toBe([0, 1, 1, 2][index]);
  }
});

test("each Horn warns 10s ahead but scores the actual Beacon Hill majority at the bell", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  ticks(night, 56 * 60 - 1);
  expect(watch(night).warning).toBe(false);
  step(night);
  expect(watch(night)).toMatchObject({ number: 1, warning: true, ticksToHorn: 600 });
  expect(order(night, 0, { kind: "light", target: at(night, 0, 0).id })).toBe(true);
  ticks(night, 599);
  expect(night.sides[0].feats).toBe(1);
  step(night);
  expect(night.sides[0].feats).toBe(2);
  expect(watch(night)).toMatchObject({ number: 2, warning: false });
  ticks(night, 90 * 60);
  expect(night.sides[0].feats).toBe(3);
});

test("the third Horn announces Pre-Dawn before doubling only new Hearth spending", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  ticks(night, 248 * 60);
  expect(watch(night)).toMatchObject({ number: 3, preDawnWarning: true });
  const stoke = { kind: "stoke", target: 5 } as const;
  const lightEast = { kind: "light", target: 31 } as const;
  expect(preview(night, 0, stoke)).toMatchObject({ cost: 5 });
  ticks(night, 599);
  expect(order(night, 0, { kind: "light", target: 1 })).toBe(true);
  const fuel = night.sides[0].fuel;
  step(night);
  expect(watch(night)).toMatchObject({ number: 4, preDawnWarning: false });
  expect(preview(night, 0, stoke)).toMatchObject({ cost: 10 });
  expect(preview(night, 1, lightEast)).toMatchObject({ cost: 6 });
  expect(preview(night, 0, { kind: "flare", target: 5 })).toMatchObject({ cost: 2 });
  ticks(night, 239);
  expect(night.hexes[1].fire?.kind).toBe("Watchfire");
  expect(night.sides[0].fuel).toBeCloseTo(fuel + 1);
});

test("a fifth Feat ends play on the completion tick and freezes both sides", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  light(night, 0, 0, 0);
  for (const [target, kind] of [[5, "Bellows"], [1, "Pitch"]] as const) {
    expect(order(night, 0, { kind, target })).toBe(true);
    ticks(night, 24 * 60);
  }
  expect(order(night, 0, { kind: "Stone Rings", target: 4 })).toBe(true);
  ticks(night, 1199);
  expect(night.sides[0].feats).toBe(4);
  expect(night.result).toBeNull();
  step(night);
  expect(night.sides[0].feats).toBe(5);
  expect(night.result).toEqual({ winner: 0, reason: "five Feats" });
  expect(order(night, 1, { kind: "light", target: 31 })).toBe(false);
  expect(postGuard(night, 0, 5)).toBe(false);
  step(night);
  expect(night.tick).toBe(104 * 60);
});

test.each([
  { opening: "draw", winner: null },
  { opening: "hex lead", winner: 0 },
  { opening: "Feat lead", winner: 1 },
])("Dawn counts Feats, then controlled hexes ($opening)", ({ opening, winner }) => {
  const night = createNight("gold");
  if (opening !== "draw") order(night, 0, { kind: "light", target: 5 });
  if (opening === "Feat lead") order(night, 1, { kind: "Pitch", target: 31 });
  ticks(night, 21599);
  expect(night.result).toBeNull();
  step(night);
  expect(night.result).toEqual({ reason: "Dawn", winner });
});

test("a Watchfire reconnected during supply resolution resumes producing", () => {
  const night = createNight("watchfires-61");
  for (const [west, east] of [[7, 29], [12, 23], [18, 16], [11, 10]]) {
    expect(order(night, 0, { kind: "light", target: west })).toBe(true);
    expect(order(night, 1, { kind: "light", target: east })).toBe(true);
    ticks(night, 14 * 60);
  }
  expect(order(night, 0, { kind: "stoke", target: 12 })).toBe(true);
  expect(order(night, 1, { kind: "stoke", target: 10 })).toBe(true);
  ticks(night, 14 * 60);
  expect(order(night, 0, { kind: "stoke", target: 18 })).toBe(true);
  ticks(night, 14 * 60);
  expect(order(night, 0, { kind: "douse", target: 16 })).toBe(true);
  ticks(night, 8 * 60);
  expect(night.hexes[11]).toMatchObject({
    owner: 0, linked: true, fire: { kind: "Watchfire", darkSince: null },
  });
});

test("Forge checks the Link after a simultaneous upstream Douse", () => {
  const night = createNight("gold");
  for (const target of [5, 11]) {
    expect(order(night, 0, { kind: "light", target })).toBe(true);
    ticks(night, 12 * 60);
  }
  expect(order(night, 0, { kind: "Bellows", target: 18 })).toBe(true);
  ticks(night, 12 * 60);
  expect(order(night, 1, { kind: "douse", target: 11 })).toBe(true);
  ticks(night, 8 * 60);
  expect(night.hexes[18].linked).toBe(false);
  expect(night.hexes[18].craft).toBeNull();
  expect(night.sides[0].feats).toBe(0);
});

test("a Craft without a Watchfire occupies its Link hex", () => {
  const night = createNight("gold");
  expect(order(night, 0, { kind: "light", target: 5 })).toBe(true);
  ticks(night, 24 * 60);
  expect(order(night, 0, { kind: "Bellows", target: 11 })).toBe(true);
  ticks(night, 20 * 60);
  expect(night.hexes[11]).toMatchObject({
    fire: null, linked: true, craft: { kind: "Bellows", dark: false },
  });
  expect(preview(night, 1, { kind: "douse", target: 11 })).toEqual({ refused: "douse-craft" });
});

test("simultaneous Forge completions award a single premium independent of order submission", () => {
  function race(sides: Side[]) {
    const night = createNight("gold");
    for (const side of sides) {
      expect(order(night, side, { kind: "Pitch", target: side === 0 ? 5 : 31 })).toBe(true);
    }
    ticks(night, 1200);
    return night.sides;
  }
  const players = race([0, 1]);
  expect(race([1, 0])).toEqual(players);
  expect(players.map(player => player.feats).sort()).toEqual([0, 1]);
  const first = players.find(player => player.feats === 1)!;
  const second = players.find(player => player.feats === 0)!;
  expect(second.fuel - first.fuel).toBeCloseTo(4);
});

test("a step reports what it resolved, and only that step's events", () => {
  const night = createNight("gold");
  expect(night.events).toEqual([]);
  expect(order(night, 0, { kind: "light", target: 5 })).toBe(true);
  ticks(night, 239);
  expect(night.events).toEqual([]);
  step(night);
  expect(night.events).toEqual([{ type: "lit", side: 0, target: 5, fire: "Watchfire" }]);
  step(night);
  expect(night.events).toEqual([]);
});

test("a caught Douse, a quenched Link and a tell that lost its ground each report once", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  const link = at(night, -1, 0);
  expect(postGuard(night, 0, link.id)).toBe(true);
  expect(order(night, 1, { kind: "douse", target: link.id })).toBe(true);
  ticks(night, 8 * 60);
  expect(night.events).toEqual([{ type: "caught", side: 1, target: link.id, fine: 2 }]);
  ticks(night, 4 * 60);
  expect(postGuard(night, 0, night.sides[0].camp)).toBe(true);
  expect(order(night, 1, { kind: "douse", target: link.id })).toBe(true);
  ticks(night, 5 * 60);
  // The Link is cut while this Watchfire is still catching, so its Fuel is spent for nothing.
  expect(order(night, 0, { kind: "light", target: link.id })).toBe(true);
  ticks(night, 3 * 60);
  expect(night.events).toEqual([{ type: "doused", side: 1, target: link.id }]);
  ticks(night, 60);
  expect(night.events).toEqual([{ type: "fizzled", side: 0, target: link.id, kind: "light" }]);
});

test("every Feat names its path, and each Horn sounds once at the bell", () => {
  const night = createNight("gold");
  expect(order(night, 0, { kind: "Bellows", target: 5 })).toBe(true);
  ticks(night, 20 * 60);
  expect(night.events).toEqual([
    { type: "crafted", side: 0, target: 5, craft: "Bellows" },
    { type: "feat", side: 0, by: "Bellows" },
  ]);
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  expect(order(night, 0, { kind: "light", target: at(night, 0, 0).id })).toBe(true);
  ticks(night, 4 * 60);
  expect(night.events).toEqual([
    { type: "lit", side: 0, target: at(night, 0, 0).id, fire: "Watchfire" },
    { type: "feat", side: 0, by: "12 hexes" },
  ]);
  ticks(night, 90 * 60 - night.tick - 1);
  expect(night.events).toEqual([]);
  step(night);
  expect(night.events).toEqual([{ type: "horn", watch: 1 }, { type: "feat", side: 0, by: "hills" }]);
});

test("a Tutorial Night still takes orders and sounds Horns after five Feats and Dawn", () => {
  const night = createNight("gold", undefined, { tutorial: true });
  expect(order(night, 0, { kind: "Bellows", target: 5 })).toBe(true);
  ticks(night, 20 * 60);
  light(night, 0, -2, 0);
  light(night, 0, -1, 0);
  light(night, 0, 0, 0);
  ticks(night, 270 * 60 - night.tick);
  expect(night.sides[0].feats).toBe(5);
  expect(night.result).toBeNull();

  ticks(night, 180 * 60);
  expect(night.events).toContainEqual({ type: "horn", watch: 5 });
  expect(watch(night).ticksToHorn).toBe(90 * 60);
  expect(postGuard(night, 0, 5)).toBe(true);
});

test("a starved Bonfire reports its collapse and the rival's Torch Feat", () => {
  const { night, peak } = severBonfire();
  expect(night.events).toEqual([{ type: "doused", side: 1, target: at(night, -1, 0).id }]);
  ticks(night, 600);
  expect(night.events).toEqual([
    { type: "collapsed", side: 0, target: peak.id },
    { type: "feat", side: 1, by: "collapse" },
  ]);
});

test("a Flare reports its surge", () => {
  const night = createNight("gold");
  light(night, 0, -2, 0);
  expect(order(night, 0, { kind: "flare", target: 5 })).toBe(true);
  ticks(night, 3 * 60);
  expect(night.events).toEqual([{ type: "flared", side: 0, target: 5 }]);
});

test("the Night counts the Watches each Horn has ended", () => {
  const night = createNight("gold");
  expect(watch(night).survived).toBe(0);
  ticks(night, 90 * 60);
  expect(watch(night).survived).toBe(1);
  ticks(night, 270 * 60);
  expect(watch(night)).toMatchObject({ number: 4, survived: 4 });
});

test("the rival can move its Guard on the exact tick its own clock opens", () => {
  const night = createNight("gold");
  const post = { kind: "guard", target: 36 } as const;
  const move = { kind: "guard", target: 31 } as const;
  const seat = night.sides[1];
  seat.fuel = 0;
  const ready = { clock: "Guard", cost: 0, windup: 0, cooldown: 600, wait: 0, readiness: "ready" };
  expect(preview(night, 1, post)).toMatchObject(ready);
  expect(submitOrder(night, 1, post)).toMatchObject(ready);
  expect(seat.guard).toEqual({ target: 36, readyAt: 600 });
  expect(seat.fuel).toBe(0);

  ticks(night, 599);
  const before = structuredClone(night);
  const moving = { ...ready, wait: 1, readiness: "cooldown" };
  expect(preview(night, 1, move)).toMatchObject(moving);
  expect(submitOrder(night, 1, move)).toMatchObject(moving);
  expect(night).toEqual(before);

  step(night);
  const { fuel, clocks } = structuredClone(seat);
  expect(preview(night, 1, move)).toMatchObject(ready);
  expect(submitOrder(night, 1, move)).toMatchObject(ready);
  expect(seat).toMatchObject({ guard: { target: 31, readyAt: 1200 }, fuel, clocks });
});

test("Firekeeper halves Hearth terms and takes exactly the fractional Fuel quoted", () => {
  const night = createNight("remix:ember");
  const target = night.hexes.findIndex(hex => hex.linked && hex.owner === 0 && !hex.fire);
  const action = { kind: "light", target } as const;
  expect(preview(night, 0, action)).toMatchObject({ cost: 3, windup: 240 });
  expect(postGuard(night, 0, target)).toBe(true);

  const terms = { cost: 1.5, windup: 120, cooldown: 360 };
  night.sides[0].fuel = 1.499;
  const before = structuredClone(night);
  const blocked = { ...terms, readiness: "fuel", availableFuel: 1.499 };
  expect(preview(night, 0, action)).toMatchObject(blocked);
  expect(submitOrder(night, 0, action)).toMatchObject(blocked);
  expect(night).toEqual(before);

  night.sides[0].fuel = 1.5;
  const ready = { ...terms, readiness: "ready", availableFuel: 1.5 };
  expect(preview(night, 0, action)).toMatchObject(ready);
  expect(submitOrder(night, 0, action)).toMatchObject(ready);
  expect(night.sides[0].fuel).toBe(0);
  expect(night.sides[0].clocks.Hearth.readyAt).toBe(360);
});
