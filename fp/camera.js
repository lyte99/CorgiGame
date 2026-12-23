// Upward tilt added to the player's own pitch, so the rail and a nearby
// squirrel stay in view at the fence. View only: the rules never see it.

const REST_PITCH = 0.16; // at or below this the full tilt applies
const HEADROOM = 0.31; // leave the target this far above centre screen
const NEAR = 3; // metres; the squirrel only pulls the view inside this
const MAX_PITCH = 1.3;

export function targetTilt(sim, yaw, pitch) {
  const { config, murphy, squirrel } = sim;
  // Measured from standing height, so jumping does not swing the view.
  const rise =
    config.yard.railHeight + config.squirrel.bodyHeight - config.murphy.eyeHeight;

  // The rail straight ahead; nothing when looking along or away from the fence.
  const rail = Math.atan2(rise * Math.max(0, Math.cos(yaw)), murphy.z);

  // The squirrel, fading out towards the sides so a juke does not yank the view.
  const dx = squirrel.x - murphy.x;
  const flat = Math.hypot(dx, murphy.z);
  const facing = (-Math.sin(yaw) * dx + Math.cos(yaw) * murphy.z) / flat;
  const weight = Math.min(1, Math.max(0, (facing - 0.4) / 0.4));
  const animal = flat < NEAR ? Math.atan2(rise, flat) * weight : 0;

  const needed = Math.max(0, Math.max(rail, animal) - HEADROOM - REST_PITCH);
  // Looking up by hand uses the tilt up gradually, so the mouse never goes dead.
  const tilt = Math.max(0, needed - 0.7 * Math.max(0, pitch - REST_PITCH));
  return Math.min(tilt, Math.max(0, MAX_PITCH - pitch));
}

export function easeTilt(current, target, dt) {
  return current + (target - current) * (1 - Math.exp(-dt * 7));
}
