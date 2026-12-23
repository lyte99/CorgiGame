// Einstein, seen from outside: the whole corgi, facing +x with the lawn at y = 0.
// His coat is a black-headed tri-color: black on top, white below, tan between.
import * as THREE from "../vendor/three.module.js";
import { FUR, SKIN, createRig, furMaterial, loft, wetMaterial } from "./fur.js";
import { createBuilder, linear, mix, shared, smoothstep } from "./shared.js";

const TAN = linear(0xb5652a);
const JET = linear(0x2b2422); // fur, so lighter than BLACK or the strands disappear
const WHITE = linear(0xe6ddcd);
const PINK = linear(0xf07db0);
const ROSE = linear(0xc04c84);
const INNER = linear(0xc79a86);
const BLACK = linear(0x120e0c);
const BROWN = linear(0x2c1408);
const GUM = linear(0x5c2a2c);
const TONGUE = linear(0xc9606a);
const TOOTH = linear(0xefe6d0);

// Joints at rest: [name, parent, x, y, z].
const JOINTS = [
  ["hips", null, -0.16, 0.2, 0],
  ["chest", "hips", 0.02, 0.2, 0],
  ["head", "chest", 0.2, 0.27, 0],
  ["jaw", "head", 0.3, 0.318, 0],
  ["tail0", "hips", -0.27, 0.235, 0],
  ["tail1", "tail0", -0.325, 0.285, 0],
  ["armL", "chest", 0.14, 0.17, -0.055],
  ["handL", "armL", 0.13, 0.09, -0.058],
  ["armR", "chest", 0.14, 0.17, 0.055],
  ["handR", "armR", 0.13, 0.09, 0.058],
  ["thighL", "hips", -0.19, 0.18, -0.055],
  ["footL", "thighL", -0.205, 0.09, -0.06],
  ["thighR", "hips", -0.19, 0.18, 0.055],
  ["footR", "thighR", -0.205, 0.09, 0.06],
];
const BONE = Object.fromEntries(JOINTS.map(([name], i) => [name, i]));
const pin = (name) => [BONE[name], BONE[name], 0];
const between = (a, b, t) => [BONE[a], BONE[b], t];

const HEAD = new THREE.Vector2(0.27, 0.34); // forward and up, for the shadow
const SNAP_TIME = 0.7; // two bites: "snap, snap"

export function createEinstein(strands) {
  const root = new THREE.Group();
  const { bones, skin } = createRig(root, JOINTS);
  skin(coat(), furMaterial(strands, { density: 420, comb: 0.9 }));
  skin(features(), wetMaterial());

  let stride = 0;
  let clock = 0;
  let heading = Math.PI;
  let snapping = 0;

  return {
    root,
    snap() {
      snapping = SNAP_TIME;
    },
    update(sim, pose, dt) {
      const { vx, vz, gloat } = sim.einstein;
      root.visible = sim.mode !== "menu";
      const speed = Math.hypot(vx, vz);
      const run = Math.min(1, speed / 4);
      stride += dt * (3 + speed * 2.1) * Math.min(1, speed);
      clock += dt;
      snapping = Math.max(0, snapping - dt);

      // He faces where he runs, except when he is busy telling Murphy off.
      const scolding = gloat > 1;
      const faceX = scolding ? pose.x - pose.einsteinX : vx;
      const faceZ = scolding ? pose.z - pose.einsteinZ : vz;
      if (scolding || speed > 0.5) {
        const turn = Math.atan2(-faceZ, faceX) - heading;
        heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 11));
      }
      root.rotation.y = heading;
      root.position.set(pose.einsteinX, (0.5 + 0.5 * Math.sin(stride)) * 0.035 * run, pose.einsteinZ);

      // The shadow in ground.js is worked out from the head and which way it points.
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      shared.uDogs.value[1].set(
        pose.einsteinX + cos * HEAD.x,
        root.visible ? root.position.y + HEAD.y : -100,
        pose.einsteinZ - sin * HEAD.x,
        heading - Math.PI / 2,
      );

      const arch = (0.04 + Math.sin(stride) * 0.13) * run;
      bones.hips.rotation.z = arch;
      bones.chest.rotation.z = -arch * 1.8;
      const bite = snapping > 0 ? Math.abs(Math.sin((snapping / SNAP_TIME) * Math.PI * 2)) : 0;
      bones.head.rotation.z = arch * 0.8 + bite * 0.2;
      bones.jaw.rotation.z = -0.1 - 0.12 * run - bite * 0.5;
      for (const [side, late] of [["L", 0], ["R", 0.45]]) {
        const hind = stride - late;
        const fore = hind + Math.PI * 0.95;
        bones[`thigh${side}`].rotation.z = Math.sin(hind) * 0.8 * run;
        bones[`foot${side}`].rotation.z = (Math.cos(hind) * 0.5 - 0.2) * run;
        bones[`arm${side}`].rotation.z = Math.sin(fore) * 0.8 * run;
        bones[`hand${side}`].rotation.z = (Math.cos(fore) * 0.5 - 0.35) * run;
      }
      bones.tail0.rotation.y = Math.sin(clock * 15) * 0.4;
      bones.tail1.rotation.y = Math.sin(clock * 15 - 0.8) * 0.45;
    },
  };
}

function coat() {
  const builder = createBuilder(FUR);
  const ragged = (x, z) => Math.sin(x * 90 + z * 70) * 0.5 + Math.sin(x * 210 - z * 160) * 0.3;

  loft(builder, { // rump to neck
    rows: 22, segments: 20, shells: 8,
    rings: [
      { at: [-0.29, 0.195, 0], side: 0.01, up: 0.01, bones: pin("hips") },
      { at: [-0.272, 0.195, 0], side: 0.06, up: 0.055, down: 0.055, bones: pin("hips") },
      { at: [-0.21, 0.195, 0], side: 0.087, up: 0.078, down: 0.082, bones: pin("hips") },
      { at: [-0.12, 0.195, 0], side: 0.086, up: 0.077, down: 0.08, bones: between("hips", "chest", 0.2) },
      { at: [-0.02, 0.195, 0], side: 0.088, up: 0.075, down: 0.085, bones: between("hips", "chest", 0.7) },
      { at: [0.08, 0.197, 0], side: 0.092, up: 0.078, down: 0.093, bones: pin("chest") },
      { at: [0.155, 0.218, 0], side: 0.083, up: 0.075, down: 0.095, bones: pin("chest") },
      { at: [0.205, 0.26, 0], side: 0.068, up: 0.062, down: 0.082, bones: between("chest", "head", 0.45) },
      { at: [0.235, 0.305, 0], side: 0.056, up: 0.05, down: 0.06, bones: between("chest", "head", 1) },
      { at: [0.25, 0.325, 0], side: 0.03, up: 0.03, bones: between("chest", "head", 1) },
    ],
    // Full on the chest, pressed flat under the scarf.
    fur: ({ at, t, up }) =>
      (0.016 + 0.01 * smoothstep(0.05, 0.15, at.x) * smoothstep(0.4, -0.6, up)) * (1 - 0.8 * smoothstep(0.66, 0.74, t) * smoothstep(0.96, 0.88, t)),
    color: ({ at, up }) => {
      const edge = up + ragged(at.x, at.z) * 0.14;
      const back = mix(TAN, JET, smoothstep(-0.38, -0.24, edge));
      // White underneath, rising into a full white collar and throat.
      const nape = smoothstep(0.225, 0.255, at.x) * smoothstep(0.1, 0.5, up);
      const collar = smoothstep(0.13, 0.17, at.x) * (1 - nape);
      return mix(back, WHITE, Math.max(smoothstep(-0.45, -0.62, edge), collar));
    },
  });

  loft(builder, { // skull and upper muzzle
    rows: 32, segments: 32, shells: 7, strand: 0.6, // fine enough for the eyebrow spots
    rings: [
      { at: [0.2, 0.335, 0], side: 0.02, up: 0.02, bones: pin("head") },
      { at: [0.222, 0.342, 0], side: 0.056, up: 0.048, down: 0.046, bones: pin("head") },
      { at: [0.262, 0.349, 0], side: 0.067, up: 0.053, down: 0.048, bones: pin("head") },
      { at: [0.3, 0.345, 0], side: 0.058, up: 0.043, down: 0.036, bones: pin("head") },
      { at: [0.328, 0.334, 0], side: 0.036, up: 0.026, down: 0.018, bones: pin("head") },
      { at: [0.36, 0.328, 0], side: 0.03, up: 0.021, down: 0.012, bones: pin("head") },
      { at: [0.392, 0.324, 0], side: 0.021, up: 0.016, down: 0.01, bones: pin("head") },
      { at: [0.402, 0.323, 0], side: 0.006, up: 0.005, bones: pin("head") },
    ],
    fur: ({ t }) => 0.011 - 0.0075 * smoothstep(0.35, 0.7, t),
    color: ({ at, up }) => {
      const wobble = ragged(at.x * 3, at.z * 3) * 0.003;
      // White muzzle, narrowing to a blaze that ends between the ears.
      const blaze = 0.007 * smoothstep(0.235, 0.27, at.x) + 0.05 * smoothstep(0.325, 0.358, at.x);
      const white = Math.max(
        smoothstep(blaze + 0.004, blaze - 0.002, Math.abs(at.z) + wobble) * smoothstep(0.24, 0.255, at.x),
        smoothstep(-0.35, -0.65, up),
      );
      // A black cap down to the eyes, with a tan spot above each one.
      const cap = smoothstep(0.05, 0.3, up + wobble * 40);
      const brow = Math.hypot(at.x - 0.312, Math.abs(at.z) - 0.027);
      const spot = smoothstep(0.013, 0.007, brow) * smoothstep(0.4, 0.6, up);
      return mix(mix(TAN, JET, cap * (1 - spot)), WHITE, white);
    },
  });

  loft(builder, { // lower jaw
    rows: 8, segments: 12, shells: 4, strand: 0.6,
    rings: [
      { at: [0.285, 0.315, 0], side: 0.032, up: 0.006, down: 0.014, bones: pin("jaw") },
      { at: [0.33, 0.311, 0], side: 0.025, up: 0.004, down: 0.012, bones: pin("jaw") },
      { at: [0.37, 0.31, 0], side: 0.018, up: 0.003, down: 0.009, bones: pin("jaw") },
      { at: [0.386, 0.31, 0], side: 0.004, up: 0.002, bones: pin("jaw") },
    ],
    fur: ({ up }) => (up > 0.2 ? 0 : 0.005),
    color: ({ up }) => mix(WHITE, BLACK, smoothstep(0, 0.5, up)),
  });

  for (const side of [-1, 1]) {
    const S = side < 0 ? "L" : "R";
    loft(builder, { // tall upright ear, paler inside
      rows: 9, segments: 12, shells: 5, strand: 0.6,
      rings: [
        { at: [0.243, 0.378, side * 0.036], side: 0.027, up: 0.016, bones: pin("head") },
        { at: [0.24, 0.41, side * 0.045], side: 0.03, up: 0.01, bones: pin("head") },
        { at: [0.237, 0.445, side * 0.053], side: 0.021, up: 0.007, bones: pin("head") },
        { at: [0.235, 0.475, side * 0.058], side: 0.009, up: 0.005, bones: pin("head") },
        { at: [0.234, 0.487, side * 0.06], side: 0.001, up: 0.001, bones: pin("head") },
      ],
      fur: ({ up }) => (up < -0.3 ? 0.003 : 0.006),
      color: ({ t, up, around }) => {
        const inside = smoothstep(-0.2, -0.5, up) * smoothstep(0.95, 0.75, Math.abs(Math.cos(around))) * smoothstep(0.95, 0.7, t);
        return mix(JET, mix(INNER, TAN, 0.35), inside);
      },
    });
    const sock = (color, from, t) => mix(color, WHITE, smoothstep(from, from + 0.1, t));
    loft(builder, { // foreleg, all white below the elbow
      rows: 12, segments: 12, shells: 5, strand: 0.7,
      rings: [
        { at: [0.135, 0.2, side * 0.045], side: 0.028, up: 0.035, bones: pin(`arm${S}`) },
        { at: [0.138, 0.15, side * 0.057], side: 0.032, up: 0.038, bones: pin(`arm${S}`) },
        { at: [0.13, 0.092, side * 0.058], side: 0.023, up: 0.026, bones: between(`arm${S}`, `hand${S}`, 0.5) },
        { at: [0.134, 0.045, side * 0.058], side: 0.019, up: 0.02, bones: pin(`hand${S}`) },
        { at: [0.145, 0.018, side * 0.058], side: 0.024, up: 0.026, down: 0.016, bones: pin(`hand${S}`) },
        { at: [0.158, 0.002, side * 0.058], side: 0.014, up: 0.014, bones: pin(`hand${S}`) },
      ],
      fur: ({ t }) => 0.012 - 0.007 * smoothstep(0.3, 0.7, t),
      color: ({ t }) => sock(TAN, 0.32, t),
    });
    loft(builder, { // haunch and hind leg
      rows: 14, segments: 12, shells: 6, strand: 0.8,
      rings: [
        { at: [-0.18, 0.225, side * 0.04], side: 0.028, up: 0.04, bones: pin(`thigh${S}`) },
        { at: [-0.18, 0.17, side * 0.058], side: 0.04, up: 0.062, down: 0.055, bones: pin(`thigh${S}`) },
        { at: [-0.195, 0.115, side * 0.062], side: 0.03, up: 0.04, down: 0.034, bones: pin(`thigh${S}`) },
        { at: [-0.222, 0.076, side * 0.062], side: 0.019, up: 0.021, bones: between(`thigh${S}`, `foot${S}`, 0.6) },
        { at: [-0.22, 0.04, side * 0.062], side: 0.018, up: 0.019, bones: pin(`foot${S}`) },
        { at: [-0.206, 0.016, side * 0.062], side: 0.023, up: 0.026, down: 0.016, bones: pin(`foot${S}`) },
        { at: [-0.193, 0.002, side * 0.062], side: 0.014, up: 0.014, bones: pin(`foot${S}`) },
      ],
      fur: ({ t }) => 0.015 - 0.01 * smoothstep(0.3, 0.7, t),
      color: ({ t }) => sock(mix(JET, TAN, smoothstep(0.36, 0.44, t)), 0.53, t),
    });
  }

  loft(builder, { // tail
    rows: 9, segments: 12, shells: 8, strand: 1.4,
    rings: [
      { at: [-0.262, 0.23, 0], side: 0.022, up: 0.022, bones: pin("tail0") },
      { at: [-0.295, 0.262, 0], side: 0.021, up: 0.022, bones: pin("tail0") },
      { at: [-0.33, 0.3, 0], side: 0.019, up: 0.02, bones: between("tail0", "tail1", 0.8) },
      { at: [-0.35, 0.342, 0], side: 0.012, up: 0.012, bones: pin("tail1") },
      { at: [-0.352, 0.37, 0], side: 0.002, up: 0.002, bones: pin("tail1") },
    ],
    fur: () => 0.024,
    color: () => JET,
  });

  // The pink scarf: a band round the neck and a corner hanging on the chest.
  const cloth = ({ at }) => mix(PINK, ROSE, 0.5 + 0.5 * Math.sin(at.y * 150 + at.z * 90));
  loft(builder, {
    rows: 6, segments: 24, color: cloth,
    rings: [
      { at: [0.17, 0.262, 0], side: 0.078, up: 0.07, down: 0.092, bones: between("chest", "head", 0.35) },
      { at: [0.184, 0.27, 0], side: 0.086, up: 0.079, down: 0.108, bones: between("chest", "head", 0.4) },
      { at: [0.202, 0.28, 0], side: 0.084, up: 0.077, down: 0.108, bones: between("chest", "head", 0.5) },
      { at: [0.216, 0.29, 0], side: 0.072, up: 0.064, down: 0.092, bones: between("chest", "head", 0.6) },
    ],
  });
  loft(builder, {
    rows: 6, segments: 12, color: cloth,
    rings: [
      { at: [0.236, 0.222, 0], side: 0.07, up: 0.014, bones: pin("chest") },
      { at: [0.254, 0.182, 0], side: 0.048, up: 0.01, bones: pin("chest") },
      { at: [0.256, 0.143, 0], side: 0.023, up: 0.008, bones: pin("chest") },
      { at: [0.249, 0.112, 0], side: 0.002, up: 0.003, bones: pin("chest") },
    ],
  });
  return builder;
}

function features() {
  const builder = createBuilder(SKIN);
  const ball = (at, [along, up, side], color, bone = "head") =>
    loft(builder, {
      rows: 8, segments: 12, color,
      rings: [[-1, 0.05], [-0.72, 0.7], [0, 1], [0.72, 0.7], [1, 0.05]].map(([x, size]) => ({
        at: [at[0] + x * along, at[1], at[2]], side: size * side, up: size * up, bones: pin(bone),
      })),
    });
  for (const side of [-1, 1]) {
    ball([0.319, 0.36, side * 0.039], [0.012, 0.011, 0.011], ({ at }) => mix(BROWN, BLACK, smoothstep(0.32, 0.325, at.x)));
    for (const [x, y, bone, tip] of [[0.378, 0.314, "head", -0.014], [0.372, 0.313, "jaw", 0.012]]) {
      loft(builder, {
        rows: 2, segments: 6, color: () => TOOTH,
        rings: [
          { at: [x, y, side * 0.013], side: 0.0035, up: 0.0035, bones: pin(bone) },
          { at: [x + 0.002, y + tip, side * 0.013], side: 0.0004, up: 0.0004, bones: pin(bone) },
        ],
      });
    }
  }
  ball([0.402, 0.333, 0], [0.012, 0.0105, 0.0145], () => BLACK);
  ball([0.34, 0.317, 0], [0.045, 0.004, 0.019], () => GUM);
  ball([0.345, 0.3155, 0], [0.04, 0.004, 0.012], () => TONGUE, "jaw");
  return builder;
}
