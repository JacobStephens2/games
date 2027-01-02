/** Public score tables for the catalog and Arcade Studio. */
export const scoreRules = {
  "sunset-claim": "Score",
  "supply-line": "Score",
  "ice-cut": "Score",
  "order-ledger": "Harvest",
  "rift-blade": "Kills",
  "crown-and-frontier": "Time",
  "deep-vein": "Kills",
  "beltline": "Contracts",
  "breach-line": "Encounters won",
  "watchfires": "Feats",
  "copper-vale": "Points",
  "sunk-cost": "Dollars",
} as const;

export type BoardGame = keyof typeof scoreRules;
export type BoardMode = "original" | "remix";
export interface Score {
  score: number;
  won: boolean;
}
export interface Leaderboard {
  top: (Score & { name: string })[];
  rank?: number;
}

export function hasBoard(slug: string): slug is BoardGame {
  return Object.hasOwn(scoreRules, slug);
}

// A victory always clears the same number of Contracts or Encounters.
export function metricFor(slug: BoardGame, won: boolean) {
  if (won && slug === "beltline") return "Time";
  if (won && slug === "breach-line") return "Turns";
  return scoreRules[slug];
}

export function scoreText(slug: BoardGame, { score, won }: Score, showMetric = false) {
  const metric = metricFor(slug, won);
  const value = metric === "Time"
    ? `${Math.floor(score / 60)}:${String(score % 60).padStart(2, "0")}`
    : score.toLocaleString("en", { maximumFractionDigits: 8 });
  if (metric === "Dollars") return "$" + value;
  if (showMetric) return `${metric}: ${value}`;
  if (metric === "Turns") return `${value} turns`;
  if (metric === "Contracts") return `${value} contracts`;
  if (metric === "Encounters won") return `${value} won`;
  return value;
}
