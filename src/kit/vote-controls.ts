import { connectVotes, type Votes } from "./votes";
import "./vote-controls.css";

let mounted = 0;

/**
 * Adds a game's 👍 and 👎 Vote counts and its private Feedback box to a Catalog card or a Run
 * end-screen. They stay hidden until the Vote API answers, so a static preview shows none.
 * Pass one `connectVotes()` to every call on a page that mounts more than one game.
 */
export function mountVote(
  container: HTMLElement,
  { slug, title }: { slug: string; title: string },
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
        <textarea name="feedback" rows="3" maxlength="500" required></textarea>
      </label>
      <label>Name (optional)
        <input name="authorName" maxlength="100" autocomplete="nickname">
      </label>
      <small>Only the owner reads Feedback. It never shows on this site.</small>
      <button type="submit">Send Feedback</button>
    </form>`;
  const thumbs = [...group.querySelectorAll<HTMLButtonElement>(".thumb")];
  const note = group.querySelector<HTMLButtonElement>(".note")!;
  const form = group.querySelector("form")!;
  const text = form.querySelector("textarea")!;
  const name = form.querySelector("input")!;
  const send = form.querySelector("button")!;
  const status = group.querySelector<HTMLElement>("[role=status]")!;

  function render() {
    const tally = votes.tally(slug);
    group.hidden = !tally;
    if (!tally) return;
    for (const thumb of thumbs) {
      const up = thumb.value === "1";
      const count = up ? tally.up : tally.down;
      thumb.setAttribute("aria-pressed", String(tally.vote === Number(thumb.value)));
      thumb.setAttribute("aria-label", `${up ? "Thumbs up" : "Thumbs down"}: ${count}`);
      thumb.querySelector(".count")!.textContent = String(count);
    }
    note.textContent = tally.hasFeedback ? "Feedback sent" : "Feedback";
  }

  function showForm(open: boolean) {
    form.hidden = !open;
    note.setAttribute("aria-expanded", String(open));
  }

  for (const thumb of thumbs) {
    thumb.addEventListener("click", async () => {
      const saved = votes.cast(slug, thumb.value === "1" ? 1 : -1);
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
    send.disabled = true;
    status.textContent = "";
    const sent = await votes.sendFeedback(slug, text.value, name.value);
    send.disabled = false;
    render();
    if (!sent) {
      status.textContent = "Feedback not sent. Try again.";
      return;
    }
    form.reset();
    showForm(false);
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
