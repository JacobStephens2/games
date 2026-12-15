/** A thumbs-up or a thumbs-down. */
export type Thumb = 1 | -1;

/** One game's Vote and launch counts, with this browser's own Vote and Feedback state. */
export interface Tally {
  up: number;
  down: number;
  /** Absent on Vote APIs that do not support recording Catalog launches. */
  launches?: number;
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

const voterKey = "fun-game:voter-id";
const pendingLaunchKey = "fun-game:catalog-launch";

function takePendingLaunch() {
  if (typeof window === "undefined") return;
  try {
    const slug = sessionStorage.getItem(pendingLaunchKey);
    if (!slug) return;
    sessionStorage.removeItem(pendingLaunchKey);
    if (location.pathname === `/${slug}/`) return slug;
  } catch {
    // The browser may block session storage.
  }
}

interface VoteOptions {
  /** Where the Vote API answers. A static host has none, and then there are no tallies. */
  api?: string;
  storage?: Pick<Storage, "getItem" | "setItem">;
}

function parseTally(value: unknown): Tally | undefined {
  if (!value || typeof value !== "object") return;
  const { up, down, launches, vote, hasFeedback } = value as Record<string, unknown>;
  if (!Number.isSafeInteger(up) || !Number.isSafeInteger(down)) return;
  return {
    up: up as number,
    down: down as number,
    launches: typeof launches === "number" && Number.isSafeInteger(launches) && launches >= 0 ? launches : undefined,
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
    if (saved) return saved;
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

  let loading = true;
  const ready = load().finally(() => { loading = false; });

  /** Reports a Catalog activation without holding up the link. */
  async function recordLaunch(slug: string, sameTab = false) {
    let handedOff = false;
    function handOff() {
      try {
        sessionStorage.setItem(pendingLaunchKey, slug);
        handedOff = true;
      } catch {
        // With session storage blocked, only the Catalog can send the launch.
      }
    }
    if (loading) {
      // A same-tab navigation can replace the Catalog before its tally arrives.
      // In that case the game sends the launch once its own Vote API request settles.
      if (sameTab) window.addEventListener("pagehide", handOff, { once: true });
      await ready;
      if (sameTab) window.removeEventListener("pagehide", handOff);
    }
    // The static fallback and older APIs never advertise a launch count.
    if (handedOff || shown[slug]?.launches === undefined) return;
    navigator.sendBeacon(`${api}/launches/${slug}`);
  }

  const pending = takePendingLaunch();
  if (pending) void recordLaunch(pending);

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
    /** Sends private Feedback with the player's current Vote. Only the owner export returns it. */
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
  const pending = takePendingLaunch();
  if (pending) void connectVotes().recordLaunch(pending);
}
