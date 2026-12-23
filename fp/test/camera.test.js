import assert from "node:assert/strict";
import { test } from "node:test";
import { easeTilt, targetTilt } from "../camera.js";
import { createSim } from "../sim.js";

const HALF_FOV = (40 * Math.PI) / 180;

function at(z, squirrelX) {
  const sim = createSim();
  sim.murphy.z = z;
  sim.squirrel.x = squirrelX;
  return sim;
}

test("no tilt in the open yard or facing away from the fence", () => {
  assert.equal(targetTilt(at(7, 0), 0, 0.16), 0);
  assert.equal(targetTilt(at(0.4, 0), Math.PI, 0.16), 0);
});

test("the rail and a close squirrel stay on screen at the fence", () => {
  const facing = at(0.4, 9);
  assert.ok(Math.atan2(0.98, 0.4) - (0.16 + targetTilt(facing, 0, 0.16)) < HALF_FOV);

  // Running along the fence with the squirrel 0.9 m ahead.
  const along = at(0.4, 0.9);
  const elevation = Math.atan2(0.98, Math.hypot(0.9, 0.4));
  assert.ok(elevation - 0.16 > HALF_FOV * 0.8);
  assert.ok(elevation - (0.16 + targetTilt(along, -Math.PI / 2, 0.16)) < HALF_FOV * 0.6);
});

test("looking up by hand always moves the view up, and never past the limit", () => {
  const sim = at(0.4, 0);
  let last = -Infinity;
  for (let pitch = -1.3; pitch <= 1.3; pitch += 0.05) {
    const view = pitch + targetTilt(sim, 0, pitch);
    assert.ok(view > last);
    assert.ok(view <= 1.3 + 1e-9);
    last = view;
  }
});

test("easing approaches the target without overshooting", () => {
  let tilt = 0;
  for (let i = 0; i < 120; i += 1) tilt = easeTilt(tilt, 0.5, 1 / 60);
  assert.ok(tilt > 0.499 && tilt <= 0.5);
});
