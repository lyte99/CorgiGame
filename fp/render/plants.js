// Trees behind the fence and beside the house, and the hedge round the yard.
import * as THREE from "../vendor/three.module.js";
import { createBuilder, customize, directLight, linear, mix, seeded, smoothstep } from "./shared.js";

export function addPlants(scene, { length, depth }, baker) {
  // Two sprays of leaves side by side: large ones for trees, small for hedges.
  const leaves = baker.texture({
    width: 1024,
    height: 512,
    color: true,
    slanted: false,
    wrap: THREE.ClampToEdgeWrapping,
    main: /* glsl */ `
      void main() {
        bool hedge = vUv.x > 0.5;
        vec2 p = vec2(fract(vUv.x * 2.0), vUv.y) * 2.0 - 1.0;
        int count = hedge ? 95 : 46;
        float size = hedge ? 0.15 : 0.23;
        vec3 color = hedge ? vec3(0.06, 0.12, 0.022) : vec3(0.075, 0.14, 0.022);
        float cover = 0.0;
        for (int k = 0; k < count; k++) {
          vec3 r = rand3(vec2(k, hedge), 1.0), q = rand3(vec2(k, hedge), 2.0);
          float a = r.x * 6.2831853;
          vec2 at = vec2(cos(a), sin(a)) * sqrt(r.y) * (0.92 - size);
          float turn = a + (r.z - 0.5) * 2.6; // leaves mostly point outwards
          vec2 along = vec2(cos(turn), sin(turn));
          vec2 d = p - at;
          float t = dot(d, along) / (size * (0.75 + 0.5 * q.x)) + 0.5;
          float s = dot(d, vec2(-along.y, along.x)) / size;
          float half_ = (hedge ? 0.3 : 0.27) * pow(max(t, 0.0), 0.6) * pow(max(1.0 - t, 0.0), 0.75) * 1.9 * (0.5 + 0.5 * q.y);
          if (t < 0.0 || t > 1.0 || abs(s) > half_) continue;
          cover = 1.0;
          float vein = smoothstep(0.03, 0.0, abs(s)) * 0.25;
          vein += 0.1 * smoothstep(0.7, 1.0, sin((t - abs(s) * 0.9) * 50.0));
          float age = float(k) / float(count); // later leaves lie on top
          color = mix(vec3(0.07, 0.15, 0.02), vec3(0.17, 0.27, 0.05), q.z);
          color *= (0.35 + 0.75 * age) * (1.0 + vein) * (s > 0.0 ? 1.1 : 0.9);
        }
        gl_FragColor = vec4(color, cover);
      }`,
  });
  const foliage = leafMaterial(leaves);

  const rand = seeded(12);
  const crowns = [0, 1, 2].map(() => crownGeometry(rand));
  const wood = new THREE.MeshLambertMaterial({ vertexColors: true });
  const trees = [];
  for (let i = 0; i < 16; i += 1) {
    trees.push({ x: -33 + i * 4.3 + (rand() - 0.5) * 2.4, z: -10 - rand() * 9, size: 2.1 + rand() * 1.5 });
  }
  for (let i = 0; i < 15; i += 1) {
    trees.push({ x: -52 + i * 7.5 + (rand() - 0.5) * 4, z: -26 - rand() * 12, size: 3.6 + rand() * 1.8 });
  }
  // These shade part of the lawn, away from the fence.
  trees.push({ x: -13.5, z: 17, size: 3 }, { x: 12, z: 18, size: 2.5 }, { x: -9, z: 27, size: 3.6 });
  trees.push({ x: -24, z: 15, size: 3.4 }, { x: 21, z: 24, size: 3.8 }, { x: 19, z: 9, size: 2.7 }, { x: 24, z: 1, size: 3.2 }, { x: -20, z: 5, size: 2.9 });

  const greens = [0xffffff, 0xe8f0c8, 0xd8ecd0, 0xf4eec0].map((hex) => new THREE.Color(hex));
  crowns.forEach((crown, kind) => {
    const own = trees.filter((_, i) => i % crowns.length === kind);
    const leavesMesh = new THREE.InstancedMesh(crown, foliage, own.length);
    const trunks = new THREE.InstancedMesh(trunkGeometry(rand), wood, own.length);
    const dummy = new THREE.Object3D();
    own.forEach(({ x, z, size }, i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.y = rand() * 6.3;
      dummy.scale.set(size, size * (0.85 + rand() * 0.35), size);
      dummy.updateMatrix();
      leavesMesh.setMatrixAt(i, dummy.matrix);
      leavesMesh.setColorAt(i, greens[Math.floor(rand() * greens.length)]);
      trunks.setMatrixAt(i, dummy.matrix);
    });
    for (const mesh of [leavesMesh, trunks]) {
      mesh.castShadow = true;
      scene.add(mesh);
    }
  });

  scene.add(...createHedge(length, depth, foliage, leaves));
}

function leafMaterial(leaves) {
  const material = new THREE.MeshLambertMaterial({
    map: leaves,
    vertexColors: true,
    alphaTest: 0.5,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
  });
  return customize(material, {
    key: "leaves",
    vertex: {
      common: "uniform float uTime;",
      begin_vertex: /* glsl */ `
        #ifdef USE_INSTANCING
          vec2 at = instanceMatrix[3].xz;
        #else
          vec2 at = vec2(0.0);
        #endif
        transformed.xz += (sin(uTime * 1.1 + at + position.yz * 2.0) + 0.5 * sin(uTime * 2.7 + position.zx * 5.0))
          * 0.008 * max(position.y - 0.8, 0.0);`,
    },
    fragment: {
      // Smaller mip levels average the gaps away; this keeps the crown as full,
      // and evens out leaves that are too small to see one by one.
      map_fragment: /* glsl */ `
        vec2 texel = vMapUv * vec2(1024.0, 512.0);
        float level = 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel))));
        diffuseColor.a *= 1.0 + max(level, 0.0) * 0.4;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.095, 0.165, 0.032), 0.7 * smoothstep(0.5, 3.0, level));
        if (vMapUv.x < -1.0) { // the solid middle, covered in mirrored copies of the leaves
          vec2 fold = abs(fract(vMapUv) * 2.0 - 1.0) * vec2(0.3, 0.7) + vec2(0.1, 0.15);
          diffuseColor = vec4(textureLod(map, fold, level).rgb * 0.7, 1.0);
        }`,
      normal_fragment_begin: "normal = normalize(vNormal);", // the same from either side
      lights_lambert_pars_fragment: directLight(/* glsl */ `
        float through = pow(max(dot(v, -l), 0.0), 2.0) * 0.55;
        return light * (max(dot(n, l) * 0.65 + 0.35, 0.0) + vec3(0.9, 1.0, 0.3) * through);`),
    },
  });
}

const LEAF_SIZES = { position: 3, normal: 3, uv: 2, color: 3 };

// A flat spray of leaves facing roughly along "out", lit as part of a rounded mass.
function addSpray(builder, at, out, size, shade, hedge, rand) {
  const face = new THREE.Vector3(...out)
    .add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.3))
    .normalize();
  const u = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(face).normalize();
  const v = new THREE.Vector3().crossVectors(face, u);
  const corner = (a, b) => builder.vertex({
    position: at.map((value, i) => value + (u.getComponent(i) * a + v.getComponent(i) * b) * size),
    normal: out,
    uv: [((a + 1) / 2) * 0.5 + (hedge ? 0.5 : 0), (b + 1) / 2],
    color: shade,
  });
  builder.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1));
}

// About one unit in radius, centred 1.75 above the ground, built from lobes.
function crownGeometry(rand) {
  const builder = createBuilder(LEAF_SIZES);
  const lobes = [{ x: 0, y: 1.75, z: 0, r: 0.72 }];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + rand();
    const up = 1.2 + rand() * 1.2;
    const away = 0.74 - Math.abs(up - 1.65) * 0.45;
    lobes.push({ x: Math.cos(a) * away, y: up, z: Math.sin(a) * away, r: 0.3 + rand() * 0.22 });
  }
  lobes.push({ x: (rand() - 0.5) * 0.3, y: 2.45, z: (rand() - 0.5) * 0.3, r: 0.4 });
  // A solid middle, drawn first: it closes the gaps and hides the far side.
  const middle = new THREE.IcosahedronGeometry(1, 1).getAttribute("position");
  for (let i = 0; i < middle.count; i += 3) {
    builder.triangle(...[i, i + 1, i + 2].map((k) => {
      const out = new THREE.Vector3().fromBufferAttribute(middle, k);
      const r = 0.6 + 0.09 * Math.sin(out.x * 5 + out.y * 3) + 0.06 * Math.sin(out.z * 7);
      return builder.vertex({
        position: [out.x * r, 1.78 + out.y * r * 0.9, out.z * r], normal: out.toArray(),
        uv: [-9 + out.x * 1.4 + out.z * 1.1, out.y * 1.7 + out.z * 0.6], color: [1, 1, 1],
      });
    }));
  }
  for (const lobe of lobes) {
    const count = Math.round(100 * lobe.r);
    for (let i = 0; i < count; i += 1) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.39996 + rand() * 0.6;
      const flat = Math.sqrt(1 - y * y);
      const out = [Math.cos(a) * flat, y, Math.sin(a) * flat];
      const r = lobe.r * (0.78 + rand() * 0.32);
      const at = [lobe.x + out[0] * r, lobe.y + out[1] * r, lobe.z + out[2] * r];
      const fromMiddle = new THREE.Vector3(at[0], at[1] - 1.75, at[2]);
      const outer = smoothstep(0.35, 1.0, fromMiddle.length());
      const normal = fromMiddle.normalize().multiplyScalar(1.6).add(new THREE.Vector3(...out)).normalize();
      const shade = 0.75 + 0.5 * outer * (0.65 + 0.35 * normal.y);
      addSpray(builder, at, normal.toArray(), 0.17 + rand() * 0.08, [shade, shade, shade * 0.95], false, rand);
    }
  }
  return builder.build();
}

function trunkGeometry(rand) {
  const builder = createBuilder({ position: 3, normal: 3, color: 3 });
  const bark = [linear(0x6a5947), linear(0x4a3d31)];
  const limb = (from, to, r0, r1) => {
    const axis = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize();
    const u = new THREE.Vector3(0.3, 0.1, 1).cross(axis).normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    const ring = (at, r) => Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      const out = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      return builder.vertex({
        position: at.map((value, k) => value + out.getComponent(k) * r),
        normal: out.toArray(),
        color: bark[i % 2],
      });
    });
    const [a, b] = [ring(from, r0), ring(to, r1)];
    a.forEach((_, i) => builder.quad(a[i], a[(i + 1) % 7], b[(i + 1) % 7], b[i]));
  };
  const fork = [0.02, 1.05, 0.01];
  limb([0, -0.05, 0], [0, 0.12, 0], 0.13, 0.085);
  limb([0, 0.12, 0], fork, 0.085, 0.065);
  for (let i = 0; i < 5; i += 1) {
    const a = i * 1.3 + rand();
    limb(fork, [Math.cos(a) * 0.5, 1.5 + rand() * 0.6, Math.sin(a) * 0.5], 0.045, 0.015);
  }
  return builder.build();
}

function createHedge(length, depth, foliage, leaves) {
  const rand = seeded(31);
  const HEIGHT = 1.12;
  const HALF = 0.36;
  const builder = createBuilder(LEAF_SIZES);
  const core = createBuilder({ position: 3, normal: 3, uv: 2 });
  // Each run: start, direction, length, and the side that faces the yard.
  const [x, z] = [length / 2 + 0.72, depth + 0.72];
  const runs = [
    { from: [-x, -0.5], along: [0, 1], size: z + 0.5, inward: [1, 0] },
    { from: [x, -0.5], along: [0, 1], size: z + 0.5, inward: [-1, 0] },
    { from: [-x, z], along: [1, 0], size: 2 * x, inward: [0, -1] },
  ];
  for (const { from, along, size, inward } of runs) {
    const at = (t, y, out) => [
      from[0] + along[0] * t + inward[0] * out, y, from[1] + along[1] * t + inward[1] * out,
    ];
    for (let i = 0; i < size * 62; i += 1) {
      const t = rand() * size;
      // Up the yard side, over the rounded top and a little down the back.
      const path = rand() * 1.62;
      const angle = smoothstep(0.8, 1.35, path) * Math.PI * 0.5 + smoothstep(1.4, 1.62, path) * 0.5;
      const y = Math.min(path, HEIGHT - 0.12 + 0.12 * Math.sin(angle));
      const swell = 0.07 * Math.sin(t * 1.7 + from[0]) + 0.06 * Math.sin(t * 4.1);
      const out = path < 1 ? HALF + swell * 0.6 : HALF - (path - 1) * 1.2;
      const normal = [inward[0] * Math.cos(angle), Math.sin(angle) + 0.15, inward[1] * Math.cos(angle)];
      const shade = (0.6 + 0.9 * smoothstep(0, 0.95, y)) * (0.8 + rand() * 0.35);
      addSpray(builder, at(t, y + swell * 0.7 + (rand() - 0.5) * 0.06, out + (rand() - 0.5) * 0.1),
        normal, 0.14 + rand() * 0.07, mix([shade, shade, shade], [shade * 1.15, shade * 1.1, shade * 0.6], rand() * 0.5), true, rand);
    }
    const corners = (y, out) => [0, size].map((t) => core.vertex({
      position: at(t, y, out), normal: [inward[0], 0.4, inward[1]], uv: [t, y - out],
    }));
    const rows = [corners(0, HALF - 0.1), corners(HEIGHT - 0.12, HALF - 0.1), corners(HEIGHT - 0.06, -HALF), corners(0, -HALF)];
    for (let i = 0; i < 3; i += 1) core.quad(rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]);
  }
  const outside = new THREE.Mesh(builder.build(), foliage);
  outside.receiveShadow = true;
  // A solid core of shaded leaves shows between the sprays.
  const inside = new THREE.Mesh(core.build(), customize(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    key: "hedge",
    uniforms: { uLeaves: { value: leaves } },
    vertex: { common: "varying vec2 vAt;", begin_vertex: "vAt = uv;" },
    fragment: {
      common: "uniform sampler2D uLeaves; varying vec2 vAt;",
      // Mirrored, because the leaves are only half of a shared texture.
      color_fragment: /* glsl */ `
        vec2 fold = abs(fract(vAt * 1.9) * 2.0 - 1.0);
        vec2 fold2 = abs(fract(mat2(0.8, 0.6, -0.6, 0.8) * vAt * 1.3 + 0.37) * 2.0 - 1.0);
        vec3 a = texture2D(uLeaves, vec2(0.6, 0.15) + fold * vec2(0.3, 0.7)).rgb;
        vec3 b = texture2D(uLeaves, vec2(0.6, 0.15) + fold2 * vec2(0.3, 0.7)).rgb;
        diffuseColor.rgb = max(a, b) * (0.35 + 0.65 * smoothstep(-0.3, 0.8, vAt.y));`,
    },
  }));
  inside.castShadow = true;
  return [outside, inside];
}
