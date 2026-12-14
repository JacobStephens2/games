import "../coming-soon";
import { mountHud } from "../kit/hud";

const counter = document.querySelector("output")!;
let runs = 0;
mountHud(document.body, () => {
  counter.value = `Demo Run ${++runs}`;
});
