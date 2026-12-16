import { mountChecklist } from "../kit/tutorial";
import { place } from "./describe";
import { orderReadiness, player, quote, rival, toolNames, tools, type Tool } from "./input";
import { distance } from "./ridge";
import type { Night, Site } from "./rules";

export const tutorialSeed = "watchfires-tutorial";
export const tutorialCamps: [number, number] = [2, 34];

const steps = [
  { tool: "light", label: "Light a Watchfire", isComplete: (night: Night) =>
    night.events.some(event => event.type === "lit" && event.side === player && event.fire === "Watchfire") },
  { tool: "stoke", label: "Stoke a Bonfire", isComplete: (night: Night) =>
    night.events.some(event => event.type === "lit" && event.side === player && event.fire === "Bonfire") },
  { tool: "douse", label: "Douse rival ground", isComplete: (night: Night) =>
    night.events.some(event => event.type === "doused" && event.side === player) },
  { tool: "flare", label: "Flare a Watchfire", isComplete: (night: Night) =>
    night.events.some(event => event.type === "flared" && event.side === player) },
  { tool: "forge", label: "Forge a Craft", isComplete: (night: Night) =>
    night.events.some(event => event.type === "crafted" && event.side === player) },
  { tool: "guard", label: "Post a Guard", isComplete: (night: Night) => night.sides[player].guard !== null },
  { tool: "hill", label: "Hold a Beacon Hill at the Horn", isComplete: (night: Night) =>
    night.events.some(event => event.type === "horn") && night.hills.some(id => night.hexes[id].owner === player) },
] as const;

interface Hint {
  tool?: Tool;
  target: Site | null;
  text?: string;
}

/** The next pending lesson suggests a legal hex, even when the player takes a different route. */
function hint(night: Night, lesson: typeof steps[number]["tool"]): Hint {
  const hills = night.hills.map(id => night.hexes[id]);
  const held = hills.find(hill => hill.owner === player);
  if (lesson === "hill" && held) {
    return { target: held, text: `Hold this Beacon Hill (${place(held)}) until the Horn sounds.` };
  }
  const { Hearth, Torch, Forge } = night.sides[player].clocks;
  if ((lesson === "light" && Hearth.tell?.kind === "light") ||
      (lesson === "stoke" && Hearth.tell?.kind === "stoke") ||
      (lesson === "douse" && Torch.tell?.kind === "douse") ||
      (lesson === "flare" && Torch.tell?.kind === "flare") ||
      (lesson === "forge" && Forge.tell)) {
    return { target: null, text: `Wait for ${toolNames[lesson]} to finish.` };
  }

  // If all of your Watchfires were stoked before Flare, Light another one first.
  const legal = (tool: Tool) => night.hexes.filter(site => !("refused" in quote(night, { tool, craft: "Bellows" }, site.id)));
  let tool: Tool = lesson === "hill" ? "light" : lesson;
  let sites = legal(tool);
  if (!sites.length && (tool === "stoke" || tool === "flare")) {
    if (Hearth.tell?.kind === "light") return { target: null, text: "Wait for your Watchfire to catch." };
    tool = "light";
    sites = legal(tool);
  }
  if (lesson === "douse") {
    const fire = sites.find(site => site.fire?.kind === "Watchfire" && site.fire.side === rival);
    const target = fire ?? sites[0];
    return target ? { tool, target } : { target: null, text: "Wait for the rival to Light an exposed Watchfire." };
  }
  const toHill = (site: Site) => Math.min(...hills.map(hill => distance(hill, site)));
  sites.sort((left, right) => toHill(left) - toHill(right));
  return { tool, target: sites[0] ?? null };
}

export function mountTutorial(container: HTMLElement, done: () => void) {
  const checklist = mountChecklist(container, steps, { done });

  return {
    get finished() { return checklist.firstPendingIndex < 0; },
    update(night: Night) {
      checklist.update(night);
      const next = steps[checklist.firstPendingIndex];
      if (!next) return { target: null, text: "Checklist complete. Hold two Beacon Hills at the Horn to earn a Feat." };
      const { tool, target, text } = hint(night, next.tool);
      if (!tool || !target) return { target: target?.id ?? null, text: text ?? "Wait for an open hex on your Link." };
      const terms = quote(night, { tool, craft: "Bellows" }, target.id);
      let instruction = "Choose";
      if (!("refused" in terms)) {
        const readiness = orderReadiness(night, terms);
        if (readiness === "cooldown") instruction = `When ${terms.clock} is ready, choose`;
        else if (readiness === "fuel") instruction = `At ${terms.cost} Fuel, choose`;
      }
      return {
        target: target.id,
        text: `${instruction} ${toolNames[tool]} (${tools.indexOf(tool) + 1}), then the outlined hex (${place(target)}).`,
      };
    },
  };
}
