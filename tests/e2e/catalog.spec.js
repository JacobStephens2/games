import { createServer, preview } from "vite";
import { expect, expectFreshSeed, test } from "./browser.js";

let server;
let origin;

test.beforeAll(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = server.resolvedUrls.local[0];
});

test.afterAll(async () => server?.close());

const roundOne = [
  { title: "Sunset Claim", slug: "sunset-claim", profile: "Either" },
  { title: "Supply Line", slug: "supply-line", profile: "Either" },
  { title: "Ice Cut", slug: "ice-cut", profile: "Either" },
  { title: "Order Ledger", slug: "order-ledger", profile: "Either" },
];
const deepVein = { title: "Deep Vein", slug: "deep-vein", profile: "Laptop + Mouse" };
const beltline = { title: "Beltline", slug: "beltline", profile: "Laptop + Mouse" };
const riftBlade = { title: "Rift Blade", slug: "rift-blade", profile: "Either" };
const breachLine = { title: "Breach Line", slug: "breach-line", profile: "Either" };
const crownAndFrontier = { title: "Crown & Frontier", slug: "crown-and-frontier", profile: "Laptop + Mouse" };
const watchfires = { title: "Watchfires", slug: "watchfires", profile: "Either" };
const genreSlices = [...roundOne, riftBlade, breachLine, crownAndFrontier, watchfires, deepVein, beltline];

test("dev and preview redirect Round 1 links without a trailing slash and preserve the Seed", async ({ request }) => {
  const dev = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await dev.listen();
    for (const base of [dev.resolvedUrls.local[0], origin]) {
      for (const { slug } of roundOne) {
        const response = await request.get(`${base}${slug}?seed=first+snow`, { maxRedirects: 0 });
        expect(response.status()).toBe(301);
        expect(response.headers().location).toBe(`/${slug}/?seed=first+snow`);
      }
    }
  } finally {
    await dev.close();
  }
});

test("the built Catalog lists all sixteen games with covers, and the ten Genre Slices with Input Profiles and hooks", async ({ page, viewport, hasTouch }) => {
  const response = await page.goto(origin);
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(hasTouch);

  const grid = page.getByRole("region", { name: "Play now" });
  // Ten Genre Slices and seven External Games share one grid.
  await expect(grid.getByRole("link")).toHaveCount(17);
  for (const card of await grid.getByRole("link").all()) await expect(card.locator("svg.art")).toBeVisible();
  for (const { title, profile } of genreSlices) {
    const game = grid.getByRole("link", { name: title, exact: true });
    await expect(game.locator(".genre")).toBeVisible();
    const chipCount = await game.locator(".tech .tech-chip").count();
    expect(chipCount).toBeGreaterThanOrEqual(1);
    expect(chipCount).toBeLessThanOrEqual(3);
    await expect(game.locator(".tech .tech-chip").first()).toBeVisible();
    await expect(game.getByText(profile, { exact: true })).toBeVisible();
    await expect(game).toHaveAccessibleDescription(/^.+ .+\. Built with .+ (Laptop \+ Mouse|Phone|Either)$/);
  }
});

test("each Catalog Preview loads on demand through hover, keyboard focus or touch", async ({ page, viewport, hasTouch }) => {
  const requests = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.endsWith(".webp")) requests.push(request.url());
  });
  await page.goto(origin, { waitUntil: "networkidle" });
  expect(requests).toEqual([]);

  const cards = page.getByRole("region", { name: "Play now" }).getByRole("listitem");
  await expect(cards).toHaveCount(17);
  const dialog = page.getByRole("dialog");
  const expectScreenshot = async image => {
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBe(1280);
  };

  if (hasTouch) {
    for (const card of await cards.all()) {
      const game = card.getByRole("link");
      const title = await game.getByRole("heading").textContent();
      const preview = card.getByRole("button", { name: `Preview ${title}`, exact: true });
      await expect(game.getByRole("button")).toHaveCount(0);
      await preview.tap();
      const { width, height } = await preview.boundingBox();
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
      await expect(dialog).toHaveAccessibleName(`${title} Preview`);
      await expectScreenshot(dialog.getByRole("img", { name: `${title} gameplay` }));
      const play = dialog.getByRole("link", { name: "Play" });
      await expect(play).toHaveAttribute("href", await game.getAttribute("href"));
      if (await game.getAttribute("target") === "_blank") {
        await expect(play).toHaveAttribute("target", "_blank");
        await expect(play).toHaveAttribute("rel", "noopener");
      } else {
        await expect(play).not.toHaveAttribute("target", "_blank");
      }
      const close = dialog.getByRole("button", { name: "Close" });
      await expect(close).toBeFocused();
      if (title === "Sunset Claim") await page.keyboard.press("Escape");
      else await close.tap();
      await expect(dialog).toBeHidden();
      await expect(preview).toBeFocused();
    }
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBe(viewport.width);
    await expect(page).toHaveURL(origin);
  } else {
    for (const card of await cards.all()) {
      const image = card.locator("img");
      await card.hover();
      await expectScreenshot(image);
      await page.mouse.move(0, 0);
      await expect(image).toBeHidden();
    }
    // Navigate into the grid from the last New shortcut using an actual Tab press.
    await page.getByRole("region", { name: "New", exact: true }).getByRole("link").last().focus();
    for (const card of await cards.all()) {
      await page.keyboard.press("Tab");
      await expect(card.getByRole("link")).toBeFocused();
      await expectScreenshot(card.locator("img"));
    }
    await expect(cards.first().locator("img")).toBeHidden();
  }
  expect(new Set(requests).size).toBe(17);
});

test("New is one row of playable Genre Slices above Play now", async ({ page, hasTouch }) => {
  await page.goto(origin);
  const row = page.getByRole("region", { name: "New", exact: true });
  const grid = page.getByRole("region", { name: "Play now" });
  await expect(row).toBeVisible();
  await expect(row.locator(".genre, .tech-chip")).toHaveCount(0);
  const band = await row.boundingBox();
  expect(band.y + band.height).toBeLessThanOrEqual((await grid.boundingBox()).y);
  const links = await row.getByRole("link").all();
  expect(links.length).toBe(8);
  const titles = [];
  const first = await links[0].boundingBox();
  for (const link of links) {
    expect((await link.boundingBox()).y).toBe(first.y);
    const title = await link.getByRole("heading").textContent();
    titles.push(title);
    await expect(grid.getByRole("link", { name: title, exact: true })).toHaveAttribute("href", await link.getAttribute("href"));
  }
  expect(titles).toEqual([
    "Watchfires", "Sunset Claim", "Ice Cut", "Breach Line", "Beltline", "Deep Vein", "Crown & Frontier", "Rift Blade",
  ]);
  const firstTitle = await links[0].getByRole("heading").textContent();
  await openGame(page, "New", genreSlices.find(game => game.title === firstTitle), hasTouch);
});

test("tabbing through New brings each highlighted game fully into view", async ({ page }) => {
  await page.goto(origin);
  const row = page.getByRole("region", { name: "New", exact: true });
  for (const link of await row.getByRole("link").all()) {
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport({ ratio: 1 });
  }
});

test("Play now lists the seven External Games after the Genre Slices and opens them in a new tab", async ({ page, context }) => {
  await page.goto(origin);
  // External Games are not set apart in a section of their own.
  await expect(page.getByRole("region", { name: "More Games" })).toHaveCount(0);
  const grid = page.getByRole("region", { name: "Play now" });
  const destinations = [
    ["Wire Report", "https://wire.stephens.page"],
    ["Clowder & Crest", "https://clowderandcrest.com"],
    ["Thereish", "https://thereish.app/game"],
    ["The Channel Zero News", "https://channelzeronews.app"],
    ["Clave", "https://clave.dance/"],
    ["Princess Rosie", "https://rosie.stephens.page"],
    ["The Public City", "https://publiccity.stephens.page"],
  ];
  const titles = await grid.getByRole("heading", { level: 3 }).allTextContents();
  expect(titles.slice(genreSlices.length)).toEqual(destinations.map(([title]) => title));
  for (const [title, href] of destinations) {
    const link = grid.getByRole("link", { name: title, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener");
    await expect(link).toHaveAccessibleDescription(/^.+ .+\. Built with .+ (Laptop \+ Mouse|Phone|Either) .+new tab/i);
    await expect(link.getByText(new URL(href).host)).toBeVisible();
    await expect(link.locator("svg.art")).toBeVisible();
    await expect(link.locator(".genre")).toBeVisible();
    const chipCount = await link.locator(".tech .tech-chip").count();
    expect(chipCount).toBeGreaterThanOrEqual(1);
    expect(chipCount).toBeLessThanOrEqual(3);
    await expect(link.locator(".tech .tech-chip").first()).toBeVisible();
  }
  const wireReport = grid.getByRole("link", { name: "Wire Report", exact: true });
  await expect(wireReport.locator(".genre")).toHaveText("Real-Time Strategy");
  await expect(wireReport.locator(".tech-chip")).toHaveText(["Three.js", "WebSockets"]);

  // Check real navigation without depending on the availability of the destination.
  await context.route("https://thereish.app/game", route => route.fulfill({ contentType: "text/html", body: "Thereish" }));
  const opened = context.waitForEvent("page");
  await grid.getByRole("link", { name: "Thereish" }).click();
  const tab = await opened;
  await expect(tab).toHaveURL("https://thereish.app/game");
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  await tab.close();
  await expect(page).toHaveURL(origin);
});

test("the Catalog footer links to the author's sites in the same tab", async ({ page, context, hasTouch, activate }) => {
  await page.goto(origin);
  const grid = page.getByRole("region", { name: "Play now" });
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link")).toHaveCount(2);
  const gridBox = await grid.boundingBox();
  expect((await footer.boundingBox()).y).toBeGreaterThanOrEqual(gridBox.y + gridBox.height);

  const sites = [
    ["stephens.page", "https://stephens.page/"],
    ["jacobstephens.net", "https://jacobstephens.net/"],
  ];
  const lastGameControl = hasTouch ? grid.getByRole("button", { name: /^Preview / }).last() : grid.getByRole("link").last();
  await lastGameControl.focus();
  for (const [name, href] of sites) {
    const link = footer.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport({ ratio: 1 });
    const { width, height } = await link.boundingBox();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }

  for (const [name, href] of sites) {
    await context.route(href, route => route.fulfill({ contentType: "text/html", body: name }));
    await activate(footer.getByRole("link", { name, exact: true }));
    await expect(page).toHaveURL(href);
    await page.goBack();
  }
});

async function openGame(page, section, { title, slug }, hasTouch) {
  const game = page.getByRole("region", { name: section }).getByRole("link", { name: title, exact: true });
  await expect(game).toHaveAttribute("href", `/${slug}/`);
  if (hasTouch) await game.tap();
  else await game.press("Enter");
  await expect(page).toHaveURL(origin + slug + "/");
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

for (const game of [...roundOne, riftBlade, breachLine, crownAndFrontier, watchfires]) {
  test(`${game.title} opens from Play now and returns to the Catalog`, async ({ page, hasTouch, activate, expectedFailures }) => {
    // The click back to the Catalog is the first gesture in Sunset Claim, so it unlocks the audio and leaves
    // in the same breath: the browser abandons the Adaptive Stems the page had just begun to fetch.
    // Leaving the page aborts any Adaptive Stem or Sampled Cue still loading (#147). A missing
    // file still fails the test through its 404 response.
    expectedFailures.push(`/audio/${game.slug}/`);
    await page.goto(origin);
    await openGame(page, "Play now", game, hasTouch);
    const hud = page.getByRole("group", { name: "Run controls" });
    if (hasTouch && game.profile === "Laptop + Mouse") {
      await expect(page.getByText(/requires a laptop and mouse/i)).toBeVisible();
      await expect(page.locator("canvas")).toBeHidden();
      await activate(page.getByRole("link", { name: "Back to Catalog", exact: true }));
    } else {
      await expect(hud.getByRole("status", { name: "Seed" })).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
      await expect(hud.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
      await activate(hud.getByRole("link", { name: "Back to Catalog", exact: true }));
    }
    await expect(page).toHaveURL(origin);
  });
}

test("Deep Vein launches from Play now and offers a one-tap return on touch devices", async ({ page, hasTouch, activate, expectedFailures }) => {
  // The return link aborts stems and Sampled Cues still loading (#147).
  expectedFailures.push("/audio/deep-vein/");
  await page.goto(origin);
  await openGame(page, "Play now", deepVein, hasTouch);
  if (hasTouch) {
    await expect(page.getByText(/requires a laptop and mouse/i)).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
  } else {
    await expect(page.getByRole("button", { name: "Enter cavern" })).toBeVisible();
  }
  await activate(page.getByRole("link", { name: "Back to Catalog" }));
  await expect(page).toHaveURL(origin);
});

test("Deep Vein mounts a seeded WebGL cavern and pauses cleanly on Esc and unlock", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  // Time flows normally for play, then the test freezes it to step through the re-lock cooldown.
  await page.clock.install();
  await page.goto(`${origin}deep-vein/?seed=quartz`);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("quartz");
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate(el => Boolean(el.getContext("webgl2")))).toBe(true);

  const locked = () => page.evaluate(() => document.pointerLockElement === document.querySelector("canvas"));
  // Hold Shift+W through the click: keys pressed before Pointer Lock settles must still count.
  await page.keyboard.down("Shift");
  await page.keyboard.down("w");
  await page.getByRole("button", { name: "Enter cavern" }).click();
  await expect.poll(locked).toBe(true);
  const stamina = page.getByRole("progressbar", { name: "Stamina" });
  // Software WebGL on a loaded runner can take several seconds to draw the first frames.
  await expect.poll(() => stamina.evaluate(el => el.value), { timeout: 15_000 }).toBeLessThan(180);
  await page.keyboard.up("w");
  await page.keyboard.up("Shift");
  await page.keyboard.press("f");
  await expect(page.getByText(/Flare · \d/)).toBeVisible();
  await page.mouse.click(640, 400);
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("23");
  await page.keyboard.press("r");
  await expect(page.getByText("Reloading")).toBeVisible();

  // Freeze time so a slow host cannot run out the 1.5 s re-lock cooldown before the checks below.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));
  await page.keyboard.press("Escape");
  await expect.poll(locked).toBe(false);
  const resume = page.getByRole("button", { name: "Resume" });
  await expect(resume).toBeDisabled();
  await expect(page.getByText("Mouse released. Please wait a moment…")).toBeVisible();
  const slider = page.getByRole("slider", { name: "Mouse sensitivity" });
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("105");
  await page.clock.runFor(1400);
  await expect(resume).toBeDisabled();
  await page.clock.runFor(200);
  await expect(resume).toBeEnabled();
  await page.clock.resume();
  await resume.click();
  await expect.poll(locked).toBe(true);
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
  await page.evaluate(() => document.exitPointerLock());
  await expect(resume).toBeVisible();
  await expect(slider).toHaveValue("105");
});

test("Deep Vein mines with E and turns with mouse look", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  test.setTimeout(60000);
  const marker = () => page.locator("#position").getAttribute("transform");
  const rotation = transform => Number(/rotate\((-?[\d.]+)\)/.exec(transform)[1]);
  await page.goto(`${origin}deep-vein/?seed=seed-30`);
  await page.getByRole("button", { name: "Enter cavern" }).click();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement === document.querySelector("canvas"))).toBe(true);
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");

  // Core Veins sit in outer chambers, so steer by the map: read the player
  // and vein markers, then hold the WASD keys that close the gap. Key
  // commands are slow enough that one blind diagonal would drift off line.
  const point = transform => transform.match(/-?[\d.]+/g).slice(0, 2).map(Number);
  const veins = await page.locator("#markers path").evaluateAll(nodes =>
    nodes.map(node => node.getAttribute("transform")));
  const [tx, tz] = veins.map(point).sort((a, b) =>
    Math.hypot(a[0], a[1] - 5) - Math.hypot(b[0], b[1] - 5))[0];
  const held = new Set();
  const steer = async (want) => {
    for (const key of ["w", "a", "s", "d"]) {
      if (want.has(key) === held.has(key)) continue;
      if (want.has(key)) { await page.keyboard.down(key); held.add(key); }
      else { await page.keyboard.up(key); held.delete(key); }
    }
  };
  // Mining in range is the arrival signal. Frame-capped slow runs advance
  // fewer ticks per iteration, so the cap is only a backstop.
  for (let i = 0; i < 160; i++) {
    if (await page.locator("#mining").isVisible()) break;
    const [x, z] = point(await marker());
    const want = new Set();
    if (tz - z < -0.25) want.add("w");
    if (tz - z > 0.25) want.add("s");
    if (tx - x < -0.25) want.add("a");
    if (tx - x > 0.25) want.add("d");
    await steer(want);
    await page.waitForTimeout(200);
  }
  // Stop before mining: a still-held diagonal slides around the Core Vein's
  // collider and out of mining range before the 120 ticks finish, so slow
  // steering loops left the count at 0 / 4 while axial arrivals wedged.
  await steer(new Set());
  await expect(page.locator("#mining")).toBeVisible({ timeout: 15000 });
  await page.keyboard.down("e");
  await expect(page.locator("#count")).toHaveText("1 / 4", { timeout: 15000 });
  await page.keyboard.up("e");

  await page.mouse.move(640, 400);
  const before = rotation(await marker());
  await page.mouse.move(900, 400, { steps: 10 });
  await expect.poll(async () => Math.abs(rotation(await marker()) - before)).toBeGreaterThan(5);
});

test("Deep Vein retries standard Pointer Lock and recovers a lost WebGL context", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  await page.addInitScript(() => {
    const original = Element.prototype.requestPointerLock;
    Element.prototype.requestPointerLock = function (options) {
      if (options?.unadjustedMovement) {
        setTimeout(() => document.dispatchEvent(new Event("pointerlockerror")), 0);
        return Promise.reject(new DOMException("Raw movement unavailable", "NotSupportedError"));
      }
      return original.call(this);
    };
  });
  await page.goto(`${origin}deep-vein/?seed=geode`);
  await page.getByRole("button", { name: "Enter cavern" }).click();
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
  const extension = await page.locator("canvas").evaluateHandle(canvas =>
    canvas.getContext("webgl2").getExtension("WEBGL_lose_context"));
  await extension.evaluate(ext => ext.loseContext());
  await expect(page.getByText(/Graphics interrupted/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement)).toBeNull();
  const resume = page.getByRole("button", { name: "Resume" });
  await expect(resume).toBeDisabled();
  await extension.evaluate(ext => ext.restoreContext());
  await resume.click();
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
  await page.mouse.click(640, 400);
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("23");
});

test("WebGL loss while loading the renderer can recover", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      const gl = get.call(this, kind, ...args);
      if (kind === "webgl2" && gl) {
        HTMLCanvasElement.prototype.getContext = get;
        const ext = gl.getExtension("WEBGL_lose_context");
        window.lost = new Promise(resolve => {
          this.addEventListener("webglcontextlost", event => {
            setTimeout(() => {
              window.recoverable = event.defaultPrevented;
              if (event.defaultPrevented) ext.restoreContext();
              resolve();
            }, 0);
          }, { once: true });
        });
        setTimeout(() => ext.loseContext(), 0);
      }
      return gl;
    };
  });
  await page.route("**/assets/view-*.js", async route => {
    await page.evaluate(() => window.lost);
    await route.continue();
  });
  await page.goto(origin + "deep-vein/?seed=geode");
  await expect.poll(() => page.evaluate(() => window.recoverable)).toBe(true);
  await expect(page.getByRole("button", { name: "Enter cavern" })).toBeEnabled();
});

test("Deep Vein cancels context loss during boot", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const gl = get.call(this, type, ...args);
      if (type === "webgl2" && gl && !window.initialLoss) {
        window.initialLoss = new Promise(resolve => {
          queueMicrotask(() => {
            const lost = new Event("webglcontextlost", { cancelable: true });
            this.dispatchEvent(lost);
            resolve(lost.defaultPrevented);
          });
        });
      }
      return gl;
    };
  });
  await page.goto(`${origin}deep-vein/?seed=quartz`);
  expect(await page.evaluate(() => window.initialLoss)).toBe(true);
});

test("Beltline opens from the Catalog and its HUD returns there", async ({ page, hasTouch, activate, expectedFailures }) => {
  // Leaving for the Catalog aborts stems and Sampled Cues still loading (#147).
  expectedFailures.push("/audio/beltline/");
  await page.goto(origin);
  await openGame(page, "Play now", beltline, hasTouch);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  // Laptop + Mouse: a touch-only phone gets a notice in place of the factory.
  await expect(page.getByText(/requires a laptop and mouse/i)).toBeVisible({ visible: hasTouch });
  await expect(page.getByRole("toolbar", { name: "Buildings" })).toBeVisible({ visible: !hasTouch });
  if (hasTouch) {
    const back = page.locator(".laptop-notice").getByRole("link", { name: "Back to Catalog" });
    expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await activate(page.getByRole("group", { name: "Run controls" }).getByRole("link", { name: "Back to Catalog" }));
  await expect(page).toHaveURL(origin);
});

test("the Catalog hides Coming soon once every Genre Slice is live", async ({ page }) => {
  await page.goto(origin);
  await expect(page.getByRole("heading", { name: "Coming soon" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Play now" })).toBeVisible();
});

test("the Rift Blade HUD shows the Seed, remembers mute and returns to the Catalog", async ({ page, activate, expectedFailures }) => {
  // Reload and the Catalog link abort Rift Blade's stems and Sampled Cues still loading (#147).
  expectedFailures.push("/audio/rift-blade/");
  await page.goto(`${origin}rift-blade/?seed=first+snow%2B%E2%9D%84`);
  const hud = page.getByRole("group", { name: "Run controls" });
  const seed = hud.getByRole("status", { name: "Seed" });
  await expect(seed).toBeVisible();
  await expect(seed).toHaveText("first snow+❄");

  const mute = hud.getByRole("button", { name: "Mute", exact: true });
  const unmute = hud.getByRole("button", { name: "Unmute" });
  await activate(mute);
  await expect(unmute).toBeVisible();
  await page.reload();
  await expect(unmute).toBeVisible();
  await activate(unmute);
  await expect(mute).toBeVisible();

  const back = hud.getByRole("link", { name: "Back to Catalog" });
  await expect(back).toHaveAttribute("href", "/");
  await activate(back);
  await expect(page).toHaveURL(origin);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
});

test("the Rift Blade HUD replays the daily Seed and starts a fresh shareable Run", async ({ page, activate, expectedFailures }) => {
  // Replay and New Seed restart the soundtrack, aborting stems still loading (#147).
  expectedFailures.push("/audio/rift-blade/");
  await page.goto(`${origin}rift-blade/?mode=solo&seed=#play`);
  const seed = page.getByRole("status", { name: "Seed" });
  await expect(seed).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  const daily = await seed.textContent();
  const replay = page.getByRole("button", { name: "Replay" });
  const fresh = page.getByRole("button", { name: "New Seed" });

  const blade = page.getByRole("status", { name: "Blade" });
  async function throwBlade() {
    await activate(page.getByRole("img", { name: "Rift Blade arena" }));
    await expect(blade).toHaveText(/Flying|Stuck/);
  }
  await expect(blade).toHaveText("Ready");
  await throwBlade();
  await activate(replay);
  await expect(blade).toHaveText("Ready");
  await expect(seed).toHaveText(daily);
  await expect(page).toHaveURL(`${origin}rift-blade/?mode=solo&seed=${daily}#play`);

  await throwBlade();
  await activate(fresh);
  await expect(blade).toHaveText("Ready");
  const next = await expectFreshSeed(page, daily);
  await throwBlade();
  await activate(replay);
  await expect(blade).toHaveText("Ready");
  await expect(page).toHaveURL(`${origin}rift-blade/?mode=solo&seed=${next}#play`);
  await page.reload();
  await expect(seed).toHaveText(next);
});

test("the Rift Blade HUD keeps all tap targets in view with a long Seed", async ({ page }) => {
  const longSeed = "starfall".repeat(40) + "\nstarfall".repeat(60);
  await page.goto(`${origin}rift-blade/?seed=${encodeURIComponent(longSeed)}`);
  const hud = page.getByRole("group", { name: "Run controls" });
  await expect(hud.getByRole("status", { name: "Seed" })).toHaveText(longSeed);
  await expect(hud).toBeInViewport({ ratio: 1 });
  const targets = hud.locator("a, button");
  // Catalog, Music, Mute and the Replay controls: the soundtrack adds the Music toggle.
  await expect(targets).toHaveCount(5);
  for (const target of await targets.all()) {
    await expect(target).toBeInViewport({ ratio: 1 });
    const { width, height } = await target.boundingBox();
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  }
});
