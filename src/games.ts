export type InputProfile = "Laptop + Mouse" | "Phone" | "Either";

export type Genre =
  | "Action Roguelike"
  | "Adventure"
  | "Arcade"
  | "Automation"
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
    hook: "Fortify before nightfall.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "supply-line", title: "Supply Line", genre: "Real-Time Strategy",
    hook: "Take flags. Storm the keep.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "ice-cut", title: "Ice Cut", genre: "Arcade",
    hook: "Slice the ice to catch fish.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "order-ledger", title: "Order Ledger", genre: "City Builder",
    hook: "Build for the Harvest.", techStack: ["HTML/CSS"], profile: "Either",
  },
  {
    slug: "rift-blade", title: "Rift Blade", genre: "Action Roguelike",
    hook: "Dash, throw and catch.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "crown-and-frontier", title: "Crown & Frontier", genre: "Real-Time Strategy",
    hook: "Seize the rival keep.", techStack: ["2D Canvas"], profile: "Laptop + Mouse",
  },
  {
    slug: "deep-vein", title: "Deep Vein", genre: "First-Person Shooter",
    hook: "Mine deep. Get out.", techStack: ["Three.js"], profile: "Laptop + Mouse",
  },
  {
    slug: "beltline", title: "Beltline", genre: "Automation",
    hook: "Race to route the ore.", techStack: ["2D Canvas"], profile: "Laptop + Mouse",
  },
  {
    slug: "breach-line", title: "Breach Line", genre: "Turn-Based Tactics",
    hook: "Outflank the swarm.", techStack: ["2D Canvas"], profile: "Either",
  },
  {
    slug: "watchfires", title: "Watchfires", genre: "Real-Time Strategy",
    hook: "Out-burn a rival by Dawn.", techStack: ["2D Canvas"], profile: "Either",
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
    slug: "wire-report", title: "Wire Report", url: "https://wire.stephens.page",
    genre: "Real-Time Strategy", hook: "Contest relays solo or head to head.",
    techStack: ["Three.js", "WebSockets"], profile: "Laptop + Mouse",
  },
  {
    slug: "clowder-and-crest", title: "Clowder & Crest", url: "https://clowderandcrest.com",
    genre: "Management", hook: "Recruit cats and grow a medieval guild.",
    techStack: ["Phaser 3", "Capacitor"], profile: "Either",
  },
  {
    slug: "thereish", title: "Thereish", url: "https://thereish.app/game",
    genre: "Word Game", hook: "Bridge two words on 2–6 phones and a laptop.",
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
    genre: "City Builder", hook: "Steer Philadelphia’s sociological fabric across centuries.",
    techStack: ["React", "LLM"], profile: "Laptop + Mouse",
  },
];

// New reads newest first, in explicit display order, covering both Genre
// Slices and External Games. Playable/External order cannot carry that order,
// so prepend newly released or graduated slugs here. Breach Line and Beltline sit last by choice.
const allReleased: (CatalogEntry | ExternalGame)[] = [...playable, ...externalGames];
const newSlugs = [
  "the-public-city", "watchfires", "sunset-claim", "ice-cut", "deep-vein", "crown-and-frontier", "rift-blade", "breach-line", "beltline",
];
export const newReleases: (CatalogEntry | ExternalGame)[] = newSlugs.map(
  slug => allReleased.find(game => game.slug === slug)!,
);
