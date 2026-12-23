import * as THREE from "../vendor/three.module.js";
import { createBuilder, customize, linear, mix, seeded, smoothstep } from "./shared.js";

const PITCH = 0.2;
const PLANK = { width: 0.184, height: 1.16, depth: 0.022 };
const BOARD = 2.4; // length of one rail board, twelve planks
const RAIL_FACE = 0.13; // how much of its texture strip the lower rail can show

// Eight boards side by side: six fence planks, then the lower rail and the cap.
// R is the grain from dark to light, G is 0 for clean wood, up to 0.8 for knots
// and stains, and 1 for nail heads.
const WOOD = /* glsl */ `
  float nail(vec2 p, vec2 at, inout vec3 s) {
    float d = length(p - at);
    s.y = max(s.y, 0.6 * exp(-abs(p.x - at.x) * 330.0) * step(p.y, at.y) * exp((p.y - at.y) * 14.0));
    s.y = max(s.y, 0.5 * (1.0 - smoothstep(0.003, 0.009, d)));
    float head = 1.0 - smoothstep(0.0034, 0.0042, d);
    s.y = mix(s.y, 1.0, head);
    s.x = mix(s.x, 0.5 + 0.3 * noise(p * 900.0, 77.0), head);
    s.z = mix(s.z, 0.0008 - d * d * 40.0, head);
    return head;
  }
  vec3 surface(vec2 uv) {
    float board = floor(uv.x * 8.0);
    float width = board < 6.0 ? ${PLANK.width} : board < 7.0 ? ${RAIL_FACE} : 0.16;
    float along = board < 6.0 ? ${PLANK.height} : ${BOARD.toFixed(1)};
    vec2 p = vec2((fract(uv.x * 8.0) - 0.5) * width, uv.y * along);
    vec3 r = rand3(vec2(board, 3.0), 5.0);
    float seed = board * 9.0 + 40.0;

    // The board is a slice through growth rings around an axis just behind it,
    // which leans, so the rings open into arches.
    float axis = (r.x - 0.5) * width * 1.1 + noise(vec2(p.y * 1.4, 0.5), seed) * 0.05;
    float depth = 0.012 + 0.03 * r.y + (p.y / along - r.z) * 0.07 + noise(vec2(p.y * 2.1, 1.5), seed + 1.0) * 0.02;
    float ring = length(vec2(p.x - axis, depth)) + noise(p * vec2(22.0, 3.0), seed + 2.0) * 0.006;
    float knot = 0.0, eye = 0.0;
    for (int k = 0; k < 3; k++) {
      vec3 q = rand3(vec2(board, float(k)), 8.0);
      if (q.z < 0.45) continue;
      float size = 0.004 + 0.007 * q.z;
      vec2 d = (p - vec2((q.x - 0.5) * width * 0.75, (0.12 + 0.72 * q.y) * along)) / size;
      float reach = length(d * vec2(1.0, 0.8)) + noise(d * 0.9, seed + 5.0) * 0.35;
      ring += 0.016 * exp(-dot(d * vec2(0.42, 0.17), d * vec2(0.42, 0.17)));
      float inside = 1.0 - smoothstep(0.85, 1.1, reach);
      knot = max(knot, max(inside, 0.55 * exp(-max(reach - 1.0, 0.0) * 1.3)));
      eye = max(eye, inside * (0.5 + 0.5 * sin(reach * 15.0)));
    }
    float phase = fract(ring * 150.0);
    float late = smoothstep(0.25, 0.88, phase) * (1.0 - smoothstep(0.92, 1.0, phase));
    late *= 0.65 + 0.7 * noise(vec2(ring * 40.0, 3.0), seed + 3.0) + 0.2;

    float fibre = noise(p * vec2(620.0, 9.0), seed + 6.0) + 0.6 * noise(p * vec2(1100.0, 22.0), seed + 7.0);
    float blotch = noise(p * vec2(14.0, 2.6), seed + 8.0) + 0.5 * noise(p * vec2(45.0, 9.0), seed + 9.0);
    float split = abs(noise(p * vec2(26.0, 1.3), seed + 10.0));
    float crack = (1.0 - smoothstep(0.004, 0.016, split)) * smoothstep(0.12, 0.34, noise(p * vec2(9.0, 2.1), seed + 11.0));

    vec3 s;
    s.x = 0.74 - 0.42 * late + 0.17 * fibre + 0.2 * blotch - 0.7 * crack - 0.25 * eye;
    s.y = clamp(knot * 0.72 + 0.35 * smoothstep(0.2, 0.7, blotch), 0.0, 0.8);
    s.z = 0.00045 * late + 0.00022 * fibre + 0.0005 * blotch - 0.0022 * crack + 0.0005 * knot;
    if (board < 6.0) {
      nail(p, vec2(-0.045 + 0.01 * r.x, 1.085 + 0.012 * r.y), s);
      nail(p, vec2(0.045 - 0.01 * r.z, 1.08 + 0.012 * r.x), s);
    } else if (board < 7.0) {
      vec3 q = rand3(vec2(floor(p.y / ${PITCH.toFixed(1)}), 2.0), 9.0);
      float y = (floor(p.y / ${PITCH.toFixed(1)}) + 0.5) * ${PITCH.toFixed(1)};
      nail(p, vec2(0.018 + 0.006 * q.x, y - 0.03 + 0.02 * q.y), s);
      nail(p, vec2(-0.018 - 0.006 * q.z, y + 0.03 - 0.02 * q.x), s);
    }
    return s;
  }`;

export function addFence(scene, { length, railHeight }, baker) {
  const rand = seeded(7);
  const wood = baker.relief({ width: 2048, height: 2048, size: [8 * PLANK.width, PLANK.height], main: WOOD });
  const material = customize(new THREE.MeshLambertMaterial({ vertexColors: true }), {
    key: "wood",
    uniforms: { uWood: { value: wood } },
    vertex: {
      common: "attribute vec2 aWood; attribute vec4 aAcross; varying vec2 vWood; varying vec4 vAcross;",
      begin_vertex: "vWood = aWood; vAcross = vec4(normalMatrix * aAcross.xyz, aAcross.w);",
    },
    fragment: {
      common: "uniform sampler2D uWood; varying vec2 vWood; varying vec4 vAcross;",
      color_fragment: /* glsl */ `
        vec4 wood = texture2D(uWood, vWood);
        float metal = smoothstep(0.86, 0.97, wood.g);
        vec3 grain = mix(vec3(0.135, 0.066, 0.03), vec3(0.6, 0.41, 0.245), wood.r);
        grain = mix(grain, vec3(0.1, 0.04, 0.016) * (0.5 + wood.r), wood.g * (1.0 - metal));
        diffuseColor.rgb = mix(diffuseColor.rgb * grain, vec3(0.2, 0.19, 0.18) * (0.5 + wood.r), metal);`,
      normal_fragment_begin: /* glsl */ `
        vec3 across = normalize(vAcross.xyz); // w is -1 on mirrored boards
        vec2 slope = (wood.ba * 2.0 - 1.0) * 1.5;
        normal = normalize(normal + across * slope.x * vAcross.w + cross(normal, across) * slope.y);`,
    },
  });

  const builder = createBuilder({ position: 3, normal: 3, color: 3, aWood: 2, aAcross: 4 });
  const span = length + 0.8;
  const tints = [0xffffff, 0xf3e6d4, 0xdcd2c8, 0xffeedd, 0xc6c2be].map(linear);

  for (let i = 0; i < Math.round(span / PITCH); i += 1) {
    const tint = mix(tints[Math.floor(rand() * tints.length)], linear(0xb9b6b2), rand() * 0.6);
    addBoard(builder, {
      at: [-span / 2 + PITCH * (i + 0.5) + (rand() - 0.5) * 0.008, 0, -0.022 + (rand() - 0.5) * 0.005],
      axis: "y",
      length: PLANK.height,
      width: PLANK.width - rand() * 0.006,
      depth: PLANK.depth,
      lean: (rand() - 0.5) * 0.012,
      bow: (rand() - 0.5) * 0.012,
      column: Math.floor(rand() * 6),
      mirror: rand() < 0.5,
      // Damp and algae at the foot, shade under the cap.
      shade: (y) => mix(
        mix(tint, [0.3, 0.34, 0.24], smoothstep(0.42, 0.0, y) * 0.75),
        [0, 0, 0],
        smoothstep(1.02, 1.15, y) * 0.45,
      ),
    });
  }

  for (let x = -span / 2; x < span / 2 - 0.01; x += BOARD) {
    const board = Math.min(BOARD, span / 2 - x);
    const weathered = mix(linear(0xe2d2c0), [1, 1, 1], rand() * 0.3);
    // The cap: the squirrel runs along its top edge at rail height.
    addBoard(builder, {
      at: [x, railHeight - 0.024, 0], axis: "x", length: board, width: 0.048, depth: 0.062,
      column: 7, wrap: true, mirror: rand() < 0.5, shade: () => [1.18, 1.14, 1.08],
    });
    addBoard(builder, {
      at: [x, 0.32, 0.013], axis: "x", length: board, width: 0.085, depth: 0.044,
      column: 6, mirror: false, shade: () => weathered,
    });
    addBoard(builder, { // a post, behind the planks
      at: [x + 0.1, 0, -0.085], axis: "y", length: 1.14, width: 0.09, depth: 0.09,
      column: 2, mirror: false, shade: () => [0.6, 0.55, 0.5],
    });
  }

  const fence = new THREE.Mesh(builder.build(), material);
  fence.castShadow = true;
  fence.receiveShadow = true;
  fence.renderOrder = -2;
  scene.add(fence);
}

// A board with worn edges. It starts at "at" and runs along x or y; its face
// points along z.
function addBoard(builder, { at, axis, length, width, depth, lean = 0, bow = 0, column, mirror, wrap = false, shade }) {
  const worn = Math.min(0.0035, depth * 0.2);
  const [w, d] = [width / 2, depth / 2];
  // Counter-clockwise outline seen from the end the board grows towards.
  const outline = [
    [-w + worn, d], [w - worn, d], [w, d - worn], [w, -d + worn],
    [w - worn, -d], [-w + worn, -d], [-w, -d + worn], [-w, d - worn],
  ];
  const steps = axis === "y" ? 5 : 1;
  const flip = mirror ? -1 : 1;
  const place = (across, out, t) => {
    const along = t * length;
    const sway = lean * (t - 0.5) * 2;
    const curve = bow * Math.sin(t * Math.PI);
    return axis === "y"
      ? [at[0] + across + sway, at[1] + along, at[2] + out + curve]
      : [at[0] + along, at[1] - across, at[2] + out];
  };
  const turn = (across, out) => (axis === "y" ? [across, 0, out] : [0, -across, out]);

  let travelled = 0;
  const around = 2 * (width + depth);
  outline.forEach(([x0, z0], i) => {
    const [x1, z1] = outline[(i + 1) % outline.length];
    const size = Math.hypot(x1 - x0, z1 - z0);
    const across = [(x1 - x0) / size, (z1 - z0) / size];
    // The front keeps to its own place on the board texture; a cap wraps round.
    const u = (x, step) => {
      const strip = axis === "y" ? PLANK.width : RAIL_FACE;
      const share = wrap ? (travelled + step) / around - 0.5 : x / strip;
      return (column + 0.5 + share * 0.96 * flip) / 8;
    };
    const outward = turn(-across[1], across[0]);
    // Little light gets into the gaps between planks.
    const open = axis === "y" && Math.abs(outward[0]) > 0.9 ? 0.4 : 1;
    let previous = null;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const color = shade(t * length).map((value) => value * open);
      const shared = { normal: outward, color, aAcross: [...turn(across[0], across[1]), flip] };
      const a = builder.vertex({ ...shared, position: place(x0, z0, t), aWood: [u(x0, 0), t * 0.998 + 0.001] });
      const b = builder.vertex({ ...shared, position: place(x1, z1, t), aWood: [u(x1, size), t * 0.998 + 0.001] });
      if (previous) builder.quad(previous[0], previous[1], b, a);
      previous = [a, b];
    }
    travelled += size;
  });
}
