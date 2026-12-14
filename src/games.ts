import art from "./art.svg";
import "./catalog.css";

export type InputProfile = "Laptop + Mouse" | "Phone" | "Either";

export interface CatalogEntry {
  slug: string;
  title: string;
  hook: string;
  profile: InputProfile;
}

export const playable: CatalogEntry[] = [
  { slug: "sunset-claim", title: "Sunset Claim", hook: "Fortify before nightfall.", profile: "Either" },
  { slug: "supply-line", title: "Supply Line", hook: "Take flags. Storm the keep.", profile: "Phone" },
  { slug: "ice-cut", title: "Ice Cut", hook: "Slice the ice to catch fish.", profile: "Phone" },
  { slug: "order-ledger", title: "Order Ledger", hook: "Build for the Harvest.", profile: "Either" },
  { slug: "breach-line", title: "Breach Line", hook: "Outflank the swarm.", profile: "Either" },
  { slug: "rift-blade", title: "Rift Blade", hook: "Dash, throw and catch.", profile: "Either" },
];

export const upcoming: CatalogEntry[] = [
  { slug: "beltline", title: "Beltline", hook: "Race to route the ore.", profile: "Laptop + Mouse" },
  { slug: "deep-vein", title: "Deep Vein", hook: "Mine deep. Get out.", profile: "Laptop + Mouse" },
  { slug: "crown-and-frontier", title: "Crown & Frontier", hook: "Seize the rival keep.", profile: "Laptop + Mouse" },
];

export function gameInfo({ slug, title, hook, profile }: CatalogEntry, heading: "h1" | "h3") {
  return `
    <svg class="art" viewBox="0 0 112 56" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <use href="${art}#${slug}"/>
    </svg>
    <div class="info">
      <${heading} class="title" id="${slug}">${title}</${heading}>
      <span class="hook" id="${slug}-hook">${hook}</span>
      <span class="profile" id="${slug}-profile">
        <svg viewBox="0 0 22 16" aria-hidden="true"><use href="${art}#${icons[profile]}"/></svg>
        ${profile}
      </span>
    </div>`;
}

const icons = { "Laptop + Mouse": "laptop", Phone: "phone", Either: "either" };
