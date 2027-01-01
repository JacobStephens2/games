import { expect } from "@playwright/test";
import { externalGames, playable } from "../../src/games.ts";

const slugs = [...playable, ...externalGames].map(game => game.slug);

/**
 * Answers `/api/votes` on this page from memory, as the Vote API does. `others` seeds the
 * thumbs of other players and Catalog launches as `{ slug: { up, down, launches } }`.
 * Returns the PUT bodies received.
 */
export async function mockVoteApi(page, others = {}) {
  const rows = new Map();
  const puts = [];

  function summary(slug, voterId) {
    let { up = 0, down = 0, launches = 0, clicks, loads } = others[slug] ?? {};
    for (const [key, row] of rows) {
      if (!key.startsWith(`${slug} `)) continue;
      up += row.vote === 1;
      down += row.vote === -1;
    }
    const own = rows.get(`${slug} ${voterId}`);
    return { up, down, net: up - down, launches, clicks, loads, vote: own?.vote ?? 0, hasFeedback: Boolean(own?.feedback) };
  }

  await page.route(/\/api\/votes(\/[^/?]+)?$/, async route => {
    const request = route.request();
    const slug = new URL(request.url()).pathname.split("/")[3];
    if (request.method() === "GET" && !slug) {
      const voterId = await request.headerValue("x-voter-id");
      return route.fulfill({ json: Object.fromEntries(slugs.map(each => [each, summary(each, voterId)])) });
    }
    if (request.method() !== "PUT" || !slugs.includes(slug)) return route.fulfill({ status: 404, json: { error: "Not found" } });
    const { voterId, vote, feedback, authorName } = request.postDataJSON();
    puts.push({ slug, voterId, vote, feedback, authorName });
    const key = `${slug} ${voterId}`;
    const note = (feedback?.trim() ?? rows.get(key)?.feedback) || null;
    // A cleared Vote keeps its row only while a note is attached.
    if (vote === 0 && !note) rows.delete(key);
    else rows.set(key, { vote, feedback: note });
    return route.fulfill({ json: summary(slug, voterId) });
  });
  return puts;
}

/**
 * Mocks the Vote API before a Genre Slice loads. Call the returned check on its Run end-screen
 * with the `activate` fixture, which taps on a phone and clicks on a laptop: the game's own Vote
 * tally shows there, and a thumb saves a Vote under the game's slug.
 */
export async function mockRunEndVote(page, { title, slug }) {
  const puts = await mockVoteApi(page, { [slug]: { up: 3, down: 1 } });
  return async function expectRunEndVote(activate) {
    const vote = page.getByRole("group", { name: `Vote on ${title}`, exact: true });
    const up = vote.getByRole("button", { name: /^Thumbs up/ });
    await expect(up).toHaveText("👍 3");
    await expect(vote.getByRole("button", { name: /^Thumbs down/ })).toHaveText("👎 1");
    await expect(vote.getByRole("button", { name: "Feedback", exact: true })).toBeVisible();
    await activate(up);
    await expect(up).toHaveAttribute("aria-pressed", "true");
    await expect(up).toHaveText("👍 4");
    await expect(vote.getByRole("status")).toHaveText("Vote saved.");
    expect(puts.map(put => [put.slug, put.vote])).toEqual([[slug, 1]]);
  };
}
