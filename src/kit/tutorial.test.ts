import { expect, test, vi } from "vitest";
import { mountChecklist } from "./tutorial";

class Element {
  readonly ownerDocument = { createElement: () => new Element() };
  readonly children: Element[] = [];
  readonly attributes = new Map<string, string>();
  readonly textWrites: string[] = [];
  readonly classList = new Set<string>();
  className = "";

  append(...children: Element[]) { this.children.push(...children); }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  set textContent(text: string) { this.textWrites.push(text); }
}

function mount() {
  const done = vi.fn();
  const element = new Element();
  const checklist = mountChecklist(element as unknown as HTMLElement, [
    { label: "Raise a signal", isComplete: (run: { signal: boolean; guard: boolean }) => run.signal },
    { label: "Post a guard", isComplete: run => run.guard },
  ], { done });
  const live = element.children.find(child => child.attributes.get("aria-live") === "polite")!;
  return { checklist, done, live };
}

function announcements(live: Element) {
  return live.textWrites.concat(live.children.flatMap(entry => entry.textWrites));
}

test("Tutorial Checklist steps tick independently in any order", () => {
  const { checklist, live } = mount();

  checklist.update({ signal: false, guard: true });
  expect(announcements(live)).toEqual(["Post a guard: done."]);
  checklist.update({ signal: true, guard: false });
  expect(announcements(live)).toEqual(["Post a guard: done.", "Raise a signal: done."]);
});

test("the Tutorial Checklist calls done once after every step has ticked", () => {
  const { checklist, done } = mount();

  checklist.update({ signal: true, guard: false });
  expect(done).not.toHaveBeenCalled();
  checklist.update({ signal: false, guard: true });
  expect(done).toHaveBeenCalledTimes(1);
  checklist.update({ signal: true, guard: true });
  expect(done).toHaveBeenCalledTimes(1);
});

test("settled updates with no new ticks leave the live announcement alone", () => {
  const { checklist, live } = mount();
  const initial = { signal: false, guard: false };
  const oneStepDone = { signal: false, guard: true };

  checklist.update(initial);
  expect(announcements(live)).toEqual([]);
  checklist.update(oneStepDone);
  checklist.update(oneStepDone);
  checklist.update(initial);
  expect(announcements(live)).toEqual(["Post a guard: done."]);
});
