// Corse di soli bot, senza grafica: controlla che i livelli siano superabili giocando bene.
// bun run sim [livelli=12] [seed=1]
import { makeLevel, Run, autopilot } from "../src/level";

const levels = Number(process.argv[2]) || 12;
const seed = Number(process.argv[3]) || 1;
let total = 0;
for (let L = 1; L <= levels; L++) {
  const lv = makeLevel(L, 0, 8);
  const run = new Run(lv, 0, 1, seed);
  run.start();
  let out = "";
  let peak = 0;
  const dt = 1 / 60;
  for (let f = 0; f < 60 * 240 && run.mode !== "won" && run.mode !== "lost"; f++) {
    run.targetX = autopilot(run);
    run.step(dt);
    peak = Math.max(peak, run.n);
    for (const e of run.events) {
      if (e.t === "won") {
        out = `VINTO  gradino ${e.step + 1} ×${e.mult}  ${e.n} ultras  ${e.score} punti`;
        total += e.score;
      }
      if (e.t === "lost") out = `PERSO  ${e.why}`;
    }
    run.events.length = 0;
  }
  const kinds = lv.obstacles.map((o) => o.kind).join(",");
  console.log(
    `L${String(L).padStart(2)}  ${Math.round(lv.finish)} m  ${Math.round(run.t)} s  porte ${lv.gates.length}  nemici ${lv.enemies.map((e) => e.start).join("/") || "-"}  ostacoli ${kinds || "-"}  boss ${lv.boss ? lv.boss.max : "-"}  atteso ${lv.expected}  picco ${peak}  → ${out}`,
  );
}
console.log(`totale ${total}`);
