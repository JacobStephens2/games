import { VALLEY_WIDTH } from "./simulation";

/** The parts of a `keydown` the shortcuts read, so the mapping needs no browser to test. */
export interface KeyPress {
  key: string;
  code: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
}

export interface Step {
  dx: number;
  dy: number;
}

export type Command =
  | { type: "draft"; slot: number }
  | { type: "redraw" }
  | { type: "harvest" }
  | ({ type: "move" } & Step);

const STEPS: Readonly<Record<string, Step>> = {
  arrowup: { dx: 0, dy: -1 }, w: { dx: 0, dy: -1 },
  arrowleft: { dx: -1, dy: 0 }, a: { dx: -1, dy: 0 },
  arrowdown: { dx: 0, dy: 1 }, s: { dx: 0, dy: 1 },
  arrowright: { dx: 1, dy: 0 }, d: { dx: 1, dy: 0 },
};
const DRAFT_SLOT = /^(?:Digit|Numpad)?([1-3])$/;

function isTyping(target: KeyPress["target"]) {
  if (!target || !("tagName" in target)) return false;
  const tag = target.tagName?.toUpperCase();
  return Boolean(target.isContentEditable) || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * The shortcut a key press asks for, or null to leave the key to the browser. Ctrl, Cmd and Alt
 * chords stay the browser's, so Ctrl+R still reloads. A held key repeats only a Valley step.
 */
export function commandForKey(press: KeyPress): Command | null {
  if (press.ctrlKey || press.metaKey || press.altKey || isTyping(press.target)) return null;
  const key = press.key.toLowerCase();
  const step = STEPS[key];
  if (step) return { type: "move", ...step };
  if (press.repeat) return null;
  if (key === "r") return { type: "redraw" };
  if (key === "h") return { type: "harvest" };
  // Read the digit's position first, for layouts that put digits behind Shift.
  const slot = DRAFT_SLOT.exec(press.code) ?? DRAFT_SLOT.exec(press.key);
  return slot ? { type: "draft", slot: Number(slot[1]) - 1 } : null;
}

/** The Plot one step from `index`, or `index` itself at the Valley's edge. */
export function movePlot(index: number, { dx, dy }: Step) {
  const last = VALLEY_WIDTH - 1;
  const column = Math.min(last, Math.max(0, index % VALLEY_WIDTH + dx));
  const row = Math.min(last, Math.max(0, Math.floor(index / VALLEY_WIDTH) + dy));
  return row * VALLEY_WIDTH + column;
}
