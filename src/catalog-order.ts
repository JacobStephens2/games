import type { CatalogEntry } from "./games";
import type { Tally } from "./kit/votes";

type Counts = Pick<Tally, "up" | "down" | "launches">;

export function createCatalogOrder(games: readonly CatalogEntry[]) {
  let voteOrder: CatalogEntry[] | undefined;
  const updates = new Map<CatalogEntry, string>();
  const published = (game: CatalogEntry) => game.published!;
  const updated = (game: CatalogEntry) => updates.get(game) ?? game.updated ?? published(game);

  // Capture the first ranking before any Votes or Feedback can change the tallies.
  function loadVotes(tallyOf: (slug: string) => Counts | undefined) {
    if (voteOrder) return;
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
    // A stable date sort keeps games from the same day in alphabetical order.
    const sorted = [...games].sort((a, b) => a.title.localeCompare(b.title, "en"));
    switch (value) {
      case "updated": return sorted.sort((a, b) => updated(b).localeCompare(updated(a)));
      case "least-updated": return sorted.sort((a, b) => updated(a).localeCompare(updated(b)));
      case "newest": return sorted.sort((a, b) => published(b).localeCompare(published(a)));
      case "oldest": return sorted.sort((a, b) => published(a).localeCompare(published(b)));
      case "az": return sorted;
      case "za": return sorted.reverse();
      default: return voteOrder ?? games;
    }
  }

  return { loadVotes, applyUpdates, ordered };
}
