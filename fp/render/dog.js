// Murphy's own snout and paws, fixed to the camera like a held item.
// His coat is a red-headed tri-color: a tan face, black from the forehead back.
import * as THREE from "../vendor/three.module.js";
import { FUR, SKIN, furMaterial, loft, wetMaterial } from "./fur.js";
import { createBuilder, linear, mix, smoothstep } from "./shared.js";

const TAN = linear(0xba7030);
const DEEP = linear(0x80481f);
const WHITE = linear(0xd3cabc);
const CREAM = linear(0xd9bf96);
const JET = linear(0x2b2422); // fur, so lighter than BLACK or the strands disappear
const BLACK = linear(0x17120f);
const CLAW = linear(0x4a3b32);
const GUM = linear(0x5c2a2c);
const TONGUE = linear(0xc9606a);
const TOOTH = linear(0xefe6d0);

const ACROSS = [-1, 0, 0]; // with this, "up" is up for a loft running from -z to +z

// A little unevenness for the borders between colours.
const ragged = (x, z) => Math.sin(x * 410 + z * 170) * 0.5 + Math.sin(x * 930 - z * 510) * 0.3 + Math.sin(z * 1300) * 0.2;

export function createDogView(camera, strands) {
  const fur = furMaterial(strands, { density: 1900, comb: 1 });
  const wet = wetMaterial();
  const add = (builder, material, parent) => {
    const mesh = new THREE.Mesh(builder.build(), material);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = -4; // nearest, so it hides the most
    parent.add(mesh);
  };

  const snout = new THREE.Group();
  camera.add(snout);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.016, 0.02);
  snout.add(jaw);
  add(snoutFur(), fur, snout);
  add(noseAndTeeth(), wet, snout);
  add(jawFur(), fur, jaw);
  add(mouth(), wet, jaw);

  const paws = [-1, 1].map((side) => {
    const leg = new THREE.Group();
    leg.position.x = side * 0.105;
    camera.add(leg);
    add(pawFur(side), fur, leg);
    add(claws(), wet, leg);
    return { leg, side };
  });

  let stride = 0;
  let running = 0;
  let tuck = 0;
  let bite = 1; // 0 to 1 through the snap animation

  return {
    snap() {
      bite = 0;
    },
    update(murphy, dt) {
      const speed = Math.hypot(murphy.vx, murphy.vz) / 7;
      const ease = 1 - Math.exp(-dt * 14);
      running += ((murphy.airborne ? 0 : speed) - running) * ease;
      tuck += ((murphy.airborne ? 1 : 0) - tuck) * ease;
      stride += dt * 17 * speed;
      for (const { leg, side } of paws) {
        const swing = Math.sin(stride + (side > 0 ? Math.PI * 0.8 : 0)) * running;
        leg.position.y = -0.2 + swing * 0.045 + tuck * 0.075;
        leg.position.z = -0.17 - Math.cos(stride + (side > 0 ? 2.5 : 0)) * running * 0.04 - tuck * 0.05;
        leg.rotation.x = swing * 0.35 + tuck * 0.35;
      }

      bite = Math.min(1, bite + dt / 0.2);
      const open = Math.sin(Math.min(1, bite * 1.25) * Math.PI);
      jaw.rotation.x = -open * 0.75;
      snout.rotation.x = open * 0.22;
      snout.position.z = -0.1 - open * 0.045;
      snout.position.y = -0.098 + open * 0.028;
    },
  };
}

// The muzzle, widening back into the cheeks. It runs from the nose (-z) to
// behind the eye, where the near plane cuts it off.
function snoutFur() {
  const builder = createBuilder(FUR);
  loft(builder, {
    sideAxis: ACROSS,
    rows: 24,
    segments: 28,
    shells: 9,
    rings: [
      { at: [0, 0.0, -0.092], side: 0.003, up: 0.003 },
      { at: [0, 0.0, -0.089], side: 0.0135, up: 0.009, down: 0.01 },
      { at: [0, 0.0, -0.078], side: 0.0175, up: 0.0125, down: 0.013 },
      { at: [0, 0.0, -0.055], side: 0.021, up: 0.0145, down: 0.014 },
      { at: [0, 0.001, -0.03], side: 0.025, up: 0.0165, down: 0.014 },
      { at: [0, 0.002, -0.006], side: 0.031, up: 0.018, down: 0.016 },
      { at: [0, 0.003, 0.02], side: 0.035, up: 0.021, down: 0.02 },
      { at: [0, 0.004, 0.05], side: 0.035, up: 0.021, down: 0.02 },
      { at: [0, 0.004, 0.085], side: 0.034, up: 0.021, down: 0.02 },
    ],
    // A shallow furrow along the bridge, fuller where the whiskers grow.
    shape: ({ t, up }) => 1 - 0.07 * smoothstep(0.9, 1, up) + 0.07 * Math.exp(-(((t - 0.3) / 0.12) ** 2)) * smoothstep(0.7, 0.2, Math.abs(up)),
    fur: ({ at }) => 0.0014 + 0.0042 * smoothstep(-0.075, 0.0, at.z) + 0.004 * smoothstep(0, 0.05, at.z),
    color: ({ at, up }) => {
      const wobble = ragged(at.x, at.z) * 0.0022;
      // White muzzle, narrowing to a blaze between the eyes.
      const blaze = 0.0075 + 0.03 * smoothstep(-0.005, -0.06, at.z);
      const side = smoothstep(blaze - 0.0025, blaze + 0.0035, Math.abs(at.x) + wobble);
      const tan = mix(TAN, DEEP, 0.3 + 0.35 * ragged(at.x * 0.4, at.z * 0.3));
      // Starts well down the bridge: the screen ends just behind it.
      const forehead = smoothstep(-0.027, -0.008, at.z + wobble * 2) * smoothstep(0.62, 0.92, up);
      const face = mix(tan, JET, forehead);
      const cheek = smoothstep(0.1, -0.5, up); // cream under the cheeks
      const lip = smoothstep(-0.55, -0.8, up) * smoothstep(0.03, -0.01, at.z);
      return mix(mix(mix(WHITE, face, side), CREAM, cheek * side), BLACK, lip * 0.85);
    },
  });
  return builder;
}

function noseAndTeeth() {
  const builder = createBuilder(SKIN);
  const plain = (color) => () => color;
  loft(builder, { // the nose pad: broad, with a nostril and slit on either side
    sideAxis: ACROSS,
    rows: 16,
    segments: 30,
    rings: [
      { at: [0, 0.007, -0.103], side: 0.001, up: 0.001 },
      { at: [0, 0.0065, -0.1015], side: 0.0095, up: 0.0058, down: 0.0068 },
      { at: [0, 0.0065, -0.096], side: 0.0145, up: 0.0082, down: 0.009 },
      { at: [0, 0.0068, -0.088], side: 0.0152, up: 0.0088, down: 0.009 },
      { at: [0, 0.0065, -0.08], side: 0.0115, up: 0.0072, down: 0.008 },
      { at: [0, 0.005, -0.075], side: 0.002, up: 0.002 },
    ],
    shape: ({ t, around, up }) => {
      const nostril = Math.exp(-(((Math.abs(Math.cos(around)) - 0.8) / 0.22) ** 2) - ((t - 0.3) / 0.13) ** 2) * (up > -0.2 ? 1 : 0.6);
      const middle = Math.exp(-((Math.cos(around) / 0.12) ** 2)) * smoothstep(0.6, 0.2, t);
      const pebbles = 0.012 * Math.sin(around * 23) * Math.sin(t * 60);
      return 1 - 0.3 * nostril - 0.1 * middle + pebbles;
    },
    color: ({ t, around }) => mix(BLACK, linear(0x2c2320), 0.5 + 0.5 * Math.sin(around * 23) * Math.sin(t * 60)),
  });
  loft(builder, { // roof of the mouth
    sideAxis: ACROSS, rows: 5, segments: 12, color: plain(GUM),
    rings: [
      { at: [0, -0.011, -0.086], side: 0.004, up: 0.003 },
      { at: [0, -0.0115, -0.075], side: 0.0135, up: 0.004 },
      { at: [0, -0.012, -0.03], side: 0.02, up: 0.004 },
      { at: [0, -0.012, 0.03], side: 0.03, up: 0.004 },
    ],
  });
  for (const side of [-1, 1]) {
    tooth(builder, [side * 0.0125, -0.013, -0.078], [side * 0.013, -0.0255, -0.08], 0.0026);
    for (let i = 0; i < 4; i += 1) {
      const z = -0.062 + i * 0.014;
      tooth(builder, [side * (0.0155 + i * 0.002), -0.013, z], [side * (0.0155 + i * 0.002), -0.019, z], 0.0032);
    }
    for (const x of [0.0022, 0.0065]) tooth(builder, [side * x, -0.012, -0.0855], [side * x, -0.0165, -0.0865], 0.0018);
  }
  whiskers(builder);
  return builder;
}

function tooth(builder, from, to, radius) {
  loft(builder, {
    sideAxis: ACROSS, rows: 3, segments: 6, color: () => TOOTH,
    rings: [
      { at: from, side: radius, up: radius },
      { at: mix(from, to, 0.5), side: radius * 0.75, up: radius * 0.75 },
      { at: to, side: 0.0002, up: 0.0002 },
    ],
  });
}

function whiskers(builder) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i += 1) {
      const from = [side * 0.018, -0.002 + (i % 3) * 0.003, -0.068 + i * 0.006];
      const reach = 0.03 + (i % 2) * 0.008;
      const at = (t) => [from[0] + side * reach * t, from[1] + 0.004 * t - 0.014 * t * t, from[2] + 0.022 * t + i * 0.002 * t];
      loft(builder, {
        rows: 4, segments: 3, color: ({ t }) => mix(BLACK, CREAM, 0.3 + 0.6 * t),
        rings: [0, 0.33, 0.66, 1].map((t) => ({ at: at(t), side: 0.00032 * (1.15 - t), up: 0.00032 * (1.15 - t) })),
      });
    }
  }
}

// Positions here are relative to the hinge.
function jawFur() {
  const builder = createBuilder(FUR);
  loft(builder, {
    sideAxis: ACROSS, rows: 12, segments: 16, shells: 5,
    rings: [
      { at: [0, -0.004, -0.1], side: 0.002, up: 0.001 },
      { at: [0, -0.004, -0.095], side: 0.01, up: 0.003, down: 0.006 },
      { at: [0, -0.004, -0.075], side: 0.0145, up: 0.004, down: 0.009 },
      { at: [0, -0.004, -0.04], side: 0.019, up: 0.004, down: 0.012 },
      { at: [0, -0.004, 0.0], side: 0.027, up: 0.004, down: 0.016 },
      { at: [0, -0.004, 0.04], side: 0.036, up: 0.004, down: 0.02 },
    ],
    fur: ({ up }) => (up > 0.3 ? 0 : 0.0045),
    color: ({ up }) => mix(WHITE, BLACK, smoothstep(-0.1, 0.35, up)),
  });
  return builder;
}

function mouth() {
  const builder = createBuilder(SKIN);
  loft(builder, {
    sideAxis: ACROSS, rows: 6, segments: 14, color: () => GUM,
    rings: [
      { at: [0, -0.001, -0.094], side: 0.003, up: 0.001 },
      { at: [0, -0.0005, -0.085], side: 0.0105, up: 0.002 },
      { at: [0, -0.0005, -0.04], side: 0.0165, up: 0.002 },
      { at: [0, -0.0005, 0.03], side: 0.028, up: 0.002 },
    ],
  });
  loft(builder, {
    sideAxis: ACROSS, rows: 14, segments: 16,
    rings: [
      { at: [0, 0.0025, -0.089], side: 0.002, up: 0.001 },
      { at: [0, 0.003, -0.084], side: 0.0075, up: 0.002 },
      { at: [0, 0.004, -0.065], side: 0.0105, up: 0.003 },
      { at: [0, 0.0055, -0.035], side: 0.012, up: 0.004 },
      { at: [0, 0.004, 0.02], side: 0.013, up: 0.004 },
    ],
    shape: ({ around, up }) => (up > 0 ? 1 - 0.4 * Math.exp(-((Math.cos(around) / 0.18) ** 2)) : 1),
    color: ({ up }) => mix(TONGUE, GUM, up > 0.9 ? 0.35 : 0),
  });
  for (const side of [-1, 1]) {
    tooth(builder, [side * 0.0095, 0, -0.088], [side * 0.0105, 0.0115, -0.09], 0.0023);
    for (const x of [0.0018, 0.0052]) tooth(builder, [side * x, 0, -0.0925], [side * x, 0.0045, -0.0935], 0.0015);
    for (let i = 0; i < 3; i += 1) tooth(builder, [side * (0.0135 + i * 0.002), 0, -0.068 + i * 0.015], [side * (0.0135 + i * 0.002), 0.006, -0.068 + i * 0.015], 0.003);
  }
  return builder;
}

const TOES = [-0.0195, -0.007, 0.007, 0.0195];

function pawFur(side) {
  const builder = createBuilder(FUR);
  const socks = ({ at }) => {
    const edge = 0.012 + ragged(at.x, at.y) * 0.006;
    const leg = mix(mix(TAN, DEEP, 0.2), JET, smoothstep(edge + 0.022, edge + 0.036, at.z));
    return mix(WHITE, leg, smoothstep(edge - 0.006, edge + 0.008, at.z));
  };
  loft(builder, {
    sideAxis: ACROSS, rows: 14, segments: 16, shells: 7,
    rings: [
      { at: [0, -0.004, -0.108], side: 0.004, up: 0.004 },
      { at: [0, -0.003, -0.102], side: 0.017, up: 0.011, down: 0.012 },
      { at: [0, 0, -0.085], side: 0.0245, up: 0.018, down: 0.017 },
      { at: [0, 0.001, -0.06], side: 0.0235, up: 0.02, down: 0.018 },
      { at: [side * 0.001, 0, -0.03], side: 0.0185, up: 0.018, down: 0.018 },
      { at: [side * 0.003, 0, 0.02], side: 0.021, up: 0.021, down: 0.02 },
      { at: [side * 0.006, 0, 0.09], side: 0.026, up: 0.025, down: 0.024 },
    ],
    fur: ({ at }) => 0.003 + 0.0035 * smoothstep(-0.08, 0.02, at.z),
    color: socks,
  });
  TOES.forEach((x, i) => {
    const front = i === 1 || i === 2 ? -0.121 : -0.113;
    loft(builder, {
      sideAxis: ACROSS, rows: 6, segments: 8, shells: 5,
      rings: [
        { at: [x * 1.04, -0.008, front], side: 0.002, up: 0.002 },
        { at: [x * 1.04, -0.006, front + 0.003], side: 0.0062, up: 0.007, down: 0.006 },
        { at: [x, -0.003, front + 0.014], side: 0.0078, up: 0.0105, down: 0.009 },
        { at: [x * 0.9, -0.002, front + 0.032], side: 0.007, up: 0.0115, down: 0.01 },
        { at: [x * 0.8, -0.002, front + 0.045], side: 0.003, up: 0.004 },
      ],
      fur: () => 0.0024,
      // Darker in the clefts between toes.
      color: ({ around, up }) => mix(WHITE, mix(CREAM, DEEP, 0.4), (up > -0.5 ? 0.55 : 0.8) * smoothstep(0.75, 1, Math.abs(Math.cos(around)))),
    });
  });
  return builder;
}

function claws() {
  const builder = createBuilder(SKIN);
  TOES.forEach((x, i) => {
    const front = i === 1 || i === 2 ? -0.121 : -0.113;
    loft(builder, {
      sideAxis: ACROSS, rows: 4, segments: 6, color: ({ t }) => mix(BLACK, CLAW, t),
      rings: [
        { at: [x * 1.06, -0.0135, front - 0.0085], side: 0.0004, up: 0.0004 },
        { at: [x * 1.05, -0.0095, front - 0.004], side: 0.0018, up: 0.0019 },
        { at: [x * 1.04, -0.007, front + 0.004], side: 0.0024, up: 0.0025 },
      ],
    });
  });
  return builder;
}
