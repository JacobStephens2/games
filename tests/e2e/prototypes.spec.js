import { expect, test as base } from "@playwright/test";
import { servePrototypes } from "./serve-prototypes.js";

const test = base.extend({
  browserErrors: [async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("requestfailed", (request) => errors.push(`${request.url()}: ${request.failure().errorText}`));
    page.on("response", (response) => {
      if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    });
    await use();
    expect(errors).toEqual([]);
  }, { auto: true }],
});

let server;
let origin;

test.beforeAll(async () => {
  server = await servePrototypes();
  origin = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("mobile landing fits the viewport and every game link opens cleanly", async ({ page }) => {
  const landing = await page.goto(origin);
  expect(landing.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Game prototypes" })).toBeVisible();
  expect(await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
    touch: navigator.maxTouchPoints > 0,
  }))).toEqual({ viewport: 390, content: 390, touch: true });

  for (const [title, path] of [
    ["Sunset Claim", "/sunset-claim/"],
    ["Supply Line", "/supply-line/"],
    ["Ice Cut", "/ice-cut/"],
  ]) {
    const game = page.getByRole("link", { name: title, exact: true });
    await expect(game).toHaveAttribute("href", path);
    await game.tap();
    await expect(page).toHaveURL(origin + path);
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await page.getByRole("link", { name: "All prototypes" }).tap();
    await expect(page).toHaveURL(origin + "/");
  }
});

test("game route without a trailing slash redirects and preserves the seed", async ({ request }) => {
  const response = await request.get(origin + "/ice-cut?seed=first+snow", { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe("/ice-cut/?seed=first+snow");
});

test("audio plays on the first tap and remembers a muted choice", async ({ page }) => {
  const showAudioFixture = () => page.evaluate(async () => {
    const { mountAudio } = await import("/shared/audio.js");
    const audio = mountAudio();
    const play = document.createElement("button");
    play.textContent = "Play tone";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const empty = document.createElement("button");
    empty.textContent = "Play empty sequence";
    document.querySelector("main").append(play, empty, status);
    play.addEventListener("pointerdown", async () => {
      status.textContent = await audio.playTone(440) ? "Tone played" : "Silent";
    });
    empty.addEventListener("click", async () => {
      status.textContent = await audio.playNotes([]) ? "Tone played" : "Silent";
    });
    status.textContent = await audio.playTone(440) ? "Tone played" : "Silent";
  });

  await page.goto(origin);
  await showAudioFixture();
  await expect(page.getByRole("status")).toHaveText("Silent");
  const play = page.getByRole("button", { name: "Play tone" });
  await play.tap();
  await expect(page.getByRole("status")).toHaveText("Tone played");
  await page.getByRole("button", { name: "Play empty sequence" }).tap();
  await expect(page.getByRole("status")).toHaveText("Silent");
  await page.getByRole("button", { name: "Mute", exact: true }).tap();

  await page.reload();
  await showAudioFixture();
  const unmute = page.getByRole("button", { name: "Unmute", exact: true });
  await expect(unmute).toBeVisible();
  await play.tap();
  await expect(page.getByRole("status")).toHaveText("Silent");
  await unmute.tap();
  await play.tap();
  await expect(page.getByRole("status")).toHaveText("Tone played");
});

test("sharing shows a copy confirmation or a selectable result when clipboard access fails", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await page.goto(origin);
  await page.evaluate(async () => {
    const { copyWhatsAppResult, formatWhatsAppResult } = await import("/shared/share.js");
    const button = document.createElement("button");
    button.textContent = "Copy result";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const fallback = document.createElement("textarea");
    fallback.setAttribute("aria-label", "Result text");
    fallback.hidden = true;
    document.querySelector("main").append(button, status, fallback);

    const result = formatWhatsAppResult({
      title: "Ice Cut",
      seed: "test-day",
      scores: ["Score: 42"],
      url: location.origin + "/ice-cut/",
    });
    button.addEventListener("click", () => copyWhatsAppResult(result, { status, fallback }));
  });

  const result = `Ice Cut\nSeed: test-day\nScore: 42\n${origin}/ice-cut/?seed=test-day`;
  const copy = page.getByRole("button", { name: "Copy result" });
  await copy.tap();
  await expect(page.getByRole("status")).toHaveText("Result copied for WhatsApp.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(result);

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
    });
  });
  await copy.tap();
  await expect(page.getByRole("status")).toHaveText("Copy the selected result to share on WhatsApp.");
  const fallback = page.getByRole("textbox", { name: "Result text" });
  await expect(fallback).toBeFocused();
  await expect(fallback).toHaveValue(result);
  expect(await fallback.evaluate((field) => [field.selectionStart, field.selectionEnd])).toEqual([0, result.length]);
});
