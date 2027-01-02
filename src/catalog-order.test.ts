import { expect, test } from "vitest";
import { createCatalogOrder } from "./catalog-order";
import { playable } from "./games";

test("the Catalog ranks by net Votes, thumbs-up, launches, then registry order", () => {
  const games = ["first", "sunk", "loved", "split", "busy", "played", "unknown"].map(slug => ({ ...playable[0], slug }));
  const tallies = new Map([
    ["first", { up: 0, down: 0 }],
    ["sunk", { up: 1, down: 4, launches: 100 }],
    ["loved", { up: 5, down: 0 }],
    // Net 2 either way: the game with more thumbs-up leads.
    ["split", { up: 2, down: 0, launches: 100 }],
    ["busy", { up: 6, down: 4, launches: 1 }],
    ["played", { up: 0, down: 0, launches: 2 }],
  ]);
  const visit = createCatalogOrder(games);
  expect(visit.ordered("votes")).toEqual(games);
  visit.loadVotes(slug => tallies.get(slug));
  const ranked = visit.ordered("votes");
  expect(ranked.map(game => game.slug)).toEqual(["loved", "busy", "split", "played", "first", "unknown", "sunk"]);
  expect(games.map(game => game.slug)).toEqual(["first", "sunk", "loved", "split", "busy", "played", "unknown"]);
});

const zebra = { ...playable[0], slug: "z", title: "Zebra", published: "2024-01-01", updated: "2024-02-01" };
const apple = { ...playable[0], slug: "a", title: "Apple", published: "2024-01-01", updated: undefined };
const berry = { ...playable[0], slug: "b", title: "Berry", published: "2024-02-01", updated: undefined };
const registry = [zebra, apple, berry];

test("activity uses current counts with title ties while Top voted keeps the first ranking", () => {
  const visit = createCatalogOrder(registry);
  expect(visit.ordered("clicks")).toEqual([apple, berry, zebra]);
  const tallies = new Map([
    ["z", { up: 1, down: 0, launches: 5, clicks: 5, loads: 0 }],
    ["a", { up: 1, down: 0, launches: 5, clicks: 3, loads: 2 }],
    ["b", { up: 0, down: 0, launches: 4, clicks: 4 }],
  ]);
  visit.loadVotes(slug => tallies.get(slug));
  expect(visit.ordered("launches")).toEqual([apple, zebra, berry]);
  expect(visit.ordered("clicks")).toEqual([zebra, berry, apple]);
  expect(visit.ordered("loads")).toEqual([apple, zebra, berry]);
  tallies.set("b", { up: 2, down: 0, launches: 9, clicks: 9 });
  expect(visit.ordered("launches")).toEqual([berry, apple, zebra]);
  expect(visit.ordered("votes")).toEqual([zebra, apple, berry]);
});

test("publication and update ties keep English title order in both directions", () => {
  const visit = createCatalogOrder(registry);
  expect(visit.ordered("za")).toEqual([zebra, berry, apple]);
  expect(visit.ordered("newest")).toEqual([berry, apple, zebra]);
  expect(visit.ordered("oldest")).toEqual([apple, zebra, berry]);
  expect(visit.ordered("az")).toEqual([apple, berry, zebra]);
  expect(visit.ordered("updated")).toEqual([berry, zebra, apple]);
  expect(visit.ordered("least-updated")).toEqual([apple, berry, zebra]);
  expect(visit.ordered("votes")).toEqual([zebra, apple, berry]);
});

test("newest breaks same-day ties by release minute, then title, with undated times last", () => {
  const early = { ...apple, publishedTime: "09:59" };
  const later = { ...zebra, publishedTime: "10:01" };
  const together = { ...later, slug: "y", title: "Yak" };
  const middle = { ...early, slug: "b1", title: "Betty", publishedTime: "10:00" };
  const unknown = { ...apple, slug: "a1", title: "Aardvark" };
  const order = createCatalogOrder([early, later, together, unknown, berry, middle]);
  expect(order.ordered("newest")).toEqual([berry, together, later, middle, early, unknown]);
  expect(order.ordered("oldest")).toEqual([unknown, early, middle, together, later, berry]);
});

test("only newer calendar days advance this visit's update order", () => {
  const visit = createCatalogOrder(registry);
  for (const feed of [null, false, 1, "2024-03-01", [], { unknown: "2024-03-01" }]) {
    expect(visit.applyUpdates(feed)).toEqual([]);
  }
  for (const z of [null, 20240301, ["2024-03-01"], "2024-2-09", "2024-02-30", "2024-13-01",
    "2024-03-01T00:00Z", "2024-02-01", "2024-01-31"]) {
    expect(visit.applyUpdates({ z })).toEqual([]);
  }
  expect(visit.applyUpdates({ a: "2024-02-29", b: "2025-02-29", z: "2024-01-31" }))
    .toEqual([{ game: apple, day: "2024-02-29" }]);
  expect(visit.applyUpdates({ a: "2024-02-29" })).toEqual([]);
  expect(visit.applyUpdates({ a: "2024-02-28" })).toEqual([]);
  expect(visit.ordered("updated")).toEqual([apple, berry, zebra]);
  expect(visit.ordered("least-updated")).toEqual([berry, zebra, apple]);
  const changes = visit.applyUpdates({ b: "2024-03-01", a: "2024-04-01" });
  expect(changes).toHaveLength(2);
  expect(changes).toContainEqual({ game: apple, day: "2024-04-01" });
  expect(changes).toContainEqual({ game: berry, day: "2024-03-01" });
  expect(visit.ordered("least-updated")).toEqual([zebra, berry, apple]);
  expect(visit.ordered("updated")[0]).toBe(apple);
  expect(apple.updated).toBeUndefined();
  expect(createCatalogOrder(registry).ordered("updated")).toEqual([berry, zebra, apple]);
});

test("late Votes respect title order and later updates leave the visit's Vote ranking in place", () => {
  const visit = createCatalogOrder(registry);
  const votes = { up: 1, down: 0 };
  const lookup = (slug: string) => slug === "a" ? votes : undefined;
  expect(visit.ordered("az")).toEqual([apple, berry, zebra]);
  visit.loadVotes(lookup);
  expect(visit.ordered("az")).toEqual([apple, berry, zebra]);
  expect(visit.ordered("votes")).toEqual([apple, zebra, berry]);

  votes.down = 2;
  visit.applyUpdates({ z: "2024-03-01" });
  expect(visit.ordered("votes")).toEqual([apple, zebra, berry]);
  expect(visit.ordered("updated")).toEqual([zebra, berry, apple]);
  visit.loadVotes(lookup);
  expect(visit.ordered("votes")).toEqual([apple, zebra, berry]);
  expect(visit.ordered("unknown")).toEqual([apple, zebra, berry]);

  const next = createCatalogOrder(registry);
  next.loadVotes(lookup);
  expect(next.ordered("votes")).toEqual([zebra, berry, apple]);
  expect(next.ordered("updated")).toEqual([berry, zebra, apple]);
});

test("dates arrive first and a late Vote ranking leaves the freshest order selected", () => {
  const visit = createCatalogOrder(registry);
  expect(visit.ordered("oldest")).toEqual([apple, zebra, berry]);
  visit.applyUpdates({ a: "2024-03-01" });
  expect(visit.ordered("oldest")).toEqual([apple, zebra, berry]);
  expect(visit.ordered("votes")).toEqual(registry);
  expect(visit.ordered("updated")).toEqual([apple, berry, zebra]);
  visit.loadVotes(slug => slug === "b" ? { up: 1, down: 0 } : undefined);
  expect(visit.ordered("updated")).toEqual([apple, berry, zebra]);
  expect(visit.ordered("votes")).toEqual([berry, zebra, apple]);
  expect(visit.ordered("least-updated")).toEqual([berry, zebra, apple]);
  expect(visit.ordered("updated")).toEqual([apple, berry, zebra]);
});
