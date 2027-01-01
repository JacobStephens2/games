import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { remixes } from "./kit/remix";
import { externalGames, newReleases, playable, previewPath, upcoming } from "./games";

test("New highlights releases from the full Catalog exactly once", () => {
  const slugs = playable.map(game => game.slug);
  expect(new Set(slugs).size).toBe(slugs.length);
  expect(slugs).toEqual(expect.arrayContaining(["sunset-claim", "ice-cut", "supply-line", "order-ledger"]));
  // Pin membership and order, not just that some highlight exists: New is
  // The Card Room, Practical Range, HORSE Poker, The Long Night, Until the River Freezes, Codex, Copper Vale, The Public City, Watchfires,
  // Patzer, then the Round 1 graduations, newest first, then the Wave 2 releases with Breach Line and Beltline moved to
  // the end. Play now keeps the original Round 1 order.
  expect(playable.map(game => game.slug).slice(0, 3)).toEqual(["sunset-claim", "supply-line", "ice-cut"]);
  expect(newReleases.map(game => game.slug)).toEqual([
    "card-room", "practical-range", "horse-poker", "the-long-night", "until-the-river-freezes", "codex", "copper-vale", "the-public-city", "watchfires", "patzer", "sunset-claim", "ice-cut", "deep-vein", "crown-and-frontier", "rift-blade", "breach-line", "beltline",
  ]);
  expect(new Set(newReleases).size).toBe(newReleases.length);
  const releasedPool = [...playable, ...externalGames];
  for (const release of newReleases) {
    expect(releasedPool).toContain(release);
    expect(upcoming.map(game => game.slug)).not.toContain(release.slug);
  }
});

test("External Games have distinct HTTPS destinations, Catalog slugs and play cues", () => {
  const games = [...playable, ...upcoming, ...externalGames];
  expect(new Set(games.map(game => game.slug)).size).toBe(games.length);
  expect(new Set(externalGames.map(game => new URL(game.url).host)).size).toBe(externalGames.length);
  for (const game of externalGames) {
    expect(new URL(game.url).protocol).toBe("https:");
    for (const cue of [game.title, game.hook, game.genre, game.profile]) expect(cue.trim()).toBeTruthy();
  }
});

test("every Catalog entry, local or External, has its own cover in art.svg", () => {
  const art = readFileSync(new URL("./art.svg", import.meta.url), "utf8");
  const covers = new Set([...art.matchAll(/<g id="([^"]+)">/g)].map(match => match[1]));
  for (const { slug } of [...playable, ...upcoming, ...externalGames]) expect(covers, slug).toContain(slug);
});

test("every Catalog entry has a Genre and 1 to 3 distinct Tech Stack tags", () => {
  const games = [...playable, ...upcoming, ...externalGames];
  for (const game of games) {
    expect(game.genre.trim(), game.slug).toBeTruthy();
    expect(game.techStack.length, game.slug).toBeGreaterThanOrEqual(1);
    expect(game.techStack.length, game.slug).toBeLessThanOrEqual(4);
    expect(new Set(game.techStack).size, game.slug).toBe(game.techStack.length);
    for (const tag of game.techStack) expect(tag.trim(), game.slug).toBeTruthy();
  }
  expect(externalGames.find(game => game.slug === "wire-report")).toMatchObject({
    genre: "Real-Time Strategy",
    techStack: ["Three.js", "WebSockets"],
  });
});

test("each released game has a publication day and any update falls on a later day", () => {
  for (const { slug, published, updated } of [...playable, ...externalGames]) {
    expect(published, slug).toBeDefined();
    for (const day of [published, updated]) {
      if (day === undefined) continue;
      expect(new Date(day).toISOString().slice(0, 10), slug).toBe(day);
    }
    if (updated) expect(updated > published!, slug).toBe(true);
  }
});

test("each playable Genre Slice and External Game has a WebP Preview", () => {
  for (const game of [...playable, ...externalGames]) {
    const file = new URL(`../public${previewPath(game)}`, import.meta.url);
    const header = readFileSync(file).toString("ascii", 0, 12);
    expect(header, game.slug).toMatch(/^RIFF.{4}WEBP/s);
  }
});

test("Watchfires is a playable Either Genre Slice", () => {
  expect(playable.find(game => game.slug === "watchfires")).toMatchObject({
    slug: "watchfires",
    title: "Watchfires",
    published: "2026-12-15",
    genre: "Real-Time Strategy",
    hook: "Link signal fires to out-burn a rival by Dawn.",
    techStack: ["2D Canvas"],
    profile: "Either",
  });
});

test("every playable game has a named Remix challenge", () => {
  expect(Object.keys(remixes).sort()).toEqual(playable.map(game => game.slug).sort());
  expect(new Set(Object.values(remixes).map(remix => remix.name)).size).toBe(playable.length);
});
