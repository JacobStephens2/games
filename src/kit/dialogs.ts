interface ScreenOptions {
  returnFocus: HTMLElement;
  isStillNeeded?: () => boolean;
  modal?: boolean;
}

function focus(target: HTMLElement, options?: FocusOptions) {
  if (target.tabIndex < 0 && !target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus(options);
}

/** Shows a named dialog or an inline screen and manages focus for its lifetime. */
export function mountScreen(
  screen: HTMLElement,
  { returnFocus, isStillNeeded = () => true, modal = true }: ScreenOptions,
) {
  const dialog = "showModal" in screen ? screen as HTMLDialogElement : null;
  let requestedOpen = false;

  function show() {
    requestedOpen = true;
    if (dialog) {
      if (dialog.open) return;
      if (modal) dialog.showModal();
      else dialog.show();
    } else {
      if (!screen.hidden) return;
      screen.hidden = false;
    }
    const focusTarget = screen.querySelector<HTMLElement>("[autofocus]") ??
      screen.querySelector<HTMLElement>("h1, h2, h3, h4, h5, h6") ??
      (dialog ? null : screen);
    if (focusTarget) focus(focusTarget);
  }

  function hide() {
    requestedOpen = false;
    const focusWasInside = screen.contains(screen.ownerDocument.activeElement);
    if (dialog) dialog.close();
    else screen.hidden = true;
    if (focusWasInside) focus(returnFocus, { preventScroll: dialog !== null });
  }

  dialog?.addEventListener("cancel", event => event.preventDefault());
  // A browser can close a dialog on a second Escape without sending cancel again.
  dialog?.addEventListener("close", () => {
    if (requestedOpen && !dialog.open && isStillNeeded()) show();
  });

  return { show, hide };
}
