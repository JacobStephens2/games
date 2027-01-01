import { connectVotes, type Thumb, type Votes } from "./votes";
import "./vote-controls.css";

let mounted = 0;

/**
 * Adds a game's 👍 and 👎 Vote counts and its private Feedback box to a Catalog card or a Run
 * end-screen. They stay hidden until the Vote API answers, so a static preview shows none.
 * Pass one `connectVotes()` to every call on a page that mounts more than one game.
 * `feedbackPrompt` suggests what to write about, such as a Genre Slice's new audio (ADR 0005).
 */
export function mountVote(
  container: HTMLElement,
  { slug, title, feedbackPrompt, showLaunches }: {
    slug: string;
    title: string;
    feedbackPrompt?: string;
    showLaunches?: boolean;
  },
  votes: Votes = connectVotes(),
) {
  const group = document.createElement("div");
  const formId = `vote-feedback-${mounted++}`;
  group.className = "vote";
  group.hidden = true;
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", `Vote on ${title}`);
  group.innerHTML = `
    <button type="button" class="thumb" value="1"><span aria-hidden="true">👍</span> <span class="count"></span></button>
    <button type="button" class="thumb" value="-1"><span aria-hidden="true">👎</span> <span class="count"></span></button>
    <button type="button" class="note" aria-expanded="false" aria-controls="${formId}"></button>
    <span role="status"></span>
    <form id="${formId}" hidden>
      <label>Feedback for the owner
        <textarea name="feedback" rows="3" required></textarea>
      </label>
      <label>Name (optional)
        <input name="authorName" autocomplete="nickname">
      </label>
      <small>Only the owner reads Feedback. It never shows on this site.</small>
      <button type="submit">Send Feedback</button>
    </form>`;
  const thumbs = ([1, -1] satisfies Thumb[]).map(thumb =>
    [thumb, group.querySelector<HTMLButtonElement>(`.thumb[value="${thumb}"]`)!] as const);
  const note = group.querySelector<HTMLButtonElement>(".note")!;
  const launches = document.createElement("span");
  if (showLaunches) {
    launches.className = "launches";
    note.before(launches);
  }
  const form = group.querySelector("form")!;
  const text = form.querySelector("textarea")!;
  if (feedbackPrompt) text.placeholder = feedbackPrompt;
  const name = form.querySelector("input")!;
  const send = form.querySelector("button")!;
  const status = group.querySelector<HTMLElement>("[role=status]")!;

  // Match the Vote API's Unicode code point limits and let IME composition finish first.
  for (const [field, limit] of [[text, 500], [name, 100]] as const) {
    const truncate = () => {
      const characters = Array.from(field.value);
      if (characters.length > limit) field.value = characters.slice(0, limit).join("");
    };
    field.addEventListener("input", event => {
      if (!(event instanceof InputEvent) || !event.isComposing) truncate();
    });
    field.addEventListener("compositionend", truncate);
  }

  function render() {
    const tally = votes.tally(slug);
    group.hidden = !tally;
    if (!tally) return;
    for (const [thumb, button] of thumbs) {
      const [label, count] = thumb === 1 ? ["Thumbs up", tally.up] : ["Thumbs down", tally.down];
      button.setAttribute("aria-pressed", String(tally.vote === thumb));
      button.setAttribute("aria-label", `${label}: ${count}`);
      button.querySelector(".count")!.textContent = String(count);
    }
    if (showLaunches) {
      launches.textContent = tally.launches === undefined ? ""
        : `${tally.launches} ${tally.launches === 1 ? "launch" : "launches"}`;
    }
    note.textContent = tally.hasFeedback ? "Feedback sent" : "Feedback";
  }

  function showForm(open: boolean) {
    form.hidden = !open;
    note.setAttribute("aria-expanded", String(open));
  }

  for (const [thumb, button] of thumbs) {
    button.addEventListener("click", async () => {
      const saved = votes.cast(slug, thumb);
      render();
      status.textContent = "";
      const kept = await saved;
      render();
      if (!kept) status.textContent = "Vote not saved. Try again.";
      else status.textContent = votes.tally(slug)?.vote ? "Vote saved." : "Vote cleared.";
    });
  }

  note.addEventListener("click", () => {
    const open = note.getAttribute("aria-expanded") !== "true";
    showForm(open);
    if (open) text.focus();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!text.value.trim()) return text.focus();
    // A disabled button drops keyboard focus, so a send in flight is marked, not disabled.
    if (send.getAttribute("aria-disabled") === "true") return;
    send.setAttribute("aria-disabled", "true");
    status.textContent = "";
    const sent = await votes.sendFeedback(slug, text.value, name.value);
    send.removeAttribute("aria-disabled");
    render();
    if (!sent) {
      status.textContent = "Feedback not sent. Try again.";
      return;
    }
    // Closing the form would drop a focus inside it: hand that to the button that opened it.
    const focusWithin = form.contains(document.activeElement);
    form.reset();
    showForm(false);
    if (focusWithin) note.focus();
    status.textContent = "Feedback sent to the owner.";
  });

  // A Genre Slice binds letters, digits and Space on the window: typing Feedback must not play the game.
  for (const type of ["keydown", "keyup"] as const) {
    form.addEventListener(type, event => event.stopPropagation());
  }

  container.append(group);
  votes.ready.then(render);
  return group;
}
