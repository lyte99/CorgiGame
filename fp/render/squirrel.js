import * as THREE from "../vendor/three.module.js";
import { FUR, SKIN, furMaterial, loft, wetMaterial } from "./fur.js";
import { createBuilder, linear, mix, smoothstep } from "./shared.js";

const RED = linear(0x8f401a);
const DARK = linear(0x57230e);
const GOLD = linear(0xc07a3e);
const CREAM = linear(0xf6e8d2);
const BLACK = linear(0x0d0a08);
const PINK = linear(0x6b3a30);

const SCALE = 1.24;

// Joints at rest, facing +x with the rail at y = 0: [name, parent, x, y, z].
const JOINTS = [
  ["hips", null, -0.07, 0.088, 0],
  ["chest", "hips", 0.02, 0.1, 0],
  ["head", "chest", 0.112, 0.13, 0],
  ["tail0", "hips", -0.122, 0.095, 0],
  ["tail1", "tail0", -0.17, 0.125, 0],
  ["tail2", "tail1", -0.195, 0.18, 0],
  ["tail3", "tail2", -0.2, 0.24, 0],
  ["tail4", "tail3", -0.225, 0.29, 0],
  ["armL", "chest", 0.078, 0.082, -0.026],
  ["handL", "armL", 0.066, 0.045, -0.028],
  ["armR", "chest", 0.078, 0.082, 0.026],
  ["handR", "armR", 0.066, 0.045, 0.028],
  ["thighL", "hips", -0.078, 0.08, -0.03],
  ["footL", "thighL", -0.032, 0.045, -0.036],
  ["thighR", "hips", -0.078, 0.08, 0.03],
  ["footR", "thighR", -0.032, 0.045, 0.036],
];
const BONE = Object.fromEntries(JOINTS.map(([name], i) => [name, i]));

export function createSquirrel(strands) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(SCALE);
  root.add(body);

  const bones = {};
  const rest = {};
  for (const [name, parent, x, y, z] of JOINTS) {
    const bone = new THREE.Bone();
    rest[name] = new THREE.Vector3(x, y, z);
    bone.position.copy(rest[name]);
    if (parent) {
      bone.position.sub(rest[parent]);
      bones[parent].add(bone);
    }
    bones[name] = bone;
  }
  body.add(bones.hips);
  body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(Object.values(bones));
  const skin = (builder, material) => {
    const mesh = new THREE.SkinnedMesh(builder.build(), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -3;
    body.add(mesh);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton);
  };
  skin(coat(), furMaterial(strands, { density: 700, comb: 0.8 }));
  skin(features(), wetMaterial());

  const tail = [0, 1, 2, 3, 4].map((i) => bones[`tail${i}`]);
  const legs = ["L", "R"].map((side, i) => ({
    thigh: bones[`thigh${side}`],
    foot: bones[`foot${side}`],
    arm: bones[`arm${side}`],
    hand: bones[`hand${side}`],
    late: i * 0.4, // the second leg of each pair trails a little
  }));

  let stride = 0;
  let heading = 0;
  return {
    root,
    update(sim, x, { yard }, dt) {
      const { vx, burst, direction } = sim.squirrel;
      root.visible = sim.mode === "playing" || sim.mode === "lost";
      const speed = Math.abs(vx);
      const run = Math.min(1, speed / 3);
      stride += dt * speed * 7;
      root.position.set(x, yard.railHeight + Math.abs(Math.sin(stride)) * 0.03 * run, 0);

      // Turning through the camera side makes a juke visible as it starts.
      const target = direction > 0 ? 0 : -Math.PI;
      heading += (target - heading) * (1 - Math.exp(-dt * 16));
      body.rotation.y = heading;
      body.rotation.z = Math.sin(stride) * 0.08;

      // A bounding run: the back arches as the hind feet swing up past the
      // front ones, then stretches out as they push off.
      const arch = (0.12 + Math.sin(stride) * 0.3) * run;
      bones.hips.rotation.z = arch;
      bones.chest.rotation.z = -arch * 1.7;
      bones.head.rotation.z = arch * 0.7 - 0.05 * run;
      for (const { thigh, foot, arm, hand, late } of legs) {
        const hind = stride - late;
        const fore = hind + Math.PI * 0.9;
        thigh.rotation.z = (Math.sin(hind) * 0.95 - 0.1) * run;
        foot.rotation.z = (Math.cos(hind) * 0.55 - 0.25) * run;
        arm.rotation.z = (Math.sin(fore) * 0.95 + 0.15) * run;
        hand.rotation.z = (Math.cos(fore) * 0.6 + 0.35) * run;
      }
      // The tail streams out behind and ripples from the root to the tip.
      for (let i = 0; i < tail.length; i += 1) {
        tail[i].rotation.z =
          (i === 0 ? burst * 0.3 - 0.25 : -0.03) * run + Math.sin(stride + 1 - i * 0.75) * (0.1 + i * 0.035) * run;
      }
    },
  };
}

const pin = (name) => [BONE[name], BONE[name], 0];

function coat() {
  const builder = createBuilder(FUR);

  // Red above, cream below, with a golden line where they meet.
  const pelt = (up, dark = 0.25) => {
    const back = mix(RED, DARK, dark * smoothstep(0.3, 1, up));
    return mix(mix(CREAM, GOLD, smoothstep(-0.78, -0.6, up)), back, smoothstep(-0.6, -0.25, up));
  };

  loft(builder, {
    rows: 20, segments: 18, shells: 9,
    rings: [
      { at: [-0.139, 0.086, 0], side: 0.004, up: 0.004, bones: [0, 1, 0] },
      { at: [-0.128, 0.087, 0], side: 0.03, up: 0.028, bones: [0, 1, 0] },
      { at: [-0.095, 0.09, 0], side: 0.043, up: 0.041, down: 0.043, bones: [0, 1, 0] },
      { at: [-0.05, 0.096, 0], side: 0.043, up: 0.043, down: 0.046, bones: [0, 1, 0.15] },
      { at: [0, 0.1, 0], side: 0.038, up: 0.039, down: 0.043, bones: [0, 1, 0.65] },
      { at: [0.045, 0.102, 0], side: 0.036, up: 0.035, down: 0.041, bones: [0, 1, 1] },
      { at: [0.085, 0.113, 0], side: 0.032, up: 0.031, down: 0.038, bones: [0, 1, 1] },
      { at: [0.113, 0.132, 0], side: 0.026, up: 0.024, down: 0.03, bones: [1, 2, 0.6] },
      { at: [0.13, 0.145, 0], side: 0.02, up: 0.018, down: 0.02, bones: [1, 2, 1] },
    ],
    fur: ({ up }) => 0.0085 + 0.003 * smoothstep(0, -1, up),
    color: ({ up }) => pelt(up),
  });

  loft(builder, {
    rows: 16, segments: 16, shells: 7, strand: 0.7,
    rings: [
      { at: [0.098, 0.146, 0], side: 0.006, up: 0.006, bones: pin("head") },
      { at: [0.108, 0.15, 0], side: 0.024, up: 0.023, bones: pin("head") },
      { at: [0.134, 0.155, 0], side: 0.031, up: 0.03, down: 0.027, bones: pin("head") },
      { at: [0.16, 0.152, 0], side: 0.0275, up: 0.0255, down: 0.024, bones: pin("head") },
      { at: [0.18, 0.1445, 0], side: 0.0205, up: 0.0185, down: 0.018, bones: pin("head") },
      { at: [0.193, 0.139, 0], side: 0.0135, up: 0.0105, down: 0.012, bones: pin("head") },
      { at: [0.2, 0.1375, 0], side: 0.004, up: 0.004, bones: pin("head") },
    ],
    fur: ({ t }) => 0.0062 - 0.0042 * smoothstep(0.35, 0.9, t),
    color: ({ at, up, t }) => {
      const ring = Math.hypot(at.x - 0.163, at.y - 0.1585, (Math.abs(at.z) - 0.024) * 0.7);
      const face = mix(pelt(up, 0.1), GOLD, 0.45 * smoothstep(0.6, 0.95, t));
      return mix(CREAM, face, smoothstep(0.0095, 0.0155, ring));
    },
  });

  for (const side of [-1, 1]) {
    const S = side < 0 ? "L" : "R";
    loft(builder, { // ear, ending in a tuft
      rows: 7, segments: 8, shells: 6, strand: 0.8,
      rings: [
        { at: [0.121, 0.172, side * 0.016], side: 0.008, up: 0.005, bones: pin("head") },
        { at: [0.119, 0.185, side * 0.019], side: 0.0095, up: 0.0035, bones: pin("head") },
        { at: [0.116, 0.198, side * 0.021], side: 0.006, up: 0.0028, bones: pin("head") },
        { at: [0.112, 0.21, side * 0.022], side: 0.001, up: 0.001, bones: pin("head") },
      ],
      fur: ({ t }) => 0.0025 + 0.008 * smoothstep(0.55, 1, t),
      color: ({ t }) => mix(RED, DARK, smoothstep(0.3, 0.9, t)),
    });
    loft(builder, { // foreleg
      rows: 12, segments: 8, shells: 5, strand: 0.7,
      rings: [
        { at: [0.082, 0.098, side * 0.02], side: 0.01, up: 0.012, bones: pin(`arm${S}`) },
        { at: [0.078, 0.08, side * 0.027], side: 0.014, up: 0.017, bones: pin(`arm${S}`) },
        { at: [0.067, 0.047, side * 0.029], side: 0.009, up: 0.0105, bones: [BONE[`arm${S}`], BONE[`hand${S}`], 0.5] },
        { at: [0.077, 0.018, side * 0.028], side: 0.0058, up: 0.006, bones: pin(`hand${S}`) },
        { at: [0.092, 0.007, side * 0.028], side: 0.0075, up: 0.005, bones: pin(`hand${S}`) },
        { at: [0.107, 0.004, side * 0.028], side: 0.004, up: 0.003, bones: pin(`hand${S}`) },
      ],
      fur: ({ t }) => 0.006 - 0.0045 * smoothstep(0.3, 0.8, t),
      color: ({ t }) => mix(RED, GOLD, smoothstep(0.3, 0.8, t)),
    });
    loft(builder, { // haunch and long hind foot
      rows: 16, segments: 12, shells: 7, strand: 0.9,
      rings: [
        { at: [-0.093, 0.112, side * 0.022], side: 0.012, up: 0.014, bones: pin(`thigh${S}`) },
        { at: [-0.082, 0.088, side * 0.03], side: 0.021, up: 0.035, down: 0.03, bones: pin(`thigh${S}`) },
        { at: [-0.052, 0.056, side * 0.036], side: 0.0165, up: 0.024, down: 0.02, bones: pin(`thigh${S}`) },
        { at: [-0.046, 0.034, side * 0.037], side: 0.0105, up: 0.013, bones: [BONE[`thigh${S}`], BONE[`foot${S}`], 0.6] },
        { at: [-0.083, 0.02, side * 0.036], side: 0.0068, up: 0.007, bones: pin(`foot${S}`) },
        { at: [-0.082, 0.007, side * 0.036], side: 0.0065, up: 0.006, bones: pin(`foot${S}`) },
        { at: [-0.05, 0.005, side * 0.037], side: 0.008, up: 0.005, bones: pin(`foot${S}`) },
        { at: [-0.03, 0.004, side * 0.038], side: 0.004, up: 0.003, bones: pin(`foot${S}`) },
      ],
      fur: ({ t }) => 0.0082 - 0.0065 * smoothstep(0.3, 0.65, t),
      color: ({ t, up }) => mix(mix(RED, DARK, 0.25 * Math.max(0, -up)), GOLD, smoothstep(0.45, 0.7, t)),
    });
  }

  const share = (a, b, t) => [BONE[a], BONE[b], t];
  loft(builder, {
    rows: 20, segments: 14, shells: 14, strand: 1.7,
    rings: [
      { at: [-0.118, 0.092, 0], side: 0.012, up: 0.012, bones: share("hips", "tail0", 1) },
      { at: [-0.146, 0.107, 0], side: 0.014, up: 0.015, bones: share("tail0", "tail1", 0) },
      { at: [-0.175, 0.135, 0], side: 0.019, up: 0.022, bones: share("tail1", "tail2", 0) },
      { at: [-0.195, 0.18, 0], side: 0.023, up: 0.028, bones: share("tail1", "tail2", 1) },
      { at: [-0.202, 0.235, 0], side: 0.024, up: 0.03, bones: share("tail2", "tail3", 1) },
      { at: [-0.22, 0.285, 0], side: 0.021, up: 0.027, bones: share("tail3", "tail4", 1) },
      { at: [-0.252, 0.312, 0], side: 0.014, up: 0.018, bones: share("tail4", "tail4", 0) },
      { at: [-0.285, 0.315, 0], side: 0.003, up: 0.004, bones: share("tail4", "tail4", 0) },
    ],
    fur: ({ t }) => 0.012 + 0.016 * smoothstep(0.05, 0.4, t),
    color: ({ t, around }) => mix(mix(RED, DARK, 0.55 * smoothstep(0.9, 0.4, Math.abs(Math.cos(around)))), GOLD, 0.6 * smoothstep(0.75, 1, t)),
  });
  return builder;
}

function features() {
  const builder = createBuilder(SKIN);
  const ball = (at, r, color) =>
    loft(builder, {
      rows: 8, segments: 12, color: () => color,
      rings: [[-1, 0.05], [-0.72, 0.7], [0, 1], [0.72, 0.7], [1, 0.05]].map(([x, size]) => ({
        at: [at[0] + x * r, at[1], at[2]], side: size * r, up: size * r, bones: pin("head"),
      })),
    });
  for (const side of [-1, 1]) {
    ball([0.163, 0.1585, side * 0.025], 0.0078, BLACK);
    for (let i = 0; i < 3; i += 1) {
      const from = [0.187, 0.136 + i * 0.002, side * 0.009];
      loft(builder, {
        rows: 3, segments: 3, color: () => BLACK,
        rings: [0, 0.5, 1].map((t) => ({
          at: [from[0] - t * 0.012, from[1] + (i - 1) * 0.008 * t - 0.006 * t * t, from[2] + side * 0.034 * t],
          side: 0.0004, up: 0.0004, bones: pin("head"),
        })),
      });
    }
  }
  ball([0.2005, 0.1405, 0], 0.0042, PINK);
  return builder;
}
