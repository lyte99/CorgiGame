// Plays rounds with four simple styles to sanity-check difficulty after tuning:
//   camp    waits mid-fence for the squirrel to come past
//   strafe  stares at the fence and slides sideways
//   chase   turns to run along the fence and snaps from behind
//   dodge   chases, and also jumps Einstein when he is in the way
// "unseen" is the share of hits from more than 60 degrees off Murphy's nose.
// All see the squirrel late, like a person does, but always know where it is,
// so read the numbers as a comparison, not as a prediction for real players.
//   node tools/bot.js [rounds]
import { CONFIG, createSim, startRound, step } from "../sim.js";

const DT = 1 / 120;
const ROUNDS = Number(process.argv[2] ?? 300);
const TURN_RATE = 7; // rad/s

function playRound(style, reaction, aimError) {
  const sim = createSim();
  startRound(sim);
  const seen = [];
  let snapAt = Infinity;
  let aim = 0;
  let yaw = 0;
  let unseen = 0;

  while (sim.mode === "playing") {
    seen.push({ x: sim.squirrel.x, vx: sim.squirrel.vx });
    const view = seen[Math.max(0, seen.length - 1 - Math.round(reaction / DT))];
    const { murphy } = sim;
    const dx = view.x + view.vx * (reaction + 0.15) + aim - murphy.x;
    const input = { moveX: 0, moveZ: 0, yaw, jump: false, snap: false };

    if (style === "camp") {
      input.moveZ = murphy.z > 0.6 ? 1 : 0;
    } else if (style === "strafe") {
      input.moveX = Math.abs(dx) > 0.1 ? Math.sign(dx) : 0;
      input.moveZ = murphy.z > 0.6 ? 1 : 0;
    } else {
      // Aim the nose at the squirrel, or at the fence line until close to it.
      const want = Math.atan2(-dx, Math.max(0.25, murphy.z));
      yaw += Math.max(-TURN_RATE * DT, Math.min(TURN_RATE * DT, want - yaw));
      input.yaw = yaw;
      input.moveZ = Math.abs(dx) > 0.2 || murphy.z > 0.6 ? 1 : 0;
    }

    if (!murphy.airborne && murphy.z < 1 && Math.abs(dx) < 0.7) {
      input.jump = true;
      snapAt = sim.elapsed + 0.16 + Math.random() * 0.12;
      aim = (Math.random() * 2 - 1) * aimError;
    }
    if (style === "dodge" && !murphy.airborne) {
      // Jump if carrying on like this would mean a collision mid-jump.
      const { einstein } = sim;
      for (let t = 0.12; t <= 0.4; t += 0.04) {
        const ex = einstein.x - murphy.x + (einstein.vx - murphy.vx) * t;
        const ez = einstein.z - murphy.z + (einstein.vz - murphy.vz) * t;
        if (einstein.gloat === 0 && Math.hypot(ex, ez) < 0.6) input.jump = true;
      }
    } else if (style === "dodge" && Math.abs(dx) < 0.7 && snapAt === Infinity) {
      snapAt = sim.elapsed + 0.1; // a jump over Einstein can still be a catch
    }
    if (sim.elapsed >= snapAt) {
      input.snap = true;
      snapAt = Infinity;
    }
    step(sim, input, DT);
    for (const event of sim.events.splice(0)) {
      if (event.type !== "bump") continue;
      const ex = event.x - murphy.x;
      const ez = event.z - murphy.z;
      const ahead = (-Math.sin(murphy.yaw) * ex - Math.cos(murphy.yaw) * ez) / Math.hypot(ex, ez);
      if (ahead < 0.5) unseen += 1;
    }
  }
  return { ...sim, unseen };
}

console.log("style   reaction  aim error  win rate  avg catches  avg win time  hits  unseen");
for (const style of ["camp", "strafe", "chase", "dodge"]) {
  for (const [reaction, aimError] of [[0.15, 0.2], [0.25, 0.5], [0.35, 0.8], [0.45, 1.2]]) {
    const sims = Array.from({ length: ROUNDS }, () => playRound(style, reaction, aimError));
    const wins = sims.filter((s) => s.mode === "won");
    const catches = sims.reduce((sum, s) => sum + s.catches, 0) / ROUNDS;
    const time = wins.reduce((sum, s) => sum + s.elapsed, 0) / wins.length;
    const hits = sims.reduce((sum, s) => sum + s.stumbles, 0);
    const unseen = sims.reduce((sum, s) => sum + s.unseen, 0);
    console.log(
      `${style.padEnd(6)}  ${reaction.toFixed(2)}s     ${aimError.toFixed(1)}m       ` +
        `${((100 * wins.length) / ROUNDS).toFixed(0).padStart(3)}%      ` +
        `${catches.toFixed(1)}          ${wins.length ? `${time.toFixed(0)}s` : "- "}` +
        `           ${(hits / ROUNDS).toFixed(1).padStart(4)}  ${((100 * unseen) / Math.max(1, hits)).toFixed(0).padStart(4)}%`,
    );
  }
}
