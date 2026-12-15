import type { SideId, SimEvent } from "./simulation";

export interface TurretBeam {
  side: SideId;
  from: number;
  to: number;
  startMs: number;
  durationMs: number;
}

export interface Spark {
  position: number;
  offsetX: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  startMs: number;
  durationMs: number;
}

export interface ImpactRing {
  position: number;
  radius: number;
  color: string;
  stronghold: boolean;
  startMs: number;
  durationMs: number;
}

export interface BattleEffects {
  ingest(events: readonly SimEvent[], nowMs: number, reducedMotion: boolean): { hitstopTicks: number };
  getShakeOffset(nowMs: number, reducedMotion: boolean): { x: number; y: number };
  getUnitFlash(unitId: number, nowMs: number): number;
  getStrongholdFlash(side: SideId, nowMs: number): number;
  prune(nowMs: number): void;
  reset(): void;
  readonly beams: readonly TurretBeam[];
  readonly sparks: readonly Spark[];
  readonly rings: readonly ImpactRing[];
}

const FLASH_DURATION_MS = 130;
const BEAM_DURATION_MS = 180;
const SHAKE_DURATION_MS = 170;
const MAX_SPARKS = 140;

export function createBattleEffects(): BattleEffects {
  const beams: TurretBeam[] = [];
  const sparks: Spark[] = [];
  const rings: ImpactRing[] = [];
  const unitFlashes = new Map<number, number>();
  const strongholdFlashes: Record<SideId, number> = { player: -Infinity, enemy: -Infinity };
  let shakeStartMs = -Infinity;
  let shakeMagnitude = 0;
  let sparkAngleSeed = 1;

  function emitSparks(position: number, count: number, color: string, speed: number, nowMs: number) {
    for (let i = 0; i < count; i += 1) {
      sparkAngleSeed = (sparkAngleSeed * 1664525 + 1013904223) >>> 0;
      const angle = ((sparkAngleSeed % 360) * Math.PI) / 180;
      const mag = speed * (0.45 + ((sparkAngleSeed >>> 16) % 100) / 140);
      sparks.push({
        position,
        offsetX: ((i % 3) - 1) * 4,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        size: 2.2 + ((sparkAngleSeed >>> 8) % 3) * 0.7,
        color,
        startMs: nowMs,
        durationMs: 210 + ((sparkAngleSeed >>> 12) % 90),
      });
    }
    if (sparks.length > MAX_SPARKS) {
      sparks.splice(0, sparks.length - MAX_SPARKS);
    }
  }

  function triggerShake(magnitude: number, nowMs: number, reducedMotion: boolean) {
    if (reducedMotion) return;
    if (nowMs - shakeStartMs > SHAKE_DURATION_MS || magnitude >= shakeMagnitude) {
      shakeStartMs = nowMs;
      shakeMagnitude = magnitude;
    }
  }

  return {
    get beams() {
      return beams;
    },
    get sparks() {
      return sparks;
    },
    get rings() {
      return rings;
    },

    ingest(events, nowMs, reducedMotion) {
      let hitstopTicks = 0;

      for (const event of events) {
        switch (event.type) {
          case "turret":
            beams.push({
              side: event.side,
              from: event.from,
              to: event.to,
              startMs: nowMs,
              durationMs: BEAM_DURATION_MS,
            });
            emitSparks(event.to, 4, "#ffe7a5", 28, nowMs);
            break;

          case "hit":
            if (event.unitId !== undefined) {
              unitFlashes.set(event.unitId, nowMs);
            }
            if (event.stronghold) {
              strongholdFlashes[event.side] = nowMs;
              rings.push({
                position: event.position,
                radius: 44,
                color: "#ffc96b",
                stronghold: true,
                startMs: nowMs,
                durationMs: 240,
              });
              emitSparks(event.position, 6, "#ffd27a", 38, nowMs);
              triggerShake(3.2, nowMs, reducedMotion);
            } else if (event.splash) {
              rings.push({
                position: event.position,
                radius: 26,
                color: "#ffe7a5",
                stronghold: false,
                startMs: nowMs,
                durationMs: 210,
              });
              emitSparks(event.position, 5, "#ffe7a5", 34, nowMs);
            } else {
              rings.push({
                position: event.position,
                radius: 15,
                color: "#ffdf96",
                stronghold: false,
                startMs: nowMs,
                durationMs: 165,
              });
              emitSparks(event.position, 4, "#ffdf96", 26, nowMs);
              triggerShake(1.3, nowMs, reducedMotion);
            }
            break;

          case "unit-down":
            emitSparks(
              event.position,
              event.unitType === "Vanguard" ? 12 : 7,
              event.side === "player" ? "#9cc4f8" : "#ffb09a",
              event.unitType === "Vanguard" ? 48 : 34,
              nowMs,
            );
            if (event.unitType === "Vanguard") {
              triggerShake(2.4, nowMs, reducedMotion);
            }
            break;

          case "barricade-break":
            rings.push({
              position: event.position,
              radius: 38,
              color: "#efc77f",
              stronghold: false,
              startMs: nowMs,
              durationMs: 300,
            });
            emitSparks(event.position, 14, "#efc77f", 54, nowMs);
            triggerShake(4.2, nowMs, reducedMotion);
            if (!reducedMotion) hitstopTicks = Math.max(hitstopTicks, 2);
            break;

          case "capture":
            rings.push({
              position: event.position,
              radius: 36,
              color: event.side === "player" ? "#9cc4f8" : "#ffb09a",
              stronghold: false,
              startMs: nowMs,
              durationMs: 360,
            });
            break;

          case "fortify":
            rings.push({
              position: event.position,
              radius: 28,
              color: "#efc77f",
              stronghold: false,
              startMs: nowMs,
              durationMs: 260,
            });
            break;
        }
      }

      return { hitstopTicks };
    },

    getShakeOffset(nowMs, reducedMotion) {
      if (reducedMotion) return { x: 0, y: 0 };
      const age = nowMs - shakeStartMs;
      if (age < 0 || age >= SHAKE_DURATION_MS) return { x: 0, y: 0 };
      const decay = 1 - age / SHAKE_DURATION_MS;
      const phase = age * 0.08;
      return {
        x: Math.sin(phase) * shakeMagnitude * decay,
        y: Math.cos(phase * 1.4) * shakeMagnitude * 0.45 * decay,
      };
    },

    getUnitFlash(unitId, nowMs) {
      const start = unitFlashes.get(unitId);
      if (start === undefined) return 0;
      const age = nowMs - start;
      if (age < 0 || age >= FLASH_DURATION_MS) return 0;
      return 1 - age / FLASH_DURATION_MS;
    },

    getStrongholdFlash(side, nowMs) {
      const age = nowMs - strongholdFlashes[side];
      if (age < 0 || age >= FLASH_DURATION_MS) return 0;
      return 1 - age / FLASH_DURATION_MS;
    },

    prune(nowMs) {
      for (let i = beams.length - 1; i >= 0; i -= 1) {
        if (nowMs - beams[i].startMs >= beams[i].durationMs) beams.splice(i, 1);
      }
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        if (nowMs - sparks[i].startMs >= sparks[i].durationMs) sparks.splice(i, 1);
      }
      for (let i = rings.length - 1; i >= 0; i -= 1) {
        if (nowMs - rings[i].startMs >= rings[i].durationMs) rings.splice(i, 1);
      }
      for (const [id, start] of unitFlashes) {
        if (nowMs - start >= FLASH_DURATION_MS) unitFlashes.delete(id);
      }
    },

    reset() {
      beams.length = 0;
      sparks.length = 0;
      rings.length = 0;
      unitFlashes.clear();
      strongholdFlashes.player = -Infinity;
      strongholdFlashes.enemy = -Infinity;
      shakeStartMs = -Infinity;
      shakeMagnitude = 0;
    },
  };
}
