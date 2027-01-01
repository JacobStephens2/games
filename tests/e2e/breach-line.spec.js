import {
  abilities, squadRoles, abilityTargets, endTurn, moveUnit, nameOf, reachableTiles, squadOf, squadUnit, unitAt,
  useAbility,
} from "../../src/breach-line/encounter.ts";
import { friendlyHarm } from "../../src/breach-line/friendly-fire.ts";
import { createOperation, draftPerk, progress, scorecard } from "../../src/breach-line/operation.ts";
import { perkNames, perks } from "../../src/breach-line/perks.ts";
import { planTurn } from "./breach-line-bot.js";
import { expect, expectFreshSeed, expectScreenToStayOpen, test as base } from "./browser.js";
import { mockRunEndVote } from "./vote-api.js";

const seed = "first-snow";
const firstEncounter = () => createOperation(seed).encounter;

// The board is a canvas, so the simulation says which tiles to press and the page's own
// controls and status line say what happened.
const test = base.extend({
  board: async ({ page, origin, hasTouch, activate }, use) => {
    // The board's tests count synthesized tones, so they play the pre-ADR 0005 audio. The Sampled Cue
    // path has its own test below.
    await page.goto(`${origin}breach-line/?seed=${seed}&audio=classic`);
    const canvas = page.getByRole("img", { name: /^Breach Line board/ });
    await expect(page.getByRole("status", { name: "Turn" })).toHaveText("1/6");
    const point = async ({ x, y }) => {
      const box = await canvas.boundingBox();
      return [box.x + (x + 0.5) * box.width / 8, box.y + (y + 0.5) * box.height / 8];
    };
    const tap = async tile => page.touchscreen.tap(...await point(tile));
    // A finger previews with a first tap. A mouse previews by hovering.
    const aim = async tile => hasTouch ? tap(tile) : page.mouse.move(...await point(tile));
    const confirm = async tile => hasTouch ? tap(tile) : page.mouse.click(...await point(tile));
    const press = async tile => {
      await aim(tile);
      await confirm(tile);
    };
    const roster = role => page.getByRole("group", { name: "Squad" })
      .getByRole("button", { name: squadRoles[role].name });
    await use({
      canvas, aim, confirm, roster,
      /**
       * Gives one of the bot's commands through the page: select, move, then aim and confirm the ability.
       * A command that would hurt the squad is confirmed too, unless `askFriendlyFire` leaves the question open.
       */
      async command({ role, stop, ability, target }, { askFriendlyFire = false } = {}) {
        const friendlyFire = page.getByRole("dialog", { name: "Friendly Fire" });
        // The question opens with the press that confirms the command, or not at all.
        const answer = async () => {
          if (!askFriendlyFire && await friendlyFire.isVisible()) {
            await activate(friendlyFire.getByRole("button", { name: "Confirm" }));
          }
        };
        await activate(roster(role));
        if (stop) {
          await press(stop);
          await answer();
        }
        if (!ability) return;
        await activate(page.getByRole("group", { name: "Actions" })
          .getByRole("button", { name: new RegExp(`^${abilities[ability].name}`) }));
        await press(target);
        await answer();
      },
    });
  },
});

// Every command plays out on the board unless the player asks for less motion. The suite asks, so
// each command lands at once. The Playback tests below turn motion back on.
test.use({ reducedMotion: "reduce" });

/** The first move after which a squad unit can hit the swarm with Line Shot or Shield Bash. */
function planAttack(encounter) {
  for (const role of ["marksman", "vanguard"]) {
    for (const stop of reachableTiles(encounter, role)) {
      const moved = moveUnit(encounter, role, stop);
      for (const ability of squadRoles[role].abilities) {
        const target = abilityTargets(moved, role, ability).find(tile => unitAt(moved, tile)?.side === "swarm");
        if (target) return { role, stop, ability, target, victim: nameOf(unitAt(moved, target)) };
      }
    }
  }
  throw new Error(`Seed ${seed} opens with no attack on the swarm`);
}

/** A first-turn command, after an optional move, that would hurt the squad itself. */
function planFriendlyFire(encounter) {
  for (const role of Object.keys(squadRoles)) {
    for (const stop of [null, ...reachableTiles(encounter, role)]) {
      const moved = stop ? moveUnit(encounter, role, stop) : encounter;
      if (stop && friendlyHarm(encounter, moved).length) continue;
      for (const ability of squadRoles[role].abilities) {
        for (const target of abilityTargets(moved, role, ability)) {
          const used = useAbility(moved, role, ability, target);
          const [harm] = friendlyHarm(moved, used);
          if (harm) return { role, stop, ability, target, moved, used, harm };
        }
      }
    }
  }
  throw new Error(`Seed ${seed} opens with no Friendly Fire`);
}

async function expectTouchTargets(controls) {
  for (const control of await controls.all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const box = await control.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
}

const status = (page, name) => page.getByRole("status", { name });

test("End Turn reports visible Grid damage before committing", async ({ page, origin }) => {
  await page.goto(origin + "breach-line/?seed=remix:2026-12-01");
  const end = page.getByRole("button", { name: "End Turn" });
  await expect(end).toHaveAccessibleDescription("Grid will fall");
  await page.goto(origin + "breach-line/?seed=remix:2026-12-02");
  await expect(end).toHaveAccessibleDescription("−2 Grid");
  await expect(page.locator("#grid")).toHaveText("3/6");
  await end.click();
  await expect(page.locator("#grid")).toHaveText("1/6");
});

test("a seeded Operation boots inside the viewport with 44px tiles and controls", async ({ page, board, viewport }) => {
  await expect(page.getByRole("heading", { name: "Breach Line" })).toBeVisible();
  await expect(status(page, "Seed")).toHaveText(seed);
  await expect(status(page, "Encounter")).toHaveText("1/3");
  await expect(status(page, "Grid Integrity")).toHaveText("6/6");
  await expect(status(page, "Swarm")).toHaveText("3");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);

  await expect(board.canvas).toBeInViewport({ ratio: 1 });
  const { width, height } = await board.canvas.boundingBox();
  expect(width / 8).toBeGreaterThanOrEqual(44);
  expect(height / 8).toBeGreaterThanOrEqual(44);

  const controls = page.getByRole("region", { name: "Squad commands" }).getByRole("button");
  await expect(controls).toHaveCount(7);
  await expectTouchTargets(controls);
  // The Tactician brings the most abilities: Swap, Pull and Deploy Cover beside Move.
  await board.roster("tactician").click();
  await expect(page.getByRole("button", { name: "Pull" })).toBeVisible();
  await expect(controls).toHaveCount(9);
  await expectTouchTargets(controls);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
});

test("a move and an attack preview before they confirm, Undo takes the move back and End Turn advances", async ({ page, board, activate }) => {
  const { role, stop, ability, target, victim } = planAttack(firstEncounter());
  const unit = board.roster(role);
  const move = page.getByRole("button", { name: "Move", exact: true });
  const undo = page.getByRole("button", { name: "Undo Move" });
  const hint = page.getByRole("region", { name: "Squad commands" }).getByRole("status");

  await activate(unit);
  await expect(unit).toHaveAttribute("aria-pressed", "true");
  await board.aim(stop);
  await expect(hint).toHaveText(new RegExp(`^Move ${squadRoles[role].name} here\\. (Tap again|Click) to confirm\\.$`));
  await expect(move).toBeEnabled();
  await expect(undo).toBeDisabled();
  await board.confirm(stop);
  await expect(move).toBeDisabled();
  await expect(undo).toBeEnabled();

  await activate(undo);
  await expect(undo).toBeDisabled();
  await expect(move).toBeEnabled();
  await expect(unit).toHaveAttribute("aria-pressed", "true");

  await board.aim(stop);
  await board.confirm(stop);
  await expect(page.getByRole("button", { name: abilities[ability].name })).toHaveAttribute("aria-pressed", "true");
  await board.aim(target);
  await expect(hint).toHaveText(new RegExp(`^${abilities[ability].name}: ${victim} takes \\d.* to confirm\\.$`));
  await expect(unit).toBeEnabled();
  await board.confirm(target);
  await expect(unit).toBeDisabled();
  await expect(unit).toContainText("acted");
  await expect(undo).toBeDisabled();
  await expect(hint).toContainText(`${victim} takes`);

  await activate(page.getByRole("button", { name: "End Turn" }));
  await expect(status(page, "Turn")).toHaveText("2/6");
  await expect(unit).toBeEnabled();
});

test("number keys select a unit that can still act, Z undoes a move and Space ends the turn", async ({ page, board, hasTouch }) => {
  test.skip(hasTouch, "Hotkeys belong to the laptop half of the Input Profile");
  const plan = planAttack(firstEncounter());
  const key = String(Object.keys(squadRoles).indexOf(plan.role) + 1);
  const undo = page.getByRole("button", { name: "Undo Move" });
  const hint = page.getByRole("region", { name: "Squad commands" }).getByRole("status");

  await page.keyboard.press("2");
  await expect(board.roster("marksman")).toHaveAttribute("aria-pressed", "true");
  await board.confirm(reachableTiles(firstEncounter(), "marksman")[0]);
  await expect(undo).toBeEnabled();
  await page.keyboard.press("z");
  await expect(undo).toBeDisabled();
  await expect(page.getByRole("button", { name: "Move", exact: true })).toBeEnabled();

  // Once a unit has acted, its key selects nothing and the status line says why.
  await board.command(plan);
  await expect(board.roster(plan.role)).toBeDisabled();
  const next = page.getByRole("group", { name: "Squad" }).getByRole("button", { pressed: true });
  await expect(next).not.toHaveText(new RegExp(squadRoles[plan.role].name));
  const selected = await next.textContent();
  await page.keyboard.press(key);
  await expect(hint).toHaveText(`${squadRoles[plan.role].name} has already acted this turn.`);
  await expect(next).toHaveText(selected);
  await expect(board.roster(plan.role)).toHaveAttribute("aria-pressed", "false");

  await page.keyboard.press("Space");
  await expect(status(page, "Turn")).toHaveText("2/6");
  // A new turn readies the unit, and its key selects it again.
  await page.keyboard.press(key);
  await expect(board.roster(plan.role)).toHaveAttribute("aria-pressed", "true");
});

test("a click on a squad button, a board tile or End Turn leaves the keyboard shortcuts working", async ({ page, board, hasTouch }) => {
  test.skip(hasTouch, "Hotkeys belong to the laptop half of the Input Profile");
  const focused = () => page.evaluate(() => document.activeElement?.tagName);
  const undo = page.getByRole("button", { name: "Undo Move" });
  const keyOf = role => String(Object.keys(squadRoles).indexOf(role) + 1);
  // The page ends a turn exactly when the simulation does, however the turn was ended.
  let encounter = firstEncounter();
  async function expectTurnEnded() {
    encounter = endTurn(encounter);
    expect(encounter.outcome).toBeNull();
    await expect(status(page, "Turn")).toHaveText(`${encounter.turn}/6`);
  }

  // A clicked button that kept focus would take Space for itself and press again.
  await board.roster("marksman").click();
  expect(await focused()).toBe("BODY");
  await page.keyboard.press("Space");
  await expectTurnEnded();

  // Focus sits on a control until a click on the board takes it back, and Z still undoes the move.
  await page.getByRole("button", { name: "Move", exact: true }).focus();
  expect(await focused()).toBe("BUTTON");
  const mover = Object.keys(squadRoles).find(role => reachableTiles(encounter, role).length);
  await page.keyboard.press(keyOf(mover));
  await board.confirm(reachableTiles(encounter, mover)[0]);
  await expect(undo).toBeEnabled();
  expect(await focused()).toBe("BODY");
  await page.keyboard.press("z");
  await expect(undo).toBeDisabled();

  // One click on End Turn ends one turn, and the number keys still select afterwards.
  await page.getByRole("button", { name: "End Turn" }).click();
  await expectTurnEnded();
  expect(await focused()).toBe("BODY");
  const [first, second] = Object.keys(squadRoles).filter(role => squadUnit(encounter, role));
  await page.keyboard.press(keyOf(second));
  await expect(board.roster(second)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press(keyOf(first));
  await expect(board.roster(first)).toHaveAttribute("aria-pressed", "true");
});

test.describe("the spent-unit notice", () => {
  // Acts with one unit, presses its number key and returns what the test needs to carry on.
  async function spend(page, board) {
    const plan = planAttack(firstEncounter());
    const notice = `${squadRoles[plan.role].name} has already acted this turn.`;
    const hint = page.getByRole("region", { name: "Squad commands" }).getByRole("status");
    await board.command(plan);
    const after = useAbility(moveUnit(firstEncounter(), plan.role, plan.stop), plan.role, plan.ability, plan.target);
    const ready = Object.keys(squadRoles).filter(role => squadUnit(after, role)?.acted === false);
    await expect(board.roster(ready[0])).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press(String(Object.keys(squadRoles).indexOf(plan.role) + 1));
    await expect(hint).toHaveText(notice);
    return { after, ready, hint, notice };
  }

  test("gives way to the next hover preview", async ({ page, board, hasTouch }) => {
    test.skip(hasTouch, "Hotkeys belong to the laptop half of the Input Profile");
    const { after, ready, hint } = await spend(page, board);
    await board.aim(reachableTiles(after, ready[0])[0]);
    await expect(hint).toHaveText(new RegExp(`^Move ${squadRoles[ready[0]].name} here\\. Click to confirm\\.$`));
  });

  test("gives way when another unit is picked from the roster", async ({ page, board, hasTouch }) => {
    test.skip(hasTouch, "Hotkeys belong to the laptop half of the Input Profile");
    const { ready, hint, notice } = await spend(page, board);
    await board.roster(ready.at(-1)).click();
    await expect(hint).not.toHaveText(notice);
  });
});

test("the Perk Draft stays open however often Escape is pressed", async ({ page, board, activate, hasTouch }) => {
  test.skip(hasTouch, "Escape belongs to the laptop half of the Input Profile");
  test.slow();
  const draft = page.getByRole("dialog", { name: /^Encounter \d won$/ });
  let operation = createOperation(seed);
  while (!operation.outcome && !operation.offer) {
    const planned = planTurn(operation.encounter);
    for (const command of planned.commands) await board.command(command);
    if (planned.encounter.outcome) {
      operation = progress(operation, planned.encounter);
    } else {
      await activate(page.getByRole("button", { name: "End Turn" }));
      operation = progress(operation, endTurn(planned.encounter));
    }
  }
  expect(operation.offer).toHaveLength(3);
  // Nothing between the presses: a page may refuse only the first Escape of a run.
  await expectScreenToStayOpen(page, draft, 4);
});

test("a full Operation: three Encounters, two Perk Drafts, the Run scorecard, the Share Card and a New Seed", async ({ page, board, activate, context, viewport }) => {
  test.slow();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const draft = page.getByRole("dialog", { name: /^Encounter \d won$/ });
  const result = page.getByRole("dialog", { name: /Victory|Defeat/ });
  let operation = createOperation(seed);

  while (!operation.outcome) {
    const { encounterNumber } = operation;
    await expect(status(page, "Encounter")).toHaveText(`${encounterNumber}/3`);
    await expect(status(page, "Turn")).toHaveText(`${operation.encounter.turn}/6`);
    await expect(status(page, "Grid Integrity")).toHaveText(`${operation.encounter.gridIntegrity}/6`);

    const planned = planTurn(operation.encounter);
    for (const command of planned.commands) await board.command(command);
    if (planned.encounter.outcome) {
      operation = progress(operation, planned.encounter);
    } else {
      await activate(page.getByRole("button", { name: "End Turn" }));
      operation = progress(operation, endTurn(planned.encounter));
    }
    if (!operation.offer) continue;

    // The Encounter is won: Grid Integrity and the squad carry over, and one of three Perks joins them.
    await expect(draft).toBeVisible();
    await expect(draft).toHaveAccessibleName(`Encounter ${encounterNumber} won`);
    await expect(draft).toContainText(
      `Grid Integrity ${operation.encounter.gridIntegrity}/6 and the squad's HP carry into Encounter ${encounterNumber + 1}.`,
    );
    const offers = draft.getByRole("group", { name: "Perk Draft" }).getByRole("button");
    await expect(offers).toHaveText(operation.offer.map(id => perks[id].name + perks[id].effect));
    await expectTouchTargets(offers);
    await page.keyboard.press("Escape");
    await expect(draft).toBeVisible();

    const [perk] = operation.offer;
    const survivors = squadOf(operation.encounter);
    await activate(offers.first());
    operation = draftPerk(operation, perk);
    await expect(draft).toBeHidden();
    await expect(page.getByText(`Perks: ${perkNames(operation.encounter.perks)}`)).toBeVisible();
    for (const role of Object.keys(squadRoles)) {
      const unit = squadUnit(operation.encounter, role);
      await expect(board.roster(role)).toContainText(unit ? `${unit.hp} HP` : "down");
    }
    expect(squadOf(operation.encounter)).toHaveLength(survivors.length);
  }

  // The greedy squad wins this Seed.
  expect(operation.outcome).toBe("victory");
  const card = scorecard(operation);
  await expect(result.getByRole("heading", { name: "Victory" })).toBeVisible();
  await expect(result).toContainText("Operation complete: all 3 Encounters won.");
  const scores = result.getByRole("definition");
  await expect(result.getByRole("term")).toHaveText(
    ["Encounters won", "Grid Integrity", "Turns used", "Swarm neutralized", "Perks"],
  );
  await expect(scores).toHaveText([
    "3/3", `${card.gridIntegrity}/6`, `${card.turnsUsed}`, `${card.neutralized}/12`, perkNames(card.perks),
  ]);

  // One press exports the Share Card: the title, the Seed, the scorecard and a link that deals this Run again.
  expect(new URL(page.url()).searchParams.get("seed")).toBe(seed);
  const text = [
    "Breach Line", `Seed: ${seed}`, "Victory", "Encounters won: 3/3", `Grid Integrity: ${card.gridIntegrity}/6`,
    `Turns used: ${card.turnsUsed}`, `Swarm neutralized: ${card.neutralized}/12`, `Perks: ${perkNames(card.perks)}`,
    // A Share Card never passes on ?audio=classic.
    page.url().replace("&audio=classic", ""),
  ].join("\n");
  const copy = result.getByRole("button", { name: "Copy Share Card" });
  const whatsapp = result.getByRole("link", { name: "Share on WhatsApp" });
  expect(new URL(await whatsapp.getAttribute("href")).searchParams.get("text")).toBe(text);
  await expectTouchTargets(copy.or(whatsapp).or(result.getByRole("button", { name: /Replay|New Seed/ })));
  await activate(copy);
  await expect(result.getByRole("status", { name: "Share Card status" })).toHaveText("Share Card copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);

  // New Seed starts a fresh Operation from its first Encounter, with no Perks.
  await activate(result.getByRole("button", { name: "New Seed" }));
  await expect(result).toBeHidden();
  await expectFreshSeed(page, seed);
  await expect(status(page, "Encounter")).toHaveText("1/3");
  await expect(status(page, "Turn")).toHaveText("1/6");
  await expect(status(page, "Grid Integrity")).toHaveText("6/6");
  await expect(page.getByText(/^Perks:/)).toBeHidden();
});

test("ending every turn loses the Operation the way the Seed dictates, and Replay deals it again", async ({ page, board, activate }) => {
  let operation = createOperation(seed);
  let turnsEnded = 0;
  for (; !operation.outcome && !operation.offer; turnsEnded++) {
    operation = progress(operation, endTurn(operation.encounter));
  }
  // Left alone, the swarm takes the Relay Nodes apart in the first Encounter.
  expect(operation).toMatchObject({ outcome: "defeat", encounterNumber: 1 });
  const card = scorecard(operation);

  const result = page.getByRole("dialog");
  for (let i = 0; i < turnsEnded; i++) {
    await expect(result).toBeHidden();
    await activate(page.getByRole("button", { name: "End Turn" }));
  }
  await expect(result.getByRole("heading", { name: "Defeat" })).toBeVisible();
  await expectScreenToStayOpen(page, result);
  await expect(result).toContainText("Operation lost at Encounter 1 of 3.");
  await expect(result.getByRole("definition")).toHaveText(
    ["0/3", `${card.gridIntegrity}/6`, `${card.turnsUsed}`, `${card.neutralized}/3`, "None"],
  );
  await expect(result.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  const shared = new URL(await result.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(shared.searchParams.get("text").split("\n").slice(0, 4))
    .toEqual(["Breach Line", `Seed: ${seed}`, "Defeat", "Encounters won: 0/3"]);

  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  await expect(status(page, "Encounter")).toHaveText("1/3");
  await expect(status(page, "Turn")).toHaveText("1/6");
  await expect(status(page, "Grid Integrity")).toHaveText("6/6");
  expect(new URL(page.url()).searchParams.get("seed")).toBe(seed);
  await expect(board.canvas).toBeVisible();
  // A second Run ends with one Share Card, not two.
  for (let i = 0; i < turnsEnded; i++) await activate(page.getByRole("button", { name: "End Turn" }));
  await expect(result.getByRole("button", { name: "Copy Share Card" })).toHaveCount(1);
});

test("the Share Card link keeps non-Seed URL parameters", async ({ page, origin, activate }) => {
  await page.goto(`${origin}breach-line/?seed=${seed}&probe=kept`);
  let operation = createOperation(seed);
  let turns = 0;
  for (; !operation.outcome && !operation.offer; turns++) {
    operation = progress(operation, endTurn(operation.encounter));
  }
  for (let i = 0; i < turns; i++) {
    await activate(page.getByRole("button", { name: "End Turn" }));
  }
  const href = await page.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href");
  const shared = new URL(new URL(href).searchParams.get("text").split("\n").at(-1));
  expect(shared.searchParams.get("probe")).toBe("kept");
  expect(shared.searchParams.get("seed")).toBe(seed);
});

test("the Run result takes a Vote on Breach Line", async ({ page, origin, activate }) => {
  const expectRunEndVote = await mockRunEndVote(page, { title: "Breach Line", slug: "breach-line" });
  await page.goto(`${origin}breach-line/?seed=${seed}`);
  let operation = createOperation(seed);
  let turns = 0;
  for (; !operation.outcome && !operation.offer; turns++) {
    operation = progress(operation, endTurn(operation.encounter));
  }
  for (let i = 0; i < turns; i++) {
    await activate(page.getByRole("button", { name: "End Turn" }));
  }
  const result = page.getByRole("dialog", { name: "Defeat" });
  await expect(result.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  await expectRunEndVote(activate);
  await expect(result.getByRole("group", { name: "Vote on Breach Line" })).toBeInViewport({ ratio: 1 });
});

test.describe("tactical cues", () => {
  test.beforeEach(async ({ page }) => {
    // Record every tone the page starts, by frequency.
    await page.addInitScript(() => {
      window.tones = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...when) {
        window.tones.push(this.frequency.value);
        return start.apply(this, when);
      };
    });
  });

  test("a command sounds a cue, Mute silences it and the choice survives a reload", async ({ page, board, activate }) => {
    const tones = () => page.evaluate(() => window.tones.length);
    const plan = planAttack(firstEncounter());
    const mute = page.getByRole("button", { name: "Mute", exact: true });
    const unmute = page.getByRole("button", { name: "Unmute" });

    await board.command(plan);
    await expect.poll(tones).toBeGreaterThanOrEqual(2);

    await activate(mute);
    await expect(unmute).toBeVisible();
    const heard = await tones();
    await activate(page.getByRole("button", { name: "End Turn" }));
    await expect(status(page, "Turn")).toHaveText("2/6");
    expect(await tones()).toBe(heard);

    await page.reload();
    await expect(unmute).toBeVisible();
    await activate(page.getByRole("button", { name: "End Turn" }));
    await expect(status(page, "Turn")).toHaveText("2/6");
    expect(await tones()).toBe(0);

    await activate(unmute);
    await expect(mute).toBeVisible();
    await activate(page.getByRole("button", { name: "End Turn" }));
    await expect(status(page, "Turn")).toHaveText("3/6");
    await expect.poll(tones).toBeGreaterThanOrEqual(1);
  });
});

test("a first Run fetches Take A's Adaptive Stems and every Sampled Cue after the first gesture", async ({ page, origin }) => {
  const loaded = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith("/audio/breach-line/") && response.ok()) loaded.add(pathname);
  });
  await page.goto(`${origin}breach-line/?seed=${seed}`);
  await expect(page.getByRole("status", { name: "Turn" })).toHaveText("1/6");
  expect(loaded.size).toBe(0);
  await page.keyboard.press("Shift");
  await expect.poll(() => [...loaded].sort()).toEqual([
    ...["bump", "deploy", "down", "hit", "relay"].map(cue => `/audio/breach-line/cues/${cue}.mp3`),
    "/audio/breach-line/take-a/calm.mp3",
    "/audio/breach-line/take-a/intense.mp3",
  ].sort());
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "true");
});


test.describe("Playback", () => {
  test.use({ reducedMotion: "no-preference" });

  test("an attack plays out on the board before it settles, and a press skips the swarm's turn", async ({ page, board, activate }) => {
    const plan = planAttack(firstEncounter());
    const hint = page.getByRole("region", { name: "Squad commands" }).getByRole("status");
    // The swarm rises out of the breach, then the board is still.
    await expect(board.canvas).not.toHaveAttribute("data-playback");

    await board.command(plan);
    await expect(board.canvas).toHaveAttribute("data-playback", "playing");
    // The Encounter is already final: the status line and roster say so while the board catches up.
    await expect(board.roster(plan.role)).toContainText("acted");
    await expect(board.canvas).not.toHaveAttribute("data-playback");
    await expect(hint).toContainText(`${plan.victim} takes`);

    await activate(page.getByRole("button", { name: "End Turn" }));
    await expect(status(page, "Turn")).toHaveText("2/6");
    await expect(board.canvas).toHaveAttribute("data-playback", "playing");
    // A press on the board skips the rest of the swarm's turn.
    await board.confirm({ x: 0, y: 0 });
    await expect(board.canvas).not.toHaveAttribute("data-playback");
  });

  test("the board draws something different mid-Playback than at rest", async ({ page, board }) => {
    const plan = planAttack(firstEncounter());
    await expect(board.canvas).not.toHaveAttribute("data-playback");
    await board.command(plan);
    const frame = () => page.evaluate(() => document.querySelector("canvas").toDataURL());
    const during = await frame();
    await expect(board.canvas).not.toHaveAttribute("data-playback");
    expect(await frame()).not.toBe(during);
  });
});

test("with reduced motion a command lands at once, with no Playback", async ({ page, board }) => {
  const plan = planAttack(firstEncounter());
  await board.command(plan);
  expect(await board.canvas.getAttribute("data-playback")).toBeNull();
  await expect(page.getByRole("region", { name: "Squad commands" }).getByRole("status")).toContainText(`${plan.victim} takes`);
});

test("a command that would hurt the squad asks first: Cancel keeps the board, Confirm commits", async ({ page, board, activate, hasTouch }) => {
  const plan = planFriendlyFire(firstEncounter());
  const { role, stop, ability, target, harm } = plan;
  const dialog = page.getByRole("dialog", { name: "Friendly Fire" });
  const unit = board.roster(role);
  const hurt = board.roster(harm.role);
  const question = harm.down
    ? `This neutralizes your ${harm.unit}. Confirm?`
    : `This hits your ${harm.unit} for ${harm.amount}. Confirm?`;

  await board.command({ role, stop, ability, target }, { askFriendlyFire: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(question);
  await expect(dialog.getByRole("button", { name: "Confirm" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Confirm" })).toBeInViewport({ ratio: 1 });
  await activate(dialog.getByRole("button", { name: "Cancel" }));
  await expect(dialog).toBeHidden();
  // Nothing was committed: the unit can still act and the ally keeps its HP.
  await expect(unit).toBeEnabled();
  await expect(unit).not.toContainText("acted");
  if (harm.role !== role) await expect(hurt).toContainText(`${squadUnit(plan.moved, harm.role).hp} HP`);

  if (!hasTouch) await page.mouse.move(0, 0);
  await board.aim(target);
  await board.confirm(target);
  await expect(dialog).toBeVisible();
  await activate(dialog.getByRole("button", { name: "Confirm" }));
  await expect(dialog).toBeHidden();
  await expect(unit).toContainText("acted");
  const after = squadUnit(plan.used, harm.role);
  if (harm.role !== role) await expect(hurt).toContainText(after ? `${after.hp} HP` : "down");
});

test("Enter confirms Friendly Fire and Escape cancels it", async ({ page, board, hasTouch }) => {
  test.skip(hasTouch, "Keys belong to the laptop half of the Input Profile");
  const { role, stop, ability, target } = planFriendlyFire(firstEncounter());
  const dialog = page.getByRole("dialog", { name: "Friendly Fire" });
  await board.command({ role, stop, ability, target }, { askFriendlyFire: true });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(board.roster(role)).not.toContainText("acted");
  await page.mouse.move(0, 0);
  await board.aim(target);
  await board.confirm(target);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(board.roster(role)).toContainText("acted");
});

test("a command that spares the squad commits without asking", async ({ page, board }) => {
  const plan = planAttack(firstEncounter());
  const used = useAbility(moveUnit(firstEncounter(), plan.role, plan.stop), plan.role, plan.ability, plan.target);
  expect(friendlyHarm(moveUnit(firstEncounter(), plan.role, plan.stop), used)).toEqual([]);
  await board.command(plan);
  await expect(board.roster(plan.role)).toContainText("acted");
  await expect(page.getByRole("dialog", { name: "Friendly Fire" })).toBeHidden();
});
