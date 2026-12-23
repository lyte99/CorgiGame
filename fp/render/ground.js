// The lawn: a textured ground plane, with real blades around the camera.
import * as THREE from "../vendor/three.module.js";
import { VALUE_NOISE, createBuilder, customize, directLight, linear, seeded } from "./shared.js";

// Colour of the lawn at a point, shared so that distant blades melt into the ground.
const LAWN = /* glsl */ `
  ${VALUE_NOISE}
  vec3 lawnColor(vec2 p) {
    float broad = valueNoise(p * 0.45) * 0.65 + valueNoise(p * 1.6 + 7.0) * 0.35;
    vec3 color = mix(vec3(0.082, 0.152, 0.022), vec3(0.165, 0.235, 0.045), broad);
    float dry = smoothstep(0.62, 0.95, valueNoise(p * 0.8 + 31.0));
    return mix(color, vec3(0.3, 0.27, 0.1), dry * 0.35);
  }`;

// The dogs' shadows. Murphy is not in the scene and the shadow map is drawn only
// once, so both are worked out from the shape of a corgi: a long body, a head
// and two upright ears.
const DOG_SHADOW = /* glsl */ `
  uniform vec3 uSun;
  uniform vec4 uDogs[2];
  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 ab = b - a;
    return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
  }
  float oneDogLight(vec3 at, vec4 dog) {
    if (dog.y < 0.0) return 1.0; // not in the yard
    vec2 back = vec2(sin(dog.w), cos(dog.w));
    vec2 side = vec2(back.y, -back.x);
    vec2 slant = uSun.xz / uSun.y;
    vec2 p = at.xz - dog.xz - slant * at.y;
    if (dot(p, p) > 6.0) return 1.0;
    vec2 body = p + slant * (dog.y - 0.1);
    vec2 head = p + slant * dog.y;
    vec2 ear = p + slant * (dog.y + 0.1);
    float blur = 0.03 + dog.y * 0.05;
    float d = segment(body, back * 0.16, back * 0.56) - 0.115;
    d = min(d, segment(head, back * -0.08, back * 0.05) - 0.06);
    d = min(d, segment(ear, side * 0.055 + back * 0.03, side * 0.05 + back * 0.03 + slant * 0.08) - 0.025);
    d = min(d, segment(ear, side * -0.055 + back * 0.03, side * -0.05 + back * 0.03 + slant * 0.08) - 0.025);
    return mix(0.12, 1.0, smoothstep(-blur, blur, d));
  }
  float dogLight(vec3 at) { return min(oneDogLight(at, uDogs[0]), oneDogLight(at, uDogs[1])); }`;

export function addGround(scene, yard, baker) {
  scene.add(createPlane(baker));

  // Three densities, each a square of tufts that follows the camera. A tuft
  // keeps its place in the world and grows from nothing at the edge of its
  // layer, so none of them pop into view.
  const layers = [
    { count: 3000, blades: 9, segments: 2, spread: 0.05, width: 0.0021, height: 0.06, near: 0, reach: 2.3 },
    { count: 4500, blades: 8, segments: 1, spread: 0.1, width: 0.0042, height: 0.058, near: 0.7, reach: 6.5 },
    { count: 4000, blades: 8, segments: 1, spread: 0.24, width: 0.008, height: 0.056, near: 2.4, reach: 19 },
  ].map((layer, i) => {
    const rand = seeded(50 + i);
    const columns = Math.ceil(Math.sqrt(layer.count));
    const tufts = Array.from({ length: layer.count }, (_, n) => [
      (Math.floor(n / columns) + rand()) / columns,
      ((n % columns) + rand()) / columns,
    ]);
    shuffle(tufts, rand); // so that drawing only the first part thins it evenly
    const mesh = createTufts(tufts, { ...layer, tile: layer.reach * 1.7 }, rand);
    scene.add(mesh);
    return { mesh, ...layer };
  });

  scene.add(createEdges(yard));
  scene.add(createFlowers(yard));

  return {
    update(camera, yaw) {
      for (const { mesh, reach } of layers) {
        const ahead = reach * 0.5;
        mesh.material.userData.centre.set(
          camera.position.x - Math.sin(yaw) * ahead,
          camera.position.z - Math.cos(yaw) * ahead,
        );
      }
    },
    setDensity(share) {
      for (const { mesh, count } of layers) mesh.geometry.instanceCount = Math.floor(count * share);
    },
  };
}

function shuffle(items, rand) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}

function createPlane(baker) {
  // Turf from above: layers of short strokes over dark thatch. 0.9 m across.
  const turf = baker.texture({
    width: 512,
    main: /* glsl */ `
      void main() {
        float tone = 0.3 + 0.25 * fbm(vUv * 24.0, 24.0, 3, 1.0);
        for (int layer = 0; layer < 6; layer++) {
          vec2 p = vUv * 26.0;
          vec2 cell = floor(p);
          for (int k = 0; k < 9; k++) {
            vec2 c = cell + vec2(k % 3 - 1, k / 3 - 1);
            vec3 r = rand3(mod(c, 26.0), 10.0 + float(layer));
            vec2 q = p - c - r.xy;
            float a = r.z * 6.2831853;
            vec2 along = vec2(cos(a), sin(a));
            float t = dot(q, along) / 0.95;
            float width = 0.085 * (1.0 - t * t);
            float edge = abs(dot(q, vec2(-along.y, along.x))) - width;
            float blade = (1.0 - smoothstep(-0.03, 0.03, edge)) * step(abs(t), 1.0);
            tone = mix(tone, 0.3 + 0.1 * float(layer) + 0.25 * (fract(r.z * 7.0) - 0.5) + t * 0.12, blade);
          }
        }
        gl_FragColor = vec4(vec3(tone), 1.0);
      }`,
  });

  const material = customize(new THREE.MeshLambertMaterial(), {
    key: "ground",
    uniforms: { uTurf: { value: turf } },
    vertex: {
      common: "varying vec3 vGround;",
      begin_vertex: "vGround = (modelMatrix * vec4(position, 1.0)).xyz;",
    },
    fragment: {
      common: `varying vec3 vGround; uniform sampler2D uTurf; ${LAWN} ${DOG_SHADOW}`,
      lights_lambert_pars_fragment: directLight("return light * dogLight(vGround) * (0.25 + 0.75 * max(dot(n, l), 0.0));"),
      // Two copies at unrelated scales and angles hide the repeat.
      color_fragment: /* glsl */ `
        vec2 g = vGround.xz;
        float near = texture2D(uTurf, g * 1.11).r;
        float wide = texture2D(uTurf, mat2(0.8, 0.6, -0.6, 0.8) * g * 0.43).r;
        diffuseColor.rgb = lawnColor(g) * (0.1 + near * 1.05) * (0.55 + wide * 0.75);`,
    },
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(180, 180).rotateX(-Math.PI / 2), material);
  plane.receiveShadow = true;
  return plane;
}

// A clump of curved blades. aBlade holds the half-width as a sideways offset,
// the position from root (0) to tip (1), and a shade that differs per blade.
function bladeGeometry({ blades, segments, spread, width, height }, rand) {
  const builder = createBuilder({ position: 3, normal: 3, aBlade: 4 });
  for (let i = 0; i < blades; i += 1) {
    const from = rand() * Math.PI * 2;
    const away = Math.sqrt(rand()) * spread;
    const turn = rand() * Math.PI * 2;
    const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
    const tall = height * (0.55 + rand() * 0.75);
    const bend = tall * (0.15 + rand() * 0.75);
    const half = width * (0.75 + rand() * 0.5);
    const tone = rand();
    const row = [];
    for (let s = 0; s <= segments; s += 1) {
      const t = s / segments;
      const base = {
        position: [
          Math.cos(from) * away + dx * bend * t * t,
          tall * t * (1 - 0.25 * t * (bend / tall)),
          Math.sin(from) * away + dz * bend * t * t,
        ],
        normal: [-dx * (1 - t * 0.6), 0.5 + t, -dz * (1 - t * 0.6)],
      };
      const reach = half * (1 - t ** 1.7);
      const sides = s === segments ? [0] : [-1, 1];
      row.push(sides.map((side) => builder.vertex({ ...base, aBlade: [-dz * side * reach, dx * side * reach, t, tone] })));
    }
    for (let s = 0; s < segments; s += 1) {
      const [a, b] = row[s];
      const [c, d] = row[s + 1];
      builder.triangle(a, b, c);
      if (d !== undefined) builder.triangle(b, d, c);
    }
  }
  return builder.build(new THREE.InstancedBufferGeometry());
}

// tufts are [x, z] within the tile, which repeats across the whole lawn.
function createTufts(tufts, options, rand) {
  const { tile, near, reach } = options;
  const geometry = bladeGeometry(options, rand);
  const placed = new Float32Array(tufts.length * 4);
  tufts.forEach(([x, z], i) => placed.set([x * tile, z * tile, rand() * Math.PI * 2, rand()], i * 4));
  geometry.setAttribute("aTuft", new THREE.InstancedBufferAttribute(placed, 4));
  geometry.instanceCount = tufts.length;

  const centre = new THREE.Vector2();
  const material = customize(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    key: "grass",
    uniforms: { uCentre: { value: centre }, uTile: { value: tile }, uReach: { value: new THREE.Vector2(near, reach) } },
    vertex: {
      common: /* glsl */ `
        attribute vec4 aBlade, aTuft;
        uniform vec2 uCentre;
        uniform vec2 uReach;
        uniform float uTile, uTime, uPixel;
        varying vec3 vBlade;
        varying float vSun, vTip;
        ${LAWN} ${DOG_SHADOW}`,
      beginnormal_vertex: /* glsl */ `
        float c = cos(aTuft.z), s = sin(aTuft.z);
        mat2 turn = mat2(c, s, -s, c);
        objectNormal.xz = turn * objectNormal.xz;
        objectNormal = normalize(objectNormal);`,
      begin_vertex: /* glsl */ `
        vec2 root = aTuft.xy - uTile * floor((aTuft.xy - uCentre) / uTile + 0.5);
        float away = distance(root, cameraPosition.xz);
        float patchy = 0.7 + 0.6 * valueNoise(root * 1.3 + 3.0);
        float grow = (0.75 + 0.5 * aTuft.w) * patchy
          * smoothstep(uReach.x * 0.7, uReach.x * 1.8 + 0.001, away + 0.001)
          * (1.0 - smoothstep(0.55, 1.0, away / uReach.y + 0.12 * (aTuft.w - 0.5)));
        transformed = vec3(turn * position.xz, position.y * grow).xzy;
        transformed.xz *= min(1.0, grow * 1.6);

        // Never much thinner than a pixel, or distant blades would shimmer.
        vec2 side = turn * aBlade.xy;
        float half_ = length(side);
        side *= half_ > 0.0 ? clamp(away * uPixel * 0.55 / half_, 1.0, 3.0) * min(1.0, grow * 2.0) : 0.0;
        transformed.xz += side;

        float gust = sin(uTime * 1.3 + root.x * 0.7 + root.y * 0.4) * 0.6
          + sin(uTime * 3.1 + root.x * 2.3 - root.y * 1.9 + aTuft.w * 3.0) * 0.4;
        transformed.xz += vec2(0.9, 0.35) * (gust + 0.5) * position.y * aBlade.z * 0.14;
        transformed.xz += root;

        vTip = aBlade.z;
        vBlade = lawnColor(root) * mix(0.32, 1.55, aBlade.z) * (0.72 + 0.56 * aBlade.w);
        vBlade = mix(vBlade, vec3(0.34, 0.29, 0.12) * mix(0.5, 1.2, aBlade.z), step(0.95, aBlade.w) * 0.7);
        vSun = dogLight(transformed) * mix(0.45, 1.0, aBlade.z);`,
    },
    fragment: {
      common: "varying vec3 vBlade; varying float vSun, vTip;",
      color_fragment: "diffuseColor.rgb = vBlade;",
      normal_fragment_begin: "normal = normalize(vNormal);", // the same from either side
      // Blades glow when the sun shines through them towards the eye.
      lights_lambert_pars_fragment: directLight(/* glsl */ `
        float through = pow(max(dot(v, -l), 0.0), 3.0) * vTip;
        return light * vSun * (max(dot(n, l) * 0.8 + 0.2, 0.0) + vec3(0.9, 0.95, 0.35) * through * 0.9);`),
    },
  });
  material.userData.centre = centre;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = -1; // before the ground it hides
  return mesh;
}

// Longer grass where a mower does not reach: along the fence and the hedges.
function createEdges({ length, depth }) {
  const rand = seeded(91);
  const tile = 1000;
  const tufts = [];
  const line = (count, place) => {
    for (let i = 0; i < count; i += 1) tufts.push(place((i + rand()) / count).map((v) => v / tile));
  };
  line(520, (t) => [(t - 0.5) * (length + 1), 0.03 + (rand() - 0.4) * 0.09]);
  line(200, (t) => [(t - 0.5) * (length + 1), depth + 0.12 - rand() * 0.2]);
  for (const side of [-1, 1]) line(110, (t) => [side * (length / 2 + 0.2 - rand() * 0.2), t * depth]);
  return createTufts(tufts, {
    blades: 6, segments: 2, spread: 0.045, width: 0.0026, height: 0.085, near: 0, reach: 40, tile,
  }, rand);
}

function createFlowers({ length, depth }) {
  const rand = seeded(23);
  const builder = createBuilder({ position: 3, normal: 3, color: 3 });
  const add = (position, normal, color) => builder.vertex({ position, normal, color });
  const [stem, white, yellow] = [linear(0x4c7a2a), linear(0xffffff), linear(0xf2b51d)];
  for (const [a, b] of [[0, 2.1], [2.1, 4.2], [4.2, 0]]) {
    const foot = (angle, y) => add([Math.cos(angle) * 0.0015, y, Math.sin(angle) * 0.0015], [Math.cos(angle), 0, Math.sin(angle)], stem);
    builder.quad(foot(a, 0), foot(a, 0.098), foot(b, 0.098), foot(b, 0));
  }
  const PETALS = 13;
  for (let i = 0; i < PETALS; i += 1) {
    const a = (i / PETALS) * Math.PI * 2;
    const point = (angle, r, y) => add([Math.cos(angle) * r, y, Math.sin(angle) * r], [Math.cos(angle) * 0.4, 1, Math.sin(angle) * 0.4], white);
    const dip = rand() * 0.004;
    builder.quad(point(a, 0.003, 0.098), point(a + 0.2, 0.012, 0.1 - dip), point(a, 0.0165, 0.099 - dip), point(a - 0.2, 0.012, 0.1 - dip));
  }
  const top = add([0, 0.104, 0], [0, 1, 0], yellow);
  const ring = Array.from({ length: 8 }, (_, i) => {
    const [x, z] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
    return add([x * 0.0055, 0.0995, z * 0.0055], [x, 0.5, z], yellow);
  });
  ring.forEach((v, i) => builder.triangle(top, ring[(i + 1) % 8], v));

  const count = 170;
  const flowers = new THREE.InstancedMesh(
    builder.build(),
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    count,
  );
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let [x, z] = [0, 0];
  for (let i = 0; i < count; i += 1) {
    if (i % 10 === 0) [x, z] = [(rand() - 0.5) * length, 0.6 + rand() * (depth - 1.2)]; // they grow in groups
    const size = 0.8 + rand() * 0.45;
    dummy.position.set(x + (rand() - 0.5) * 1.5, 0, z + (rand() - 0.5) * 1.5);
    dummy.rotation.set((rand() - 0.5) * 0.7, rand() * 6, (rand() - 0.5) * 0.7);
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    flowers.setMatrixAt(i, dummy.matrix);
    flowers.setColorAt(i, color.set(i % 30 < 10 ? 0xffd23c : 0xffffff)); // dandelions among the daisies
  }
  flowers.receiveShadow = true;
  flowers.renderOrder = -1;
  return flowers;
}
