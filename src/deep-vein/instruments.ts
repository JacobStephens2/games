import { fullStamina, inFlareLight, nearbyVein, veinCount, type Run } from "./run";
import { stepsPerSecond } from "../kit/timestep";
import { distance, firstVeinRoute } from "./cavern";
import { maxHealth, maxShield, urgentTicks, weapons } from "./rules";

export function instruments() {
  const map = document.querySelector("#map")!;
  const mining = document.querySelector<HTMLElement>("#mining")!;
  const stamina = document.querySelector<HTMLProgressElement>("#suit > progress")!;
  const [health, shield] = document.querySelectorAll<HTMLProgressElement>("#suit label progress");
  const [healthValue, shieldValue] = document.querySelectorAll<HTMLOutputElement>("#suit output");
  stamina.max = fullStamina;
  health.max = maxHealth;
  shield.max = maxShield;
  const count = document.querySelector("#count")!;
  const kills = document.querySelector("#kills")!;
  const escape = document.querySelector<HTMLElement>("#escape")!;
  const countdown = escape.querySelector("output")!;
  const bearing = document.querySelector<HTMLElement>("#bearing")!;
  const range = document.querySelector("#range")!;
  const display = document.querySelector<HTMLElement>("#instruments")!;
  const pickup = document.querySelector<HTMLElement>("#pickup")!;
  const flare = document.querySelector("#flare")!;
  const weapon = document.querySelector("#weapon .tag")!;
  const ammo = document.querySelector<HTMLOutputElement>("#weapon output")!;
  const reserve = document.querySelector("#reserve")!;
  const reload = document.querySelector("#reload")!;

  function chart({ cave }: Run) {
    const lines = cave.tunnels.map(([a, b]) => {
      const from = cave.rooms[a], to = cave.rooms[b];
      return `<line x1="${from.x}" y1="${from.z}" x2="${to.x}" y2="${to.z}"/>`;
    });
    const rooms = cave.rooms.map(p => `<circle cx="${p.x}" cy="${p.z}" r="4"/>`);
    const veins = cave.veins.map(p =>
      `<path fill="var(--ice)" transform="translate(${p.x} ${p.z})" d="M0 -3 2 0 0 3 -2 0Z"/>`);
    const route = firstVeinRoute(cave).map(p => `${p.x},${p.z}`).join(" ");
    map.innerHTML = `
      <g stroke="#597287" stroke-width="2.5" fill="#395068">${lines.join("")}${rooms.join("")}</g>
      <polyline id="guide" points="${route}" stroke="var(--ice)" stroke-width="1.3" stroke-dasharray="2 1.5" fill="none"/>
      <circle id="pod" cx="${cave.pod.x}" cy="${cave.pod.z}" r="2.3" fill="var(--gold)"/>
      <g id="markers">${veins.join("")}</g>
      <g id="swarm" fill="#ff694f" stroke="#311222" stroke-width=".45"></g>
      <path id="position" fill="white" stroke="#051423" stroke-width=".6" d="M0 -4 2.5 3 0 2 -2.5 3Z"/>`;
  }

  function update(run: Run) {
    const { player, progress, recharge, extraction } = run;
    const rotation = player.yaw * 180 / Math.PI;
    if (progress.includes(1)) map.querySelector("#guide")?.remove();
    map.querySelector("#position")!.setAttribute("transform", `translate(${player.x} ${player.z}) rotate(${rotation})`);
    map.querySelectorAll("#markers path").forEach((node, i) => {
      node.setAttribute("opacity", progress[i] === 1 ? "0" : "1");
    });
    map.querySelector("#swarm")!.innerHTML = run.enemies.map(({ x, z }) =>
      `<circle cx="${x}" cy="${z}" r="1.2"/>`).join("");
    escape.hidden = extraction === null;
    if (extraction !== null) {
      const { pod } = run.cave;
      const angle = Math.atan2(pod.x - player.x, player.z - pod.z) - player.yaw;
      bearing.style.transform = `rotate(${angle}rad)`;
      range.textContent = `${Math.ceil(distance(player, pod))} m`;
      countdown.value = `${Math.ceil(extraction / stepsPerSecond)}s`;
      escape.classList.toggle("urgent", extraction <= urgentTicks);
    }
    const index = nearbyVein(run);
    mining.hidden = index < 0;
    if (index >= 0) mining.querySelector("progress")!.value = progress[index];
    count.textContent = veinCount(run);
    kills.textContent = `${run.kills} ${run.kills === 1 ? "kill" : "kills"}`;
    flare.textContent = recharge ? `Flare · ${Math.ceil(recharge / stepsPerSecond)}s` : "F · Flare ready";
    if (inFlareLight(run)) flare.textContent += " · Second Wind";
    health.value = player.health;
    shield.value = player.shield;
    healthValue.value = String(player.health);
    shieldValue.value = String(player.shield);
    stamina.value = player.stamina;
    pickup.hidden = !run.pickup;
    display.classList.toggle("hurt", run.damageFlash > 0);
    display.classList.toggle("hit", run.hitMarker > 0);
    display.classList.toggle("spread", weapons[run.weapon].pellets > 1);
    const active = run.weapons[run.weapon];
    weapon.textContent = weapons[run.weapon].name;
    ammo.value = String(active.ammo);
    reserve.textContent = `/ ${active.reserve} reserve`;
    reload.textContent = run.reload ? "Reloading" : active.ammo ? "" : active.reserve ? "R · Reload" : "Empty · Swap";
  }

  return { chart, update };
}
