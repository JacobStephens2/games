import { crafts, type Action, type Avenue, type Craft, type Night, type Side } from "./rules";
import { order, postGuard, preview, type Refused } from "./simulation";

/** The seats at this page: the player holds the west Camp and the Temperament bot the east. */
export const player: Side = 0;
export const rival: Side = 1;

/** The six orders, in hotkey order: `1` to `6`. */
export const tools = ["light", "stoke", "douse", "flare", "forge", "guard"] as const;
export type Tool = typeof tools[number];
export const toolNames: Record<Tool, string> = {
  light: "Light", stoke: "Stoke", douse: "Douse", flare: "Flare", forge: "Forge", guard: "Guard",
};

export const tellVerb = (kind: Action["kind"]) => toolNames[Object.hasOwn(toolNames, kind) ? kind as Tool : "forge"];

/** The order in hand: a tool, and the Craft the Forge builds next. */
export interface Hand {
  tool: Tool;
  craft: Craft;
}

/** What the tool in hand would cost on a hex. A wait above zero means its clock is still busy. */
export interface Quote {
  clock: Avenue | "Guard";
  cost: number;
  windup: number;
  wait: number;
  /** A Craft nobody has built yet pays the premium and earns a Feat. */
  first: boolean;
}

/** The simulation's order for a tool on a hex: the Forge orders the Craft in hand. */
const action = (tool: Exclude<Tool, "guard">, craft: Craft, target: number): Action =>
  ({ kind: tool === "forge" ? craft : tool, target });

/** The terms for the tool in hand on a hex, or the simulation's refusal. */
export function quote(night: Night, { tool, craft }: Hand, target: number): Quote | Refused {
  const terms = preview(night, player, tool === "guard" ? { kind: tool, target } : action(tool, craft, target));
  if ("refused" in terms) return terms;
  if ("wait" in terms) {
    return { clock: "Guard", cost: 0, windup: 0, wait: terms.wait, first: false };
  }
  const wait = Math.max(0, night.sides[player].clocks[terms.avenue].readyAt - night.tick);
  return { clock: terms.avenue, cost: terms.cost, windup: terms.windup, wait, first: terms.avenue === "Forge" && terms.first };
}

/** What keeps an order with valid ground from going out now. */
export function orderReadiness(night: Night, { wait, cost }: Quote) {
  if (wait > 0) return "cooldown";
  return night.sides[player].fuel < cost ? "fuel" : "ready";
}

/** Gives the order in hand on a hex. False when the simulation refuses it. */
export function issue(night: Night, { tool, craft }: Hand, target: number) {
  if (tool === "guard") return postGuard(night, player, target);
  return order(night, player, action(tool, craft, target));
}

/** The Craft after this one that the player has yet to build, or the same Craft when none is left. */
export function nextCraft(night: Night, craft: Craft) {
  const from = crafts.indexOf(craft);
  const order = crafts.map((_, step) => crafts[(from + 1 + step) % crafts.length]);
  return order.find(next => !("refused" in preview(night, player, next))) ?? craft;
}

/** The digit a shortcut key means, from 1 up to `count`. */
export function digitFor(key: string, count: number) {
  if (!/^[1-9]$/.test(key)) return null;
  const digit = Number(key);
  return digit <= count ? digit : null;
}
