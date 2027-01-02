import type { CatalogEntry } from "./games";
import type { Tally } from "./kit/votes";

type Counts = Pick<Tally, "up" | "down" | "launches" | "clicks" | "loads">;
type TallyLookup = (slug: string) => Counts | undefined;

export function activityMetric(value: string) {
  if (value === "launches" || value === "clicks" || value === "loads") return value;
}

export function createCatalogOrder(games: readonly CatalogEntry[]) {
  let voteOrder: CatalogEntry[] | undefined;
  let activityOf: TallyLookup | undefined;
  const updates = new Map<CatalogEntry, string>();
  const published = (game: CatalogEntry) => game.published!;
  const updated = (game: CatalogEntry) => updates.get(game) ?? game.updated ?? published(game);

  // Capture the first ranking before any Votes or Feedback can change the tallies.
  function loadVotes(tallyOf: TallyLookup) {
    if (voteOrder) return;
    // Activity orders use the counts shown on the cards, even after a Vote.
    activityOf = tallyOf;
    const net = (tally?: Counts) => (tally?.up ?? 0) - (tally?.down ?? 0);
    // Array.prototype.sort is stable, so equal games stay in registry order.
    voteOrder = [...games].sort((a, b) => {
      const first = tallyOf(a.slug);
      const second = tallyOf(b.slug);
      return net(second) - net(first)
        || (second?.up ?? 0) - (first?.up ?? 0)
        || (second?.launches ?? 0) - (first?.launches ?? 0);
    });
  }

  function applyUpdates(data: unknown) {
    const changes: { game: CatalogEntry; day: string }[] = [];
    if (!data || typeof data !== "object" || Array.isArray(data)) return changes;
    const dates = data as Record<string, unknown>;
    for (const game of games) {
      if (!game.published || !Object.hasOwn(dates, game.slug)) continue;
      const day = dates[game.slug];
      if (typeof day !== "string" || day <= updated(game) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const parsed = new Date(day);
      if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) continue;
      updates.set(game, day);
      changes.push({ game, day });
    }
    return changes;
  }

  function ordered(value: string) {
    if (value === "votes") return voteOrder ?? games;
    // Stable activity and date sorts keep ties in alphabetical order.
    const sorted = [...games].sort((a, b) => a.title.localeCompare(b.title, "en"));
    const metric = activityMetric(value);
    if (metric) {
      const count = (game: CatalogEntry) => activityOf?.(game.slug)?.[metric] ?? -1;
      return sorted.sort((a, b) => count(b) - count(a));
    }
    switch (value) {
      case "updated": return sorted.sort((a, b) => updated(b).localeCompare(updated(a)));
      case "least-updated": return sorted.sort((a, b) => updated(a).localeCompare(updated(b)));
      case "newest":
        return sorted.sort((a, b) => published(b).localeCompare(published(a))
          || (b.publishedTime ?? "").localeCompare(a.publishedTime ?? ""));
      case "oldest": return sorted.sort((a, b) => published(a).localeCompare(published(b)));
      case "az": return sorted;
      case "za": return sorted.reverse();
      default: return voteOrder ?? games;
    }
  }

  return { loadVotes, applyUpdates, ordered };
}
