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
  | "Hack and Slash"
  | "Management"
  | "Party Game"
  | "Real-Time Strategy"
  | "Tower Defense"
  | "Turn-Based Tactics"
  | "Word Game";

export type TechTag =
  | "2D Canvas"
  | "Axum"
  | "Bevy"
  | "Capacitor"
  | "Elixir"
  | "Godot"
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
  | "Unity"
  | "Unreal Engine"
  | "WebSockets";

export type TechStack =
  | readonly [TechTag]
  | readonly [TechTag, TechTag]
  | readonly [TechTag, TechTag, TechTag]
  | readonly [TechTag, TechTag, TechTag, TechTag];

export interface CatalogEntry {
  slug: string;
  title: string;
  genre: Genre;
  hook: string;
  techStack: TechStack;
  profile: InputProfile;
  // Calendar dates of the first playable release and most recent later game update.
  published?: string;
  publishedTime?: string; // HH:mm in New York when the release minute is known.
  updated?: string;
}

export const playable: CatalogEntry[] = [
  {
    slug: "sunset-claim", title: "Sunset Claim", genre: "Tower Defense",
    published: "2026-12-13", updated: "2026-12-16",
    hook: "Scout by day. Hold the Campfire by night.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "supply-line", title: "Supply Line", genre: "Real-Time Strategy",
    published: "2026-12-13", updated: "2026-12-16",
    hook: "Take flags. Storm the keep.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "ice-cut", title: "Ice Cut", genre: "Arcade",
    published: "2026-12-13", updated: "2026-12-16",
    hook: "Cut the ice to trap pike and muskie.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "order-ledger", title: "Order Ledger", genre: "City Builder",
    published: "2026-12-13", updated: "2026-12-16",
    hook: "Four Orders a Season. Meet every Quota.", techStack: ["HTML/CSS"], profile: "Either",
  },
  {
    slug: "rift-blade", title: "Rift Blade", genre: "Action Roguelike",
    published: "2026-12-14", updated: "2026-12-16",
    hook: "Dash-slice through seven arena rounds.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "crown-and-frontier", title: "Crown & Frontier", genre: "Real-Time Strategy",
    published: "2026-12-14", updated: "2026-12-16",
    hook: "Hold two of three shrines to win.", techStack: ["2D Canvas"], profile: "Laptop + Mouse",
  },
  {
    slug: "deep-vein", title: "Deep Vein", genre: "First-Person Shooter",
    published: "2026-12-14", updated: "2026-12-16",
    hook: "Crack four veins, then race to the pod.", techStack: ["Three.js"], profile: "Laptop + Mouse",
  },
  {
    slug: "beltline", title: "Beltline", genre: "Automation",
    published: "2026-12-14", updated: "2026-12-16",
    hook: "Route ore through Processors on deadline.", techStack: ["2D Canvas"], profile: "Laptop + Mouse",
  },
  {
    slug: "breach-line", title: "Breach Line", genre: "Turn-Based Tactics",
    published: "2026-12-14", updated: "2026-12-16",
    hook: "See the swarm’s next move. Hold the line.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "watchfires", title: "Watchfires", genre: "Real-Time Strategy",
    published: "2026-12-15", updated: "2026-12-16",
    hook: "Link signal fires to out-burn a rival by Dawn.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "copper-vale", title: "Copper Vale", genre: "Real-Time Strategy",
    published: "2026-12-16", publishedTime: "20:39", updated: "2026-12-21",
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
    slug: "card-room", title: "The Card Room", url: "https://cards.stephens.page/",
    published: "2027-01-01",
    genre: "Card Game", hook: "Learn and play 100 traditional card games against computer opponents, even offline.",
    techStack: ["HTML/CSS", "PWA"], profile: "Either",
  },
  {
    slug: "horse-poker", title: "HORSE Poker", url: "https://horse.stephens.page/",
    published: "2026-06-17", updated: "2026-12-30",
    genre: "Card Game", hook: "Five poker games in rotation, built three times over. Browser, Mac and Android.",
    techStack: ["Bevy", "Unity", "Unreal Engine"], profile: "Either",
  },
  {
    slug: "the-long-night", title: "The Long Night", url: "https://long-night.stephens.page/",
    published: "2026-12-30",
    genre: "Hack and Slash", hook: "Hold a frozen gate with sword, shield and bow. Mac download.",
    techStack: ["Godot"], profile: "Laptop + Mouse",
  },
  {
    slug: "until-the-river-freezes", title: "Until the River Freezes", url: "https://ferry.stephens.page/",
    published: "2026-12-19",
    genre: "Adventure", hook: "Choose who shares each crossing in this short story. A playable draft.",
    techStack: ["2D Canvas", "HTML/CSS"], profile: "Either",
  },
  {
    slug: "practical-range", title: "Practical Range", url: "https://range.stephens.page/",
    published: "2026-06-17", updated: "2026-12-30",
    genre: "First-Person Shooter", hook: "Beat the clock on two stages. The second one shoots back. One range, built in four engines.",
    techStack: ["Three.js", "Bevy", "Unity", "Unreal Engine"], profile: "Either",
  },
  {
    slug: "codex", title: "Codex: Card-Time Strategy", url: "https://codex.stephens.page/",
    published: "2026-12-17", updated: "2026-12-19",
    genre: "Card Game", hook: "Play solo or challenge a friend in this unofficial adaptation of David Sirlin’s game.",
    techStack: ["HTML/CSS"], profile: "Laptop + Mouse",
  },
  {
    slug: "wire-report", title: "Wire Report", url: "https://wire.stephens.page",
    published: "2026-11-15", updated: "2026-12-07",
    genre: "Real-Time Strategy", hook: "Send fireteams to seize relays, solo or live 1v1.",
    techStack: ["Three.js", "WebSockets"], profile: "Laptop + Mouse",
  },
  {
    slug: "clowder-and-crest", title: "Clowder & Crest", url: "https://clowderandcrest.com",
    published: "2026-04-03", updated: "2026-12-16",
    genre: "Management", hook: "Recruit cats and grow a medieval guild.",
    techStack: ["Phaser 3", "Capacitor"], profile: "Either",
  },
  {
    slug: "thereish", title: "Thereish", url: "https://thereish.app/game",
    published: "2026-09-03", updated: "2026-12-10",
    genre: "Word Game", hook: "Bridge two far-apart words on 2–6 phones.",
    techStack: ["Elixir", "LiveView", "LLM"], profile: "Phone",
  },
  {
    slug: "channel-zero-news", title: "The Channel Zero News", url: "https://channelzeronews.app",
    published: "2026-05-29", updated: "2026-12-15",
    genre: "Party Game", hook: "Answer prompts and present the news live.",
    techStack: ["Rust", "Axum", "WebSockets"], profile: "Either",
  },
  {
    slug: "clave", title: "Clave", url: "https://clave.dance/",
    published: "2026-07-19", updated: "2026-12-16",
    genre: "Card Game", hook: "Dance salsa with a partner, one card at a time.",
    techStack: ["React", "Hono", "WebSockets"], profile: "Either",
  },
  {
    slug: "princess-rosie", title: "Princess Rosie", url: "https://rosie.stephens.page",
    published: "2026-08-22", updated: "2026-09-07",
    genre: "Adventure", hook: "Fly across Sicily to collect seven birthday stars.",
    techStack: ["Phaser 4", "PWA"], profile: "Either",
  },
  {
    slug: "the-public-city", title: "The Public City", url: "https://publiccity.stephens.page",
    published: "2026-12-16", updated: "2026-12-21",
    genre: "City Builder", hook: "Steer Philadelphia’s society from 1682 to 2050.",
    techStack: ["React", "LLM"], profile: "Laptop + Mouse",
  },
  {
    slug: "patzer", title: "Patzer", url: "https://chess.stephens.page",
    published: "2026-11-29", updated: "2026-12-16",
    genre: "Board Game", hook: "Play Stockfish or a friend, then review with a coach.",
    techStack: ["React", "Hono", "LLM"], profile: "Either",
  },
];

// New reads newest first, in explicit display order, covering both Genre
// Slices and External Games. Playable/External order cannot carry that order,
// so prepend newly released or graduated slugs here. Breach Line and Beltline sit last by choice.
const allReleased: (CatalogEntry | ExternalGame)[] = [...playable, ...externalGames];
const newSlugs = [
  "card-room", "practical-range", "horse-poker", "the-long-night", "until-the-river-freezes", "codex", "copper-vale", "the-public-city", "watchfires", "patzer", "sunset-claim", "ice-cut", "deep-vein", "crown-and-frontier", "rift-blade", "breach-line", "beltline",
];
export const newReleases: (CatalogEntry | ExternalGame)[] = newSlugs.map(
  slug => allReleased.find(game => game.slug === slug)!,
);
