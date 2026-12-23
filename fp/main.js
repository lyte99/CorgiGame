import { easeTilt, targetTilt } from "./camera.js";
import { createHud } from "./hud.js";
import { InputState, bindDesktop } from "./input.js";
import { createRenderer } from "./render.js";
import { CONFIG, createSim, snapCheck, startRound, step } from "./sim.js";

const TICK = 1 / 120;
const MAX_FRAME = 0.1; // after a long stall, slow down rather than leap ahead

const canvas = document.getElementById("view");
const sim = createSim();
const input = new InputState();
const hud = createHud();

let view;
try {
  view = createRenderer(canvas, CONFIG);
} catch (error) {
  hud.primary.disabled = true;
  hud.note("This game needs WebGL 2, which this browser did not provide.");
  throw error;
}

let running = false; // false while any menu is up
let pending = null; // what to do once the pointer lock is granted
let accumulator = 0;
let tilt = 0;
let previous = snapshot();

bindDesktop(input, {
  isPlaying: () => running,
  onEnter: () => {
    if (!hud.primary.disabled) play();
  },
  onFocusLost: pause,
});
hud.primary.addEventListener("click", () => play());
hud.restart.addEventListener("click", () => play({ restart: true }));

document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement === canvas) {
    pending?.();
    pending = null;
  } else {
    pause(); // Escape releases the lock, so this is also the pause key.
  }
});
document.addEventListener("pointerlockerror", lockFailed);

function play({ restart = false } = {}) {
  pending = () => {
    if (restart || sim.mode !== "playing") {
      startRound(sim);
      input.reset();
      tilt = 0;
      hud.say("Squirrel on the fence!", 1.5);
    }
    input.clear();
    accumulator = 0;
    previous = snapshot();
    running = true;
    hud.showGame();
  };
  try {
    canvas.requestPointerLock()?.catch?.(lockFailed);
  } catch {
    lockFailed();
  }
}

function lockFailed() {
  if (!pending) return;
  pending = null;
  // Browsers refuse to re-lock for about a second after Escape.
  hud.note("The browser did not hand over the mouse. Wait a second and try again.");
}

function pause() {
  if (!running) return;
  running = false;
  input.clear();
  document.exitPointerLock();
  hud.showMenu({
    title: "Paused",
    text: "The squirrel is waiting.",
    primary: "Resume",
    canRestart: true,
  });
}

function finish() {
  running = false;
  input.clear();
  document.exitPointerLock();
  const goal = CONFIG.goalCatches;
  hud.showMenu(
    sim.mode === "won"
      ? { title: "Fence cleared", text: `All ${goal} squirrels with ${sim.timeLeft.toFixed(1)} seconds left.`, primary: "Run it again" }
      : { title: "Time's up", text: `You caught ${sim.catches} of ${goal}.`, primary: "Try again" },
  );
  // The player may still be clicking to snap; do not let that restart the round.
  hud.primary.disabled = true;
  setTimeout(() => {
    hud.primary.disabled = false;
  }, 700);
}

function snapshot() {
  return {
    x: sim.murphy.x,
    y: sim.murphy.y,
    z: sim.murphy.z,
    squirrelX: sim.squirrel.x,
    einsteinX: sim.einstein.x,
    einsteinZ: sim.einstein.z,
  };
}

// Between the last two ticks, so motion is smooth at any refresh rate.
function interpolate(t) {
  const now = snapshot();
  const pose = {};
  for (const key of Object.keys(now)) {
    pose[key] = previous[key] + (now[key] - previous[key]) * t;
  }
  // A new squirrel appears at its end of the fence instead of sliding there.
  if (Math.abs(now.squirrelX - previous.squirrelX) > 1) pose.squirrelX = now.squirrelX;
  return pose;
}

let lastTime = performance.now();
function frame(time) {
  const dt = Math.min(MAX_FRAME, Math.max(0, (time - lastTime) / 1000));
  lastTime = time;

  if (running) {
    accumulator += dt;
    while (accumulator >= TICK && sim.mode === "playing") {
      accumulator -= TICK;
      previous = snapshot();
      step(sim, input.take(), TICK);
    }
    for (const event of sim.events.splice(0)) {
      hud.handleEvent(event, sim);
      view.handleEvent(event);
    }
    hud.update(sim, snapCheck(sim) === "ok");
    if (sim.mode !== "playing") finish();
  }

  const animate = running || sim.mode !== "playing" ? dt : 0;
  if (running) tilt = easeTilt(tilt, targetTilt(sim, input.yaw, input.pitch), dt);
  view.draw(sim, interpolate(Math.min(1, accumulator / TICK)), input.yaw, input.pitch + tilt, animate);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// For tests and for poking at a round from the console.
window.snapsnap = { sim, input, info: view.info };
