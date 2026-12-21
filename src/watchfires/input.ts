import { crafts, type Action, type Craft, type Night, type Side } from "./rules";
import { preview, submitOrder, type TargetedOrder } from "./simulation";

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

/** The simulation's order for a tool on a hex: the Forge orders the Craft in hand. */
const action = ({ tool, craft }: Hand, target: number): TargetedOrder =>
  ({ kind: tool === "forge" ? craft : tool, target });

/** The simulation's decision for the tool in hand on a hex. */
export function quote(night: Night, hand: Hand, target: number) {
  return preview(night, player, action(hand, target));
}

/** Gives the order in hand on a hex and returns the simulation's decision. */
export function issue(night: Night, hand: Hand, target: number) {
  return submitOrder(night, player, action(hand, target));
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
