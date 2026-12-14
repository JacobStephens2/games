import { capacity, fullStamina, nearbyVein, type Run } from "./run";

export function instruments() {
  const map = document.querySelector("#map")!;
  const mining = document.querySelector<HTMLElement>("#mining")!;
  const stamina = document.querySelector<HTMLProgressElement>("#suit progress")!;
  stamina.max = fullStamina;
  const count = document.querySelector("#count")!;
  const flare = document.querySelector("#flare")!;
  const ammo = document.querySelector<HTMLOutputElement>("#carbine output")!;
  const reload = document.querySelector("#reload")!;

  function chart({ cave }: Run) {
    const lines = cave.tunnels.map(([a, b]) => {
      const from = cave.rooms[a], to = cave.rooms[b];
      return `<line x1="${from.x}" y1="${from.z}" x2="${to.x}" y2="${to.z}"/>`;
    });
    const rooms = cave.rooms.map(p => `<circle cx="${p.x}" cy="${p.z}" r="4"/>`);
    const veins = cave.veins.map(p =>
      `<path fill="var(--ice)" transform="translate(${p.x} ${p.z})" d="M0 -3 2 0 0 3 -2 0Z"/>`);
    map.innerHTML = `
      <g stroke="#597287" stroke-width="2.5" fill="#395068">${lines.join("")}${rooms.join("")}</g>
      <circle cx="${cave.pod.x}" cy="${cave.pod.z}" r="2.3" fill="var(--gold)"/>
      <g id="markers">${veins.join("")}</g>
      <path id="position" fill="white" stroke="#051423" stroke-width=".6" d="M0 -4 2.5 3 0 2 -2.5 3Z"/>`;
  }

  function update(run: Run) {
    const { player, progress, recharge } = run;
    const rotation = player.yaw * 180 / Math.PI;
    map.querySelector("#position")!.setAttribute("transform", `translate(${player.x} ${player.z}) rotate(${rotation})`);
    map.querySelectorAll("#markers path").forEach((node, i) => {
      node.setAttribute("opacity", progress[i] === 1 ? "0" : "1");
    });
    const index = nearbyVein(run);
    mining.hidden = index < 0;
    if (index >= 0) mining.querySelector("progress")!.value = progress[index];
    count.textContent = `${progress.filter(value => value === 1).length} / ${progress.length}`;
    flare.textContent = recharge ? `Flare · ${Math.ceil(recharge / 60)}s` : "F · Flare ready";
    stamina.value = player.stamina;
    ammo.value = String(run.ammo);
    reload.textContent = run.reload ? "Reloading" : run.ammo ? `/ ${capacity}` : "R · Reload";
  }

  return { chart, update };
}
