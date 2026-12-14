import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { externalGames, newReleases, playable, upcoming } from "./games";

test("New highlights releases from the full Catalog exactly once", () => {
  const slugs = playable.map(game => game.slug);
  expect(new Set(slugs).size).toBe(slugs.length);
  expect(slugs).toEqual(expect.arrayContaining(["sunset-claim", "ice-cut", "supply-line", "order-ledger"]));
  // Graduations lead New while keeping the original Round 1 order in Play now.
  expect(newReleases[0].slug).toBe("ice-cut");
  expect(playable.indexOf(newReleases[0])).toBe(2);
  expect(newReleases.map(game => game.slug)).toEqual([
    "ice-cut", "breach-line", "beltline", "deep-vein", "crown-and-frontier", "rift-blade",
  ]);
  expect(new Set(newReleases).size).toBe(newReleases.length);
  for (const release of newReleases) {
    expect(playable).toContain(release);
    expect(upcoming.map(game => game.slug)).not.toContain(release.slug);
  }
});

test("External Games have distinct HTTPS destinations, Catalog slugs and play cues", () => {
  const games = [...playable, ...upcoming, ...externalGames];
  expect(new Set(games.map(game => game.slug)).size).toBe(games.length);
  expect(new Set(externalGames.map(game => new URL(game.url).host)).size).toBe(6);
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
