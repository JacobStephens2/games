import { describe, expect, test } from "vitest";
import { orderForKey } from "./input";

function keyEvent(overrides: Partial<{
  key: string;
  code: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  targetTag: string;
  isContentEditable: boolean;
}> = {}) {
  const { targetTag, isContentEditable, ...rest } = overrides;
  return {
    key: "",
    code: "",
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target: targetTag ? { tagName: targetTag, isContentEditable: Boolean(isContentEditable) } : null,
    ...rest,
  };
}

describe("Supply Line keyboard hotkeys", () => {
  test("maps keys 1–4 to Mill, Skirmisher, Vanguard, and Fortify", () => {
    expect(orderForKey(keyEvent({ code: "Digit1", key: "1" }))).toBe("Mill");
    expect(orderForKey(keyEvent({ code: "Digit2", key: "2" }))).toBe("Skirmisher");
    expect(orderForKey(keyEvent({ code: "Digit3", key: "3" }))).toBe("Vanguard");
    expect(orderForKey(keyEvent({ code: "Digit4", key: "4" }))).toBe("Fortify");
    expect(orderForKey(keyEvent({ code: "Numpad1", key: "1" }))).toBe("Mill");
    expect(orderForKey(keyEvent({ code: "Digit5", key: "5" }))).toBeNull();
  });

  test("ignores auto-repeat, browser modifier shortcuts, and editable inputs to prevent double-triggers", () => {
    expect(orderForKey(keyEvent({ code: "Digit1", key: "1", repeat: true }))).toBeNull();
    expect(orderForKey(keyEvent({ code: "Digit1", key: "1", ctrlKey: true }))).toBeNull();
    expect(orderForKey(keyEvent({ code: "Digit2", key: "2", metaKey: true }))).toBeNull();
    expect(orderForKey(keyEvent({ code: "Digit3", key: "3", altKey: true }))).toBeNull();
    expect(orderForKey(keyEvent({ code: "Digit1", key: "1", targetTag: "TEXTAREA" }))).toBeNull();
    expect(orderForKey(keyEvent({ code: "Digit2", key: "2", targetTag: "INPUT" }))).toBeNull();
    expect(orderForKey(keyEvent({ code: "Digit3", key: "3", targetTag: "DIV", isContentEditable: true }))).toBeNull();
    // Pressing 1 while a regular button has focus still dispatches via the hotkey
    expect(orderForKey(keyEvent({ code: "Digit1", key: "1", targetTag: "BUTTON" }))).toBe("Mill");
  });
});
