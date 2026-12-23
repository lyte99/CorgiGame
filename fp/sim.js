// Game rules only: no DOM, no Three.js, so it runs in Node.
//
// Units are metres and seconds. x runs along the fence, z is distance from the
// fence (the fence is the z = 0 plane), y is up. Yaw 0 faces the fence.

export const CONFIG = {
  roundTime: 60,
  goalCatches: 5,
  yard: { length: 24, depth: 12, railHeight: 1.2 },
  murphy: {
    speed: 7, // forwards
    sideSpeed: 4, // sideways and backwards: slower than any squirrel
    accel: 50,
    airAccel: 22,
    radius: 0.4,
    eyeHeight: 0.3,
    jumpDuration: 0.56,
    jumpPeak: 0.6,
    jumpBuffer: 0.1, // a press this soon before landing still counts
  },
  snap: {
    range: 1, // eye to squirrel, in 3D
    halfAngle: Math.PI / 4, // left/right only, so looking up is not required
    activeTime: 0.16,
    cooldown: 0.4,
  },
  squirrel: {
    baseSpeed: 4.1,
    speedPerCatch: 0.58,
    wobble: 0.4,
    accel: 14, // lower and a juke slides on into Murphy, so strafing wins; see tools/bot.js
    bodyHeight: 0.08, // body centre above the rail
    endMargin: 0.4,
    jukeGap: 3.3, // along the fence
    jukeDepth: 2, // Murphy only spooks it when this close to the fence
    jukeBurst: 0.95,
    jukeCooldown: 0.82,
    jukeCooldownSpread: 0.45,
    burstDecay: 1.3,
  },
  einstein: {
    orbitRadius: 0.35, // a tight spin, about his own length across
    orbitRate: 7, // rad/s
    orbitRatePerCatch: 0.4,
    // The best place to block from, measured from Murphy towards the squirrel.
    leadMin: 1.5,
    leadMax: 2.3,
    // He spins on one spot until it is this far from the best place, then
    // shifts. Near leadMin, so he holds his ground as Murphy runs at him.
    leash: 1,
    passWidth: 1.4, // how wide he swings to overtake
    maxSpeed: 9.5,
    maxSpeedPerCatch: 0.3,
    reach: 0.6, // centre to centre, below which he and Murphy collide
    clearance: 0.27, // Murphy passes over him above this height
    knock: 4, // m/s, fading at knockFade per second
    knockFade: 8.5,
    stumbleTime: 0.24,
    stumbleSpeed: 0.65,
    gloatTime: 2, // after a hit he slows down, and cannot hit again
    gloatSpeed: 2,
    wallMargin: 0.35,
  },
};

export function createSim({ rng = Math.random, config = CONFIG } = {}) {
  return {
    config,
    rng,
    mode: "menu", // menu | playing | won | lost
    timeLeft: config.roundTime,
    elapsed: 0,
    catches: 0,
    stumbles: 0,
    events: [],
    murphy: {
      x: 0,
      y: 0,
      z: 7,
      vx: 0,
      vz: 0,
      yaw: 0,
      airborne: false,
      jumpTime: 0,
      jumpBuffer: 0,
      snapActive: 0,
      snapCooldown: 0,
      snapMiss: "far",
      knockX: 0,
      knockZ: 0,
      stumble: 0,
    },
    // spotX and spotZ are the middle of his spin.
    einstein: { x: 2.5, z: 3, vx: 0, vz: 0, spotX: 2.5, spotZ: 3, angle: 0, direction: 1, gloat: 0 },
    squirrel: {
      x: 6,
      vx: 0,
      direction: -1,
      baseSpeed: config.squirrel.baseSpeed,
      burst: 0,
      jukeCooldown: 0,
      seed: 0,
    },
  };
}

export function startRound(sim) {
  const fresh = createSim({ rng: sim.rng, config: sim.config });
  Object.assign(sim, fresh, { mode: "playing" });
  spawnSquirrel(sim);
}

// input: { moveX, moveZ, yaw, jump, snap }. moveX is strafe right, moveZ is
// forward. jump and snap are true only on the tick that receives the press.
export function step(sim, input, dt) {
  if (sim.mode !== "playing") return;

  sim.elapsed += dt;
  sim.timeLeft = Math.max(0, sim.timeLeft - dt);

  updateMurphy(sim, input, dt);
  updateSquirrel(sim, dt);
  updateEinstein(sim, dt);
  collide(sim);
  updateSnap(sim, input, dt);

  // Catches resolve before the clock, so a catch on the final frame wins.
  if (sim.catches >= sim.config.goalCatches) {
    endRound(sim, "won");
  } else if (sim.timeLeft <= 1e-9) {
    sim.timeLeft = 0;
    endRound(sim, "lost");
  }
}

export function jumpHeight(config, time) {
  const p = time / config.murphy.jumpDuration;
  return p <= 0 || p >= 1 ? 0 : 4 * config.murphy.jumpPeak * p * (1 - p);
}

export function squirrelSpeed(config, catches) {
  return config.squirrel.baseSpeed + catches * config.squirrel.speedPerCatch;
}

export function einsteinPace(config, catches) {
  const c = config.einstein;
  return {
    orbitRate: c.orbitRate + catches * c.orbitRatePerCatch,
    maxSpeed: c.maxSpeed + catches * c.maxSpeedPerCatch,
  };
}

// "ok", or why a snap right now would miss: "far", "ground" or "facing".
export function snapCheck(sim) {
  const { config, murphy, squirrel } = sim;
  const dx = squirrel.x - murphy.x;
  const dz = -murphy.z;
  const dy =
    config.yard.railHeight +
    config.squirrel.bodyHeight -
    (murphy.y + config.murphy.eyeHeight);
  const flat = Math.hypot(dx, dz);

  if (!murphy.airborne) return flat <= config.snap.range ? "ground" : "far";
  if (Math.hypot(flat, dy) > config.snap.range) return "far";

  const facing =
    (-Math.sin(murphy.yaw) * dx - Math.cos(murphy.yaw) * dz) / (flat || 1);
  return facing >= Math.cos(config.snap.halfAngle) - 1e-9 ? "ok" : "facing";
}

function updateMurphy(sim, input, dt) {
  const { config, murphy } = sim;
  const c = config.murphy;
  murphy.yaw = input.yaw;

  const length =
    Math.max(1, Math.hypot(input.moveX, input.moveZ)) /
    (murphy.stumble > 0 ? config.einstein.stumbleSpeed : 1);
  const strafe = (input.moveX / length) * c.sideSpeed;
  const forward =
    (input.moveZ / length) * (input.moveZ > 0 ? c.speed : c.sideSpeed);
  const sin = Math.sin(murphy.yaw);
  const cos = Math.cos(murphy.yaw);
  const dvx = strafe * cos - forward * sin - murphy.vx;
  const dvz = -strafe * sin - forward * cos - murphy.vz;
  const change = Math.hypot(dvx, dvz);
  const limit = (murphy.airborne ? c.airAccel : c.accel) * dt;
  const scale = change > limit ? limit / change : 1;
  murphy.vx += dvx * scale;
  murphy.vz += dvz * scale;

  murphy.x += (murphy.vx + murphy.knockX) * dt;
  murphy.z += (murphy.vz + murphy.knockZ) * dt;
  const fade = Math.exp(-dt * config.einstein.knockFade);
  murphy.knockX *= fade;
  murphy.knockZ *= fade;
  murphy.stumble = Math.max(0, murphy.stumble - dt);
  keepInYard(config, murphy, c.radius);

  if (murphy.airborne) {
    murphy.jumpTime += dt;
    if (murphy.jumpTime >= c.jumpDuration) {
      murphy.airborne = false;
      murphy.jumpTime = 0;
      sim.events.push({ type: "land" });
    }
  }

  // The buffer is spent by the jump it causes: one press, at most one jump.
  murphy.jumpBuffer = input.jump
    ? c.jumpBuffer
    : Math.max(0, murphy.jumpBuffer - dt);
  if (murphy.jumpBuffer > 0 && !murphy.airborne) {
    murphy.jumpBuffer = 0;
    murphy.airborne = true;
    murphy.jumpTime = 0;
    sim.events.push({ type: "jump" });
  }
  murphy.y = murphy.airborne ? jumpHeight(config, murphy.jumpTime) : 0;
}

function updateSnap(sim, input, dt) {
  const { config, murphy } = sim;
  murphy.snapCooldown = Math.max(0, murphy.snapCooldown - dt);

  if (input.snap && murphy.snapCooldown === 0) {
    murphy.snapActive = config.snap.activeTime;
    murphy.snapCooldown = config.snap.cooldown;
    murphy.snapMiss = "far";
    sim.events.push({ type: "snap" });
  }
  if (murphy.snapActive <= 0) return;

  const result = snapCheck(sim);
  if (result === "ok") {
    murphy.snapActive = 0;
    sim.catches += 1;
    sim.events.push({ type: "catch", x: sim.squirrel.x, catches: sim.catches });
    if (sim.catches < config.goalCatches) spawnSquirrel(sim);
    return;
  }

  // Report the nearest thing to a catch that the snap managed.
  if (result !== "far") murphy.snapMiss = result;
  murphy.snapActive -= dt;
  if (murphy.snapActive <= 0) {
    murphy.snapActive = 0;
    sim.events.push({ type: "miss", reason: murphy.snapMiss });
  }
}

function updateSquirrel(sim, dt) {
  const { config, murphy, squirrel, rng } = sim;
  const c = config.squirrel;
  squirrel.jukeCooldown = Math.max(0, squirrel.jukeCooldown - dt);
  squirrel.burst = Math.max(0, squirrel.burst - dt * c.burstDecay);

  const close =
    Math.abs(murphy.x - squirrel.x) < c.jukeGap && murphy.z < c.jukeDepth;
  if (close && squirrel.jukeCooldown === 0) {
    squirrel.direction = murphy.x < squirrel.x ? 1 : -1;
    squirrel.burst = c.jukeBurst;
    squirrel.jukeCooldown = c.jukeCooldown + rng() * c.jukeCooldownSpread;
    sim.events.push({ type: "juke" });
  } else if (rng() < dt * 0.8) {
    if (rng() < 0.24) squirrel.direction *= -1;
    squirrel.burst = Math.max(squirrel.burst, 0.25 + rng() * 0.35);
  }

  const pace =
    squirrel.baseSpeed + Math.sin(sim.elapsed * 2.8 + squirrel.seed) * c.wobble;
  const target = pace * (1 + squirrel.burst) * squirrel.direction;
  squirrel.vx += clamp(target - squirrel.vx, -c.accel * dt, c.accel * dt);
  squirrel.x += squirrel.vx * dt;

  const end = config.yard.length / 2 - c.endMargin;
  if (Math.abs(squirrel.x) > end) {
    const side = Math.sign(squirrel.x);
    squirrel.x = side * end;
    squirrel.vx = 0;
    squirrel.direction = -side;
    squirrel.burst = 0.7;
  }
}

// Einstein spins on a spot between Murphy and the squirrel, and only shifts it
// when they leave it behind. His own speed is limited, so getting past him buys
// Murphy some clear running.
function updateEinstein(sim, dt) {
  const { config, murphy, squirrel, einstein } = sim;
  const c = config.einstein;
  const { orbitRate, maxSpeed } = einsteinPace(config, sim.catches);
  const speed = einstein.gloat > 0 ? c.gloatSpeed : maxSpeed;
  einstein.gloat = Math.max(0, einstein.gloat - dt);
  einstein.angle += orbitRate * einstein.direction * dt;

  const dx = squirrel.x - murphy.x;
  const dz = -murphy.z;
  const distance = Math.hypot(dx, dz);
  const ux = dx / distance; // towards the squirrel
  const uz = dz / distance;
  const lead = clamp(distance / 2, c.leadMin, c.leadMax);
  const offX = einstein.spotX - (murphy.x + ux * lead);
  const offZ = einstein.spotZ - (murphy.z + uz * lead);
  const excess = Math.max(0, 1 - c.leash / (Math.hypot(offX, offZ) || 1));
  einstein.spotX -= offX * excess;
  einstein.spotZ -= offZ * excess;
  const goal = {
    x: einstein.spotX + Math.cos(einstein.angle) * c.orbitRadius,
    z: einstein.spotZ + Math.sin(einstein.angle) * c.orbitRadius,
  };

  // Level with Murphy or behind him: overtake first, on whichever side he is
  // already, but never through the gap between Murphy and the fence.
  const ex = einstein.x - murphy.x;
  const ez = einstein.z - murphy.z;
  if (ex * ux + ez * uz < c.reach / 2) {
    let side = Math.sign(-ex * uz + ez * ux) || 1;
    if (murphy.z < c.passWidth + c.wallMargin) side = Math.sign(ux) || 1;
    goal.x = murphy.x + ux - uz * side * c.passWidth;
    goal.z = murphy.z + uz + ux * side * c.passWidth;
  }
  keepInYard(config, goal, c.wallMargin);

  const gapX = goal.x - einstein.x;
  const gapZ = goal.z - einstein.z;
  const gap = Math.hypot(gapX, gapZ);
  const travel = gap > 0 ? Math.min(gap, speed * dt) / gap : 0;
  einstein.vx = (gapX * travel) / dt;
  einstein.vz = (gapZ * travel) / dt;
  einstein.x += gapX * travel;
  einstein.z += gapZ * travel;
}

function collide(sim) {
  const { config, murphy, einstein } = sim;
  const c = config.einstein;
  if (murphy.y > c.clearance) return;

  const dx = murphy.x - einstein.x;
  const dz = murphy.z - einstein.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= c.reach) return;
  const nx = distance > 0 ? dx / distance : 0;
  const nz = distance > 0 ? dz / distance : 1;

  // Einstein gives way, so Murphy is never pushed into the fence and held there.
  einstein.x = murphy.x - nx * c.reach;
  einstein.z = murphy.z - nz * c.reach;
  keepInYard(config, einstein, c.wallMargin);

  if (einstein.gloat > 0) return;
  const inward = Math.min(0, murphy.vx * nx + murphy.vz * nz);
  murphy.vx -= inward * nx;
  murphy.vz -= inward * nz;
  murphy.knockX = nx * c.knock;
  murphy.knockZ = nz * c.knock;
  murphy.stumble = c.stumbleTime;
  einstein.gloat = c.gloatTime;
  einstein.direction *= -1;
  sim.stumbles += 1;
  sim.events.push({ type: "bump", x: einstein.x, z: einstein.z });
}

// Losing speed into a wall keeps a dog from sticking to it when turning away.
function keepInYard({ yard }, dog, margin) {
  const maxX = yard.length / 2 - margin;
  const maxZ = yard.depth - margin;
  if (Math.abs(dog.x) > maxX) {
    dog.x = Math.sign(dog.x) * maxX;
    dog.vx = 0;
  }
  if (dog.z < margin || dog.z > maxZ) {
    dog.z = clamp(dog.z, margin, maxZ);
    dog.vz = 0;
  }
}

// Enters from the end farther from Murphy, running towards him.
function spawnSquirrel(sim) {
  const { config, murphy, squirrel, rng } = sim;
  const side = murphy.x < 0 ? 1 : -1;
  squirrel.baseSpeed = squirrelSpeed(config, sim.catches);
  squirrel.direction = -side;
  squirrel.x = side * (config.yard.length / 2 - config.squirrel.endMargin);
  squirrel.vx = squirrel.direction * squirrel.baseSpeed;
  squirrel.burst = 0.3;
  squirrel.jukeCooldown = 0.55;
  squirrel.seed = rng() * 1000;
}

function endRound(sim, mode) {
  sim.mode = mode;
  sim.events.push({ type: mode });
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
