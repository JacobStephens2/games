import type { Temperament } from "./bots";
import { player, quote, rival, type Hand, type Quote, type Tool } from "./input";
import type { Hex } from "./ridge";
import { charSeconds, second, shelterFeats, type Action, type Clock, type FeatCause, type Night, type NightEvent, type Side } from "./rules";
import { guarded, watch } from "./simulation";

/** Joins the sentences that have something to say. */
const sentences = (parts: readonly string[]) => parts.filter(Boolean).join(" ");

/** Whole seconds left in a count of ticks, so a clock reads 1s until the tick it ends. */
export const secondsLeft = (ticks: number) => Math.ceil(ticks / second);

const whose = (side: Side) => side === player ? "Your" : "Rival";

const tellVerbs: Record<Action["kind"], string> = {
  light: "Light", stoke: "Stoke", douse: "Douse", flare: "Flare", Bellows: "Forge", "Stone Rings": "Forge", Pitch: "Forge",
};

/** An Avenue's public clock: the tell it is winding up, then the cooldown left, then Ready. */
export function clockText({ readyAt, tell }: Clock, tick: number) {
  if (tell && tell.end > tick) return `${tellVerbs[tell.kind]} ${secondsLeft(tell.end - tick)}s`;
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
  const horn = warning ? `${number === 4 ? "Dawn" : "Horn"} in ${secondsLeft(ticksToHorn)}s.` : "";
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

const orderLines: Record<Tool, (hand: Hand, terms: Quote) => string> = {
  light: (_, { cost, windup }) => `Light a Watchfire: ${cost} Fuel, ${secondsLeft(windup)}s.`,
  stoke: (_, { cost, windup }) => `Stoke it into a Bonfire: ${cost} Fuel, ${secondsLeft(windup)}s.`,
  douse: (_, { cost, windup }) => `Douse it: ${cost} Fuel, ${secondsLeft(windup)}s, then Charred for ${charSeconds}s.`,
  flare: (_, { cost, windup }) => `Flare it to double its push: ${cost} Fuel, ${secondsLeft(windup)}s.`,
  forge: ({ craft }, { cost, windup, first }) =>
    `Build the ${craft}: ${cost} Fuel, ${secondsLeft(windup)}s${first ? ", and a Feat for building it first" : ""}.`,
  guard: () => "Post your Guard here.",
};

const orderedLines: Record<Tool, (hand: Hand, terms: Quote) => string> = {
  light: (_, { windup }) => `Lighting a Watchfire: it catches in ${secondsLeft(windup)}s.`,
  stoke: (_, { windup }) => `Stoking a Bonfire: it roars up in ${secondsLeft(windup)}s.`,
  douse: (_, { windup }) => `Dousing: the hex is quenched in ${secondsLeft(windup)}s.`,
  flare: (_, { windup }) => `Flaring: the Watchfire surges in ${secondsLeft(windup)}s.`,
  forge: ({ craft }, { windup }) => `Forging the ${craft}: it stands in ${secondsLeft(windup)}s.`,
  guard: () => "Your Guard is posted.",
};

/** The report for an order that just went out on the terms quoted. */
export const ordered = (hand: Hand, terms: Quote) => orderedLines[hand.tool](hand, terms);

/** The line under an order button: its Guard, its busy clock, or its Fuel price across the hexes it fits. */
export function toolLine(night: Night, hand: Hand) {
  const { fuel, guard } = night.sides[player];
  const quotes = night.hexes.flatMap(site => quote(night, hand, site.id) ?? []);
  if (hand.tool === "guard") {
    // The Guard's wait is the same on every hex it may stand on.
    const wait = quotes[0]?.wait ?? 0;
    return { text: !guard ? "Unposted" : wait > 0 ? `Moves in ${secondsLeft(wait)}s` : "Posted", ready: wait === 0 };
  }
  const craft = hand.tool === "forge" ? `${hand.craft}: ` : "";
  if (!quotes.length) return { text: `${craft}no target`, ready: false };
  if (quotes[0].wait > 0) return { text: `${craft}${secondsLeft(quotes[0].wait)}s`, ready: false };
  const costs = quotes.map(terms => terms.cost);
  const [low, high] = [Math.min(...costs), Math.max(...costs)];
  return { text: `${craft}${low === high ? low : `${low} to ${high}`} Fuel`, ready: fuel >= low };
}

/** What keeps an order the simulation allows from going out now: a busy clock first, then short Fuel. */
export function holdUp(night: Night, { clock, cost, wait }: Quote) {
  if (wait > 0) return clock === "Guard" ? `Your Guard moves in ${secondsLeft(wait)}s.` : `${clock} is busy for ${secondsLeft(wait)}s.`;
  const fuel = Math.floor(night.sides[player].fuel);
  return night.sides[player].fuel < cost ? `It costs ${cost} Fuel and you hold ${fuel}.` : "";
}

/** Why the simulation refuses the tool in hand on a hex outright. */
export function whyNot(night: Night, { tool, craft }: Hand, target: number) {
  const site = night.hexes[target];
  const { fire } = site;
  const mine = site.linked && site.owner === player;
  if (tool === "guard") return "Post your Guard on a hex you control.";
  if (site.charredUntil > night.tick) {
    return `Charred ground takes no orders for ${secondsLeft(site.charredUntil - night.tick)}s.`;
  }
  switch (tool) {
    case "light":
      return mine ? "A fire already burns here." : "Light Watchfires on your own Link.";
    case "stoke":
    case "flare": {
      const verb = tool === "stoke" ? "Stoke" : "Flare";
      if (fire?.side === player && fire.kind !== "Watchfire") return `${verb} a Watchfire, not a ${fire.kind}.`;
      return `${verb} one of your Watchfires on your Link.`;
    }
    case "douse": {
      const enemy = night.sides[rival];
      if (enemy.feats < shelterFeats && site.neighbors.includes(enemy.camp)) {
        return `The rival Camp shelters this hex until the rival holds ${shelterFeats} Feats.`;
      }
      if (fire?.side === player) return "Douse rival fires and Links, not your own.";
      if (fire) return fire.kind === "Camp" ? "A Camp cannot be doused." : "A Bonfire resists a Douse. Cut its Link instead.";
      if (site.craft) return "A Craft cannot be doused. Cut its Link instead.";
      return "Douse a rival Watchfire or a hex on the rival's Link.";
    }
    case "forge":
      if (!mine) return "Build Crafts on your own Link.";
      if (site.craft) return "A Craft already stands here.";
      if (fire?.kind === "Camp") return "A Craft cannot share the Camp's hex.";
      return `You have already built the ${craft}.`;
  }
}

/** The cursor line: what stands on a hex and what the order in hand would do there. */
export function describeHex(night: Night, target: number, hand: Hand) {
  const terms = quote(night, hand, target);
  const effect = night.result ? "" : terms ? sentences([orderLines[hand.tool](hand, terms), holdUp(night, terms)]) : whyNot(night, hand, target);
  return sentences([standing(night, target), effect, `(${place(night.hexes[target])})`]);
}

const who = (side: Side) => side === player ? "you" : "the rival";

const featWords: Record<FeatCause, string> = {
  "12 hexes": "12 hexes", "18 hexes": "18 hexes", "2 Bonfires": "2 Bonfires", "4 Bonfires": "4 Bonfires",
  Bellows: "first Bellows", "Stone Rings": "first Stone Rings", Pitch: "first Pitch",
  collapse: "a starved Bonfire", hills: "Beacon Hills",
};

function describeEvent(event: NightEvent) {
  if (event.type === "horn") return event.watch === 4 ? "The last Horn sounds: Dawn." : `The Horn ends Watch ${event.watch}.`;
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
    case "fizzled": return `${mine ? "Your" : "A rival"} ${tellVerbs[event.kind]} order fizzles: its ground changed under it.`;
    case "feat": return `A Feat for ${who(event.side)}: ${featWords[event.by]}.`;
  }
}

/** The latest step in words, the Horn first, or nothing for a quiet step. */
export function describeEvents(events: readonly NightEvent[]) {
  const horn = events.filter(event => event.type === "horn");
  return sentences([...horn, ...events.filter(event => event.type !== "horn")].map(describeEvent));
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
