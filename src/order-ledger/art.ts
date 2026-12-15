import type { CharterEffects } from "./charters";
import type { HoldingType, SeasonName, Terrain } from "./simulation";

// Order Ledger is printed as a woodcut almanac: a heavy ink key block over warm paper with one or two flat
// tones that change with the Season. Every picture here is inline SVG drawn on a 100 × 90 block. The
// tones are CSS custom properties (see style.css), so a Season changes the whole Valley without
// redrawing it. Rough woodcut edges are cut into the path data itself rather than made with SVG filters,
// which repaint every element they touch. All art is decorative: each control carries its own label.

const SVG_NS = "http://www.w3.org/2000/svg";

/** Shared hatching, defined once per page and referenced by every plot. */
const DEFS = `
  <pattern id="ol-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
    <line x1="0" y1="0" x2="0" y2="5" class="ink-line" stroke-width="1.5"/>
  </pattern>
  <pattern id="ol-hatch-fine" width="3.5" height="3.5" patternUnits="userSpaceOnUse" patternTransform="rotate(55)">
    <line x1="0" y1="0" x2="0" y2="3.5" class="ink-line" stroke-width="0.9"/>
  </pattern>
  <pattern id="ol-cross" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <path d="M0 0V5M0 0H5" class="ink-line" stroke-width="0.9"/>
  </pattern>`;

const TERRAIN_ART: Record<Terrain, string> = {
  Meadow: `
    <path class="tone-1" d="M-2 60 C18 52 34 55 52 58 S84 55 102 52 V92 H-2Z"/>
    <path class="ink-stroke" d="M-2 60 C18 52 34 55 52 58 S84 55 102 52" stroke-width="2.4"/>
    <path class="ink-stroke" d="M6 72 C26 66 44 69 62 71 S88 68 98 66 M10 82 C30 77 50 80 70 81 S90 79 96 78" stroke-width="1.4"/>
    <path class="ink-stroke" d="M17 42 l3 -9 l2 9 M22 42 l5 -7 M64 38 l2 -10 l3 10 M69 38 l5 -6 M38 30 l2 -8 l2 8 M82 26 l2 -8 l3 8" stroke-width="1.6"/>
    <circle class="tone-2 ink-edge" cx="30" cy="48" r="3.2"/><circle class="tone-2 ink-edge" cx="77" cy="44" r="2.6"/>
    <circle class="tone-2 ink-edge" cx="52" cy="40" r="2.2"/>`,
  River: `
    <path class="tone-1" d="M-2 34 C16 26 30 40 50 34 S82 24 102 32 V64 C84 56 70 70 50 64 S16 58 -2 66Z"/>
    <path class="hatch-fine" d="M-2 34 C16 26 30 40 50 34 S82 24 102 32 V64 C84 56 70 70 50 64 S16 58 -2 66Z"/>
    <path class="ink-stroke" d="M-2 34 C16 26 30 40 50 34 S82 24 102 32 M-2 66 C16 58 30 70 50 64 S84 56 102 64" stroke-width="2.6"/>
    <path class="paper-stroke shimmer" d="M10 46 C18 42 24 48 32 45 M44 52 C54 48 60 54 70 50 M74 41 C82 38 88 43 94 40" stroke-width="2.4"/>`,
  Hill: `
    <path class="tone-1" d="M-2 78 L26 34 L36 44 L54 18 L70 40 L78 32 L102 78Z"/>
    <path class="hatch" d="M54 18 L70 40 L78 32 L102 78 H60 L52 54Z"/>
    <path class="ink-stroke" d="M-2 78 L26 34 L36 44 L54 18 L70 40 L78 32 L102 78" stroke-width="2.6" stroke-linejoin="round"/>
    <path class="ink-stroke" d="M50 24 L46 34 M58 26 L56 32 M22 42 L18 50" stroke-width="1.4"/>
    <path class="paper-fill" d="M54 18 L49 27 L54 25 L58 28Z"/>`,
  Brambles: `
    <path class="tone-2" d="M8 70 C4 52 22 40 34 50 C40 30 64 28 70 46 C84 40 98 56 90 72Z"/>
    <path class="hatch" d="M8 70 C4 52 22 40 34 50 C40 30 64 28 70 46 C84 40 98 56 90 72Z"/>
    <path class="ink-stroke" d="M10 72 C14 50 30 46 36 60 C40 70 54 66 50 52 C46 38 64 34 70 48 C76 60 90 58 88 44 M24 54 C30 40 42 38 46 44 M60 66 C70 74 82 72 86 62" stroke-width="2.3"/>
    <path class="ink-stroke" d="M18 58 l-4 -3 M30 47 l2 -4 M44 64 l4 2 M58 40 l-3 -3 M72 56 l4 -1 M82 66 l2 4 M66 34 l1 -4" stroke-width="1.6"/>
    <circle class="tone-3 ink-edge" cx="40" cy="56" r="2.6"/><circle class="tone-3 ink-edge" cx="64" cy="58" r="2.4"/>
    <circle class="tone-3 ink-edge" cx="22" cy="64" r="2.2"/>`,
};

/** A plot of tilled ground: a parallelogram of furrows. */
const field = (x: number, y: number) => `
  <path class="tone-3 ink-edge" d="M${x} ${y + 18} L${x + 10} ${y} H${x + 40} L${x + 30} ${y + 18}Z" stroke-width="2"/>
  <path class="ink-stroke" d="M${x + 7} ${y + 13} H${x + 34} M${x + 10} ${y + 8} H${x + 37} M${x + 12.5} ${y + 3.5} H${x + 39}" stroke-width="1.3"/>`;

const barn = (x: number, y: number) => `
  <path class="paper-fill ink-edge" d="M${x} ${y + 22} V${y + 8} L${x + 11} ${y} L${x + 22} ${y + 8} V${y + 22}Z" stroke-width="2"/>
  <path class="accent" d="M${x - 2} ${y + 9} L${x + 11} ${y - 1} L${x + 24} ${y + 9} L${x + 22} ${y + 11} L${x + 11} ${y + 3} L${x} ${y + 11}Z"/>
  <path class="ink-stroke" d="M${x + 7} ${y + 22} V${y + 13} H${x + 15} V${y + 22} M${x + 7} ${y + 13} L${x + 15} ${y + 22} M${x + 15} ${y + 13} L${x + 7} ${y + 22}" stroke-width="1.3"/>`;

const silo = (x: number, y: number) => `
  <path class="tone-1 ink-edge" d="M${x} ${y + 28} V${y + 6} C${x} ${y - 2} ${x + 12} ${y - 2} ${x + 12} ${y + 6} V${y + 28}Z" stroke-width="2"/>
  <path class="hatch" d="M${x + 7} ${y + 28} V${y + 3} C${x + 10} ${y + 3} ${x + 12} ${y + 5} ${x + 12} ${y + 6} V${y + 28}Z"/>
  <path class="ink-stroke" d="M${x} ${y + 14} H${x + 12} M${x} ${y + 21} H${x + 12}" stroke-width="1.2"/>`;

const tree = (x: number, y: number, fruit: boolean) => `
  <path class="ink-stroke" d="M${x} ${y + 22} V${y + 9}" stroke-width="3"/>
  <path class="tone-1 ink-edge" d="M${x - 11} ${y + 6} C${x - 14} ${y - 6} ${x - 4} ${y - 13} ${x + 1} ${y - 10} C${x + 8} ${y - 14} ${x + 15} ${y - 4} ${x + 11} ${y + 5} C${x + 10} ${y + 13} ${x - 8} ${y + 14} ${x - 11} ${y + 6}Z" stroke-width="2"/>
  <path class="hatch" d="M${x + 1} ${y - 10} C${x + 8} ${y - 14} ${x + 15} ${y - 4} ${x + 11} ${y + 5} C${x + 10} ${y + 11} ${x + 4} ${y + 12} ${x + 2} ${y + 11}Z"/>
  ${fruit ? `<circle class="accent ink-edge" cx="${x - 5}" cy="${y}" r="2.4"/><circle class="accent ink-edge" cx="${x + 5}" cy="${y + 5}" r="2.4"/><circle class="accent ink-edge" cx="${x - 1}" cy="${y - 6}" r="2.2"/>` : ""}`;

const rocks = (x: number, y: number) => `
  <path class="paper-fill ink-edge" d="M${x} ${y + 16} L${x + 4} ${y + 4} L${x + 14} ${y} L${x + 24} ${y + 6} L${x + 26} ${y + 16}Z" stroke-width="2"/>
  <path class="hatch" d="M${x + 14} ${y} L${x + 24} ${y + 6} L${x + 26} ${y + 16} H${x + 15} L${x + 13} ${y + 8}Z"/>
  <path class="tone-1 ink-edge" d="M${x + 18} ${y + 16} L${x + 22} ${y + 10} L${x + 32} ${y + 9} L${x + 36} ${y + 16}Z" stroke-width="1.8"/>`;

const blocks = (x: number, y: number) => `
  <rect class="paper-fill ink-edge" x="${x}" y="${y + 8}" width="12" height="9" stroke-width="1.8"/>
  <rect class="paper-fill ink-edge" x="${x + 12}" y="${y + 8}" width="12" height="9" stroke-width="1.8"/>
  <rect class="tone-1 ink-edge" x="${x + 6}" y="${y - 1}" width="12" height="9" stroke-width="1.8"/>
  <path class="hatch-fine" d="M${x + 18} ${y + 8} h6 v9 h-6Z"/>`;

const derrick = (x: number, y: number) => `
  <path class="ink-stroke" d="M${x} ${y + 30} L${x + 9} ${y} L${x + 18} ${y + 30} M${x + 4} ${y + 18} H${x + 14} M${x + 9} ${y} L${x + 26} ${y + 6} V${y + 18}" stroke-width="2.2" stroke-linejoin="round"/>
  <rect class="accent ink-edge" x="${x + 22}" y="${y + 18}" width="8" height="6"/>`;

const windmill = (x: number, y: number, height: number) => `
  <path class="paper-fill ink-edge" d="M${x - 8} ${y + height} L${x - 5} ${y + 6} H${x + 5} L${x + 8} ${y + height}Z" stroke-width="2"/>
  <path class="hatch" d="M${x + 1} ${y + 6} H${x + 5} L${x + 8} ${y + height} H${x + 1}Z"/>
  <path class="accent ink-edge" d="M${x - 6} ${y + 7} L${x} ${y - 1} L${x + 6} ${y + 7}Z"/>
  <path class="ink-stroke" d="M${x - 2.5} ${y + height} v-7 h5 v7" stroke-width="1.3"/>
  <g class="sails" style="transform-origin: ${x}px ${y + 6}px">
    <path class="paper-fill ink-edge" d="M${x} ${y + 6} L${x - 3} ${y - 16} L${x + 3} ${y - 17}Z M${x} ${y + 6} L${x + 22} ${y + 3} L${x + 23} ${y + 9}Z M${x} ${y + 6} L${x + 3} ${y + 28} L${x - 3} ${y + 29}Z M${x} ${y + 6} L${x - 22} ${y + 9} L${x - 23} ${y + 3}Z" stroke-width="1.6"/>
    <circle class="ink-fill" cx="${x}" cy="${y + 6}" r="2.4"/>
  </g>`;

const sacks = (x: number, y: number) => `
  <path class="tone-3 ink-edge" d="M${x} ${y + 12} C${x - 2} ${y + 4} ${x + 2} ${y} ${x + 6} ${y} C${x + 10} ${y} ${x + 14} ${y + 4} ${x + 12} ${y + 12}Z" stroke-width="1.6"/>
  <path class="tone-3 ink-edge" d="M${x + 10} ${y + 12} C${x + 8} ${y + 5} ${x + 12} ${y + 2} ${x + 16} ${y + 2} C${x + 20} ${y + 2} ${x + 24} ${y + 5} ${x + 22} ${y + 12}Z" stroke-width="1.6"/>`;

const stall = (x: number, y: number) => `
  <path class="ink-stroke" d="M${x + 2} ${y + 26} V${y + 10} M${x + 26} ${y + 26} V${y + 10}" stroke-width="2"/>
  <rect class="tone-3 ink-edge" x="${x}" y="${y + 18}" width="28" height="8" stroke-width="1.8"/>
  <path class="paper-fill ink-edge" d="M${x - 3} ${y + 11} L${x + 2} ${y} H${x + 26} L${x + 31} ${y + 11}Z" stroke-width="1.8"/>
  <path class="accent" d="M${x + 3.5} ${y + 1} L${x - 0.5} ${y + 10} H${x + 6} L${x + 9} ${y + 1}Z M${x + 14.5} ${y + 1} L${x + 13} ${y + 10} H${x + 19} L${x + 20} ${y + 1}Z M${x + 25} ${y + 1} L${x + 25.5} ${y + 10} H${x + 30} L${x + 26} ${y + 1}Z"/>
  <path class="ink-stroke" d="M${x - 3} ${y + 11} L${x + 2} ${y} H${x + 26} L${x + 31} ${y + 11}Z" stroke-width="1.8"/>
  <circle class="tone-1 ink-edge" cx="${x + 8}" cy="${y + 16}" r="2.6"/><circle class="accent ink-edge" cx="${x + 20}" cy="${y + 16}" r="2.6"/>`;

const pennant = (x: number, y: number) => `
  <path class="ink-stroke" d="M${x} ${y + 34} V${y}" stroke-width="2"/>
  <path class="accent ink-edge wave" d="M${x} ${y + 1} L${x + 16} ${y + 5} L${x} ${y + 10}Z" stroke-width="1.6"/>`;

const cottage = (x: number, y: number, scale: number) => `
  <g transform="translate(${x} ${y}) scale(${scale})">
    <rect class="ink-fill" x="16" y="-4" width="5" height="10"/>
    <path class="paper-fill ink-edge" d="M0 28 V12 L13 2 L26 12 V28Z" stroke-width="2"/>
    <path class="tone-1 ink-edge" d="M-3 13 L13 0 L29 13 L26 15 L13 5 L0 15Z" stroke-width="1.6"/>
    <path class="hatch" d="M13 0 L29 13 L26 15 L13 5Z"/>
    <rect class="glow ink-edge" x="5" y="16" width="6" height="6" stroke-width="1.4"/>
    <path class="ink-stroke" d="M16 28 V19 H22 V28" stroke-width="1.6"/>
  </g>`;

const smoke = (x: number, y: number) => `
  <path class="ink-stroke smoke" d="M${x} ${y} C${x - 5} ${y - 5} ${x + 5} ${y - 9} ${x} ${y - 14} C${x - 4} ${y - 18} ${x + 4} ${y - 21} ${x + 1} ${y - 25}" stroke-width="1.6"/>`;

const HOLDING_ART: Record<HoldingType, (tier: number) => string> = {
  Farm: tier => [
    field(tier > 1 ? 4 : 28, 56),
    tier > 1 ? barn(56, 32) : "",
    tier > 2 ? silo(80, 26) : "",
  ].join(""),
  Orchard: tier => [
    tree(50, 34, tier > 2),
    tier > 1 ? tree(24, 46, tier > 2) : "",
    tier > 1 ? tree(76, 46, tier > 2) : "",
  ].join(""),
  Quarry: tier => [
    rocks(tier > 1 ? 10 : 32, 52),
    tier > 1 ? blocks(56, 50) : "",
    tier > 2 ? derrick(60, 14) : "",
  ].join(""),
  Mill: tier => [
    windmill(tier > 1 ? 40 : 50, tier > 1 ? 22 : 30, tier > 1 ? 46 : 36),
    tier > 2 ? sacks(66, 60) : "",
  ].join(""),
  Market: tier => [
    stall(tier > 1 ? 10 : 36, 44),
    tier > 1 ? stall(56, 44) : "",
    tier > 2 ? pennant(48, 8) : "",
  ].join(""),
  Hearth: tier => [
    cottage(tier > 1 ? 18 : 36, tier > 1 ? 28 : 36, tier > 1 ? 1.15 : 1),
    tier > 2 ? cottage(60, 40, 0.85) : "",
    tier > 1 ? smoke(41, 24) : smoke(53, 32),
  ].join(""),
};

/** Woodcut tally notches, one per Tier, cut into the block's top-right corner. */
function tally(tier: number) {
  return Array.from({ length: tier }, (_, i) =>
    `<path class="ink-stroke" d="M${88 - i * 6} 5 l-1.5 11" stroke-width="2.6"/>`).join("");
}

type CharterMark = keyof CharterEffects;

const CHARTER_MARK: Record<CharterMark, string> = {
  river: `<path class="paper-stroke" d="M8 18 c4 -4 8 4 12 0 s8 4 12 0 M8 25 c4 -4 8 4 12 0 s8 4 12 0" stroke-width="2.4"/>`,
  orchard: `<path class="paper-stroke" d="M20 31 V22" stroke-width="2.4"/><circle class="paper-fill" cx="20" cy="16" r="8"/>`,
  quarry: `<path class="paper-fill" d="M8 30 L13 18 L22 14 L32 22 L33 30Z"/>`,
  mill: `<path class="paper-fill" d="M20 20 L17 6 L23 6Z M20 20 L34 17 L34 23Z M20 20 L23 34 L17 34Z M20 20 L6 23 L6 17Z"/>`,
  market: `<path class="paper-fill" d="M7 17 L11 9 H29 L33 17Z M10 19 H30 V31 H10Z"/>`,
  hearth: `<path class="paper-fill" d="M20 8 C26 16 30 20 26 28 C24 32 16 32 14 28 C10 20 16 16 20 8Z"/>`,
  clear: `<path class="paper-stroke" d="M12 30 L26 16 C30 12 30 8 26 7 C30 12 22 18 16 18" stroke-width="2.6"/>`,
  winterCrops: `<path class="paper-stroke" d="M20 7 V33 M9 13 L31 27 M31 13 L9 27" stroke-width="2.4"/>`,
  tended: `<path class="paper-stroke" d="M20 32 V18 M20 22 C14 22 11 16 12 12 C17 12 20 16 20 22 M20 19 C26 19 29 13 28 9 C23 9 20 13 20 19" stroke-width="2.2"/>`,
  spring: `<circle class="paper-fill" cx="20" cy="13" r="4.5"/><circle class="paper-fill" cx="27" cy="19" r="4.5"/><circle class="paper-fill" cx="24" cy="27" r="4.5"/><circle class="paper-fill" cx="16" cy="27" r="4.5"/><circle class="paper-fill" cx="13" cy="19" r="4.5"/>`,
  summer: `<circle class="paper-fill" cx="20" cy="20" r="7"/><path class="paper-stroke" d="M20 5 V10 M20 30 V35 M5 20 H10 M30 20 H35 M9 9 L12.5 12.5 M27.5 27.5 L31 31 M31 9 L27.5 12.5 M12.5 27.5 L9 31" stroke-width="2.2"/>`,
  meadow: `<path class="paper-stroke" d="M10 31 L13 15 L16 31 M18 31 L21 11 L24 31 M26 31 L29 17 L31 31" stroke-width="2.2"/>`,
};

const SEASON_EMBLEM: Record<SeasonName, string> = {
  Spring: CHARTER_MARK.spring,
  Summer: CHARTER_MARK.summer,
  Autumn: `<path class="paper-fill" d="M20 6 C30 12 32 24 22 33 L20 30 L18 33 C8 24 10 12 20 6Z"/><path class="ink-stroke" d="M20 34 V12 M20 20 L26 16 M20 26 L14 22" stroke-width="1.4"/>`,
  Winter: CHARTER_MARK.winterCrops,
};

function svg(viewBox: string, className: string, markup: string) {
  const element = document.createElementNS(SVG_NS, "svg");
  element.setAttribute("viewBox", viewBox);
  element.setAttribute("class", className);
  element.setAttribute("aria-hidden", "true");
  element.setAttribute("focusable", "false");
  // Every string here is a constant from this module, never player input.
  element.innerHTML = markup;
  return element;
}

/** Adds the shared hatch patterns to the page once. */
export function mountArtDefs(parent: Element) {
  const defs = svg("0 0 0 0", "art-defs", `<defs>${DEFS}</defs>`);
  defs.setAttribute("width", "0");
  defs.setAttribute("height", "0");
  parent.prepend(defs);
}

const fitted = new Map<string, string>();

/**
 * The view box that frames a Holding at a Tier, so a lone Tier 1 tree fills its block as fully as a Tier 3
 * orchard. Measured once per Holding and Tier in a hidden SVG, then cached.
 */
function holdingViewBox(type: HoldingType, tier: number) {
  const key = `${type}:${tier}`;
  const known = fitted.get(key);
  if (known) return known;
  const probe = svg("0 0 100 90", "art-probe", `<g>${HOLDING_ART[type](tier)}</g>`);
  probe.setAttribute("style", "position:absolute;width:100px;height:90px;visibility:hidden;pointer-events:none");
  document.body.append(probe);
  const box = (probe.firstElementChild as SVGGraphicsElement).getBBox();
  probe.remove();
  if (!box.width || !box.height) return "0 0 100 90";
  // Pad for stroke width, then widen whichever side keeps the block's 100 × 90 proportions.
  let width = box.width + 8;
  let height = box.height + 8;
  if (width / height > 100 / 90) height = width * 0.9;
  else width = height / 0.9;
  const viewBox = [box.x + box.width / 2 - width / 2, box.y + box.height / 2 - height / 2, width, height]
    .map(value => value.toFixed(1)).join(" ");
  fitted.set(key, viewBox);
  return viewBox;
}

function framedHolding(type: HoldingType, tier: number) {
  // The top two thirds of the block, clear of the caption chip at its foot.
  return `<svg x="3" y="1" width="94" height="64" viewBox="${holdingViewBox(type, tier)}" overflow="visible">${HOLDING_ART[type](tier)}</svg>`;
}

export function plotArt(terrain: Terrain, holding: { type: HoldingType; tier: number } | null) {
  const block = holding
    ? `<g class="terrain-ghost">${TERRAIN_ART[terrain]}</g>${framedHolding(holding.type, holding.tier)}${tally(holding.tier)}`
    : TERRAIN_ART[terrain];
  return svg("0 0 100 90", "plot-art", block);
}

export function holdingArt(type: HoldingType) {
  return svg(holdingViewBox(type, 1), "holding-art", HOLDING_ART[type](1));
}

export function charterSeal(effects: CharterEffects) {
  const mark = (Object.keys(effects)[0] ?? "meadow") as CharterMark;
  return svg("0 0 40 40", "charter-seal", `<path class="seal" d="M20 1.5 l4 3.2 5-1 2.2 4.6 4.8 1.8 -.4 5 3.4 3.8 -2.6 4.4 1 5 -4.4 2.4 -1.4 4.9 -5 .2 -3.6 3.6 -4-3 -4 3 -3.6-3.6 -5-.2 -1.4-4.9 -4.4-2.4 1-5 -2.6-4.4 3.4-3.8 -.4-5 4.8-1.8 2.2-4.6 5 1Z"/>${CHARTER_MARK[mark]}`);
}

export function seasonEmblem(season: SeasonName) {
  return svg("0 0 40 40", "season-emblem", `<circle class="seal" cx="20" cy="20" r="19"/>${SEASON_EMBLEM[season]}`);
}
