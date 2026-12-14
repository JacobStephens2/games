import { expect, test } from "vitest";
import { commandForKey, movePlot, type KeyPress } from "./input";

function press(key: string, overrides: Partial<KeyPress> = {}): KeyPress {
  return { key, code: "", repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: null, ...overrides };
}

test("1 to 3 pick a Draft Hand slot from the digit row or the numpad", () => {
  expect(commandForKey(press("1", { code: "Digit1" }))).toEqual({ type: "draft", slot: 0 });
  expect(commandForKey(press("2"))).toEqual({ type: "draft", slot: 1 });
  expect(commandForKey(press("3", { code: "Numpad3" }))).toEqual({ type: "draft", slot: 2 });
  // A layout that shifts its digits still picks by the key's position.
  expect(commandForKey(press("&", { code: "Digit1" }))).toEqual({ type: "draft", slot: 0 });
  expect(commandForKey(press("4", { code: "Digit4" }))).toBeNull();
});

test("a numpad key with NumLock off stays the browser's navigation key", () => {
  expect(commandForKey(press("PageDown", { code: "Numpad3" }))).toBeNull();
  expect(commandForKey(press("End", { code: "Numpad1" }))).toBeNull();
  expect(commandForKey(press("3", { code: "Numpad3" }))).toEqual({ type: "draft", slot: 2 });
});

test("R redraws and H harvests in either case", () => {
  expect(commandForKey(press("r"))).toEqual({ type: "redraw" });
  expect(commandForKey(press("R"))).toEqual({ type: "redraw" });
  expect(commandForKey(press("h"))).toEqual({ type: "harvest" });
  expect(commandForKey(press("H"))).toEqual({ type: "harvest" });
});

test("arrows and WASD step across the Valley", () => {
  const steps = (keys: string[]) => keys.map(key => commandForKey(press(key)));
  const moves = [
    { type: "move", dx: 0, dy: -1 }, { type: "move", dx: -1, dy: 0 },
    { type: "move", dx: 0, dy: 1 }, { type: "move", dx: 1, dy: 0 },
  ];
  expect(steps(["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"])).toEqual(moves);
  expect(steps(["w", "a", "s", "d"])).toEqual(moves);
  expect(steps(["W", "A", "S", "D"])).toEqual(moves);
});

test("browser shortcuts, held Orders and typing are left alone", () => {
  expect(commandForKey(press("r", { ctrlKey: true }))).toBeNull();
  expect(commandForKey(press("r", { metaKey: true }))).toBeNull();
  expect(commandForKey(press("1", { code: "Digit1", altKey: true }))).toBeNull();
  // A held key must not spend an Order per repeat, though it may keep walking the Valley.
  expect(commandForKey(press("r", { repeat: true }))).toBeNull();
  expect(commandForKey(press("h", { repeat: true }))).toBeNull();
  expect(commandForKey(press("2", { repeat: true }))).toBeNull();
  expect(commandForKey(press("ArrowDown", { repeat: true }))).toEqual({ type: "move", dx: 0, dy: 1 });
  expect(commandForKey(press("h", { target: { tagName: "TEXTAREA" } }))).toBeNull();
  expect(commandForKey(press("d", { target: { tagName: "DIV", isContentEditable: true } }))).toBeNull();
  expect(commandForKey(press("Enter"))).toBeNull();
  expect(commandForKey(press("q"))).toBeNull();
});

test("a step moves one Plot and stops at the Valley's edge", () => {
  expect(movePlot(12, { dx: 1, dy: 0 })).toBe(13);
  expect(movePlot(12, { dx: -1, dy: 0 })).toBe(11);
  expect(movePlot(12, { dx: 0, dy: -1 })).toBe(7);
  expect(movePlot(12, { dx: 0, dy: 1 })).toBe(17);
  expect(movePlot(4, { dx: 1, dy: 0 })).toBe(4);
  expect(movePlot(5, { dx: -1, dy: 0 })).toBe(5);
  expect(movePlot(2, { dx: 0, dy: -1 })).toBe(2);
  expect(movePlot(22, { dx: 0, dy: 1 })).toBe(22);
});
