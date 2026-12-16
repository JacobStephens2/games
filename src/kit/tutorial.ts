import { readStoredFlag, writeStoredFlag } from "./storage";
import "./tutorial.css";

interface TutorialStep<Run> {
  label: string;
  isComplete: (run: Run) => boolean;
}

/** Show progress from settled Run state. A step stays done once its predicate is true. */
export function mountChecklist<Run>(
  container: HTMLElement,
  steps: readonly TutorialStep<Run>[],
  { done }: { done?: () => void } = {},
) {
  const document = container.ownerDocument;
  const list = document.createElement("ol");
  list.className = "tutorial-checklist";
  list.setAttribute("aria-label", "Tutorial Checklist");
  const items = steps.map(({ label, isComplete }) => {
    const item = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = label;
    const state = document.createElement("span");
    state.className = "tutorial-step-state";
    state.textContent = "Pending";
    item.append(text, state);
    list.append(item);
    return { label, isComplete, state, ticked: false };
  });

  const live = document.createElement("div");
  live.className = "tutorial-checklist-announcement";
  live.setAttribute("aria-live", "polite");
  live.setAttribute("aria-relevant", "additions");
  container.append(list, live);

  let finished = false;
  function update(run: Run) {
    if (finished) return;
    const completed: string[] = [];
    for (const item of items) {
      if (item.ticked || !item.isComplete(run)) continue;
      item.ticked = true;
      item.state.classList.add("is-done");
      item.state.textContent = "Done";
      completed.push(`${item.label}: done.`);
    }
    if (completed.length) {
      // One frame can settle several ticks. Leave earlier announcements in the live region.
      const announcement = document.createElement("div");
      announcement.textContent = completed.join(" ");
      live.append(announcement);
    }
    if (items.every(item => item.ticked)) {
      finished = true;
      done?.();
    }
  }

  return {
    update,
    /** The first unticked step in the supplied order, or -1 when all are done. */
    get firstPendingIndex() { return items.findIndex(item => !item.ticked); },
  };
}

const seenKey = (slug: string) => `games:tutorial-seen:${slug}`;

/** Whether this browser has been offered the Genre Slice's Tutorial. */
export function tutorialSeen(slug: string) {
  return readStoredFlag(seenKey(slug));
}

export function markTutorialSeen(slug: string) {
  writeStoredFlag(seenKey(slug), true);
}
