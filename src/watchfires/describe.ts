import type { Temperament } from "./bots";
import { player, quote, rival, tellVerb, toolNames, type Hand, type Tool } from "./input";
import type { Hex } from "./ridge";
import {
  charSeconds, flareSeconds, flareWindupSeconds, graceSeconds, guardSeconds, pitchFlareSeconds, preDawnHearthMultiplier, second,
  shelterFeats, winningFeats, type Clock, type FeatCause, type Night, type NightEvent, type Side,
} from "./rules";
import { guarded, watch, type LegalOrder, type Refusal, type Refused } from "./simulation";

/** Joins the sentences that have something to say. */
const sentences = (parts: readonly string[]) => parts.filter(Boolean).join(" ");

/** Whole seconds left in a count of ticks, so a clock reads 1s until the tick it ends. */
export const secondsLeft = (ticks: number) => Math.ceil(ticks / second);

const whose = (side: Side) => side === player ? "Your" : "Rival";

/** An Avenue's public clock: the tell it is winding up, then the cooldown left, then Ready. */
export function clockText({ readyAt, tell }: Clock, tick: number) {
  if (tell && tell.end > tick) return `${tellVerb(tell.kind)} ${secondsLeft(tell.end - tick)}s`;
  return readyAt > tick ? `${secondsLeft(readyAt - tick)}s` : "Ready";
}

export function watchText(night: Night) {
  const { number, ticksToHorn } = watch(night);
  const left = secondsLeft(Math.max(0, ticksToHorn));
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return { title: number === 4 ? "Watch 4 · Pre-Dawn" : `Watch ${number} of 4`, clock };
}

/** The standing announcement: a Horn's 10s warning, Pre-Dawn ahead of the third Horn, and Watch 4's cost. */
export function watchNote(night: Night) {
  const { number, ticksToHorn, warning, preDawnWarning } = watch(night);
  if (night.result) return "";
  const horn = warning ? `${number === 4 && !night.tutorial ? "Dawn" : "Horn"} in ${secondsLeft(ticksToHorn)}s.` : "";
  if (preDawnWarning) return `${horn} Watch 4 is Pre-Dawn: new Hearth orders will cost double.`;
  return sentences([horn, number === 4 ? "Pre-Dawn: new Hearth orders cost double." : ""]);
}

/** Where a hex sits: its column west to east, and its place down that column. */
export function place({ q, r }: Pick<Hex, "q" | "r">) {
  return `column ${q + 4}, hex ${r - Math.max(-3, -3 - q) + 1}`;
}

/** A First Spark candidate by its place down the west edge, north to south. */
export function campName({ r }: Pick<Hex, "r">) {
  return ["North spur", "North slope", "South slope", "South spur"][r];
}

function ground(night: Night, target: number) {
  const site = night.hexes[target];
  const { fire, owner, linked } = site;
  if (site.charredUntil > night.tick) return `Charred ground, ${secondsLeft(site.charredUntil - night.tick)}s left`;
  if (fire) {
    const state = fire.darkSince !== null ? ", Dark" : site.flareUntil > night.tick ? ", flaring" : "";
    return `${whose(fire.side)} ${fire.kind}${state}`;
  }
  if (owner === null) return site.push.every(push => push > 0) ? "Contested ground" : "Unclaimed ground";
  return `${whose(owner)} ${linked ? "Link" : "ground, cut from its Camp"}`;
}

/** What stands on a hex, for the cursor line. */
function standing(night: Night, target: number) {
  const { craft } = night.hexes[target];
  const guards = ([player, rival] as const).filter(side => night.sides[side].guard?.target === target);
  return sentences([
    night.hills.includes(target) ? "Beacon Hill." : "",
    `${ground(night, target)}.`,
    craft ? `${whose(craft.side)} ${craft.kind}${craft.dark ? ", Dark" : ""}.` : "",
    ...guards.map(side => `${whose(side)} Guard stands here.`),
    guards.length === 0 && guarded(night, player, target) ? "Your Guard covers it." : "",
  ]);
}

const orderLines: Record<Tool, (hand: Hand, terms: LegalOrder) => string> = {
  light: (_, { cost, windup }) => `Light a Watchfire: ${cost} Fuel, ${secondsLeft(windup)}s.`,
  stoke: (_, { cost, windup }) => `Stoke it into a Bonfire: ${cost} Fuel, ${secondsLeft(windup)}s.`,
  douse: (_, { cost, windup }) => `Douse it: ${cost} Fuel, ${secondsLeft(windup)}s, then Charred for ${charSeconds}s.`,
  flare: (_, { cost, windup }) => `Flare it to double its push: ${cost} Fuel, ${secondsLeft(windup)}s.`,
  forge: ({ craft }, terms) =>
    `Build the ${craft}: ${terms.cost} Fuel, ${secondsLeft(terms.windup)}s${terms.clock === "Forge" && terms.first ? ", and a Feat for building it first" : ""}.`,
  guard: () => "Post your Guard here.",
};

const orderedLines: Record<Tool, (hand: Hand, terms: LegalOrder) => string> = {
  light: (_, { windup }) => `Lighting a Watchfire: it catches in ${secondsLeft(windup)}s.`,
  stoke: (_, { windup }) => `Stoking a Bonfire: it roars up in ${secondsLeft(windup)}s.`,
  douse: (_, { windup }) => `Dousing: the hex is quenched in ${secondsLeft(windup)}s.`,
  flare: (_, { windup }) => `Flaring: the Watchfire surges in ${secondsLeft(windup)}s.`,
  forge: ({ craft }, { windup }) => `Forging the ${craft}: it stands in ${secondsLeft(windup)}s.`,
  guard: () => "Your Guard is posted.",
};

/** The report for an order that just went out on the terms quoted. */
export const ordered = (hand: Hand, terms: LegalOrder) => orderedLines[hand.tool](hand, terms);

/** The line under an order button: its Guard, its busy clock, or its Fuel price across the hexes it fits. */
export function toolLine(night: Night, hand: Hand) {
  const { guard } = night.sides[player];
  const quotes = night.hexes.flatMap(site => {
    const terms = quote(night, hand, site.id);
    return "refused" in terms ? [] : [terms];
  });
  if (hand.tool === "guard") {
    // The Guard's wait is the same on every hex it may stand on.
    const { wait, readiness } = quotes[0] ?? { wait: 0, readiness: "ready" };
    return { text: !guard ? "Unposted" : wait > 0 ? `Moves in ${secondsLeft(wait)}s` : "Posted", ready: readiness === "ready" };
  }
  const craft = hand.tool === "forge" ? `${hand.craft}: ` : "";
  if (!quotes.length) return { text: `${craft}no target`, ready: false };
  if (quotes[0].readiness === "cooldown") return { text: `${craft}${secondsLeft(quotes[0].wait)}s`, ready: false };
  const costs = quotes.map(terms => terms.cost);
  const [low, high] = [Math.min(...costs), Math.max(...costs)];
  return { text: `${craft}${low === high ? low : `${low} to ${high}`} Fuel`, ready: quotes.some(terms => terms.readiness === "ready") };
}

/** What keeps an order the simulation allows from going out now: a busy clock first, then short Fuel. */
export function holdUp({ clock, cost, wait, readiness, availableFuel }: LegalOrder) {
  switch (readiness) {
    case "cooldown": return clock === "Guard" ? `Your Guard moves in ${secondsLeft(wait)}s.` : `${clock} is busy for ${secondsLeft(wait)}s.`;
    case "fuel": return `It costs ${cost} Fuel and you hold ${Math.floor(availableFuel)}.`;
    case "ready": return "";
  }
}

const refusalText: Record<Refusal, string | ((hand: Hand, ticks: number) => string)> = {
  "invalid-order": "This order cannot be given.",
  "night-ended": "The Night has ended.",
  "guard-ground": "Post your Guard on a hex you control.",
  charred: (_, ticks) => `Charred ground takes no orders for ${secondsLeft(ticks)}s.`,
  sheltered: `The rival Camp shelters this hex until the rival holds ${shelterFeats} Feats.`,
  "own-fire": "Douse rival fires and Links, not your own.",
  "douse-camp": "A Camp cannot be doused.",
  "douse-bonfire": "A Bonfire resists a Douse. Cut its Link instead.",
  "douse-craft": "A Craft cannot be doused. Cut its Link instead.",
  "douse-ground": "Douse a rival Watchfire or a hex on the rival's Link.",
  "light-link": "Light Watchfires on your own Link.",
  "occupied-fire": "A fire already burns here.",
  "camp-instead-of-watchfire": ({ tool }) => `${toolNames[tool]} a Watchfire, not a Camp.`,
  "bonfire-instead-of-watchfire": ({ tool }) => `${toolNames[tool]} a Watchfire, not a Bonfire.`,
  "watchfire-required": ({ tool }) => `${toolNames[tool]} one of your Watchfires on your Link.`,
  "forge-link": "Build Crafts on your own Link.",
  "occupied-craft": "A Craft already stands here.",
  "forge-camp": "A Craft cannot share the Camp's hex.",
  "craft-built": ({ craft }) => `You have already built the ${craft}.`,
};

export function whyNot(refusal: Refused, hand: Hand) {
  const text = refusalText[refusal.refused];
  return typeof text === "string" ? text : text(hand, "ticks" in refusal ? refusal.ticks : 0);
}

/** The cursor line: what stands on a hex and what the order in hand would do there. */
export function describeHex(night: Night, target: number, hand: Hand) {
  const terms = quote(night, hand, target);
  const effect = night.result ? "" : "refused" in terms ? whyNot(terms, hand) : sentences([orderLines[hand.tool](hand, terms), holdUp(terms)]);
  return sentences([standing(night, target), effect, `(${place(night.hexes[target])})`]);
}

const who = (side: Side) => side === player ? "you" : "the rival";

const featWords: Record<FeatCause, string> = {
  "12 hexes": "12 hexes", "18 hexes": "18 hexes", "2 Bonfires": "2 Bonfires", "4 Bonfires": "4 Bonfires",
  Bellows: "first Bellows", "Stone Rings": "first Stone Rings", Pitch: "first Pitch",
  collapse: "a starved Bonfire", hills: "Beacon Hills",
};

function describeEvent(event: NightEvent, tutorial: boolean) {
  if (event.type === "horn") {
    if (tutorial) return "The Horn sounds.";
    return event.watch === 4 ? "The last Horn sounds: Dawn." : `The Horn ends Watch ${event.watch}.`;
  }
  const mine = event.side === player;
  switch (event.type) {
    case "lit": return event.fire === "Bonfire"
      ? `${mine ? "Your" : "A rival"} Bonfire roars up.`
      : `${mine ? "Your" : "A rival"} Watchfire catches.`;
    case "doused": return `${mine ? "Your Douse leaves rival" : "A rival Douse leaves your"} ground Charred for ${charSeconds}s.`;
    case "caught": return mine
      ? `The rival Guard caught your Douse: you pay ${event.fine} Fuel.`
      : `Your Guard caught a rival Douse: the rival pays ${event.fine} Fuel.`;
    case "flared": return `${mine ? "Your" : "A rival"} Watchfire flares at double push.`;
    case "crafted": return `${mine ? "You finish" : "The rival finishes"} the ${event.craft}.`;
    case "collapsed": return `${mine ? "Your" : "A rival"} Bonfire starves in the Dark and collapses.`;
    case "fizzled": return `${mine ? "Your" : "A rival"} ${tellVerb(event.kind)} order fizzles: its ground changed under it.`;
    case "feat": return `A Feat for ${who(event.side)}: ${featWords[event.by]}.`;
  }
}

/** A Feat the latest step earned, for the Feat banner: whose it is, and that side's count once it was earned. */
export interface FeatNews {
  side: Side;
  text: string;
}

/** Every Feat in the latest step, in the order earned, each with its side's running count toward the win. */
export function featNews(night: Night): FeatNews[] {
  const feats = night.events.filter(event => event.type === "feat");
  return feats.map((event, index) => {
    const later = feats.slice(index + 1).filter(other => other.side === event.side).length;
    const count = night.sides[event.side].feats - later;
    const text = event.side === player
      ? `Your Feat: ${featWords[event.by]}. You hold ${count} of ${winningFeats}.`
      : `Rival Feat: ${featWords[event.by]}. The rival holds ${count} of ${winningFeats}.`;
    return { side: event.side, text };
  });
}

/** How many times over Pre-Dawn prices a Hearth order, in words. */
const hearthPremium = preDawnHearthMultiplier === 2 ? "double" : `${preDawnHearthMultiplier} times as much`;

/** What each order does, for the popover on its button: what it targets, its effect and the rule to remember. */
export const orderHelp: Record<Tool, string> = {
  light: "Hearth: light a Watchfire on an empty hex of your Link. It earns Fuel and pushes your claim outward. " +
    `12 and 18 hexes each earn a Feat. In Pre-Dawn (Watch 4) Hearth orders cost ${hearthPremium}.`,
  stoke: "Hearth: stoke one of your Watchfires into a Bonfire for more Fuel and push. A Douse or Flare can't touch it, " +
    `but cut from its Camp for ${graceSeconds}s it collapses and the rival takes a Feat. 2 and 4 Bonfires each earn a Feat. ` +
    `In Pre-Dawn (Watch 4) Hearth orders cost ${hearthPremium}.`,
  douse: `Torch: douse a rival Watchfire or a hex on the rival's Link to leave it Charred for ${charSeconds}s, cutting the Link through it. ` +
    "Deeper in rival ground costs more and winds up longer. Camps, Bonfires and Crafts resist it, and a rival Guard fines it.",
  flare: `Torch: flare one of your Watchfires. After a ${flareWindupSeconds}s wind-up it doubles its push on neighboring hexes ` +
    `for ${flareSeconds}s (${pitchFlareSeconds}s with a linked Pitch). Bonfires can't be Flared.`,
  forge: "Forge: build a Craft on your Link: the Bellows (more Fuel), the Stone Rings (a heavier Guard fine) or the Pitch (longer Flares). " +
    "The first of each on the ridge costs more and earns a Feat. Press Forge again for the next Craft.",
  guard: "Guard: post your one watchman on a hex you control. He catches and fines a rival Douse on his hex " +
    `or on your linked hexes beside it. He stays ${guardSeconds}s before he can move.`,
};

/** The latest step in words, the Horn first, or nothing for a quiet step. */
export function describeEvents(events: readonly NightEvent[], tutorial = false) {
  const horn = events.filter(event => event.type === "horn");
  return sentences([...horn, ...events.filter(event => event.type !== "horn")].map(event => describeEvent(event, tutorial)));
}

export function outcome(night: Night) {
  const [you, them] = night.sides;
  const { winner, reason } = night.result!;
  const heading = winner === null ? "Draw" : winner === player ? "Victory" : "Defeat";
  const leader = winner === player ? "You" : "The rival";
  let summary: string;
  if (winner === null) summary = "Feats and hexes are level.";
  else if (reason === "five Feats") summary = `${leader} reached five Feats before Dawn.`;
  else if (you.feats !== them.feats) summary = `${leader} ${winner === player ? "hold" : "holds"} the most Feats at Dawn.`;
  else summary = `Feats are level at Dawn, and ${who(winner)} ${winner === player ? "hold" : "holds"} more hexes.`;
  return { heading, summary, title: `${heading} ${reason === "Dawn" ? "at Dawn" : "by five Feats"}` };
}

/** The rival's Temperament as the result names it. A practice pick says so, since the Seed did not choose it. */
export interface Revealed {
  temperament: Temperament;
  practice: boolean;
}

/** The result's scorecard, the player's count first. The Share Card repeats these rows. */
export function scorecardRows(night: Night, { temperament, practice }: Revealed): [label: string, value: string][] {
  const [you, them] = night.sides;
  return [
    ["Feats", `${you.feats} to ${them.feats}`],
    ["Hexes", `${you.controlled} to ${them.controlled}`],
    ["Watches survived", `${watch(night).survived} of 4`],
    ["Rival Temperament", `${temperament}${practice ? " (practice)" : ""}`],
  ];
}

export function shareMetrics(night: Night, revealed: Revealed) {
  return [outcome(night).title, ...scorecardRows(night, revealed).map(([label, value]) => `${label}: ${value}`)];
}
