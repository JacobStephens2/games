interface KeyTarget {
  tagName?: string;
  isContentEditable?: boolean;
  parentElement?: KeyTarget | null;
}

/** The parts of a keydown the shortcuts read, so the rules can run without a DOM. */
export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat: boolean;
  target: EventTarget | KeyTarget | null;
}

const arrowKeys = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"] as const;
export type ArrowKey = typeof arrowKeys[number];

interface CursorKeys {
  wasd?: boolean;
}

export function isArrowKey(key: string): key is ArrowKey {
  return arrowKeys.some(arrow => arrow === key);
}

export function isCursorKey(key: string, { wasd = false }: CursorKeys = {}) {
  return isArrowKey(key) || (wasd && /^[wasd]$/i.test(key));
}

export function isConfirmKey(key: string) {
  return key === "Enter" || key === " ";
}

/** Leaves browser chords, editing and focused-control activation to the browser. */
export function shouldIgnoreHotkey({ key, ctrlKey, metaKey, altKey, target }: KeyPress) {
  if (ctrlKey || metaKey || altKey) return true;

  const element = target as KeyTarget | null;
  if (element?.isContentEditable) return true;
  const confirms = isConfirmKey(key);
  for (let control = element; control; control = control.parentElement ?? null) {
    const tag = control.tagName?.toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (confirms && (tag === "BUTTON" || tag === "A" || tag === "SUMMARY")) return true;
  }
  return false;
}

/** Only cursor movement repeats when a key is held. */
export function shouldIgnoreKeyRepeat({ key, repeat }: Pick<KeyPress, "key" | "repeat">, cursorKeys?: CursorKeys) {
  return repeat && !isCursorKey(key, cursorKeys);
}

/** The button's text names the action, so its visual shortcut can stay out of the accessible name. */
export function hotkeyBadge(label: string) {
  const text = label.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<kbd class="hotkey" aria-hidden="true">${text}</kbd>`;
}

/** Adds a button shortcut whose visible badge uses the same label. */
export function prependHotkeyBadge(button: HTMLButtonElement, key: string) {
  button.setAttribute("aria-keyshortcuts", key);
  button.insertAdjacentHTML("afterbegin", `${hotkeyBadge(key)} `);
}
