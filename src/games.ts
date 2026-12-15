export type InputProfile = "Laptop + Mouse" | "Phone" | "Either";

export interface CatalogEntry {
  slug: string;
  title: string;
  hook: string;
  profile: InputProfile;
}

export const playable: CatalogEntry[] = [
  { slug: "sunset-claim", title: "Sunset Claim", hook: "Fortify before nightfall.", profile: "Either" },
  { slug: "supply-line", title: "Supply Line", hook: "Take flags. Storm the keep.", profile: "Either" },
  { slug: "ice-cut", title: "Ice Cut", hook: "Slice the ice to catch fish.", profile: "Either" },
  { slug: "order-ledger", title: "Order Ledger", hook: "Build for the Harvest.", profile: "Either" },
  { slug: "rift-blade", title: "Rift Blade", hook: "Dash, throw and catch.", profile: "Either" },
  { slug: "crown-and-frontier", title: "Crown & Frontier", hook: "Seize the rival keep.", profile: "Laptop + Mouse" },
  { slug: "deep-vein", title: "Deep Vein", hook: "Mine deep. Get out.", profile: "Laptop + Mouse" },
  { slug: "beltline", title: "Beltline", hook: "Race to route the ore.", profile: "Laptop + Mouse" },
  { slug: "breach-line", title: "Breach Line", hook: "Outflank the swarm.", profile: "Either" },
  { slug: "watchfires", title: "Watchfires", hook: "Out-burn a rival by Dawn.", profile: "Either" },
];

// New reads newest first, in explicit display order. Playable order cannot
// carry that order: a graduated Round 1 game keeps its early Play now place
// yet must still be able to lead New, so prepend its slug here on graduation.
const newSlugs = [
  "watchfires", "sunset-claim", "ice-cut", "breach-line", "beltline", "deep-vein", "crown-and-frontier", "rift-blade",
];
export const newReleases = newSlugs.map(slug => playable.find(game => game.slug === slug)!);
export const upcoming: CatalogEntry[] = [];

export interface ExternalGame extends CatalogEntry {
  url: string;
  genre: string;
}

export function previewPath(game: CatalogEntry | ExternalGame) {
  const directory = "url" in game ? "external" : "slices";
  return `/previews/${directory}/${game.slug}.webp`;
}

export const externalGames: ExternalGame[] = [
  {
    slug: "wire-report", title: "Wire Report", url: "https://wire.stephens.page",
    genre: "Strategy", hook: "Contest relays solo or head to head.", profile: "Laptop + Mouse",
  },
  {
    slug: "clowder-and-crest", title: "Clowder & Crest", url: "https://clowderandcrest.com",
    genre: "Management", hook: "Recruit cats and grow a medieval guild.", profile: "Either",
  },
  {
    slug: "thereish", title: "Thereish", url: "https://thereish.app/game",
    genre: "Word game", hook: "Bridge two words on 2–6 phones and a laptop.", profile: "Phone",
  },
  {
    slug: "channel-zero-news", title: "The Channel Zero News", url: "https://channelzeronews.app",
    genre: "Party game", hook: "Answer prompts and present the news live.", profile: "Either",
  },
  {
    slug: "clave", title: "Clave", url: "https://clave.dance/",
    genre: "Co-op cards", hook: "Dance salsa with a partner, one card at a time.", profile: "Either",
  },
  {
    slug: "princess-rosie", title: "Princess Rosie", url: "https://rosie.stephens.page",
    genre: "Flying adventure", hook: "Fly across Sicily to collect seven birthday stars.", profile: "Either",
  },
];
