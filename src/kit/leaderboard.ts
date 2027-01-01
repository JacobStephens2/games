import { scoreRules, scoreText, type BoardGame, type Leaderboard, type BoardMode, type Score } from "../leaderboards";
import "./leaderboard.css";

const nameKey = "games:leaderboard-nickname";
let enabledGames: Promise<string[]> | undefined;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

async function requestBoard(game: BoardGame, mode: BoardMode, submission?: Score & { runId: string; name: string }): Promise<Leaderboard> {
  const response = await fetch(`/api/leaderboards/${game}?mode=${mode}`, submission ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(submission),
    signal: AbortSignal.timeout(8000),
  } : { signal: AbortSignal.timeout(8000) });
  if (response.status === 429) throw new Error("Too many attempts. Try again in a minute.");
  if (response.status === 400) throw new Error("Use a public name of 1–20 characters without special formatting.");
  if (!response.ok) throw new Error("Leaderboard unavailable. Please try again.");
  const data = await response.json();
  if (!Array.isArray(data?.top) || (submission && !Number.isSafeInteger(data.rank))) throw new Error();
  return data;
}

/** The catalog can read either board. Only the game result supplies a score to post. */
export function mountLeaderboard(container: HTMLElement, game: BoardGame, mode: BoardMode, result?: Score) {
  const board = element("section");
  board.className = "leaderboard";
  const metric = scoreRules[game];
  const details = element("details");
  const summary = element("summary", result ? "View top 10" : "Leaderboard");
  const ranking = element("div");
  ranking.setAttribute("aria-live", "polite");
  details.append(summary);
  board.append(details);
  const specialRules: Partial<Record<BoardGame, string>> = {
    "crown-and-frontier": "Fastest wins first, then longest defenses.",
    "beltline": "Fastest wins first, then most contracts cleared.",
    "breach-line": "Fewest turns to win first, then most encounters won.",
  };
  const rules = element("div", specialRules[game] ?? `Wins first, then highest ${metric.toLowerCase()} total.`);
  rules.className = "board-rules";
  details.append(rules, ranking);
  const modeLabel = mode === "remix" ? "Remix" : "Original";

  function display({ top, rank }: Leaderboard) {
    const list = element("ol");
    for (const [index, row] of top.entries()) {
      const item = element("li");
      if (index + 1 === rank) item.className = "my-run";
      item.append(element("span", `#${index + 1}`), element("bdi", row.name),
        element("span", row.won ? "Win" : "—"), element("strong", scoreText(game, row)));
      list.append(item);
    }
    ranking.replaceChildren(top.length ? list : "No scores yet. Be the first to post one.");
  }

  let loading = 0;
  async function load() {
    const token = ++loading;
    ranking.textContent = "Loading scores…";
    try {
      const board = await requestBoard(game, mode);
      if (token === loading) display(board);
    } catch {
      if (token === loading) ranking.textContent = "Scores unavailable. Close and reopen to retry.";
    }
  }
  details.addEventListener("toggle", () => {
    if (!details.open) ranking.replaceChildren();
    else if (!ranking.childElementCount) void load();
  });

  if (result) {
    const label = element("strong", `${modeLabel} leaderboard · ${scoreText(game, result, true)}`);
    const form = element("form");
    const input = element("input");
    input.setAttribute("aria-label", "Public display name");
    input.placeholder = "Public nickname";
    input.autocomplete = "off";
    input.maxLength = 20;
    input.required = true;
    input.pattern = ".*\\S.*";
    try { input.value = localStorage.getItem(nameKey) ?? ""; } catch { /* Storage is optional. */ }
    const submit = element("button", "Post score");
    submit.type = "submit";
    const message = element("div");
    message.setAttribute("aria-live", "polite");
    form.append(input, submit);
    board.prepend(label, form, message);
    // Reuse the same ID if a submission reached the server but its response was lost.
    const runId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
    input.addEventListener("keydown", event => event.stopPropagation());
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const name = input.value.trim();
      submit.disabled = input.disabled = true;
      message.textContent = "Posting…";
      try {
        const saved = await requestBoard(game, mode, { ...result, runId, name });
        ++loading;
        try { localStorage.setItem(nameKey, name); } catch { /* The score is already saved. */ }
        form.remove();
        message.textContent = `Posted as ${name} · Rank #${saved.rank}`;
        display(saved);
        details.open = true;
        board.scrollIntoView({ block: "nearest" });
      } catch (error) {
        submit.disabled = input.disabled = false;
        message.textContent = error instanceof Error && error.name === "Error" && error.message
          ? error.message : "Couldn't confirm your score. Try again.";
      }
    });
  } else {
    const picker = element("select");
    picker.setAttribute("aria-label", "Leaderboard mode");
    picker.append(new Option("Original", "original"), new Option("Remix", "remix"));
    picker.addEventListener("change", () => {
      mode = picker.value as BoardMode;
      void load();
    });
    details.insertBefore(picker, rules);
  }
  // Static hosts serve an empty list. Share and Replay still work without a server.
  board.hidden = true;
  container.append(board);
  enabledGames ??= fetch("/api/leaderboards", { signal: AbortSignal.timeout(8000) })
    .then(response => response.json())
    .then(data => Array.isArray(data?.games) ? data.games : [])
    .catch(() => {
      enabledGames = undefined;
      return [];
    });
  void enabledGames.then(games => {
    board.hidden = !games.includes(game);
    if (result && !board.hidden && board.getBoundingClientRect().top < window.innerHeight) {
      board.scrollIntoView({ block: "nearest" });
    }
  });
}
