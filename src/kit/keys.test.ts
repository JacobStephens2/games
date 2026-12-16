import { expect, test } from "vitest";
import { hotkeyBadge, isConfirmKey, isCursorKey, shouldIgnoreHotkey, shouldIgnoreKeyRepeat, type KeyPress } from "./keys";

const press = (key: string, options: Partial<KeyPress> = {}): KeyPress => ({
  key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: null, ...options,
});

test("Ctrl, Meta and Alt chords stay with the browser", () => {
  for (const modifier of ["ctrlKey", "metaKey", "altKey"] as const) {
    expect(shouldIgnoreHotkey(press("1", { [modifier]: true }))).toBe(true);
  }
  expect(shouldIgnoreHotkey(press("1"))).toBe(false);
});

test("typing targets and the focused select keep their keys", () => {
  for (const tagName of ["input", "TEXTAREA", "SELECT"]) {
    expect(shouldIgnoreHotkey(press("1", { target: { tagName } }))).toBe(true);
  }
  expect(shouldIgnoreHotkey(press("e", { target: { isContentEditable: true } }))).toBe(true);
  const option = { tagName: "OPTION", parentElement: { tagName: "SELECT" } };
  for (const key of ["2", "ArrowDown", "Enter", " "]) {
    expect(shouldIgnoreHotkey(press(key, { target: option }))).toBe(true);
  }
  expect(shouldIgnoreHotkey(press("1", { target: new EventTarget() }))).toBe(false);
});

test("buttons, links and summaries keep confirm keys while other shortcuts still work", () => {
  for (const tagName of ["BUTTON", "A", "SUMMARY"]) {
    const target = { tagName: "SPAN", parentElement: { tagName } };
    for (const key of ["Enter", " "]) expect(shouldIgnoreHotkey(press(key, { target }))).toBe(true);
    for (const key of ["2", "ArrowRight"]) expect(shouldIgnoreHotkey(press(key, { target }))).toBe(false);
  }
  expect(shouldIgnoreHotkey(press("Enter", { target: { tagName: "H2" } }))).toBe(false);
});

test("arrows move the cursor and WASD is available to slices that use it", () => {
  for (const key of ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"]) {
    expect(isCursorKey(key)).toBe(true);
    expect(shouldIgnoreKeyRepeat(press(key, { repeat: true }))).toBe(false);
  }
  for (const key of ["w", "A", "S", "d"]) {
    expect(isCursorKey(key)).toBe(false);
    expect(isCursorKey(key, { wasd: true })).toBe(true);
    expect(shouldIgnoreKeyRepeat(press(key, { repeat: true }), { wasd: true })).toBe(false);
  }
});

test("Enter and Space confirm once and other non-cursor keys do not repeat either", () => {
  for (const key of ["Enter", " "]) {
    expect(isConfirmKey(key)).toBe(true);
    expect(shouldIgnoreKeyRepeat(press(key))).toBe(false);
    expect(shouldIgnoreKeyRepeat(press(key, { repeat: true }))).toBe(true);
  }
  for (const key of ["2", "e", "w"]) {
    expect(isConfirmKey(key)).toBe(false);
    expect(shouldIgnoreKeyRepeat(press(key, { repeat: true }))).toBe(true);
  }
});

test("a hotkey badge is aria-hidden markup that can be built without a DOM", () => {
  expect(hotkeyBadge("1")).toBe('<kbd class="hotkey" aria-hidden="true">1</kbd>');
  expect(hotkeyBadge("<A&B>")).toBe('<kbd class="hotkey" aria-hidden="true">&lt;A&amp;B&gt;</kbd>');
});
