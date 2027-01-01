/** A thumbs-up or a thumbs-down. */
export type Thumb = 1 | -1;

/** One game's Vote and launch counts, with this browser's own Vote and Feedback state. */
export interface Tally {
  up: number;
  down: number;
  /** Absent on Vote APIs that do not support recording Catalog launches. */
  launches?: number;
  clicks?: number;
  loads?: number;
  vote: Thumb | 0;
  hasFeedback: boolean;
}

type Tallies = Record<string, Tally>;

/** Highest net Votes first, then most thumbs-up, then most launches. */
export function rankByVotes<Game extends { slug: string }>(
  games: readonly Game[],
  tallyOf: (slug: string) => Tally | undefined,
) {
  const net = (tally?: Tally) => (tally?.up ?? 0) - (tally?.down ?? 0);
  // Array.prototype.sort is stable, so equal games stay in registry order.
  return [...games].sort((a, b) => {
    const first = tallyOf(a.slug);
    const second = tallyOf(b.slug);
    return net(second) - net(first)
      || (second?.up ?? 0) - (first?.up ?? 0)
      || (second?.launches ?? 0) - (first?.launches ?? 0);
  });
}

/** The tally after the player presses a thumb: pressing their own Vote again clears it. */
export function castVote(tally: Tally, thumb: Thumb): Tally {
  const vote = tally.vote === thumb ? 0 : thumb;
  return {
    ...tally,
    vote,
    up: tally.up - Number(tally.vote === 1) + Number(vote === 1),
    down: tally.down - Number(tally.vote === -1) + Number(vote === -1),
  };
}

const voterKey = "games:voter-id";
const pendingLaunchKey = "games:catalog-launch";

function storedLaunches(): string[] {
  const stored = sessionStorage.getItem(pendingLaunchKey);
  if (!stored) return [];
  try {
    const slugs: unknown = JSON.parse(stored);
    return Array.isArray(slugs) ? slugs.filter((slug): slug is string => typeof slug === "string") : [];
  } catch {
    return [];
  }
}

function takePendingLaunches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const slugs = storedLaunches();
    if (slugs.length) sessionStorage.removeItem(pendingLaunchKey);
    return slugs;
  } catch {
    return [];
  }
}

interface VoteOptions {
  /** Where the Vote API answers. A static host has none, and then there are no tallies. */
  api?: string;
  storage?: Pick<Storage, "getItem" | "setItem">;
}

function validCount(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function parseTally(value: unknown): Tally | undefined {
  if (!value || typeof value !== "object") return;
  const { up, down, launches, clicks, loads, vote, hasFeedback } = value as Record<string, unknown>;
  if (!Number.isSafeInteger(up) || !Number.isSafeInteger(down)) return;
  return {
    up: up as number,
    down: down as number,
    launches: validCount(launches),
    clicks: validCount(clicks),
    loads: validCount(loads),
    vote: vote === 1 || vote === -1 ? vote : 0,
    hasFeedback: hasFeedback === true,
  };
}

/** This browser's anonymous voter identifier, created on the first visit. */
function voterId(storage: () => Pick<Storage, "getItem" | "setItem">) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const fresh = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  try {
    const saved = storage().getItem(voterKey);
    if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved;
    storage().setItem(voterKey, fresh);
  } catch {
    // Storage is blocked: the identifier lasts for this visit only.
  }
  return fresh;
}

/**
 * Loads every game's tally for this browser and saves its Votes and Feedback. A host with no
 * Vote API, such as a static preview, leaves `ready` false and every tally undefined.
 */
export function connectVotes({ api = "/api", storage }: VoteOptions = {}) {
  const id = voterId(() => storage ?? localStorage);
  const shown: Tallies = {};
  const saved: Tallies = {};
  const latest: Record<string, number> = {};
  let queue: Promise<unknown> = Promise.resolve();

  /** The JSON body of a successful response, or undefined when the Vote API did not answer. */
  async function request(path: string, init: RequestInit): Promise<unknown> {
    try {
      const response = await fetch(api + path, init);
      return response.ok ? await response.json() : undefined;
    } catch {
      return;
    }
  }

  async function load() {
    const body = await request("/votes", { headers: { "X-Voter-Id": id } });
    for (const [slug, value] of Object.entries(body ?? {})) {
      const tally = parseTally(value);
      if (tally) shown[slug] = saved[slug] = tally;
    }
    return Object.keys(saved).length > 0;
  }

  /** Saves one change after the changes before it, so the Vote API applies them in the order pressed. */
  function save(slug: string, change: { vote: Tally["vote"]; feedback?: string; authorName?: string }) {
    const turn = latest[slug] = (latest[slug] ?? 0) + 1;
    const result = queue.then(async () => {
      const tally = parseTally(await request(`/votes/${slug}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voterId: id, ...change }),
      }));
      if (tally) saved[slug] = tally;
      // A newer press is already showing: its own answer settles the tally.
      if (turn === latest[slug]) shown[slug] = saved[slug];
      return Boolean(tally);
    });
    queue = result;
    return result;
  }

  let waitingLaunches: { slugs: string[]; handedOff: boolean } | undefined;
  function handOff() {
    if (!waitingLaunches) return;
    try {
      sessionStorage.setItem(pendingLaunchKey, JSON.stringify([...storedLaunches(), ...waitingLaunches.slugs]));
      waitingLaunches.handedOff = true;
      waitingLaunches = undefined;
    } catch {
      // The browser may block session storage.
    }
  }

  let loading = true;
  const ready = load().finally(() => {
    loading = false;
    if (waitingLaunches) window.removeEventListener("pagehide", handOff);
    waitingLaunches = undefined;
  });

  /** Reports a Catalog activation without holding up the link. */
  async function recordLaunch(slug: string) {
    if (loading) {
      // A navigation can replace the Catalog before its tally arrives.
      if (!waitingLaunches) {
        waitingLaunches = { slugs: [], handedOff: false };
        window.addEventListener("pagehide", handOff, { once: true });
      }
      const batch = waitingLaunches;
      batch.slugs.push(slug);
      await ready;
      if (batch.handedOff) return;
    }
    // The static fallback and older APIs never advertise a launch count.
    if (shown[slug]?.launches === undefined) return;
    navigator.sendBeacon(`${api}/launches/${slug}`);
  }

  for (const slug of takePendingLaunches()) void recordLaunch(slug);

  return {
    /** Resolves true once the tallies have loaded, or false when there is no Vote API. */
    ready,
    tally: (slug: string): Tally | undefined => shown[slug],
    recordLaunch,
    /** Presses a thumb, which shows at once, and resolves whether the Vote API saved it. */
    cast(slug: string, thumb: Thumb) {
      const tally = shown[slug];
      if (!tally) return Promise.resolve(false);
      shown[slug] = castVote(tally, thumb);
      return save(slug, { vote: shown[slug].vote });
    },
    /** Sends private Feedback for a game with or without a Vote. Only the owner export returns it. */
    sendFeedback(slug: string, feedback: string, authorName: string) {
      const tally = shown[slug];
      if (!tally) return Promise.resolve(false);
      return save(slug, { vote: tally.vote, feedback, authorName });
    },
  };
}

export type Votes = ReturnType<typeof connectVotes>;

/** Completes the handoff on a Genre Slice that started without Vote controls. */
export function resumeCatalogLaunch() {
  const pending = takePendingLaunches();
  if (pending.length === 0) return;
  const votes = connectVotes();
  for (const slug of pending) void votes.recordLaunch(slug);
}
