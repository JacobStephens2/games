import { describe, expect, test } from "vitest";
import { drawn } from "./drawn";
import {
  abilityTargets, createEncounter, endTurn, moveUnit, reachableTiles, squadOf, squadRoles, terrainAt, useAbility,
  type Encounter, type Tile,
} from "./encounter";
import { introFor, playbackFor, poseAt, squadBudgetMs, swarmBudgetMs, type Command, type Playback } from "./timeline";

const at = (x: number, y: number): Tile => ({ x, y });

/** The board a Playback ends on must be the Encounter it plays toward, unit for unit and Cover for Cover. */
function expectToLandOn(playback: Playback, after: Encounter) {
  const pose = poseAt(playback, playback.duration);
  const shown = pose.figures.map(({ unit, at: { x, y }, alpha, scale }) => ({ id: unit.id, x, y, hp: unit.hp, alpha, scale }));
  expect(shown.sort((a, b) => a.id.localeCompare(b.id))).toEqual(
    after.units.map(({ id, x, y, hp }) => ({ id, x, y, hp, alpha: 1, scale: 1 })).sort((a, b) => a.id.localeCompare(b.id)),
  );
  expect(pose.cover).toEqual(after.board.map(terrain => terrain.cover));
  expect(pose.streaks.length + pose.flashes.length + pose.floaters.length + pose.rising.length).toBe(0);
}

function expectWellFormed(playback: Playback, after: Encounter, budget: number) {
  expect(playback.duration).toBeLessThanOrEqual(budget);
  expect(playback.eventTimes).toHaveLength(after.events.length);
  for (const time of playback.eventTimes) {
    expect(time).toBeGreaterThanOrEqual(0);
    expect(time).toBeLessThanOrEqual(playback.duration);
  }
  for (const beat of playback.beats) expect(beat.end).toBeGreaterThanOrEqual(beat.start);
}

describe("every command a squad can give, on 12 seeds, plays out to the board it produced", () => {
  test.each(Array.from({ length: 12 }, (_, i) => `playback-${i}`))("Seed %s", seed => {
    let encounter = createEncounter(seed);
    let commands = 0;
    for (let turn = 0; turn < 6 && !encounter.outcome; turn++) {
      for (const unit of squadOf(encounter)) {
        if (encounter.outcome) break;
        const role = unit.id;
        const stop = reachableTiles(encounter, role)[turn % 3];
        if (stop) {
          const moved = moveUnit(encounter, role, stop);
          const playback = playbackFor(encounter, moved, { kind: "move", role });
          expectWellFormed(playback, moved, squadBudgetMs);
          expectToLandOn(playback, moved);
          encounter = moved;
          commands++;
        }
        if (encounter.outcome) break;
        for (const ability of squadRoles[role].abilities) {
          const [target] = abilityTargets(encounter, role, ability);
          if (!target) continue;
          const used = useAbility(encounter, role, ability, target);
          const playback = playbackFor(encounter, used, { kind: "ability", role, ability, target });
          expectWellFormed(playback, used, squadBudgetMs);
          expectToLandOn(playback, used);
          encounter = used;
          commands++;
          break;
        }
      }
      if (encounter.outcome) break;
      const next = endTurn(encounter);
      const playback = playbackFor(encounter, next, { kind: "end-turn" });
      expectWellFormed(playback, next, swarmBudgetMs);
      expectToLandOn(playback, next);
      encounter = next;
      commands++;
    }
    expect(commands).toBeGreaterThan(3);
  });
});

test("a Line Shot streaks from the Marksman to its target, and the hit lands when the streak arrives", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .. .. .. .r .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  const command: Command = { kind: "ability", role: "marksman", ability: "shot", target: at(5, 3) };
  const after = useAbility(before, "marksman", "shot", at(5, 3));
  const playback = playbackFor(before, after, command);
  const streak = playback.beats.find(beat => beat.kind === "streak")!;
  expect(streak).toMatchObject({ style: "shot", from: at(0, 3), to: at(5, 3), start: 0 });
  const [landed] = playback.eventTimes;
  expect(landed).toBeGreaterThan(0);

  // Halfway along, the streak is in flight and the Ram still has its HP.
  const mid = poseAt(playback, landed / 2);
  expect(mid.streaks).toHaveLength(1);
  expect(mid.streaks[0].head).toBeLessThan(1);
  expect(mid.figures.find(figure => figure.unit.id === "ram-1")!.unit.hp).toBe(3);
  expect(mid.flashes).toEqual([]);

  // Then the Ram flashes, shakes and shows the damage.
  const struck = poseAt(playback, landed + 40);
  expect(struck.flashes).toEqual([{ at: at(5, 3), strength: expect.any(Number), relay: false }]);
  expect(struck.floaters).toEqual([expect.objectContaining({ at: at(5, 3), text: "−2", cause: "attack" })]);
  const ram = struck.figures.find(figure => figure.unit.id === "ram-1")!;
  expect(ram.unit.hp).toBe(1);
  expect(ram.at).not.toEqual(at(5, 3));
  expectToLandOn(playback, after);
});

test("a piercing Line Shot from high ground streaks to the board edge, landing each hit in turn", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    ^M .. .k .. .r .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  const after = useAbility(before, "marksman", "shot", at(2, 3));
  const playback = playbackFor(before, after, { kind: "ability", role: "marksman", ability: "shot", target: at(2, 3) });
  expect(playback.beats.find(beat => beat.kind === "streak")).toMatchObject({ to: at(7, 3) });
  const hits = after.events.flatMap((event, i) => event.type === "hit" ? [playback.eventTimes[i]] : []);
  expect(hits).toHaveLength(2);
  expect(hits[0]).toBeLessThan(hits[1]);
});

test("a Shield Bash lunges the Vanguard, then the target slides and Bumps", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .# .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .r .. .. .. ..
    .. .. .. .V .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  const after = useAbility({ ...before, perks: ["breaching-bash"] }, "vanguard", "bash", at(3, 4));
  const playback = playbackFor(before, after, { kind: "ability", role: "vanguard", ability: "bash", target: at(3, 4) });
  const kinds = playback.beats.map(beat => beat.kind);
  expect(kinds[0]).toBe("lunge");
  expect(kinds).toContain("glide");
  const glide = playback.beats.find(beat => beat.kind === "glide")!;
  const [firstHit] = playback.eventTimes;
  expect(glide.start).toBeGreaterThanOrEqual(firstHit);
  // Partway through the slide the Ram stands between tiles.
  const sliding = poseAt(playback, (glide.start + glide.end) / 2).figures.find(figure => figure.unit.id === "ram-1")!;
  expect(sliding.at.y).toBeGreaterThan(3);
  expect(sliding.at.y).toBeLessThan(4);
  expectToLandOn(playback, after);
});

test("a move walks its path around Cover rather than through it", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .V .# .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  const after = moveUnit(before, "vanguard", at(2, 5));
  const playback = playbackFor(before, after, { kind: "move", role: "vanguard" });
  const glide = playback.beats.find(beat => beat.kind === "glide")!;
  expect(glide.kind === "glide" && glide.path.length).toBe(5);
  for (const tile of glide.kind === "glide" ? glide.path : []) expect(terrainAt(before, tile).cover).toBe(0);
  expectToLandOn(playback, after);
});

test("Deploy Cover tethers out from the Tactician and Cover rises where it lands", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .T .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  const after = useAbility(before, "tactician", "cover", at(2, 5));
  const playback = playbackFor(before, after, { kind: "ability", role: "tactician", ability: "cover", target: at(2, 5) });
  expect(playback.beats.map(beat => beat.kind)).toEqual(["streak", "deploy"]);
  expect(poseAt(playback, 0).cover[5 * 8 + 2]).toBe(0);
  const rising = poseAt(playback, playback.eventTimes[0] + 50);
  expect(rising.rising).toHaveLength(1);
  expectToLandOn(playback, after);
});

test("End Turn resolves the Intents one after another, then the swarm advances", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .k .. .. .. .. .p ..
    .. .V .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .R ..
    .. .. .. .. .. .. .. .T`, ["south", "south"]);
  const after = endTurn(before);
  const playback = playbackFor(before, after, { kind: "end-turn" });
  const first = playback.beats.findIndex(beat => beat.kind === "lunge");
  const spit = playback.beats.findIndex(beat => beat.kind === "streak");
  expect(first).toBeGreaterThanOrEqual(0);
  expect(playback.beats[spit]).toMatchObject({ style: "spit", from: at(6, 3), to: at(6, 6) });
  expect(playback.beats[spit].start).toBeGreaterThan(playback.beats[first].start);
  const [vanguardHit, relayHit] = playback.eventTimes;
  expect(relayHit).toBeGreaterThan(vanguardHit);
  // The Relay Node flashes as a Relay Node.
  expect(poseAt(playback, relayHit + 20).flashes).toContainEqual(expect.objectContaining({ relay: true }));
  // Every advance starts once the last Intent has landed.
  for (const beat of playback.beats.filter(beat => beat.kind === "glide")) expect(beat.start).toBeGreaterThanOrEqual(relayHit);
  expect(playback.duration).toBeLessThanOrEqual(swarmBudgetMs);
  expectToLandOn(playback, after);
});

test("a unit that goes down fades out and is gone at the end", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .k .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  const after = useAbility(before, "marksman", "shot", at(2, 3));
  const playback = playbackFor(before, after, { kind: "ability", role: "marksman", ability: "shot", target: at(2, 3) });
  const down = playback.beats.find(beat => beat.kind === "down")!;
  const fading = poseAt(playback, (down.start + down.end) / 2).figures.find(figure => figure.unit.id === "skitter-1")!;
  expect(fading.alpha).toBeGreaterThan(0);
  expect(fading.alpha).toBeLessThan(1);
  expect(fading.scale).toBeLessThan(1);
  expectToLandOn(playback, after);
});

test("a fresh Encounter raises its swarm one unit after another", () => {
  const encounter = createEncounter("intro");
  const playback = introFor(encounter);
  const spawns = playback.beats.filter(beat => beat.kind === "spawn");
  expect(spawns).toHaveLength(encounter.units.filter(unit => unit.side === "swarm").length);
  expect(new Set(spawns.map(beat => beat.start)).size).toBe(spawns.length);
  const opening = poseAt(playback, 0);
  for (const figure of opening.figures) expect(figure.alpha).toBe(figure.unit.side === "squad" ? 1 : 0);
  expectToLandOn(playback, encounter);
});

test("a Playback is a pure function of time", () => {
  const encounter = createEncounter("pure");
  const after = endTurn(encounter);
  const playback = playbackFor(encounter, after, { kind: "end-turn" });
  expect(poseAt(playback, 300)).toEqual(poseAt(playback, 300));
  expect(playbackFor(encounter, after, { kind: "end-turn" })).toEqual(playback);
});
