// Animals are built from lofts: tubes swept along a line of rings. Fur is the
// same skin drawn several times, each copy a little further out and showing
// only the hairs long enough to reach it.
import * as THREE from "../vendor/three.module.js";
import { createBuilder, customize, directLight } from "./shared.js";

export const FUR = { position: 3, normal: 3, color: 3, uv: 2, aFur: 2, aComb: 3, skinIndex: 4, skinWeight: 4 };
export const SKIN = { position: 3, normal: 3, color: 3, skinIndex: 4, skinWeight: 4 };

// Smooth curve through four values, from b (t = 0) to c (t = 1).
function through(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

// rings: { at: [x, y, z], side, up, down, bones: [a, b, share of b] } where the
//   three radii are measured along sideAxis, and across it either way.
// color(place) and fur(place) return a colour and a hair length in metres;
//   place is { at, t, around, up }, with t from the first ring to the last and
//   up from -1 (underneath) to 1 (on top).
// strand is the size of one hair, relative to other lofts of the same animal.
// shape(place) scales the radius, for bumps and hollows.
export function loft(builder, {
  rings, rows, segments, sideAxis = [0, 0, 1], shells = 1, strand = 1, color, fur, shape, offset = [0, 0, 0],
}) {
  const S = new THREE.Vector3(...sideAxis);
  const ringAt = (position) => {
    const i = Math.min(rings.length - 2, Math.floor(position));
    const t = position - i;
    const [a, b, c, d] = [rings[Math.max(0, i - 1)], rings[i], rings[i + 1], rings[Math.min(rings.length - 1, i + 2)]];
    const value = (get) => through(get(a), get(b), get(c), get(d), t);
    const near = t < 0.5 ? b : c;
    let bones = near.bones ?? [0, 0, 0];
    if (b.bones && c.bones && b.bones[0] === c.bones[0] && b.bones[1] === c.bones[1]) {
      bones = [b.bones[0], b.bones[1], b.bones[2] + (c.bones[2] - b.bones[2]) * t];
    }
    return {
      at: new THREE.Vector3(...[0, 1, 2].map((k) => value((r) => r.at[k]) + offset[k])),
      side: Math.max(0.0002, value((r) => r.side)),
      up: Math.max(0.0002, value((r) => r.up)),
      down: Math.max(0.0002, value((r) => r.down ?? r.up)),
      bones,
    };
  };

  const line = Array.from({ length: rows + 1 }, (_, i) => ringAt((i / rows) * (rings.length - 1)));
  const grid = line.map((ring, i) => {
    const comb = line[Math.min(rows, i + 1)].at.clone().sub(line[Math.max(0, i - 1)].at).normalize();
    const over = new THREE.Vector3().crossVectors(S, comb).normalize();
    return Array.from({ length: segments }, (_, j) => {
      const around = (j / segments) * Math.PI * 2;
      const up = Math.sin(around);
      const place = { t: i / rows, around, up };
      const swell = shape ? shape(place) : 1;
      place.at = ring.at.clone()
        .addScaledVector(S, Math.cos(around) * ring.side * swell)
        .addScaledVector(over, up * (up > 0 ? ring.up : ring.down) * swell);
      return { ...place, ring, comb };
    });
  });

  // Normals from neighbouring points, turned to face away from the middle.
  const normalAt = (i, j) => {
    const here = grid[i][j];
    const along = grid[Math.min(rows, i + 1)][j].at.clone().sub(grid[Math.max(0, i - 1)][j].at);
    const across = grid[i][(j + 1) % segments].at.clone().sub(grid[i][(j + segments - 1) % segments].at);
    const normal = along.cross(across);
    const out = here.at.clone().sub(here.ring.at);
    if (normal.lengthSq() < 1e-14) normal.copy(out);
    normal.normalize();
    if (i === 0) normal.sub(here.comb).normalize();
    if (i === rows) normal.add(here.comb).normalize();
    return normal.dot(out) < -1e-9 && i > 0 && i < rows ? normal.negate() : normal;
  };

  const girth = line.reduce((sum, ring) => sum + ring.side + (ring.up + ring.down) / 2, 0) / line.length * Math.PI;
  let travelled = 0;
  const vertices = grid.map((row, i) => {
    if (i > 0) travelled += line[i].at.distanceTo(line[i - 1].at);
    const v = travelled;
    // One more column than points, so the texture does not wrap back on itself.
    return Array.from({ length: segments + 1 }, (_, j) => {
      const point = row[j % segments];
      const [a, b, share] = point.ring.bones;
      return {
        position: point.at.toArray(),
        normal: normalAt(i, j % segments).toArray(),
        color: color(point),
        uv: [((j / segments) * girth) / strand, v / strand],
        aComb: point.comb.toArray(),
        length: fur ? fur(point) : 0,
        skinIndex: [a, b, 0, 0],
        skinWeight: [1 - share, share, 0, 0],
      };
    });
  });

  // Outermost first: where hair covers the skin, the skin costs nothing.
  for (let shell = shells - 1; shell >= 0; shell -= 1) {
    const level = shells > 1 ? shell / (shells - 1) : 0;
    const ids = vertices.map((row) => row.map((v) => builder.vertex({ ...v, aFur: [level, v.length] })));
    for (let i = 0; i < rows; i += 1) {
      for (let j = 0; j < segments; j += 1) {
        builder.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]);
      }
    }
  }
}

// A skeleton from joints given as [name, parent, x, y, z], parents first, and a
// way to hang skins on it. Bone numbers in a loft follow the order of the joints.
export function createRig(body, joints) {
  const bones = {};
  const rest = {};
  for (const [name, parent, x, y, z] of joints) {
    const bone = new THREE.Bone();
    rest[name] = new THREE.Vector3(x, y, z);
    bone.position.copy(rest[name]);
    if (parent) bone.position.sub(rest[parent]);
    (parent ? bones[parent] : body).add(bone);
    bones[name] = bone;
  }
  body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(Object.values(bones));
  return {
    bones,
    skin(builder, material) {
      const mesh = new THREE.SkinnedMesh(builder.build(), material);
      mesh.frustumCulled = false;
      mesh.renderOrder = -3;
      body.add(mesh);
      mesh.updateMatrixWorld(true);
      mesh.bind(skeleton);
    },
  };
}

// R is how far out each hair reaches, G a shade that differs between hairs.
export function createStrands(baker) {
  return baker.texture({
    width: 512,
    main: /* glsl */ `
      void main() {
        vec2 p = vUv * 40.0;
        vec2 cell = floor(p);
        float reach = 0.0, tone = 0.5;
        for (int k = 0; k < 9; k++) {
          vec2 c = cell + vec2(k % 3 - 1, k / 3 - 1);
          vec3 r = rand3(mod(c, 40.0), 1.0);
          float hair = (0.45 + 0.55 * r.z) * (1.0 - smoothstep(0.08, 0.7, length(p - c - r.xy)));
          if (hair > reach) { reach = hair; tone = rand3(mod(c, 40.0), 2.0).x; }
        }
        float clump = fbm(vUv * 6.0, 6.0, 2, 5.0);
        gl_FragColor = vec4(reach * (0.95 + 0.5 * clump), tone * 0.6 + 0.2 + clump * 0.5, 0.0, 1.0);
      }`,
  });
}

// density is hairs per metre; comb is how flat the hair lies along the loft.
export function furMaterial(strands, { density, comb }) {
  return customize(new THREE.MeshLambertMaterial({ vertexColors: true, alphaToCoverage: true }), {
    key: "fur",
    uniforms: { uStrands: { value: strands }, uDensity: { value: density / 40 }, uLie: { value: comb } },
    vertex: {
      common: /* glsl */ `
        attribute vec2 aFur;
        attribute vec3 aComb;
        uniform float uDensity, uLie;
        varying vec2 vHair;
        varying float vLevel;`,
      begin_vertex: /* glsl */ `
        vLevel = aFur.x;
        vHair = uv * uDensity * vec2(1.0, 0.24); // hairs lie along the skin
        transformed += (objectNormal * aFur.x + aComb * aFur.x * aFur.x * uLie) * aFur.y;`,
    },
    fragment: {
      common: "uniform sampler2D uStrands; varying vec2 vHair; varying float vLevel;",
      color_fragment: /* glsl */ `
        vec2 hair = texture2D(uStrands, vHair).rg;
        float edge = max(fwidth(hair.r), 0.02);
        if (vLevel > 0.0) {
          diffuseColor.a = clamp((hair.r - vLevel) / edge + 0.5, 0.0, 1.0);
          if (diffuseColor.a < 0.1) discard;
        }
        // Hair is darker towards the skin, pale hair less so.
        float root = mix(0.7, 0.95, sqrt(diffuseColor.g));
        diffuseColor.rgb *= mix(root, 1.06, vLevel) * (0.86 + 0.28 * hair.g);`,
      lights_lambert_pars_fragment: directLight(/* glsl */ `
        float facing = max(dot(n, l) * 0.8 + 0.2, 0.0);
        float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0); // light caught by the tips
        return light * facing * (1.0 + 0.5 * rim);`),
    },
  });
}

// Noses, eyes, claws and tongues: dark or wet, with the sky mirrored in them.
export function wetMaterial() {
  return customize(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x777777 }), {
    key: "wet",
    fragment: {
      lights_fragment_end: /* glsl */ `
        vec3 mirrored = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, normal), viewMatrix);
        float fresnel = 0.035 + 0.5 * pow(1.0 - max(dot(normal, geometryViewDir), 0.0), 4.0);
        reflectedLight.indirectSpecular += fresnel * mix(vec3(0.1, 0.13, 0.05), vec3(0.75, 0.9, 1.1),
          smoothstep(-0.1, 0.35, mirrored.y));`,
    },
  });
}
