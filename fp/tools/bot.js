// Plays rounds with a simple chaser to sanity-check difficulty after tuning.
// It sees the squirrel late, like a person does, but always knows where it is,
// so read the numbers as a trend, not as a prediction for real players.
//   node tools/bot.js [rounds]
import { createSim, startRound, step } from "../sim.js";

const DT = 1 / 120;
const ROUNDS = Number(process.argv[2] ?? 300);

function playRound(reaction, aimError) {
  const sim = createSim();
  startRound(sim);
  const seen = [];
  let snapAt = Infinity;
  let aim = 0;

  while (sim.mode === "playing") {
    seen.push({ x: sim.squirrel.x, vx: sim.squirrel.vx });
    const view = seen[Math.max(0, seen.length - 1 - Math.round(reaction / DT))];
    const { murphy } = sim;
    const lead = view.x + view.vx * (reaction + 0.15) + aim;
    const dx = lead - murphy.x;
    const input = {
      moveX: Math.abs(dx) > 0.1 ? Math.sign(dx) : 0,
      moveZ: murphy.z > 0.6 ? 1 : 0,
      yaw: 0,
      jump: false,
      snap: false,
    };
    if (!murphy.airborne && murphy.z < 1 && Math.abs(dx) < 0.7) {
      input.jump = true;
      snapAt = sim.elapsed + 0.16 + Math.random() * 0.12;
      aim = (Math.random() * 2 - 1) * aimError;
    }
    if (sim.elapsed >= snapAt) {
      input.snap = true;
      snapAt = Infinity;
    }
    step(sim, input, DT);
  }
  return sim;
}

console.log("reaction  aim error  win rate  avg catches  avg win time");
for (const [reaction, aimError] of [[0.15, 0.2], [0.25, 0.5], [0.35, 0.8], [0.45, 1.2]]) {
  const sims = Array.from({ length: ROUNDS }, () => playRound(reaction, aimError));
  const wins = sims.filter((s) => s.mode === "won");
  const catches = sims.reduce((sum, s) => sum + s.catches, 0) / ROUNDS;
  const time = wins.reduce((sum, s) => sum + s.elapsed, 0) / wins.length;
  console.log(
    `${reaction.toFixed(2)}s     ${aimError.toFixed(1)}m       ` +
      `${((100 * wins.length) / ROUNDS).toFixed(0).padStart(3)}%      ` +
      `${catches.toFixed(1)}          ${wins.length ? `${time.toFixed(0)}s` : "-"}`,
  );
}
