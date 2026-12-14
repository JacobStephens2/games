import { preview } from "vite";
import {
  ABILITIES, SQUAD, abilityTargets, createEncounter, endTurn, moveUnit, nameOf, reachableTiles, unitAt,
} from "../../src/breach-line/encounter.ts";
import { expect, test as base } from "./browser.js";

const seed = "first-snow";
let server;
let origin;

base.beforeAll(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = server.resolvedUrls.local[0];
});

base.afterAll(async () => server?.close());

// The board is a canvas, so the simulation says which tiles to press and the page's own
// controls and status line say what happened.
const test = base.extend({
  board: async ({ page, hasTouch }, use) => {
    await page.goto(`${origin}breach-line/?seed=${seed}`);
    const canvas = page.getByRole("img", { name: /^Breach Line board/ });
    await expect(page.getByRole("status", { name: "Turn" })).toHaveText("1/6");
    const point = async ({ x, y }) => {
      const box = await canvas.boundingBox();
      return [box.x + (x + 0.5) * box.width / 8, box.y + (y + 0.5) * box.height / 8];
    };
    await use({
      canvas,
      // A finger previews with a first tap. A mouse previews by hovering.
      aim: async tile => hasTouch ? page.touchscreen.tap(...await point(tile)) : page.mouse.move(...await point(tile)),
      confirm: async tile => hasTouch ? page.touchscreen.tap(...await point(tile)) : page.mouse.click(...await point(tile)),
    });
  },
});

/** The first move after which a squad unit can hit the swarm with Line Shot or Shield Bash. */
function planAttack(encounter) {
  for (const role of ["marksman", "vanguard"]) {
    for (const stop of reachableTiles(encounter, role)) {
      const moved = moveUnit(encounter, role, stop);
      for (const ability of SQUAD[role].abilities) {
        const target = abilityTargets(moved, role, ability).find(tile => unitAt(moved, tile)?.side === "swarm");
        if (target) return { role, stop, ability, target, victim: nameOf(unitAt(moved, target)) };
      }
    }
  }
  throw new Error(`Seed ${seed} opens with no attack on the swarm`);
}

test("a seeded Encounter boots inside the viewport with 44px tiles and controls", async ({ page, board, viewport }) => {
  await expect(page.getByRole("heading", { name: "Breach Line" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText(seed);
  await expect(page.getByRole("status", { name: "Grid Integrity" })).toHaveText("6/6");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);

  await expect(board.canvas).toBeInViewport({ ratio: 1 });
  const { width, height } = await board.canvas.boundingBox();
  expect(width / 8).toBeGreaterThanOrEqual(44);
  expect(height / 8).toBeGreaterThanOrEqual(44);

  const controls = page.getByRole("region", { name: "Squad commands" }).getByRole("button");
  await expect(controls).toHaveCount(7);
  for (const control of await controls.all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const box = await control.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test("a move and an attack preview before they confirm, Undo takes the move back and End Turn advances", async ({ page, board, activate }) => {
  const { role, stop, ability, target, victim } = planAttack(createEncounter(seed));
  const unit = page.getByRole("group", { name: "Squad" }).getByRole("button", { name: SQUAD[role].name });
  const move = page.getByRole("button", { name: "Move", exact: true });
  const undo = page.getByRole("button", { name: "Undo Move" });
  const hint = page.getByRole("region", { name: "Squad commands" }).getByRole("status");

  await activate(unit);
  await expect(unit).toHaveAttribute("aria-pressed", "true");
  await board.aim(stop);
  await expect(hint).toHaveText(new RegExp(`^Move ${SQUAD[role].name} here\\. (Tap again|Click) to confirm\\.$`));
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
  await expect(page.getByRole("button", { name: ABILITIES[ability].name })).toHaveAttribute("aria-pressed", "true");
  await board.aim(target);
  await expect(hint).toHaveText(new RegExp(`^${ABILITIES[ability].name}: ${victim} takes \\d.* to confirm\\.$`));
  await expect(unit).toBeEnabled();
  await board.confirm(target);
  await expect(unit).toBeDisabled();
  await expect(unit).toContainText("acted");
  await expect(undo).toBeDisabled();
  await expect(hint).toContainText(`${victim} takes`);

  await activate(page.getByRole("button", { name: "End Turn" }));
  await expect(page.getByRole("status", { name: "Turn" })).toHaveText("2/6");
  await expect(unit).toBeEnabled();
});

test("number keys select, Z undoes a move and Space ends the turn", async ({ page, board, hasTouch }) => {
  test.skip(hasTouch, "Hotkeys belong to the laptop half of the Input Profile");
  const encounter = createEncounter(seed);
  const undo = page.getByRole("button", { name: "Undo Move" });

  await page.keyboard.press("2");
  await expect(page.getByRole("button", { name: "Marksman" })).toHaveAttribute("aria-pressed", "true");
  await board.confirm(reachableTiles(encounter, "marksman")[0]);
  await expect(undo).toBeEnabled();
  await page.keyboard.press("z");
  await expect(undo).toBeDisabled();
  await expect(page.getByRole("button", { name: "Move", exact: true })).toBeEnabled();

  await page.keyboard.press("Space");
  await expect(page.getByRole("status", { name: "Turn" })).toHaveText("2/6");
});

test("ending every turn reaches the outcome the Seed dictates, and Replay deals it again", async ({ page, board, activate }) => {
  let passive = createEncounter(seed);
  let turnsEnded = 0;
  for (; !passive.outcome; turnsEnded++) passive = endTurn(passive);

  const result = page.getByRole("dialog");
  for (let i = 0; i < turnsEnded; i++) {
    await expect(result).toBeHidden();
    await activate(page.getByRole("button", { name: "End Turn" }));
  }
  const victory = passive.outcome === "routed" || passive.outcome === "held";
  await expect(result.getByRole("heading", { name: victory ? "Victory" : "Defeat" })).toBeVisible();
  await expect(result).toContainText(`Grid Integrity ${passive.gridIntegrity}/6`);

  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  await expect(page.getByRole("status", { name: "Turn" })).toHaveText("1/6");
  await expect(page.getByRole("status", { name: "Grid Integrity" })).toHaveText("6/6");
  expect(new URL(page.url()).searchParams.get("seed")).toBe(seed);
  await expect(board.canvas).toBeVisible();
});
