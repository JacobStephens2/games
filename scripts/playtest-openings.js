// Reproducible gameplay probes, run from the repo root with node scripts/playtest-openings.js.
// These are deliberately simple players. Counts describe those players, not difficulty targets.
import { createServer } from "vite";

const dates = Array.from({ length: 31 }, (_, i) => "2026-12-" + String(i + 1).padStart(2, "0"));
const trials = count => Array.from({ length: count }, (_, i) => "trial-" + i);

function supplyLine(sim) {
  const seeds = trials(48);
  const openings = [["Vanguard"], ["Skirmisher", "Vanguard"], ["Skirmisher"]];
  return openings.map(orders => {
    const row = { purchases: orders.join(" → "), win: 0, loss: 0, unfinished: 0 };
    for (const seed of seeds) {
      let run = sim.createRun("remix:" + seed);
      let next = 0;
      while (!run.result && run.tick < 120 * 60) {
        if (run.tick % 60 === 0) {
          const bought = sim.order(run, "player", orders[next % orders.length]);
          if (bought !== run) next++;
          run = bought;
        }
        run = sim.advanceRun(run);
      }
      row[run.result ?? "unfinished"]++;
    }
    return row;
  });
}

function iceCut(sim, seed, ticks, timing) {
  let run = sim.createRun(seed);
  let hits = 0;
  const step = (inputs = []) => { run = sim.advanceRun(run, 1 / 60, inputs); };
  function crossing(y) {
    // Project the current heading for one drag. No advance knowledge of bends or bank turns.
    return run.predators.some(p => {
      const vy = p.roaming ? Math.sin(p.roaming.heading) * p.speed : p.vertical ? p.direction * p.speed : 0;
      const gap = y - p.y;
      return Math.abs(gap) < 2.6 || (gap * vy > 0 && Math.abs(vy) * ticks / 60 + 2.6 > Math.abs(gap));
    });
  }
  for (const pond of [[49, 75, 55], [40, 66, 86], [32, 51, 70, 88]]) {
    for (const y of pond) {
      while (run.phase === "playing") {
        if (timing !== "immediate") for (let i = 0; i < 30; i++) step();
        if (timing === "wait for gap") {
          for (let wait = 0; wait < 150 && crossing(y); wait += 6) {
            for (let i = 0; i < 6; i++) step();
          }
        }
        for (let i = 0; i <= ticks; i++) {
          const type = i === 0 ? "start" : i === ticks ? "release" : "move";
          step([{ type, x: -2 + 104 * i / ticks, y }]);
          if (run.hitstop) break;
        }
        if (!run.hitstop) break;
        hits++;
        while (run.hitstop) step();
      }
    }
    if (run.phase === "draft") step([{ type: "choose", perk: "Golden Lure" }]);
  }
  return { won: run.phase === "victory", hits };
}

function iceTimings(sim) {
  const rows = [];
  for (const timing of ["immediate", "fixed pause", "wait for gap"]) {
    for (const ticks of timing === "immediate" ? [12, 60, 120] : [36]) {
      for (const prefix of ["", "remix:"]) {
        const runs = dates.map(seed => iceCut(sim, prefix + seed, ticks, timing));
        const wins = runs.filter(run => run.won);
        rows.push({ mode: prefix ? "Feeding Frenzy" : "Original", timing, ticks,
          wins: wins.length, untouched: wins.filter(run => !run.hits).length });
      }
    }
  }
  return rows;
}

function riftBlade(sim) {
  return [0, 1, 2].map(shields => {
    const runs = trials(100).map(seed => {
      let run = { ...sim.startRun(seed), shields };
      while (!run.draft.length && !run.outcome && run.ticks < 45 * 60) {
        const distance = r => Math.hypot(r.x - run.player.x, r.y - run.player.y);
        const target = run.rivals.reduce((best, r) => !best || distance(r) < distance(best) ? r : best, null);
        const aim = target ? { x: target.x - run.player.x, y: target.y - run.player.y } : undefined;
        run = sim.step(run, { aim, blade: run.ticks % 30 === 0 });
      }
      return run;
    });
    const seconds = runs.map(run => run.ticks / 60).sort((a, b) => a - b);
    return { shields, medianSeconds: ((seconds[49] + seconds[50]) / 2).toFixed(1), drafts: runs.filter(run => run.draft.length).length };
  });
}

function breachLine(sim, { endTurn }, { planTurn }) {
  return ["", "remix:"].map(prefix => {
    const row = { mode: prefix ? "Last Stand" : "Original", fatalFirstPass: 0, victories: 0 };
    for (const date of dates) {
      let run = sim.createOperation(prefix + date);
      if (endTurn(run.encounter).outcome === "grid-lost") row.fatalFirstPass++;
      while (!run.outcome) {
        const { encounter } = planTurn(run.encounter);
        run = sim.progress(run, encounter.outcome ? encounter : endTurn(encounter));
        if (run.offer) run = sim.draftPerk(run, run.offer[0]);
      }
      if (run.outcome === "victory") row.victories++;
    }
    return row;
  });
}

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom" });
try {
  const load = path => vite.ssrLoadModule(path);
  console.log("Supply Line · Catch Up · 48 runs per sequence, one attempt per second, 120 s limit");
  console.table(supplyLine(await load("/supply-line/simulation.ts")));
  console.log("Ice Cut · same route, different timing · 31 runs per row");
  console.table(iceTimings(await load("/ice-cut/simulation.ts")));
  console.log("Rift Blade · stationary, aim at nearest rival, act every 30 ticks · 100 runs per shield count");
  console.table(riftBlade(await load("/rift-blade/simulation.ts")));
  console.log("Breach Line · greedy squad, first perk on offer · 31 runs per mode");
  console.table(breachLine(await load("/breach-line/operation.ts"), await load("/breach-line/encounter.ts"),
    await load("/@fs/" + process.cwd() + "/tests/e2e/breach-line-bot.js")));
} finally {
  await vite.close();
}
