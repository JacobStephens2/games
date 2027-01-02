import { EventEmitter } from "node:events";
import { assertNoBrowserErrors, expect, test } from "./browser.js";

const origin = "http://127.0.0.1:3000";
const stemUrl = `${origin}/audio/sunset-claim/day-calm.mp3`;

function checkRequestFailure(url, errorText) {
  const page = new EventEmitter();
  return assertNoBrowserErrors({ page, expectedFailures: [] }, async () => {
    page.emit("requestfailed", {
      url: () => url,
      failure: () => ({ errorText }),
    });
  });
}

test("browserErrors allows an aborted Adaptive Stem request", async () => {
  await checkRequestFailure(stemUrl, "net::ERR_ABORTED");
});

test("browserErrors reports a connection failure for an Adaptive Stem", async () => {
  const error = "net::ERR_CONNECTION_REFUSED";
  await expect(checkRequestFailure(stemUrl, error)).rejects.toThrow(`${stemUrl}: ${error}`);
});

test("browserErrors reports an aborted script with an audio path in its query", async () => {
  const url = `${origin}/assets/game.js?fallback=/audio/sunset-claim/day-calm.mp3`;
  const error = "net::ERR_ABORTED";
  await expect(checkRequestFailure(url, error)).rejects.toThrow(`${url}: ${error}`);
});

test("browserErrors reports a missing Adaptive Stem", async () => {
  const page = new EventEmitter();
  const check = assertNoBrowserErrors({ page, expectedFailures: [] }, async () => {
    page.emit("response", { url: () => stemUrl, status: () => 404 });
  });
  await expect(check).rejects.toThrow(`404 ${stemUrl}`);
});

test("a cancelled gameplay cover is only expected when leaving the page", async () => {
  const url = `${origin}/previews/slices/copper-vale.webp`;
  const errorText = "net::ERR_ABORTED";
  await expect(checkRequestFailure(url, errorText)).rejects.toThrow(`${url}: ${errorText}`);
  const page = new EventEmitter();
  page.mainFrame = () => page;
  await assertNoBrowserErrors({ page, expectedFailures: [] }, async () => {
    page.emit("requestfailed", { url: () => url, failure: () => ({ errorText }) });
    page.emit("framenavigated", page.mainFrame());
  });
});
