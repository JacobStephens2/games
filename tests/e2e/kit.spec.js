import { createServer } from "vite";
import { expect, expectFreshSeed, test } from "./browser.js";

// Load the public TypeScript helpers without shipping a test page in dist/.
let server;
test.beforeAll(async () => {
  server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
  await server.listen();
});
test.afterAll(async () => server?.close());

test.beforeEach(async ({ page }) => {
  await page.goto(server.resolvedUrls.local[0]);
});

test("the Tutorial Checklist is readable and follows keyboard orders within the viewport", async ({ page }) => {
  await page.evaluate(async () => {
    const { mountChecklist } = await import("/kit/tutorial.ts");
    document.body.innerHTML = `
      <main>
        <h1>Practice Run</h1>
        <div id="checklist"></div>
        <button>Raise a signal</button>
        <button>Post a guard</button>
        <output></output>
      </main>
    `;
    const [signal, guard] = document.querySelectorAll("button");
    const run = { signal: false, guard: false };
    const checklist = mountChecklist(document.querySelector("#checklist"), [
      { label: "Raise a signal", isComplete: run => run.signal },
      { label: "Post a guard on a hill overlooking the supply route", isComplete: run => run.guard },
    ], { done: () => { document.querySelector("output").textContent = "Tutorial complete."; } });
    signal.addEventListener("click", () => {
      run.signal = true;
      checklist.update(run);
    });
    guard.addEventListener("click", () => {
      run.guard = true;
      checklist.update(run);
    });
  });

  const list = page.getByRole("list", { name: "Tutorial Checklist" });
  const live = page.locator('[aria-live="polite"]').filter({ visible: true });
  await expect(list).toHaveJSProperty("tagName", "OL");
  await expect(list).toMatchAriaSnapshot(`
    - list "Tutorial Checklist":
      - listitem: Raise a signal Pending
      - listitem: Post a guard on a hill overlooking the supply route Pending
  `);
  await expect(list).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width);

  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Raise a signal" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Post a guard" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(list).toMatchAriaSnapshot(`
    - list "Tutorial Checklist":
      - listitem: Raise a signal Pending
      - listitem: Post a guard on a hill overlooking the supply route Done
  `);
  await expect.poll(() => live.ariaSnapshot()).toContain("Post a guard on a hill overlooking the supply route: done.");

  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Space");
  await expect(list).toMatchAriaSnapshot(`
    - list "Tutorial Checklist":
      - listitem: Raise a signal Done
      - listitem: Post a guard on a hill overlooking the supply route Done
  `);
  await expect(page.getByRole("status")).toHaveText("Tutorial complete.");
});

test("the Tutorial Checklist announces completions from two ticks in one frame", async ({ page }) => {
  await page.evaluate(async () => {
    const { mountChecklist } = await import("/kit/tutorial.ts");
    const { createStepper, stepsPerSecond } = await import("/kit/timestep.ts");
    document.body.innerHTML = `<main><div id="checklist"></div><button>Advance the Run</button></main>`;
    const run = { tick: 0 };
    const checklist = mountChecklist(document.querySelector("#checklist"), [
      { label: "Raise a signal", isComplete: run => run.tick >= 1 },
      { label: "Post a guard", isComplete: run => run.tick >= 2 },
    ]);
    const advance = createStepper(() => {
      run.tick += 1;
      checklist.update(run);
    });
    document.querySelector("button").addEventListener("click", () => advance(2 / stepsPerSecond));
  });

  await page.getByRole("button", { name: "Advance the Run" }).press("Enter");
  const list = page.getByRole("list", { name: "Tutorial Checklist" });
  await expect(list.getByRole("listitem")).toHaveText([
    /Raise a signal\s*Done/,
    /Post a guard\s*Done/,
  ]);
  const announcements = page.locator('main [aria-live="polite"]');
  await expect.poll(async () => (await announcements.allTextContents()).join(" ")).toContain("Raise a signal: done.");
  await expect.poll(async () => (await announcements.allTextContents()).join(" ")).toContain("Post a guard: done.");
});

test("offering a Tutorial is remembered per Genre Slice across visits", async ({ page }) => {
  expect(await page.evaluate(async () => {
    const { markTutorialSeen, tutorialSeen } = await import("/kit/tutorial.ts");
    const previouslySeen = tutorialSeen("watchfires");
    markTutorialSeen("watchfires");
    return previouslySeen;
  })).toBe(false);
  await page.reload();
  expect(await page.evaluate(async () => {
    const { tutorialSeen } = await import("/kit/tutorial.ts");
    return [tutorialSeen("watchfires"), tutorialSeen("beltline")];
  })).toEqual([true, false]);
});

test("the canvas receives input under the Seed and the Run result can replay or change it", async ({ page, activate }) => {
  await page.evaluate(async () => {
    const { mountHud } = await import("/kit/hud.ts");
    history.replaceState(null, "", "?seed=first+snow%2B%E2%9D%84");
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
    const result = document.createElement("dialog");
    const summary = document.createElement("p");
    result.append(summary);
    document.body.replaceChildren(canvas, result);
    let runs = 0;
    const hud = mountHud(document.body, seed => {
      result.close();
      summary.textContent = `Run ${++runs}: ${seed}`;
    });
    hud.mountReplayControls(result);
    canvas.addEventListener("click", () => result.showModal());
  });

  const seed = page.getByRole("status", { name: "Seed" });
  const result = page.getByRole("dialog");
  const { x, y, width, height } = await seed.boundingBox();
  const position = { x: x + width / 2, y: y + height / 2 };
  async function endRun(expected) {
    await activate(page.locator("canvas"), { position });
    await expect(result).toContainText(expected);
  }

  await endRun("Run 1: first snow+❄");
  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  expect(new URL(page.url()).searchParams.get("seed")).toBe("first snow+❄");
  await endRun("Run 2: first snow+❄");
  await activate(result.getByRole("button", { name: "New Seed" }));
  await expect(result).toBeHidden();
  const next = await expectFreshSeed(page, "first snow+❄");
  await activate(page.getByRole("button", { name: "Replay" }));
  await endRun(`Run 4: ${next}`);
});

test("a named inline result without a heading takes focus when it opens", async ({ page, activate }) => {
  await page.evaluate(async () => {
    const { mountScreen } = await import("/kit/dialogs.ts");
    document.body.innerHTML = `
      <button id="board">Show result</button>
      <section aria-label="Run result" hidden><button>Replay</button></section>
    `;
    const board = document.querySelector("#board");
    const result = document.querySelector("section");
    const screen = mountScreen(result, { returnFocus: board });
    board.addEventListener("click", screen.show);
  });

  const trigger = page.getByRole("button", { name: "Show result" });
  await trigger.focus();
  await activate(trigger);
  await expect(page.getByRole("region", { name: "Run result" })).toBeFocused();
});

test("the Share Card copies the same text as its WhatsApp link or selects it for manual copy", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(async () => {
    const { mountShareCard } = await import("/kit/share.ts");
    mountShareCard(document.body, {
      won: true, score: null, title: "Ice Run", seed: "ice + fire", metrics: ["Points: 42"], url: "https://example.test/run/",
    });
  });
  const text = "Ice Run\nSeed: ice + fire\nPoints: 42\nhttps://example.test/run/?seed=ice+%2B+fire";
  const link = new URL(await page.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"));
  expect(link.origin).toBe("https://wa.me");
  expect(link.searchParams.get("text")).toBe(text);

  const copy = page.getByRole("button", { name: "Copy Share Card" });
  await copy.click();
  await expect(page.getByRole("status", { name: "Share Card status" })).toHaveText("Share Card copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);

  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await copy.click();
  const fallback = page.getByRole("textbox", { name: "Share Card" });
  await expect(fallback).toBeFocused();
  await expect(fallback).toHaveValue(text);
  expect(await fallback.evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([0, text.length]);
});

test("audio unlocks on the first gesture and remembers mute across page loads", async ({ page, hasTouch }) => {
  const mount = () => page.evaluate(async () => {
    const { mountAudio } = await import("/kit/audio.ts");
    const audio = mountAudio();
    const play = document.createElement("button");
    play.textContent = "Play tone";
    const status = document.createElement("output");
    const playTone = async () => {
      status.textContent = await audio.playTone(440) ? "Playing" : "Silent";
    };
    play.addEventListener("click", playTone);
    document.body.append(play, status);
    await playTone();
  });
  const tone = page.getByRole("button", { name: "Play tone" });
  const status = page.getByRole("status");
  await mount();
  await expect(status).toHaveText("Silent");
  if (hasTouch) await tone.tap();
  else await tone.press("Space");
  await expect(status).toHaveText("Playing");
  await page.getByRole("button", { name: "Mute", exact: true }).click();
  await tone.click();
  await expect(status).toHaveText("Silent");
  await page.reload();
  await mount();
  await page.getByRole("button", { name: "Unmute" }).click();
  await tone.click();
  await expect(status).toHaveText("Playing");
});

test("the built site serves the Sunset Claim Adaptive Stems", async ({ request, origin }) => {
  for (const name of ["day-calm", "night-raid"]) {
    const response = await request.get(`${origin}audio/sunset-claim/${name}.mp3`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("audio/mpeg");
  }
});

test("Adaptive Stems unlock on the first gesture and follow the HUD mute toggle", async ({ page, hasTouch, activate }) => {
  await page.evaluate(async () => {
    // Listen to actual output samples at the destination, including the master mute.
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        this.monitor = this.createAnalyser();
        this.monitor.connect(super.destination);
        window.monitor = this.monitor;
      }
      get destination() { return this.monitor; }
    };
    const { mountHud } = await import("/kit/hud.ts");
    const play = document.createElement("button");
    play.textContent = "Start Run";
    play.style.cssText = "position:fixed;top:50%;left:50%";
    document.body.replaceChildren(play);
    const hud = mountHud(document.body, () => {});
    window.music = hud.playMusic({
      day: "/audio/sunset-claim/day-calm.mp3",
      night: "/audio/sunset-claim/night-raid.mp3",
    }, "day");
  });
  const audible = () => page.evaluate(() => {
    const samples = new Float32Array(window.monitor.fftSize);
    window.monitor.getFloatTimeDomainData(samples);
    return samples.some(sample => Math.abs(sample) > 0.0001);
  });
  expect(await page.evaluate(() => Boolean(window.monitor))).toBe(false);
  const start = page.getByRole("button", { name: "Start Run" });
  if (hasTouch) await start.tap();
  else await start.press("Space");
  expect(await page.evaluate(() => window.music.ready)).toBe(true);
  await expect.poll(audible).toBe(true);
  await activate(page.getByRole("button", { name: "Mute", exact: true }));
  await expect.poll(audible).toBe(false);
  await page.evaluate(() => window.music.select("night"));
  await activate(page.getByRole("button", { name: "Unmute" }));
  await expect.poll(audible).toBe(true);
  await page.evaluate(() => window.music.stop());
  await expect.poll(audible).toBe(false);
});

test("the Music toggle silences only the Adaptive Stems and is remembered", async ({ page, hasTouch, activate }) => {
  const mount = () => page.evaluate(async () => {
    // Listen at the destination, after both the music and Cue buses.
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        this.monitor = this.createAnalyser();
        this.monitor.connect(super.destination);
        window.monitor = this.monitor;
      }
      get destination() { return this.monitor; }
    };
    const { mountHud } = await import("/kit/hud.ts");
    const play = document.createElement("button");
    play.textContent = "Start Run";
    play.style.cssText = "position:fixed;top:50%;left:50%";
    document.body.replaceChildren(play);
    window.hud = mountHud(document.body, () => {});
    window.music = window.hud.playMusic({
      day: "/audio/sunset-claim/day-calm.mp3",
      night: "/audio/sunset-claim/night-raid.mp3",
    }, "day");
  });
  const audible = () => page.evaluate(() => {
    const samples = new Float32Array(window.monitor.fftSize);
    window.monitor.getFloatTimeDomainData(samples);
    return samples.some(sample => Math.abs(sample) > 0.0001);
  });
  const start = async () => {
    const button = page.getByRole("button", { name: "Start Run" });
    if (hasTouch) await button.tap();
    else await button.press("Space");
    expect(await page.evaluate(() => window.music.ready)).toBe(true);
  };

  await mount();
  const music = page.getByRole("button", { name: "Music", exact: true });
  await expect(music).toHaveAttribute("aria-pressed", "true");
  await start();
  await expect.poll(audible).toBe(true);
  await activate(music);
  await expect(music).toHaveAttribute("aria-pressed", "false");
  await expect.poll(audible).toBe(false);
  // A Cue still sounds with the music off.
  expect(await page.evaluate(() => window.hud.playTone(440, 0.6))).toBe(true);
  await expect.poll(audible).toBe(true);

  await page.reload();
  await mount();
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveAttribute("aria-pressed", "false");
  await start();
  await page.waitForTimeout(300);
  expect(await audible()).toBe(false);
});

test("?audio=classic hides the Music toggle and plays no Adaptive Stems", async ({ page }) => {
  await page.evaluate(async () => {
    history.replaceState(null, "", "?audio=classic");
    const { mountHud } = await import("/kit/hud.ts");
    const hud = mountHud(document.body, () => {});
    window.music = hud.playMusic({ day: "/audio/sunset-claim/day-calm.mp3" }, "day");
  });
  await page.keyboard.press("Space");
  expect(await page.evaluate(() => window.music.ready)).toBe(false);
  await expect(page.getByRole("button", { name: "Music", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
});

// Taps a page-wide button with the HUD mounted, and plays two Adaptive Stems through a monitored
// AudioContext. `refusals` makes that many resume() calls fail, as a browser may.
async function mountMonitoredMusic(page, { refusals: refused = 0 } = {}) {
  await page.evaluate(async refuse => {
    let refusals = refuse;
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        this.monitor = this.createAnalyser();
        this.monitor.connect(super.destination);
        window.monitor = this.monitor;
        window.audioContext = this;
      }
      get destination() { return this.monitor; }
      // Headless Chrome starts contexts running; report suspended until a resume succeeds.
      get state() { return this.refused ? "suspended" : super.state; }
      resume() {
        this.refused = refusals-- > 0;
        return this.refused ? Promise.reject(new Error("refused")) : super.resume();
      }
    };
    const { mountHud } = await import("/kit/hud.ts");
    const play = document.createElement("button");
    play.textContent = "Start Run";
    play.style.cssText = "position:fixed;top:50%;left:50%";
    document.body.replaceChildren(play);
    const hud = mountHud(document.body, () => {});
    window.music = hud.playMusic({
      day: "/audio/sunset-claim/day-calm.mp3",
      night: "/audio/sunset-claim/night-raid.mp3",
    }, "day");
  }, refused);
  return () => page.evaluate(() => {
    const samples = new Float32Array(window.monitor.fftSize);
    window.monitor.getFloatTimeDomainData(samples);
    return samples.some(sample => Math.abs(sample) > 0.0001);
  });
}

async function pressStart(page, hasTouch) {
  const start = page.getByRole("button", { name: "Start Run" });
  if (hasTouch) await start.tap();
  else await start.press("Space");
}

function setHidden(page, hidden) {
  return page.evaluate(value => {
    Object.defineProperty(document, "hidden", { value, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("Adaptive Stems go quiet while the tab is hidden and resume when it returns", async ({ page, hasTouch }) => {
  const audible = await mountMonitoredMusic(page);
  await pressStart(page, hasTouch);
  await expect.poll(audible).toBe(true);
  await setHidden(page, true);
  await expect.poll(() => page.evaluate(() => window.audioContext.state)).toBe("suspended");
  await setHidden(page, false);
  await expect.poll(() => page.evaluate(() => window.audioContext.state)).toBe("running");
  await expect.poll(audible).toBe(true);
});

test("Adaptive Stems start on the next gesture when the first unlock is refused", async ({ page, hasTouch }) => {
  // A tap tries to unlock on both pointerup and touchend, so refuse both to fail the whole first tap.
  const audible = await mountMonitoredMusic(page, { refusals: hasTouch ? 2 : 1 });
  await pressStart(page, hasTouch);
  await expect.poll(() => page.evaluate(() => window.audioContext.state)).toBe("suspended");
  await page.waitForTimeout(300);
  expect(await audible()).toBe(false);
  await pressStart(page, hasTouch);
  expect(await page.evaluate(() => window.music.ready)).toBe(true);
  await expect.poll(audible).toBe(true);
});

test("a first gesture on the Music toggle starts the Adaptive Stems instead of turning them off", async ({ page, activate }) => {
  const audible = await mountMonitoredMusic(page);
  const music = page.getByRole("button", { name: "Music", exact: true });
  await expect(music).toHaveAttribute("aria-pressed", "true");
  await activate(music);
  expect(await page.evaluate(() => window.music.ready)).toBe(true);
  await expect(music).toHaveAttribute("aria-pressed", "true");
  await expect.poll(audible).toBe(true);
  // Once the music is playing, one press turns it off and the next turns it back on.
  await activate(music);
  await expect(music).toHaveAttribute("aria-pressed", "false");
  await expect.poll(audible).toBe(false);
  await activate(music);
  await expect(music).toHaveAttribute("aria-pressed", "true");
  await expect.poll(audible).toBe(true);
});

test("a first gesture on the Music toggle turns remembered-off music on", async ({ page, activate }) => {
  await page.evaluate(() => localStorage.setItem("games:music-off", "true"));
  const audible = await mountMonitoredMusic(page);
  const music = page.getByRole("button", { name: "Music", exact: true });
  await expect(music).toHaveAttribute("aria-pressed", "false");
  await activate(music);
  expect(await page.evaluate(() => window.music.ready)).toBe(true);
  await expect(music).toHaveAttribute("aria-pressed", "true");
  await expect.poll(audible).toBe(true);
});

test("the HUD schedules a note sequence and a pluck only after activation and while unmuted", async ({ page, activate }) => {
  await page.evaluate(async () => {
    const { mountHud } = await import("/kit/hud.ts");
    const hud = mountHud(document.body, () => {});
    const play = document.createElement("button");
    play.textContent = "Play notes";
    play.style.cssText = "position:fixed;top:50%;left:50%";
    document.body.append(play);
    window.play = () => Promise.all([
      hud.playNotes([{ frequency: 330, endFrequency: 220, seconds: 0.08, type: "square", volume: 0.1 }, { frequency: 440 }]),
      hud.playPluck(660),
      hud.playNotes([]),
    ]);
    play.onpointerdown = () => { window.scheduled = window.play(); };
  });
  expect(await page.evaluate(() => window.play())).toEqual([false, false, false]);
  await activate(page.getByRole("button", { name: "Play notes" }));
  expect(await page.evaluate(() => window.scheduled)).toEqual([true, true, false]);
  await activate(page.getByRole("button", { name: "Mute", exact: true }));
  expect(await page.evaluate(() => window.play())).toEqual([false, false, false]);
});

test("a tone requested on the first pointer press plays on activation", async ({ page, context, hasTouch }) => {
  await page.evaluate(async () => {
    const { mountAudio } = await import("/kit/audio.ts");
    const audio = mountAudio();
    const play = document.createElement("button");
    play.textContent = "Play tone";
    play.addEventListener("pointerdown", () => { window.tone = audio.playTone(440); });
    document.body.prepend(play);
  });
  const play = page.getByRole("button", { name: "Play tone" });
  if (hasTouch) {
    const { x, y } = await play.boundingBox();
    const touch = await context.newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x + 5, y: y + 5 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    expect(await page.evaluate(() => window.tone)).toBe(false);
    await play.tap();
  } else {
    await play.click();
  }
  expect(await page.evaluate(() => window.tone)).toBe(true);
});

test("HiDPI resizing keeps 2D drawing in CSS pixels", async ({ page, deviceScaleFactor }) => {
  const size = await page.evaluate(async () => {
    const { sizeCanvas } = await import("/kit/canvas.ts");
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    sizeCanvas(canvas, 80, 40);
    const ctx = sizeCanvas(canvas, 160, 80);
    ctx.fillRect(0, 0, 80, 40);
    const center = ctx.getImageData(canvas.width / 2 - 1, canvas.height / 2 - 1, 2, 1);
    return {
      css: [canvas.clientWidth, canvas.clientHeight],
      pixels: [canvas.width, canvas.height],
      alpha: [center.data[3], center.data[7]],
    };
  });
  expect(size.css).toEqual([160, 80]);
  expect(size.pixels).toEqual([160 * deviceScaleFactor, 80 * deviceScaleFactor]);
  expect(size.alpha).toEqual([255, 0]);
});

test("new kit honours Round 1 mute choice", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("fun-prototypes:muted", "true"));
  await page.evaluate(async () => {
    const { mountAudio } = await import("/kit/audio.ts");
    mountAudio();
  });
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
});

test("audio unlocks where only webkitAudioContext exists", async ({ page }) => {
  await page.evaluate(async () => {
    window.webkitAudioContext = window.AudioContext;
    Object.defineProperty(window, "AudioContext", { value: undefined, configurable: true });
    const { mountAudio } = await import("/kit/audio.ts");
    const audio = mountAudio();
    const play = document.createElement("button");
    play.textContent = "Play tone";
    const status = document.createElement("output");
    play.addEventListener("click", async () => {
      status.textContent = await audio.playTone(440) ? "Playing" : "Silent";
    });
    document.body.append(play, status);
  });
  await page.getByRole("button", { name: "Play tone" }).click();
  await expect(page.getByRole("status")).toHaveText("Playing");
});

test("startRun can use the returned HUD and a clicked control leaves Space to the game", async ({ page, activate }) => {
  await page.evaluate(async () => {
    const { mountHud } = await import("/kit/hud.ts");
    history.replaceState(null, "", "?seed=moss");
    const log = document.createElement("output");
    log.setAttribute("aria-label", "Run log");
    document.body.replaceChildren(log);
    let runs = 0;
    let jumps = 0;
    const hud = mountHud(document.body, () => {
      log.value = `Run ${++runs} on ${hud.currentSeed()}, ${jumps} jumps`;
    });
    window.addEventListener("keydown", event => {
      if (event.key !== " ") return;
      log.value = `Run ${runs} on ${hud.currentSeed()}, ${++jumps} jumps`;
    });
  });

  const log = page.getByRole("status", { name: "Run log" });
  await expect(log).toHaveText("Run 1 on moss, 0 jumps");
  const replay = page.getByRole("button", { name: "Replay" });
  await activate(replay);
  await expect(log).toHaveText("Run 2 on moss, 0 jumps");
  await expect(replay).not.toBeFocused();
  await page.keyboard.press("Space");
  await expect(log).toHaveText("Run 2 on moss, 1 jumps");

  const mute = page.getByRole("button", { name: "Mute" });
  await activate(mute);
  await expect(page.getByRole("button", { name: "Unmute" })).not.toBeFocused();
  await page.keyboard.press("Space");
  await expect(log).toHaveText("Run 2 on moss, 2 jumps");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
});
