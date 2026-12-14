import { currentContract, type Run, scorecard } from "./sim";

/** Whole seconds as minutes and seconds, such as 5:42. */
export function formatClock(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

const headlines: Record<Exclude<Run["status"], "running">, string> = {
  victory: "Victory",
  timeout: "Out of time",
  exhausted: "Out of ore",
};

/** How an ended Run reads on its result screen, with the metric lines its Share Card carries. */
export function summarize(run: Run) {
  if (run.status === "running") throw new Error("The Run has not ended");
  const { cleared, seconds, oreLeft } = scorecard(run);
  const total = run.contracts.length;
  const headline = headlines[run.status];
  const time = formatClock(seconds);
  const ore = `${Math.round(oreLeft * 100)}%`;
  const tally = `Contracts cleared in ${time} with ${ore} of the ore still in the veins.`;
  const detail = {
    victory: `All ${total} ${tally}`,
    timeout: `${currentContract(run).title} fell due. ${cleared} of ${total} ${tally}`,
    exhausted: `The ore left cannot cover the Contracts. ${cleared} of ${total} ${tally}`,
  }[run.status];
  return { headline, detail, metrics: [`${headline}: ${cleared}/${total} Contracts`, `Time: ${time}`, `Ore left: ${ore}`] };
}
