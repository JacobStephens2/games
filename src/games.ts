export type InputProfile = "Laptop + Mouse" | "Phone" | "Either";

export type Genre =
  | "Action Roguelike"
  | "Adventure"
  | "Arcade"
  | "Automation"
  | "Board Game"
  | "Card Game"
  | "City Builder"
  | "First-Person Shooter"
  | "Management"
  | "Party Game"
  | "Real-Time Strategy"
  | "Tower Defense"
  | "Turn-Based Tactics"
  | "Word Game";

export type TechTag =
  | "2D Canvas"
  | "Axum"
  | "Capacitor"
  | "Elixir"
  | "Hono"
  | "HTML/CSS"
  | "LiveView"
  | "LLM"
  | "Phaser 3"
  | "Phaser 4"
  | "PWA"
  | "React"
  | "Rust"
  | "Three.js"
  | "WebSockets";

export type TechStack =
  | readonly [TechTag]
  | readonly [TechTag, TechTag]
  | readonly [TechTag, TechTag, TechTag];

export interface CatalogEntry {
  slug: string;
  title: string;
  genre: Genre;
  hook: string;
  techStack: TechStack;
  profile: InputProfile;
}

export const playable: CatalogEntry[] = [
  {
    slug: "sunset-claim", title: "Sunset Claim", genre: "Tower Defense",
    hook: "Scout by day. Hold the Campfire by night.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "supply-line", title: "Supply Line", genre: "Real-Time Strategy",
    hook: "Take flags. Storm the keep.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "ice-cut", title: "Ice Cut", genre: "Arcade",
    hook: "Cut the ice to trap pike and muskie.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "order-ledger", title: "Order Ledger", genre: "City Builder",
    hook: "Four Orders a Season. Meet every Quota.", techStack: ["HTML/CSS"], profile: "Either",
  },
  {
    slug: "rift-blade", title: "Rift Blade", genre: "Action Roguelike",
    hook: "Dash-slice through seven arena rounds.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "crown-and-frontier", title: "Crown & Frontier", genre: "Real-Time Strategy",
    hook: "Hold two of three shrines to win.", techStack: ["2D Canvas"], profile: "Laptop + Mouse",
  },
  {
    slug: "deep-vein", title: "Deep Vein", genre: "First-Person Shooter",
    hook: "Crack four veins, then race to the pod.", techStack: ["Three.js"], profile: "Laptop + Mouse",
  },
  {
    slug: "beltline", title: "Beltline", genre: "Automation",
    hook: "Route ore through Processors on deadline.", techStack: ["2D Canvas"], profile: "Laptop + Mouse",
  },
  {
    slug: "breach-line", title: "Breach Line", genre: "Turn-Based Tactics",
    hook: "See the swarm’s next move. Hold the line.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "watchfires", title: "Watchfires", genre: "Real-Time Strategy",
    hook: "Link signal fires to out-burn a rival by Dawn.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "copper-vale", title: "Copper Vale", genre: "Real-Time Strategy",
    hook: "Power the valley. Cut your rival’s lines.", techStack: ["Three.js", "HTML/CSS"], profile: "Either",
  },
];

export const upcoming: CatalogEntry[] = [];

export interface ExternalGame extends CatalogEntry {
  url: string;
}

export function previewPath(game: CatalogEntry | ExternalGame) {
  const directory = "url" in game ? "external" : "slices";
  return `/previews/${directory}/${game.slug}.webp`;
}

export const externalGames: ExternalGame[] = [
  {
    slug: "codex", title: "Codex: Card-Time Strategy", url: "https://games.stephens.page/codex/",
    genre: "Card Game", hook: "Build a deck and break the rival base in a solo duel.",
    techStack: ["HTML/CSS"], profile: "Laptop + Mouse",
  },
  {
    slug: "wire-report", title: "Wire Report", url: "https://wire.stephens.page",
    genre: "Real-Time Strategy", hook: "Send fireteams to seize relays, solo or live 1v1.",
    techStack: ["Three.js", "WebSockets"], profile: "Laptop + Mouse",
  },
  {
    slug: "clowder-and-crest", title: "Clowder & Crest", url: "https://clowderandcrest.com",
    genre: "Management", hook: "Recruit cats and grow a medieval guild.",
    techStack: ["Phaser 3", "Capacitor"], profile: "Either",
  },
  {
    slug: "thereish", title: "Thereish", url: "https://thereish.app/game",
    genre: "Word Game", hook: "Bridge two far-apart words on 2–6 phones.",
    techStack: ["Elixir", "LiveView", "LLM"], profile: "Phone",
  },
  {
    slug: "channel-zero-news", title: "The Channel Zero News", url: "https://channelzeronews.app",
    genre: "Party Game", hook: "Answer prompts and present the news live.",
    techStack: ["Rust", "Axum", "WebSockets"], profile: "Either",
  },
  {
    slug: "clave", title: "Clave", url: "https://clave.dance/",
    genre: "Card Game", hook: "Dance salsa with a partner, one card at a time.",
    techStack: ["React", "Hono", "WebSockets"], profile: "Either",
  },
  {
    slug: "princess-rosie", title: "Princess Rosie", url: "https://rosie.stephens.page",
    genre: "Adventure", hook: "Fly across Sicily to collect seven birthday stars.",
    techStack: ["Phaser 4", "PWA"], profile: "Either",
  },
  {
    slug: "the-public-city", title: "The Public City", url: "https://publiccity.stephens.page",
    genre: "City Builder", hook: "Steer Philadelphia’s society from 1682 to 2050.",
    techStack: ["React", "LLM"], profile: "Laptop + Mouse",
  },
  {
    slug: "patzer", title: "Patzer", url: "https://chess.stephens.page",
    genre: "Board Game", hook: "Play Stockfish or a friend, then review with a coach.",
    techStack: ["React", "Hono", "LLM"], profile: "Either",
  },
];

// New reads newest first, in explicit display order, covering both Genre
// Slices and External Games. Playable/External order cannot carry that order,
// so prepend newly released or graduated slugs here. Breach Line and Beltline sit last by choice.
const allReleased: (CatalogEntry | ExternalGame)[] = [...playable, ...externalGames];
const newSlugs = [
  "codex", "copper-vale", "the-public-city", "watchfires", "patzer", "sunset-claim", "ice-cut", "deep-vein", "crown-and-frontier", "rift-blade", "breach-line", "beltline",
];
export const newReleases: (CatalogEntry | ExternalGame)[] = newSlugs.map(
  slug => allReleased.find(game => game.slug === slug)!,
);
