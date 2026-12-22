import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { listen } from "../api/listen";
import { createVoteServer } from "../api/server";
import { castVote, connectVotes, rankByVotes, type Tally } from "./votes";

// The client runs against the real Vote API, so the two cannot drift apart.
const directory = mkdtempSync(join(tmpdir(), "kit-votes-"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));
const databasePath = join(directory, "votes.sqlite");
let server: ReturnType<typeof createVoteServer> | undefined;

async function startApi() {
  server = createVoteServer({ databasePath, feedbackToken: "owner" });
  return `${await listen(server)}/api`;
}

async function stopApi() {
  await server?.[Symbol.asyncDispose]();
  server = undefined;
}

afterEach(async () => {
  await stopApi();
  rmSync(databasePath, { force: true });
});

/** A host with no Vote API: every path gets the same answer. */
let host: Server | undefined;
async function startHost(status: number, type: string, body: string) {
  host = createServer((_request, response) => response.writeHead(status, { "Content-Type": type }).end(body));
  return `${await listen(host)}/api`;
}
async function stopHost() {
  await host?.[Symbol.asyncDispose]();
  host = undefined;
}
afterEach(stopHost);

/** One browser's storage. */
function browserStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

const tally = (up: number, down: number) => ({ up, down, vote: 0 as const, hasFeedback: false });

test("the Catalog ranks by net Votes, thumbs-up, launches, then registry order", () => {
  const games = ["first", "sunk", "loved", "split", "busy", "played", "unknown"].map(slug => ({ slug }));
  const tallies: Record<string, Tally | undefined> = {
    first: tally(0, 0),
    sunk: { ...tally(1, 4), launches: 100 },
    loved: tally(5, 0),
    // Net 2 either way: the game with more thumbs-up leads.
    split: { ...tally(2, 0), launches: 100 },
    busy: { ...tally(6, 4), launches: 1 },
    played: { ...tally(0, 0), launches: 2 },
  };
  const ranked = rankByVotes(games, slug => tallies[slug]);
  expect(ranked.map(game => game.slug)).toEqual(["loved", "busy", "split", "played", "first", "unknown", "sunk"]);
  expect(games.map(game => game.slug)).toEqual(["first", "sunk", "loved", "split", "busy", "played", "unknown"]);
});

test("a thumb casts a Vote, the same thumb clears it and the other thumb flips it", () => {
  const cast = castVote(tally(3, 1), 1);
  expect(cast).toEqual({ up: 4, down: 1, vote: 1, hasFeedback: false });
  expect(castVote(cast, 1)).toEqual({ up: 3, down: 1, vote: 0, hasFeedback: false });
  const flipped = castVote(cast, -1);
  expect(flipped).toEqual({ up: 3, down: 2, vote: -1, hasFeedback: false });
  expect(castVote(flipped, -1)).toEqual({ up: 3, down: 1, vote: 0, hasFeedback: false });
  expect(castVote({ ...flipped, hasFeedback: true }, 1)).toEqual({ up: 4, down: 1, vote: 1, hasFeedback: true });
});

test("pending launches survive navigation and a restored Catalog can launch again", async () => {
  const items = new Map<string, string>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  const page = new EventTarget();
  let answerCatalog!: (response: Response) => void;
  const catalogTally = new Promise<Response>(resolve => { answerCatalog = resolve; });
  const tallyResponse = () => Response.json({ "rift-blade": { up: 0, down: 0, launches: 0 } });
  const sendBeacon = vi.fn();
  const loadTally = vi.fn()
    .mockReturnValueOnce(catalogTally)
    .mockResolvedValueOnce(tallyResponse());
  vi.stubGlobal("window", page);
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("navigator", { sendBeacon });
  vi.stubGlobal("fetch", loadTally);
  try {
    const catalog = connectVotes({ storage });
    void catalog.recordLaunch("rift-blade");
    void catalog.recordLaunch("rift-blade");
    page.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
    vi.stubGlobal("window", new EventTarget());
    await connectVotes({ storage }).ready;
    expect(sendBeacon.mock.calls).toEqual([["/api/launches/rift-blade"], ["/api/launches/rift-blade"]]);

    vi.stubGlobal("window", page);
    page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    const nextLaunch = catalog.recordLaunch("rift-blade");
    answerCatalog(tallyResponse());
    await nextLaunch;
    expect(sendBeacon).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

test("a browser keeps one Vote per game across visits, and other browsers see it in the counts", async () => {
  const api = await startApi();
  const storage = browserStorage();
  const votes = connectVotes({ api, storage });
  expect(await votes.ready).toBe(true);
  expect(votes.tally("rift-blade")).toEqual({ up: 0, down: 0, launches: 0, vote: 0, hasFeedback: false });

  expect(await votes.cast("rift-blade", 1)).toBe(true);
  expect(votes.tally("rift-blade")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: false });

  const nextVisit = connectVotes({ api, storage });
  await nextVisit.ready;
  expect(nextVisit.tally("rift-blade")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: false });
  expect(await nextVisit.cast("rift-blade", -1)).toBe(true);
  expect(nextVisit.tally("rift-blade")).toEqual({ up: 0, down: 1, launches: 0, vote: -1, hasFeedback: false });

  const friend = connectVotes({ api, storage: browserStorage() });
  await friend.ready;
  expect(friend.tally("rift-blade")).toEqual({ up: 0, down: 1, launches: 0, vote: 0, hasFeedback: false });
  expect(friend.tally("clave")).toEqual({ up: 0, down: 0, launches: 0, vote: 0, hasFeedback: false });
  expect(friend.tally("not-a-game")).toBeUndefined();

  expect(await nextVisit.cast("rift-blade", -1)).toBe(true);
  expect(nextVisit.tally("rift-blade")).toEqual({ up: 0, down: 0, launches: 0, vote: 0, hasFeedback: false });
});

test.for([
  ["a 404 page", 404, "text/html", "<!doctype html><title>Not found</title>"],
  ["a page in place of JSON", 200, "text/html", "<!doctype html><title>Game Catalog</title>"],
  ["no content", 204, "text/plain", ""],
  // public/api/votes, which a static host serves in place of the Vote API.
  ["an empty set of Vote tallies", 200, "application/octet-stream", "{}\n"],
  ["JSON that is not a set of Vote tallies", 200, "application/json", "[1, 2]"],
  ["an error with a JSON body", 503, "application/json", '{"rift-blade":{"up":1,"down":0}}'],
] as const)("a host that answers the Vote API with %s leaves the page without Vote tallies", async ([, status, type, body]) => {
  const votes = connectVotes({ api: await startHost(status, type, body), storage: browserStorage() });
  expect(await votes.ready).toBe(false);
  expect(votes.tally("rift-blade")).toBeUndefined();
  expect(await votes.cast("rift-blade", 1)).toBe(false);
});

test("an unreachable Vote API leaves the page without Vote tallies", async () => {
  const api = await startHost(200, "text/plain", "");
  await stopHost();
  const votes = connectVotes({ api, storage: browserStorage() });
  expect(await votes.ready).toBe(false);
  expect(votes.tally("rift-blade")).toBeUndefined();
});

test("a Vote shows at once, and one the Vote API cannot save returns to the last saved Vote tally", async () => {
  const api = await startApi();
  const votes = connectVotes({ api, storage: browserStorage() });
  await votes.ready;
  const saved = votes.cast("beltline", 1);
  expect(votes.tally("beltline")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: false });
  expect(await saved).toBe(true);

  await stopApi();
  const lost = votes.cast("beltline", -1);
  expect(votes.tally("beltline")).toEqual({ up: 0, down: 1, launches: 0, vote: -1, hasFeedback: false });
  expect(await lost).toBe(false);
  expect(votes.tally("beltline")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: false });
});

test("thumbs pressed in quick succession settle on the last one", async () => {
  const api = await startApi();
  const storage = browserStorage();
  const votes = connectVotes({ api, storage });
  await votes.ready;
  const presses = [votes.cast("clave", 1), votes.cast("clave", -1), votes.cast("clave", -1), votes.cast("clave", 1)];
  expect(votes.tally("clave")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: false });
  expect(await Promise.all(presses)).toEqual([true, true, true, true]);
  expect(votes.tally("clave")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: false });

  const reloaded = connectVotes({ api, storage });
  await reloaded.ready;
  expect(reloaded.tally("clave")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: false });
});

test("the answer to an earlier press does not undo a later one still being saved", async () => {
  const votes = connectVotes({ api: await startApi(), storage: browserStorage() });
  await votes.ready;
  const first = votes.cast("thereish", 1);
  const second = votes.cast("thereish", -1);
  expect(await first).toBe(true);
  // The Vote API has answered thumbs-up, and the thumbs-down pressed after it still shows.
  expect(votes.tally("thereish")).toEqual({ up: 0, down: 1, launches: 0, vote: -1, hasFeedback: false });
  expect(await second).toBe(true);
  expect(votes.tally("thereish")).toEqual({ up: 0, down: 1, launches: 0, vote: -1, hasFeedback: false });
});

test("Feedback reaches the owner with the player's Vote and never comes back to a browser", async () => {
  const api = await startApi();
  const storage = browserStorage();
  const votes = connectVotes({ api, storage });
  await votes.ready;
  await votes.cast("deep-vein", -1);
  expect(await votes.sendFeedback("deep-vein", "  The swarm spawns behind me.  ", " Sam ")).toBe(true);
  expect(votes.tally("deep-vein")).toEqual({ up: 0, down: 1, launches: 0, vote: -1, hasFeedback: true });

  // Feedback needs no Vote, and flipping a Vote keeps the note.
  expect(await votes.sendFeedback("clave", "Lovely art.", "")).toBe(true);
  expect(votes.tally("clave")).toEqual({ up: 0, down: 0, launches: 0, vote: 0, hasFeedback: true });
  await votes.cast("deep-vein", 1);
  expect(votes.tally("deep-vein")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: true });

  const export_ = await fetch(`${api}/feedback`, { headers: { Authorization: "Bearer owner" } });
  const notes = (await export_.json()).map(({ timestamp, ...note }: { timestamp: string }) => note);
  expect(notes).toEqual(expect.arrayContaining([
    { slug: "deep-vein", vote: 1, feedback: "The swarm spawns behind me.", authorName: "Sam" },
    { slug: "clave", vote: 0, feedback: "Lovely art.", authorName: null },
  ]));
  expect(notes).toHaveLength(2);

  const everything = await fetch(`${api}/votes`, { headers: { "X-Voter-Id": storage.getItem("games:voter-id")! } });
  expect(await everything.text()).not.toMatch(/swarm|Lovely|Sam/);
});

test("a stored voter identifier that is not 32 lower-case hex characters is replaced, and a valid one is kept", async () => {
  const api = await startApi();
  for (const stale of ["lou", "A".repeat(32), "a".repeat(31), "g".repeat(32)]) {
    const storage = browserStorage();
    storage.setItem("games:voter-id", stale);
    const votes = connectVotes({ api, storage });
    expect(await votes.ready).toBe(true);
    const fresh = storage.getItem("games:voter-id")!;
    expect(fresh).toMatch(/^[0-9a-f]{32}$/);
    expect(fresh).not.toBe(stale);
    expect(await votes.cast("ice-cut", 1)).toBe(true);
    const nextVisit = connectVotes({ api, storage });
    await nextVisit.ready;
    expect(storage.getItem("games:voter-id")).toBe(fresh);
    expect(nextVisit.tally("ice-cut")?.vote).toBe(1);
  }
  const kept = browserStorage();
  kept.setItem("games:voter-id", "c".repeat(32));
  const votes = connectVotes({ api, storage: kept });
  await votes.ready;
  expect(kept.getItem("games:voter-id")).toBe("c".repeat(32));
});

test("a browser that blocks storage can still Vote during the visit", async () => {
  const api = await startApi();
  const blocked = {
    getItem(): string | null { throw new DOMException("Blocked", "SecurityError"); },
    setItem() { throw new DOMException("Blocked", "SecurityError"); },
  };
  const votes = connectVotes({ api, storage: blocked });
  expect(await votes.ready).toBe(true);
  expect(await votes.cast("ice-cut", 1)).toBe(true);
  expect(votes.tally("ice-cut")).toEqual({ up: 1, down: 0, launches: 0, vote: 1, hasFeedback: false });
});
