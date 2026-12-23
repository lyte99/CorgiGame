import assert from "node:assert/strict";
import { test } from "node:test";
import { CONFIG, createSim, snapCheck, squirrelSpeed, startRound, step } from "../sim.js";

const DT = 1 / 120;
const IDLE = { moveX: 0, moveZ: 0, yaw: 0, jump: false, snap: false };

function newRound() {
  const sim = createSim({ rng: () => 0.5 });
  startRound(sim);
  return sim;
}

function run(sim, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds / DT); i += 1) {
    step(sim, { ...IDLE, ...input }, DT);
  }
}

// Murphy at the top of a jump beside the fence with the squirrel dead ahead.
function poiseCatch(sim, { dx = 0 } = {}) {
  const { murphy, squirrel } = sim;
  murphy.x = 0;
  murphy.z = 0.5;
  murphy.vx = murphy.vz = 0;
  murphy.airborne = true;
  murphy.jumpTime = CONFIG.murphy.jumpDuration / 2;
  murphy.y = CONFIG.murphy.jumpPeak;
  murphy.snapCooldown = 0;
  squirrel.x = dx;
  squirrel.vx = 0;
  squirrel.jukeCooldown = 1;
}

const count = (sim, type) => sim.events.filter((e) => e.type === type).length;

test("Murphy runs at 7 m/s forwards, 4 sideways and backwards", () => {
  for (const [input, speed] of [[{ moveZ: 1 }, 7], [{ moveX: 1 }, 4], [{ moveZ: -1 }, 4]]) {
    const sim = newRound();
    run(sim, 0.5, input);
    assert.ok(Math.abs(Math.hypot(sim.murphy.vx, sim.murphy.vz) - speed) < 1e-6);
  }
  assert.ok(CONFIG.murphy.sideSpeed < squirrelSpeed(CONFIG, 0));
});

test("Murphy stays in the yard", () => {
  const sim = newRound();
  run(sim, 5, { moveX: 1, moveZ: 1 });
  assert.equal(sim.murphy.x, 12 - CONFIG.murphy.radius);
  assert.equal(sim.murphy.z, CONFIG.murphy.radius);
});

test("movement follows yaw: facing left, forward goes to -x", () => {
  const sim = newRound();
  run(sim, 0.5, { moveZ: 1, yaw: Math.PI / 2 });
  assert.ok(sim.murphy.vx < -6.9);
  assert.ok(Math.abs(sim.murphy.vz) < 1e-6);
});

test("a jump peaks at 0.6 m and lands after 0.56 s", () => {
  const sim = newRound();
  step(sim, { ...IDLE, jump: true }, DT);
  let peak = 0;
  let time = 0;
  while (sim.murphy.airborne) {
    step(sim, IDLE, DT);
    peak = Math.max(peak, sim.murphy.y);
    time += DT;
  }
  assert.ok(Math.abs(peak - 0.6) < 0.002);
  assert.ok(Math.abs(time - 0.56) <= DT);
});

test("one press gives one jump", () => {
  const sim = newRound();
  step(sim, { ...IDLE, jump: true }, DT);
  run(sim, 2);
  assert.equal(count(sim, "jump"), 1);
});

test("a press just before landing jumps once more; an early one is dropped", () => {
  for (const [pressAt, jumps] of [[0.5, 2], [0.2, 1]]) {
    const sim = newRound();
    step(sim, { ...IDLE, jump: true }, DT);
    run(sim, pressAt);
    step(sim, { ...IDLE, jump: true }, DT);
    run(sim, 2);
    assert.equal(count(sim, "jump"), jumps);
  }
});

test("jump and snap in range is a catch, and the next squirrel is faster", () => {
  const sim = newRound();
  poiseCatch(sim);
  step(sim, { ...IDLE, snap: true }, DT);
  assert.equal(sim.catches, 1);
  assert.equal(sim.squirrel.baseSpeed, 4.1 + 0.58);
  assert.ok(Math.abs(sim.squirrel.x) > 11);
});

test("touching without snapping is not a catch", () => {
  const sim = newRound();
  poiseCatch(sim);
  run(sim, 0.1);
  assert.equal(sim.catches, 0);
});

test("a snap from the ground, out of range or facing away misses", () => {
  const ground = newRound();
  poiseCatch(ground);
  ground.murphy.airborne = false;
  ground.murphy.y = 0;
  assert.equal(snapCheck(ground), "ground");
  run(ground, 0.3, { snap: true });
  assert.equal(ground.catches, 0);
  assert.deepEqual(ground.events.find((e) => e.type === "miss"), { type: "miss", reason: "ground" });

  const far = newRound();
  poiseCatch(far, { dx: 1 });
  assert.equal(snapCheck(far), "far");

  const away = newRound();
  poiseCatch(away);
  for (const [degrees, expected] of [[44, "ok"], [-44, "ok"], [46, "facing"], [180, "facing"]]) {
    away.murphy.yaw = (degrees * Math.PI) / 180;
    assert.equal(snapCheck(away), expected, `${degrees} degrees`);
  }
});

test("mashing snap is limited by the cooldown", () => {
  const sim = newRound();
  run(sim, 1, { snap: true });
  assert.ok(count(sim, "snap") <= 3);
});

test("squirrel speed rises 0.58 m/s per catch", () => {
  assert.equal(squirrelSpeed(CONFIG, 0), 4.1);
  assert.ok(Math.abs(squirrelSpeed(CONFIG, 4) - 6.42) < 1e-9);
});

test("the squirrel jukes away when Murphy gets close, not when far", () => {
  const sim = newRound();
  sim.squirrel.jukeCooldown = 0;
  sim.squirrel.x = 2;
  sim.squirrel.direction = -1;
  sim.murphy.x = 0;
  sim.murphy.z = 6;
  step(sim, IDLE, DT);
  assert.equal(count(sim, "juke"), 0);
  sim.murphy.z = 1;
  step(sim, IDLE, DT);
  assert.equal(count(sim, "juke"), 1);
  assert.equal(sim.squirrel.direction, 1);
});

test("the round is lost after 60 seconds and then freezes", () => {
  const sim = newRound();
  run(sim, 59.9);
  assert.equal(sim.mode, "playing");
  run(sim, 0.2);
  assert.equal(sim.mode, "lost");
  const x = sim.squirrel.x;
  run(sim, 1);
  assert.equal(sim.squirrel.x, x);
  assert.equal(count(sim, "lost"), 1);
});

test("the fifth catch wins, even on the final frame", () => {
  const sim = newRound();
  sim.catches = 4;
  sim.timeLeft = DT / 2;
  poiseCatch(sim);
  step(sim, { ...IDLE, snap: true }, DT);
  assert.equal(sim.timeLeft, 0);
  assert.equal(sim.mode, "won");
  assert.equal(count(sim, "lost"), 0);
});

test("restarting resets everything", () => {
  const sim = newRound();
  sim.catches = 3;
  run(sim, 61, { moveX: 1 });
  startRound(sim);
  assert.equal(sim.mode, "playing");
  assert.equal(sim.catches, 0);
  assert.equal(sim.timeLeft, 60);
  assert.equal(sim.murphy.x, 0);
  assert.equal(sim.squirrel.baseSpeed, 4.1);
  assert.deepEqual(sim.events, []);
});
