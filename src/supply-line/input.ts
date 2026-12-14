import { releasePointerFocus } from "../kit/hud";
import type { OrderKind } from "./simulation";

export interface KeyLikeEvent {
  key: string;
  code: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
}

const CODE_TO_ORDER: Readonly<Record<string, OrderKind>> = {
  Digit1: "Mill",
  Digit2: "Skirmisher",
  Digit3: "Vanguard",
  Digit4: "Fortify",
  Numpad1: "Mill",
  Numpad2: "Skirmisher",
  Numpad3: "Vanguard",
  Numpad4: "Fortify",
};

const KEY_TO_ORDER: Readonly<Record<string, OrderKind>> = {
  "1": "Mill",
  "2": "Skirmisher",
  "3": "Vanguard",
  "4": "Fortify",
};

function isEditableTarget(target: KeyLikeEvent["target"]): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as { tagName?: string; isContentEditable?: boolean };
  if (element.isContentEditable) return true;
  const tag = element.tagName?.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function orderForKey(event: KeyLikeEvent): OrderKind | null {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isEditableTarget(event.target)) return null;
  return CODE_TO_ORDER[event.code] ?? KEY_TO_ORDER[event.key] ?? null;
}

export function bindOrderInputs(
  ordersContainer: HTMLElement,
  buttons: ReadonlyMap<OrderKind, HTMLButtonElement>,
  isBlocked: () => boolean,
  dispatch: (action: OrderKind, viaKeyboard: boolean) => void,
): void {
  // Drop focus after pointer clicks/taps so Space/Enter never double-fires an order button.
  releasePointerFocus(ordersContainer);

  for (const [action, button] of buttons) {
    button.addEventListener("click", () => {
      if (isBlocked()) return;
      dispatch(action, false);
    });
  }

  window.addEventListener("keydown", event => {
    if (isBlocked()) return;
    const action = orderForKey(event);
    if (!action) return;
    event.preventDefault();
    dispatch(action, true);
  });
}
