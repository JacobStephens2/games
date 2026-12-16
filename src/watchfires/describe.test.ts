import { expect, test } from "vitest";
import { createBot } from "./bots";
import {
  campName, clockText, describeEvents, describeHex, holdUp, ordered, outcome, place, scorecardRows,
  shareMetrics, toolLine, watchNote, watchText, whyNot,
} from "./describe";
import { issue, player, quote, tools, type Hand } from "./input";
import { crafts, second, type Night } from "./rules";
import { createNight, order, postGuard, preview, step, type Refusal } from "./simulation";

function ticks(night: Night, count: number) {
  for (let i = 0; i < count; i++) step(night);
}
const hand = (tool: Hand["tool"], craft: Hand["craft"] = "Bellows"): Hand => ({ tool, craft });
const at = (night: Night, q: number, r: number) => night.hexes.find(hex => hex.q === q && hex.r === r)!.id;

function termsAt(night: Night, inHand: Hand, target: number) {
  const terms = quote(night, inHand, target);
  if ("refused" in terms) throw new Error(`Expected terms, got ${terms.refused}`);
  return terms;
}

function refusalAt(night: Night, inHand: Hand, target: number) {
  const refusal = quote(night, inHand, target);
  if (!("refused" in refusal)) throw new Error("Expected a refusal");
  return whyNot(refusal, inHand);
}

// Seed "gold": the player's Camp is hex 0 (column 1, hex 1) and the rival's hex 36. Hex 5 is the
// player's Link beside the Camp, hex 31 the rival's, and hex 18 the central Beacon Hill.

test("an Avenue clock reads its tell, then its cooldown, then Ready", () => {
  const night = createNight("gold");
  const hearth = night.sides[0].clocks.Hearth;
  expect(clockText(hearth, night.tick)).toBe("Ready");
  expect(issue(night, hand("light"), 5)).toBe(true);
  expect(clockText(hearth, night.tick)).toBe("Light 4s");
  ticks(night, 181);
  expect(clockText(hearth, night.tick)).toBe("Light 1s");
  ticks(night, 59);
  expect(clockText(hearth, night.tick)).toBe("8s");
  ticks(night, 480);
  expect(clockText(hearth, night.tick)).toBe("Ready");
  const forge = createNight("gold");
  expect(issue(forge, hand("forge", "Stone Rings"), 5)).toBe(true);
  expect(clockText(forge.sides[0].clocks.Forge, forge.tick)).toBe("Forge 20s");
  ticks(forge, 20 * 60);
  expect(clockText(forge.sides[0].clocks.Forge, forge.tick)).toBe("4s");
});

test("the Watch line counts down to each Horn and names Pre-Dawn", () => {
  const night = createNight("gold");
  expect(watchText(night)).toEqual({ title: "Watch 1 of 4", clock: "1:30" });
  expect(watchNote(night)).toBe("");
  ticks(night, 80 * 60 + 1);
  expect(watchText(night)).toEqual({ title: "Watch 1 of 4", clock: "0:10" });
  expect(watchNote(night)).toBe("Horn in 10s.");
  ticks(night, 185 * 60);
  // Watch 4 is announced ahead of the third Horn.
  expect(watchText(night).title).toBe("Watch 3 of 4");
  expect(watchNote(night)).toBe("Horn in 5s. Watch 4 is Pre-Dawn: new Hearth orders will cost double.");
  ticks(night, 5 * 60);
  expect(watchText(night)).toEqual({ title: "Watch 4 · Pre-Dawn", clock: "1:30" });
  expect(watchNote(night)).toBe("Pre-Dawn: new Hearth orders cost double.");
  ticks(night, 85 * 60);
  expect(watchNote(night)).toBe("Dawn in 5s. Pre-Dawn: new Hearth orders cost double.");
  ticks(night, 5 * 60);
  expect(night.result).not.toBeNull();
  expect(watchNote(night)).toBe("");
});

test("the cursor line says what stands on a hex and what the order in hand would do", () => {
  const night = createNight("gold");
  expect(place(night.hexes[0])).toBe("column 1, hex 1");
  expect(place(night.hexes[18])).toBe("column 4, hex 4");
  expect(place(night.hexes[36])).toBe("column 7, hex 4");
  expect(describeHex(night, 5, hand("light"))).toBe("Your Link. Light a Watchfire: 3 Fuel, 4s. (column 2, hex 2)");
  expect(describeHex(night, 0, hand("light"))).toBe("Your Camp. A fire already burns here. (column 1, hex 1)");
  expect(describeHex(night, 18, hand("light")))
    .toBe("Beacon Hill. Unclaimed ground. Light Watchfires on your own Link. (column 4, hex 4)");
  expect(describeHex(night, 5, hand("forge", "Pitch")))
    .toBe("Your Link. Build the Pitch: 10 Fuel, 20s, and a Feat for building it first. (column 2, hex 2)");
  expect(describeHex(night, 5, hand("guard"))).toBe("Your Link. Post your Guard here. (column 2, hex 2)");
  expect(postGuard(night, 0, 0)).toBe(true);
  expect(describeHex(night, 0, hand("guard")))
    .toBe("Your Camp. Your Guard stands here. Post your Guard here. Your Guard moves in 10s. (column 1, hex 1)");
  expect(describeHex(night, 5, hand("stoke")))
    .toBe("Your Link. Your Guard covers it. Stoke one of your Watchfires on your Link. (column 2, hex 2)");
});

test("the cursor line follows a fire through a Flare, a Douse and the Dark", () => {
  const night = createNight("gold");
  for (const [q, r] of [[-2, 0], [-1, 0], [0, 0]]) {
    expect(issue(night, hand("light"), at(night, q, r))).toBe(true);
    ticks(night, 12 * 60);
  }
  const peak = at(night, 0, 0);
  const link = at(night, -1, 0);
  expect(describeHex(night, peak, hand("stoke")))
    .toBe("Beacon Hill. Your Watchfire. Stoke it into a Bonfire: 5 Fuel, 8s. (column 4, hex 4)");
  expect(issue(night, hand("stoke"), peak)).toBe(true);
  expect(describeHex(night, peak, hand("flare")))
    .toBe("Beacon Hill. Your Watchfire. Flare it to double its push: 2 Fuel, 3s. (column 4, hex 4)");
  expect(issue(night, hand("flare"), link)).toBe(true);
  ticks(night, 3 * 60);
  expect(describeHex(night, link, hand("stoke"))).toMatch(/^Your Watchfire, flaring\. Stoke it into a Bonfire: 5 Fuel, 8s\. Hearth is busy for 11s\./);
  ticks(night, 5 * 60);
  expect(describeHex(night, peak, hand("flare"))).toBe("Beacon Hill. Your Bonfire. Flare a Watchfire, not a Bonfire. (column 4, hex 4)");
  // The rival cuts the Link under the Bonfire.
  expect(order(night, 1, { kind: "douse", target: link })).toBe(true);
  ticks(night, 8 * 60);
  expect(describeHex(night, link, hand("light")))
    .toBe("Charred ground, 15s left. Charred ground takes no orders for 15s. (column 3, hex 3)");
  expect(describeHex(night, peak, hand("guard")))
    .toBe("Beacon Hill. Your Bonfire, Dark. Post your Guard on a hex you control. (column 4, hex 4)");
});

test("a Douse is quoted by its ground and refused where the rules shelter the target", () => {
  const night = createNight("gold");
  night.sides[1].fuel = 30;
  expect(order(night, 1, { kind: "light", target: at(night, 2, 0) })).toBe(true);
  ticks(night, 12 * 60);
  expect(order(night, 1, { kind: "stoke", target: at(night, 2, 0) })).toBe(true);
  expect(order(night, 1, { kind: "Bellows", target: at(night, 1, 1) })).toBe(true);
  ticks(night, 20 * 60);
  const reasons = (target: number) => refusalAt(night, hand("douse"), target);
  const sheltered = at(night, 2, 1);
  expect(quote(night, hand("douse"), sheltered)).toEqual({ refused: "sheltered" });
  expect(reasons(sheltered)).toBe("The rival Camp shelters this hex until the rival holds 2 Feats.");
  expect(reasons(36)).toBe("A Camp cannot be doused.");
  expect(reasons(at(night, 2, 0))).toBe("The rival Camp shelters this hex until the rival holds 2 Feats.");
  expect(reasons(at(night, 1, 1))).toBe("A Craft cannot be doused. Cut its Link instead.");
  expect(reasons(0)).toBe("Douse rival fires and Links, not your own.");
  expect(reasons(5)).toBe("Douse a rival Watchfire or a hex on the rival's Link.");
  expect(describeHex(night, at(night, 1, 0), hand("douse")))
    .toBe("Rival Link. Douse it: 4 Fuel, 8s, then Charred for 15s. (column 5, hex 4)");
  expect(describeHex(night, at(night, 1, 1), hand("forge")))
    .toBe("Rival Link. Rival Bellows. Build Crafts on your own Link. (column 5, hex 5)");
  // With two Feats the shelter lifts, and the Bonfire still resists.
  night.sides[1].feats = 2;
  expect(reasons(at(night, 2, 0))).toBe("A Bonfire resists a Douse. Cut its Link instead.");
  expect(quote(night, hand("douse"), sheltered)).toMatchObject({ clock: "Torch", cost: 4 });
});

test("every tool words the simulation's refusal across the ridge as the Night advances", () => {
  const verb = ({ tool }: Hand) => tool === "stoke" ? "Stoke" : "Flare";
  const wording: Record<Refusal, (hand: Hand, ticks: number) => string> = {
    "invalid-order": () => "This order cannot be given.",
    "night-ended": () => "The Night has ended.",
    "guard-ground": () => "Post your Guard on a hex you control.",
    charred: (_, ticks) => `Charred ground takes no orders for ${Math.ceil(ticks / 60)}s.`,
    sheltered: () => "The rival Camp shelters this hex until the rival holds 2 Feats.",
    "own-fire": () => "Douse rival fires and Links, not your own.",
    "douse-camp": () => "A Camp cannot be doused.",
    "douse-bonfire": () => "A Bonfire resists a Douse. Cut its Link instead.",
    "douse-craft": () => "A Craft cannot be doused. Cut its Link instead.",
    "douse-ground": () => "Douse a rival Watchfire or a hex on the rival's Link.",
    "light-link": () => "Light Watchfires on your own Link.",
    "occupied-fire": () => "A fire already burns here.",
    "camp-instead-of-watchfire": hand => `${verb(hand)} a Watchfire, not a Camp.`,
    "bonfire-instead-of-watchfire": hand => `${verb(hand)} a Watchfire, not a Bonfire.`,
    "watchfire-required": hand => `${verb(hand)} one of your Watchfires on your Link.`,
    "forge-link": () => "Build Crafts on your own Link.",
    "occupied-craft": () => "A Craft already stands here.",
    "forge-camp": () => "A Craft cannot share the Camp's hex.",
    "craft-built": ({ craft }) => `You have already built the ${craft}.`,
  };
  for (const seed of ["gold", "ember", "ridge"]) {
    const night = createNight(seed);
    const bots = [createBot(seed, 0, "The Spike"), createBot(seed, 1, "Night Raid")];
    for (const time of [0, 21, 62, 94, 152, 274]) {
      while (night.tick < time * second && !night.result) {
        for (const bot of bots) bot.play(night);
        step(night);
      }
      for (const tool of tools) {
        for (const craft of tool === "forge" ? crafts : [crafts[0]]) {
          const inHand = { tool, craft };
          for (const { id: target, charredUntil } of night.hexes) {
            const result = preview(night, player, { kind: tool === "forge" ? craft : tool, target });
            expect(result).not.toBeNull();
            if (!("refused" in result)) continue;
            expect(quote(night, inHand, target)).toEqual(result);
            expect(whyNot(result, inHand)).toBe(wording[result.refused](inHand, charredUntil - night.tick));
          }
        }
      }
    }
  }
});

test("the Forge and the Guard say what stands in their way", () => {
  const night = createNight("gold");
  expect(refusalAt(night, hand("forge"), 0)).toBe("A Craft cannot share the Camp's hex.");
  expect(refusalAt(night, hand("forge"), 36)).toBe("Build Crafts on your own Link.");
  expect(issue(night, hand("forge", "Bellows"), 5)).toBe(true);
  const terms = termsAt(night, hand("forge", "Pitch"), 1);
  expect(holdUp(night, terms)).toBe("Forge is busy for 24s.");
  // The Bellows took all 10 Fuel. Six seconds on, the Camp has burned 1 more.
  expect(holdUp(night, termsAt(night, hand("light"), 1))).toBe("It costs 3 Fuel and you hold 0.");
  ticks(night, 6 * 60);
  expect(holdUp(night, termsAt(night, hand("light"), 1))).toBe("It costs 3 Fuel and you hold 1.");
  ticks(night, 18 * 60);
  expect(holdUp(night, termsAt(night, hand("light"), 1))).toBe("");
  expect(refusalAt(night, hand("forge", "Pitch"), 5)).toBe("A Craft already stands here.");
  expect(refusalAt(night, hand("forge", "Bellows"), 1)).toBe("You have already built the Bellows.");
  expect(toolLine(night, hand("guard"))).toEqual({ text: "Unposted", ready: true });
  expect(postGuard(night, 0, 5)).toBe(true);
  expect(toolLine(night, hand("guard"))).toEqual({ text: "Moves in 10s", ready: false });
  ticks(night, 600);
  expect(toolLine(night, hand("guard"))).toEqual({ text: "Posted", ready: true });
});

test("Guard previews distinguish an ended Night from an invalid target", () => {
  const night = createNight("gold");
  const target = night.sides[player].camp;

  expect.soft(preview(night, player, { kind: "guard", target: -1 }))
    .toEqual({ refused: "invalid-order" });

  night.result = { winner: null, reason: "Dawn" };
  expect.soft(preview(night, player, { kind: "guard", target }))
    .toEqual({ refused: "night-ended" });
});

test("an invalid order and an ended Night each have refusal wording", () => {
  expect.soft(whyNot({ refused: "invalid-order" }, hand("light")).trim()).not.toBe("");
  expect.soft(whyNot({ refused: "night-ended" }, hand("light")).trim()).not.toBe("");
});

test("First Spark names its candidates down the west edge", () => {
  const night = createNight("gold");
  expect([0, 1, 2, 3].map(id => campName(night.hexes[id]))).toEqual(["North spur", "North slope", "South slope", "South spur"]);
});

test("a step's events read from the player's seat, the Horn first", () => {
  expect(describeEvents([])).toBe("");
  expect(describeEvents([{ type: "lit", side: 0, target: 5, fire: "Watchfire" }])).toBe("Your Watchfire catches.");
  expect(describeEvents([{ type: "lit", side: 1, target: 31, fire: "Bonfire" }])).toBe("A rival Bonfire roars up.");
  expect(describeEvents([{ type: "doused", side: 0, target: 31 }])).toBe("Your Douse leaves rival ground Charred for 15s.");
  expect(describeEvents([{ type: "doused", side: 1, target: 5 }])).toBe("A rival Douse leaves your ground Charred for 15s.");
  expect(describeEvents([{ type: "caught", side: 1, target: 5, fine: 4 }])).toBe("Your Guard caught a rival Douse: the rival pays 4 Fuel.");
  expect(describeEvents([{ type: "caught", side: 0, target: 31, fine: 2 }])).toBe("The rival Guard caught your Douse: you pay 2 Fuel.");
  expect(describeEvents([{ type: "flared", side: 0, target: 5 }])).toBe("Your Watchfire flares at double push.");
  expect(describeEvents([{ type: "fizzled", side: 0, target: 5, kind: "Pitch" }])).toBe("Your Forge order fizzles: its ground changed under it.");
  expect(describeEvents([
    { type: "crafted", side: 1, target: 31, craft: "Stone Rings" }, { type: "feat", side: 1, by: "Stone Rings" },
  ])).toBe("The rival finishes the Stone Rings. A Feat for the rival: first Stone Rings.");
  expect(describeEvents([
    { type: "collapsed", side: 1, target: 30 }, { type: "feat", side: 0, by: "collapse" },
  ])).toBe("A rival Bonfire starves in the Dark and collapses. A Feat for you: a starved Bonfire.");
  expect(describeEvents([
    { type: "feat", side: 0, by: "12 hexes" }, { type: "horn", watch: 2 }, { type: "feat", side: 0, by: "hills" },
  ])).toBe("The Horn ends Watch 2. A Feat for you: 12 hexes. A Feat for you: Beacon Hills.");
  expect(describeEvents([{ type: "horn", watch: 4 }])).toBe("The last Horn sounds: Dawn.");
});

function dawn(prepare: (night: Night) => void) {
  const night = createNight("gold");
  prepare(night);
  while (!night.result) step(night);
  return night;
}

test("the result names the winner, the way the Night ended and the revealed Temperament", () => {
  const level = dawn(() => {});
  expect(outcome(level)).toEqual({ heading: "Draw", summary: "Feats and hexes are level.", title: "Draw at Dawn" });
  expect(scorecardRows(level, { temperament: "Sprawl", practice: false })).toEqual([
    ["Feats", "0 to 0"], ["Hexes", "4 to 4"], ["Watches survived", "4 of 4"], ["Rival Temperament", "Sprawl"],
  ]);

  const wider = dawn(night => order(night, 0, { kind: "light", target: 5 }));
  expect(outcome(wider)).toEqual({
    heading: "Victory", summary: "Feats are level at Dawn, and you hold more hexes.", title: "Victory at Dawn",
  });

  const forged = dawn(night => order(night, 1, { kind: "Pitch", target: 31 }));
  expect(outcome(forged)).toEqual({
    heading: "Defeat", summary: "The rival holds the most Feats at Dawn.", title: "Defeat at Dawn",
  });
  expect(shareMetrics(forged, { temperament: "The Spike", practice: true })).toEqual([
    "Defeat at Dawn", "Feats: 0 to 1", "Hexes: 4 to 4", "Watches survived: 4 of 4", "Rival Temperament: The Spike (practice)",
  ]);

  const early = createNight("gold");
  early.sides[0].feats = 4;
  expect(order(early, 0, { kind: "Bellows", target: 5 })).toBe(true);
  ticks(early, 100 * 60);
  expect(early.result).toEqual({ winner: 0, reason: "five Feats" });
  expect(outcome(early)).toEqual({
    heading: "Victory", summary: "You reached five Feats before Dawn.", title: "Victory by five Feats",
  });
  expect(scorecardRows(early, { temperament: "The Mirror", practice: false })[2]).toEqual(["Watches survived", "0 of 4"]);
});

test("an order button prices its order across the ridge, then counts down its busy clock", () => {
  const night = createNight("gold");
  night.sides[1].fuel = 30;
  expect(order(night, 1, { kind: "light", target: at(night, 2, 0) })).toBe(true);
  for (const [q, r] of [[-2, 0], [-1, 0]]) {
    expect(issue(night, hand("light"), at(night, q, r))).toBe(true);
    ticks(night, 12 * 60);
  }
  const line = (tool: Hand["tool"], craft?: Hand["craft"]) => toolLine(night, hand(tool, craft));
  // Two Watchfires on, the player holds 10 Fuel again: 3 spent twice, 6 and a third burned in 24s.
  expect(line("light")).toEqual({ text: "3 Fuel", ready: true });
  expect(line("stoke")).toEqual({ text: "5 Fuel", ready: true });
  expect(line("flare")).toEqual({ text: "2 Fuel", ready: true });
  // The rival's Link meets the player's ground at column 5 (3 Fuel) and runs deep behind it (4 Fuel).
  // Its Watchfire stands sheltered beside its Camp.
  expect(line("douse")).toEqual({ text: "3 to 4 Fuel", ready: true });
  expect(line("forge", "Stone Rings")).toEqual({ text: "Stone Rings: 10 Fuel", ready: true });
  expect(line("guard")).toEqual({ text: "Unposted", ready: true });
  const light = termsAt(night, hand("light"), 1);
  expect(ordered(hand("light"), light)).toBe("Lighting a Watchfire: it catches in 4s.");
  expect(issue(night, hand("light"), 1)).toBe(true);
  expect(line("light")).toEqual({ text: "12s", ready: false });
  expect(line("stoke")).toEqual({ text: "12s", ready: false });
  // The third Watchfire leaves 7 Fuel: the Forge's clock is free and its price is out of reach.
  expect(line("forge", "Stone Rings")).toEqual({ text: "Stone Rings: 10 Fuel", ready: false });
  expect(ordered(hand("forge", "Pitch"), termsAt(night, hand("forge", "Pitch"), 5))).toBe("Forging the Pitch: it stands in 20s.");
  expect(ordered(hand("guard"), termsAt(night, hand("guard"), 5))).toBe("Your Guard is posted.");
  expect(issue(night, hand("guard"), 5)).toBe(true);
  expect(line("guard")).toEqual({ text: "Moves in 10s", ready: false });
  ticks(night, 21600);
  expect(line("douse")).toEqual({ text: "no target", ready: false });
  expect(line("forge", "Pitch")).toEqual({ text: "Pitch: no target", ready: false });
});
