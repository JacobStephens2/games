import { distance } from "./ridge";
import { flarePushMultiplier, sides, type Night, type Side, type Site } from "./rules";

function trace(night: Night, side: Side) {
  const root = night.hexes[night.sides[side].camp];
  const queue = [root];
  root.linked = true;
  for (const site of queue) {
    for (const id of site.neighbors) {
      const neighbor = night.hexes[id];
      if (!neighbor.linked && neighbor.owner === side) {
        neighbor.linked = true;
        queue.push(neighbor);
      }
    }
  }
}

function project(night: Night, lit: Set<Site>) {
  const { hexes } = night;
  for (const site of hexes) {
    site.linked = false;
    site.push.fill(0);
  }
  for (const site of lit) {
    const { side, kind } = site.fire!;
    const camp = hexes[night.sides[side].camp];
    const base = (kind === "Bonfire" ? 3 : 2) - Math.floor(distance(site, camp) / 5);
    const power = base * (site.flareUntil > night.tick ? flarePushMultiplier : 1);
    site.push[side] = Math.max(site.push[side], kind === "Camp" ? 10 : power + 1);
    for (const id of site.neighbors) {
      const push = hexes[id].push;
      push[side] = Math.max(push[side], power);
    }
  }
  for (const site of hexes) {
    const [west, east] = site.push;
    site.owner = site.charredUntil > night.tick || west === east ? null : west > east ? 0 : 1;
  }
  for (const side of sides) trace(night, side);
}

export function supply(night: Night) {
  // Grow from Camp, never from yesterday's territory. A cut-off fire cannot
  // project a path around its own cut. Resolve each wave for both sides at once.
  const fires = night.hexes.filter(site => site.fire);
  const lit = new Set(night.sides.map(player => night.hexes[player.camp]));
  const severed = new Set<Site>();
  let changed: boolean;
  do {
    project(night, lit);
    changed = false;
    for (const site of fires) {
      const { side } = site.fire!;
      if (lit.has(site)) {
        if (site.linked && site.owner === side) continue;
        // Don't let two fires keep cutting and restarting one another
        // on the strength of a neighboring hex alone.
        severed.add(site);
        lit.delete(site);
      } else {
        if (severed.has(site)) continue;
        const reached = site.neighbors.some(id => {
          const neighbor = night.hexes[id];
          return neighbor.linked && neighbor.owner === side;
        });
        if (!reached) continue;
        lit.add(site);
      }
      changed = true;
    }
    if (!changed) {
      // An opposing source may itself have gone Dark in a later wave.
      // Reconnect only on a proven Link to the site itself, one at a time
      // so each new source's effects are visible to the next.
      const restored = fires.find(site =>
        severed.has(site) && site.linked && site.owner === site.fire!.side,
      );
      if (restored) {
        severed.delete(restored);
        lit.add(restored);
        changed = true;
      }
    }
  } while (changed);

  for (const player of night.sides) player.fuelTwelfthsPerSecond = 2;
  for (const site of night.hexes) {
    const craft = site.craft;
    if (!craft) continue;
    craft.dark = !site.linked || site.owner !== craft.side;
    if (craft.kind === "Bellows" && !craft.dark) night.sides[craft.side].fuelTwelfthsPerSecond++;
  }
  for (const site of fires) {
    const fire = site.fire!;
    if (!lit.has(site)) {
      fire.darkSince ??= night.tick;
      continue;
    }
    fire.darkSince = null;
    if (fire.kind !== "Camp") night.sides[fire.side].fuelTwelfthsPerSecond += fire.kind === "Bonfire" ? 3 : 1;
  }
}
