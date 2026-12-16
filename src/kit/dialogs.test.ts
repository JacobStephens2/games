import { expect, test } from "vitest";
import { mountScreen } from "./dialogs";

class Dialog extends EventTarget {
  open = false;
  ownerDocument = { activeElement: null };

  showModal() { this.open = true; }
  close() { this.open = false; }
  querySelector() { return null; }
  contains() { return false; }

  // Browsers queue the close event after changing the open state.
  notifyClosed() { this.dispatchEvent(new Event("close")); }
}

test("a required dialog refuses cancel and reopens after close until it is deliberately dismissed", () => {
  const dialog = new Dialog();
  const screen = mountScreen(dialog as unknown as HTMLDialogElement, {
    isStillNeeded: () => true,
    returnFocus: {} as HTMLElement,
  });
  screen.show();
  const cancel = new Event("cancel", { cancelable: true });
  expect(dialog.dispatchEvent(cancel)).toBe(false);
  expect(dialog.open).toBe(true);

  dialog.close();
  dialog.notifyClosed();
  expect(dialog.open).toBe(true);

  screen.hide();
  dialog.notifyClosed();
  expect(dialog.open).toBe(false);
});

test("a closed dialog stays closed when the slice no longer needs it", () => {
  const dialog = new Dialog();
  let needed = true;
  const screen = mountScreen(dialog as unknown as HTMLDialogElement, {
    isStillNeeded: () => needed,
    returnFocus: {} as HTMLElement,
  });
  screen.show();
  dialog.close();
  needed = false;
  dialog.notifyClosed();
  expect(dialog.open).toBe(false);
});
