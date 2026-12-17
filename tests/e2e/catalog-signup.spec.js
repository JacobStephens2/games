import { expect, test } from "./browser.js";

const challenge = "https://challenges.cloudflare.com/turnstile/v0/api.js*";
const subscribe = "https://newsletter.stephens.page/games/subscribe";

// Local stand-ins for both external services. No address leaves the test.
const widget = `window.turnstile = {
  ready(fn) { fn(); },
  render(container, options) {
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = 'cf-turnstile-response';
    field.value = 'test-response';
    container.append(field);
    options.callback(field.value);
    return 'test-widget';
  },
  remove() {}
};`;

test("players can opt into game announcements and get confirmation instructions", async ({ page, origin, activate }) => {
  let loads = 0;
  await page.route(challenge, route => {
    loads++;
    return route.fulfill({ contentType: "application/javascript", body: widget });
  });
  const attempts = [];
  await page.route(subscribe, route => {
    const request = route.request();
    attempts.push([request.method(), Object.fromEntries(new URLSearchParams(request.postData()))]);
    return route.fulfill({ json: attempts.length === 1
      ? { ok: false, message: "Verification expired. Please try again." }
      : { ok: true } });
  });
  await page.goto(origin);
  expect(loads).toBe(0);
  const open = page.getByRole("button", { name: "Get email updates" });
  await activate(open);
  const signup = page.getByRole("dialog", { name: "Game updates by email" });
  await expect(signup).toBeInViewport({ ratio: 1 });
  const email = signup.getByRole("textbox", { name: "Email address" });
  const send = signup.getByRole("button", { name: "Subscribe", exact: true });
  await expect(send).toBeEnabled();
  await email.fill("broken");
  await activate(send);
  expect(attempts).toHaveLength(0);
  await email.fill("player+new@example.invalid");
  await activate(send);
  await expect(signup.getByRole("status")).toContainText("Verification expired");
  await expect(email).toHaveValue("player+new@example.invalid");
  await activate(send);
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  const expected = ["POST", {
    email: "player+new@example.invalid", website_url: "", "cf-turnstile-response": "test-response",
  }];
  expect(attempts).toEqual([expected, expected]);
  await activate(page.getByRole("button", { name: "Back to games" }));
  await expect(page.getByRole("dialog")).toBeHidden();
  await activate(open);
  await expect(email).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(signup).toBeHidden();
  expect(loads).toBe(1);
});

test("a blocked verification widget offers the games signup page", async ({ page, origin, activate }) => {
  await page.route(challenge, route => route.fulfill({ contentType: "application/javascript", body: "" }));
  await page.goto(origin);
  await activate(page.getByRole("button", { name: "Get email updates" }));
  const dialog = page.getByRole("dialog", { name: "Game updates by email" });
  await expect(dialog.getByRole("button", { name: "Subscribe" })).toBeDisabled();
  await expect(dialog.getByRole("link")).toHaveAttribute("href", "https://newsletter.stephens.page/?list=games");
  await activate(dialog.getByRole("button", { name: "Close" }));
  await expect(dialog).toBeHidden();
});

test("the form only submits once while waiting and recovers from a lost connection", async ({ page, origin, activate, expectedFailures }) => {
  expectedFailures.push(subscribe);
  await page.route(challenge, route => route.fulfill({ contentType: "application/javascript", body: widget }));
  const attempts = [];
  await page.route(subscribe, route => { attempts.push(route); });
  await page.goto(origin);
  await activate(page.getByRole("button", { name: "Get email updates" }));
  const email = page.getByRole("textbox", { name: "Email address" });
  await email.fill("player@example.invalid");
  const button = page.locator("#signup .subscribe");
  await activate(button);
  await expect(button).toBeDisabled();
  await email.press("Enter");
  await expect.poll(() => attempts.length).toBe(1);
  await attempts[0].abort();
  await expect(page.locator("#signup-status")).toContainText("Couldn’t reach");
  await expect(button).toBeEnabled();
  await expect(email).toHaveValue("player@example.invalid");
  expect(attempts).toHaveLength(1);
});
