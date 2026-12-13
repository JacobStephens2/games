const SOUNDS = {
  spawn: [{ frequency: 410, seconds: 0.07 }, { frequency: 620, seconds: 0.08 }],
  fortify: [{ frequency: 180, seconds: 0.09 }, { frequency: 310, seconds: 0.12 }],
  capture: [{ frequency: 520 }, { frequency: 660 }, { frequency: 780 }],
  hit: [{ frequency: 120, seconds: 0.055 }],
  "barricade-break": [{ frequency: 165, seconds: 0.08 }, { frequency: 82, seconds: 0.17 }],
  win: [{ frequency: 392 }, { frequency: 523 }, { frequency: 659 }, { frequency: 784, seconds: 0.22 }],
  loss: [{ frequency: 392 }, { frequency: 311 }, { frequency: 196, seconds: 0.24 }],
};

export function mountBattleFeedback(track, audio) {
  const effects = track.querySelector(".battle-effects");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let shake;
  let lastImpact = -Infinity;

  function showEffect(className, bottom, height = 0) {
    const effect = document.createElement("span");
    effect.className = className;
    effect.style.bottom = `${bottom * 100}%`;
    effect.style.setProperty("--shot-length", `${height * 100}%`);
    effects.append(effect);
    // CSS controls how the mark looks, including when motion is reduced.
    effect.addEventListener("animationend", () => effect.remove(), { once: true });
  }

  function play(events, unitMarkers, result) {
    const types = new Set(events.map((event) => event.type));
    for (const event of events) {
      if (event.type === "turret") {
        const direction = event.side === "player" ? "up" : "down";
        showEffect(`turret-shot ${direction}`, Math.min(event.from, event.to), Math.abs(event.to - event.from));
      } else if (event.type === "hit") {
        const marker = unitMarkers.get(event.unitId);
        if (marker) {
          marker.animate([{ filter: "brightness(2.2)" }, { filter: "brightness(1)" }], 140);
        }
        showEffect(event.stronghold ? "impact stronghold-impact" : "impact", event.position);
      }
    }

    if (types.has("hit") && performance.now() - lastImpact >= 220) {
      lastImpact = performance.now();
      audio.playNotes(SOUNDS.hit);
      if (!reducedMotion.matches) {
        const distance = events.some((event) => event.stronghold) ? 3 : 1.5;
        shake?.cancel();
        shake = track.animate([
          { transform: "translateX(0)" },
          { transform: `translateX(${distance}px)` },
          { transform: `translateX(${-distance}px)` },
          { transform: "translateX(0)" },
        ], 150);
      }
    }
    for (const type of ["spawn", "fortify", "capture", "barricade-break"]) {
      if (types.has(type)) audio.playNotes(SOUNDS[type]);
    }
    if (result) audio.playNotes(SOUNDS[result]);
  }

  return {
    play,
    reset() {
      effects.replaceChildren();
      shake?.cancel();
      lastImpact = -Infinity;
    },
  };
}
