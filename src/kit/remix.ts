import { readStoredFlag, writeStoredFlag } from "./storage";

// Keep the rule set attached to the seed through replay, copy and fresh rolls.
export const remixPrefix = "remix:";
export const isRemix = (seed: string) => seed.startsWith(remixPrefix);

export const remixes: Record<string, { name: string; rule: string }> = {
  "ice-cut": {
    name: "Feeding Frenzy",
    rule: "Start with two lives. Catch 2+ fish in one cut to earn a life, up to three. Every pike roams from pond two.",
  },
  "rift-blade": {
    name: "Fireworks",
    rule: "Start with Multi-Blade and Explosive Recall. Parry a shot to gain a shield, up to three.",
  },
  "supply-line": {
    name: "Catch Up",
    rule: "Vanguards capture at half speed. When only one side holds flags, the other pays 15 less for Mills and Fortify.",
  },
  "sunset-claim": {
    name: "Gold Rush",
    rule: "Harvest a Relic Shrine to refill Daylight. From night two, each raid brings an extra raider.",
  },
  "order-ledger": {
    name: "Wild Growth",
    rule: "Your first Clear each season is free. Build on a cleared plot in the same season to start at Tier 2.",
  },
  "breach-line": {
    name: "Last Stand",
    rule: "Trade half your Grid Integrity for Servo Legs and Breaching Bash. Push the swarm into pits.",
  },
  "copper-vale": {
    name: "Long Blackout",
    rule: "Cuts in the Line Crews duel last 20 seconds instead of 14. Protect your best routes with loops.",
  },
  watchfires: {
    name: "Firekeeper",
    rule: "Both sides can light and upgrade fires for half the fuel in half the time on guarded ground.",
  },
  "crown-and-frontier": {
    name: "Sacred Muster",
    rule: "Each shrine you hold speeds unit training by 50%. The rival gets the same bonus.",
  },
  "deep-vein": {
    name: "Second Wind",
    rule: "Sprint through flare light to recharge stamina. Outside the light, sprinting costs twice as much.",
  },
  beltline: {
    name: "Rush Orders",
    rule: "Deliver plates and wire together, then circuits, then cores. You have just 90 seconds per contract.",
  },
};

const starKey = (slug: string) => `games:remix-star:${slug}`;
export const hasStar = (slug: string) => readStoredFlag(starKey(slug));
export function winStar(slug: string) {
  writeStoredFlag(starKey(slug), true);
  return hasStar(slug);
}
