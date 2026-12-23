import * as THREE from "../vendor/three.module.js";
import { createBuilder, customize, linear } from "./shared.js";

// What a surface is made of, for the shader below.
const [PLAIN, SIDING, SHINGLES, GLASS] = [0, 1, 2, 3];

// The house stands behind the starting position, so there is a way to tell the
// two long sides of the yard apart at a glance.
export function addHouse(scene, { depth }) {
  const builder = createBuilder({ position: 3, normal: 3, color: 3, aSurface: 3 });
  const [wall, trim, roof, brick] = [linear(0xe9dfc9), linear(0xfbf8f0), linear(0x6e5a52), linear(0x9a5a45)];

  // aSurface: metres across and up the face, and its kind.
  const face = (corners, normal, color, kind, extent) => {
    const uv = [[0, 0], [extent[0], 0], extent, [0, extent[1]]];
    builder.quad(...corners.map((position, i) => builder.vertex({ position, normal, color, aSurface: [...uv[i], kind] })));
  };
  const box = (x, y, z, w, h, d, color, kind = PLAIN) => {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2];
    face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], color, kind, [w, h]);
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], color, kind, [w, h]);
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], color, kind, [d, h]);
    face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], color, kind, [d, h]);
    face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], color, PLAIN, [w, d]);
    face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], color, PLAIN, [w, d]);
  };

  const [W, H, D] = [11, 3.3, 5.6];
  const RISE = 2.3;
  box(0, H / 2, 0, W, H, D, wall, SIDING);
  box(0, 0.15, 0, W + 0.08, 0.36, D + 0.08, linear(0x8d877e));
  for (const side of [-1, 1]) {
    const x = (side * W) / 2;
    const gable = [[x, H, (side * D) / 2], [x, H, (-side * D) / 2], [x, H + RISE, 0]].map((position, i) =>
      builder.vertex({ position, normal: [side, 0, 0], color: wall, aSurface: [[0, 0], [D, 0], [D / 2, RISE]][i].concat(SIDING) }));
    builder.triangle(...gable);
    box(x, H / 2, -D / 2, 0.16, H, 0.16, trim);
  }

  // Roof slopes, with eaves that overhang the walls.
  const over = 0.45;
  const [run, long] = [D / 2 + over, W / 2 + over];
  const low = H - (RISE * over) / (D / 2);
  const slope = Math.hypot(run, H + RISE - low);
  for (const side of [-1, 1]) {
    const normal = [0, run / slope, (side * (H + RISE - low)) / slope];
    const edge = [[-long, low, side * run], [long, low, side * run]];
    const ridge = [[long, H + RISE, 0], [-long, H + RISE, 0]];
    const under = [...edge, ...ridge];
    face(under.map(([x, y, z]) => [x, y + 0.12, z]), normal, roof, SHINGLES, [long * 2, slope]);
    face(under, normal.map((v) => -v), trim, PLAIN, [1, 1]);
    box(0, low + 0.03, side * (run + 0.02), long * 2, 0.2, 0.05, trim);
    for (const end of [-1, 1]) {
      const [a, b] = [[end * long, low - 0.08, side * run], [end * long, H + RISE - 0.08, 0]];
      const strip = [a, b, [b[0], b[1] + 0.22, b[2]], [a[0], a[1] + 0.22, a[2]]];
      face(strip, [end, 0, 0], trim, PLAIN, [1, 1]);
    }
  }
  box(3.1, H + 2.2, 0.9, 0.75, 1.9, 0.6, brick, SIDING);
  box(3.1, H + 3.2, 0.9, 0.9, 0.12, 0.75, linear(0x8a8178));

  const front = -D / 2;
  const window_ = (x, y, w, h) => {
    box(x, y, front - 0.02, w + 0.26, h + 0.26, 0.1, trim);
    face([[x + w / 2, y - h / 2, front - 0.075], [x - w / 2, y - h / 2, front - 0.075], [x - w / 2, y + h / 2, front - 0.075], [x + w / 2, y + h / 2, front - 0.075]],
      [0, 0, -1], linear(0x2a3640), GLASS, [w, h]);
    box(x, y, front - 0.08, 0.05, h, 0.04, trim);
    box(x, y, front - 0.08, w, 0.05, 0.04, trim);
    box(x, y - h / 2 - 0.16, front - 0.08, w + 0.4, 0.07, 0.2, trim);
  };
  window_(-3.6, 1.85, 1.5, 1.25);
  window_(3.6, 1.85, 1.5, 1.25);
  window_(-1.45, 1.95, 0.8, 1.05);
  box(0.6, 1.2, front - 0.02, 1.24, 2.3, 0.1, trim);
  box(0.6, 1.17, front - 0.06, 0.98, 2.1, 0.06, linear(0x7a2f26));
  box(0.6, 0.18, front - 0.5, 1.7, 0.36, 1, linear(0x9b948a));
  // A lean-to roof over the door.
  box(0.6, 2.62, front - 0.42, 1.9, 0.08, 0.9, roof);
  for (const x of [-0.24, 1.44]) box(x, 1.3, front - 0.8, 0.09, 2.6, 0.09, trim);

  const material = customize(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    key: "house",
    vertex: { common: "attribute vec3 aSurface; varying vec3 vSurface;", begin_vertex: "vSurface = aSurface;" },
    fragment: {
      common: "varying vec3 vSurface;",
      normal_fragment_begin: "normal = normalize(vNormal);",
      color_fragment: /* glsl */ `
        vec2 q = vSurface.xy;
        float blur = fwidth(q.y);
        if (vSurface.z > ${GLASS - 0.5}) {
          // Reflected sky and trees, broken up as old panes do.
          float line = q.y + 0.05 * sin(q.x * 9.0) + 0.03 * sin(q.x * 23.0);
          diffuseColor.rgb = mix(vec3(0.03, 0.05, 0.03), vec3(0.32, 0.45, 0.6), smoothstep(0.42, 0.62, line));
        } else if (vSurface.z > ${SHINGLES - 0.5}) {
          vec2 tile = vec2(q.x / 0.3 + 0.5 * floor(q.y / 0.2), q.y / 0.2);
          float tone = fract(sin(dot(floor(tile), vec2(12.99, 78.23))) * 43758.5);
          float lip = 1.0 - smoothstep(0.0, 0.12 + blur * 5.0, fract(tile.y));
          diffuseColor.rgb *= (0.75 + 0.5 * tone) * (1.0 - 0.45 * lip);
        } else if (vSurface.z > ${SIDING - 0.5}) {
          float lap = fract(q.y / 0.16);
          diffuseColor.rgb *= 1.04 - 0.4 * (1.0 - smoothstep(0.0, 0.14 + blur * 6.0, lap)) - 0.08 * lap;
        }`,
    },
  });
  const house = new THREE.Mesh(builder.build(), material);
  house.position.set(3, 0, depth + 8);
  scene.add(house);
}
