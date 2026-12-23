// Draws the simulation. Reads sim state and never changes it.
import * as THREE from "./vendor/three.module.js";

const SKY = 0xa9cfe0;
const FOV = 80;

export function createRenderer(canvas, config) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 22, 60);
  addLights(scene, config);
  addYard(scene, config);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.03, 80);
  camera.rotation.order = "YXZ";
  scene.add(camera);
  const dog = createDogView(camera);

  const squirrel = createSquirrel();
  scene.add(squirrel.root);
  const puff = createPuff(scene);

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();

  return {
    info: renderer.info,

    handleEvent(event) {
      if (event.type === "snap") dog.snap();
      if (event.type === "catch") {
        puff.burst(event.x, config.yard.railHeight + config.squirrel.bodyHeight);
      }
    },

    // pose holds interpolated positions; yaw and pitch come straight from input
    // so that looking around never lags behind the mouse.
    draw(sim, pose, yaw, pitch, dt) {
      camera.position.set(pose.x, pose.y + config.murphy.eyeHeight, pose.z);
      camera.rotation.set(pitch, yaw, 0);
      dog.update(sim.murphy, dt);
      squirrel.update(sim, pose.squirrelX, config, dt);
      puff.update(dt);
      renderer.render(scene, camera);
    },
  };
}

function lambert(color, options = {}) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true, ...options });
}

function mesh(geometry, material, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}

// Places one instance per item: { x, y, z, sx, sy, sz, ry, rx, color }.
function instances(scene, geometry, material, items) {
  const result = new THREE.InstancedMesh(geometry, material, items.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  items.forEach((item, i) => {
    dummy.position.set(item.x, item.y ?? 0, item.z);
    dummy.rotation.set(item.rx ?? 0, item.ry ?? 0, 0, "YXZ");
    dummy.scale.set(item.sx ?? 1, item.sy ?? 1, item.sz ?? 1);
    dummy.updateMatrix();
    result.setMatrixAt(i, dummy.matrix);
    if (item.color !== undefined) result.setColorAt(i, color.set(item.color));
  });
  result.computeBoundingSphere();
  scene.add(result);
  return result;
}

// Repeatable scatter, so the yard looks the same on every load.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function addLights(scene, { yard }) {
  scene.add(new THREE.HemisphereLight(0xe4f2ff, 0x7f9a55, 2.0));
  const sun = new THREE.DirectionalLight(0xffe9c0, 2.4);
  sun.position.set(-7, 11, 13);
  sun.target.position.set(0, 0, yard.depth / 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 1024);
  Object.assign(sun.shadow.camera, {
    left: -16, right: 16, top: 9, bottom: -9, near: 1, far: 36,
  });
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
}

function addYard(scene, { yard }) {
  const rand = seeded(7);
  const { length, depth, railHeight } = yard;

  const ground = mesh(new THREE.PlaneGeometry(140, 140), lambert(0x6f9f4c), 0, 0, 0, scene);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;

  // Grass matters more than usual here: the camera sits 30 cm off it.
  const blade = new THREE.ConeGeometry(0.011, 1, 3, 1, true);
  blade.translate(0, 0.5, 0);
  const greens = [0x5c8f3c, 0x74a84c, 0x86b858, 0x679a45];
  const grass = Array.from({ length: 20000 }, () => ({
    x: (rand() - 0.5) * (length + 2),
    z: rand() * (depth + 0.6) - 0.3,
    sy: 0.04 + rand() * 0.07,
    rx: (rand() - 0.5) * 0.7,
    ry: rand() * Math.PI * 2,
    color: greens[Math.floor(rand() * greens.length)],
  }));
  instances(scene, blade, lambert(0xffffff), grass).receiveShadow = true;

  const flower = new THREE.IcosahedronGeometry(0.025, 0);
  instances(scene, flower, lambert(0xffffff), Array.from({ length: 90 }, () => ({
    x: (rand() - 0.5) * length,
    y: 0.09,
    z: 0.5 + rand() * (depth - 1),
    color: rand() < 0.6 ? 0xfff6e0 : 0xf5c93c,
  })));

  // Fence: planks and posts, with the squirrel's rail capping them.
  const box = new THREE.BoxGeometry(1, 1, 1);
  const woods = [0xb98a5a, 0xc39664, 0xad7f50];
  const planks = [];
  const pitch = 0.2;
  for (let i = 0; i < Math.round((length + 0.8) / pitch); i += 1) {
    planks.push({
      x: -(length + 0.8) / 2 + pitch * (i + 0.5),
      y: 0.58,
      z: -0.02,
      sx: 0.165,
      sy: 1.16,
      sz: 0.03,
      color: woods[Math.floor(rand() * woods.length)],
    });
  }
  const rails = [
    { x: 0, y: railHeight - 0.025, z: 0, sx: length + 0.8, sy: 0.05, sz: 0.06, color: 0xd9b27e },
    { x: 0, y: 0.32, z: 0.015, sx: length + 0.8, sy: 0.08, sz: 0.05, color: 0xa3764a },
  ];
  const fence = instances(scene, box, lambert(0xffffff), [...planks, ...rails]);
  fence.castShadow = true;
  fence.receiveShadow = true;

  // Hedge around the other three sides.
  const hedge = [];
  const bush = (x, z) => {
    const s = 0.55 + rand() * 0.25;
    hedge.push({
      x: x + (rand() - 0.5) * 0.2, y: 0.35, z: z + (rand() - 0.5) * 0.2,
      sx: s, sy: s * 1.15, sz: s, ry: rand() * 6,
      color: [0x3f7038, 0x4a7d3f, 0x376432][Math.floor(rand() * 3)],
    });
  };
  for (let x = -length / 2 - 0.6; x <= length / 2 + 0.6; x += 0.6) bush(x, depth + 0.6);
  for (let z = 0; z <= depth + 0.6; z += 0.6) {
    bush(-length / 2 - 0.65, z);
    bush(length / 2 + 0.65, z);
  }
  instances(scene, new THREE.IcosahedronGeometry(1, 1), lambert(0xffffff), hedge);

  // Trees stay well back and low in contrast so the squirrel reads against them.
  const trunks = [];
  const crowns = [];
  for (let i = 0; i < 16; i += 1) {
    const x = -30 + i * 4 + (rand() - 0.5) * 2;
    const z = -9 - rand() * 9;
    const s = 1.6 + rand() * 1.3;
    trunks.push({ x, y: 1.5, z, sx: 0.3, sy: 3, sz: 0.3, color: 0x8a6a4c });
    crowns.push({ x, y: 3 + s * 0.7, z, sx: s, sy: s * 1.2, sz: s, ry: rand() * 6, color: rand() < 0.5 ? 0x7fae6a : 0x90bb74 });
  }
  instances(scene, box, lambert(0xffffff), trunks);
  instances(scene, new THREE.IcosahedronGeometry(1, 1), lambert(0xffffff), crowns);

  // The house, behind the starting position, so there is a way to tell the
  // two long sides apart at a glance.
  const house = new THREE.Group();
  house.position.set(3, 0, depth + 7);
  mesh(box, lambert(0xf1e3c6), 0, 1.7, 0, house).scale.set(11, 3.4, 5);
  const gable = new THREE.Shape([[-3, 0], [3, 0], [0, 2.2]].map(([a, b]) => new THREE.Vector2(a, b)));
  const roof = new THREE.ExtrudeGeometry(gable, { depth: 12, bevelEnabled: false });
  roof.translate(0, 0, -6);
  roof.rotateY(Math.PI / 2);
  mesh(roof, lambert(0xa5533a), 0, 3.4, 0, house);
  mesh(box, lambert(0x5b3d2a), 0, 1.1, -2.52, house).scale.set(1.1, 2.2, 0.08);
  for (const x of [-3.4, 3.4]) {
    mesh(box, lambert(0x7fb2cc), x, 1.8, -2.52, house).scale.set(1.6, 1.2, 0.08);
  }
  scene.add(house);

  const cloud = new THREE.IcosahedronGeometry(1, 1);
  const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0xf3fafc, fog: false });
  const puffs = [];
  for (const [x, y, z] of [[-24, 19, -38], [6, 24, -44], [30, 17, -34], [-14, 21, 44], [20, 23, 40]]) {
    for (let i = 0; i < 4; i += 1) {
      puffs.push({ x: x + i * 2.6 - 4, y: y + rand(), z, sx: 2.4 + rand(), sy: 1.1 + rand() * 0.6, sz: 1.6 });
    }
  }
  instances(scene, cloud, cloudMaterial, puffs);
}

// Murphy's own snout and paws, fixed to the camera like a held item.
function createDogView(camera) {
  const orange = lambert(0xd98a45);
  const white = lambert(0xfdf6ea);
  const black = lambert(0x2a2220);
  const pink = lambert(0xe58a8a);

  const snout = new THREE.Group();
  snout.position.set(0, -0.098, -0.1);
  camera.add(snout);
  const muzzle = new THREE.CylinderGeometry(0.021, 0.042, 0.11, 8);
  muzzle.rotateX(-Math.PI / 2);
  mesh(muzzle, white, 0, 0, -0.03, snout).scale.set(0.8, 0.72, 1);
  const nose = mesh(new THREE.IcosahedronGeometry(0.014, 1), black, 0, 0.011, -0.086, snout);
  nose.scale.set(1.15, 0.8, 0.8);
  for (const side of [-1, 1]) {
    const cheek = mesh(new THREE.IcosahedronGeometry(0.03, 1), orange, side * 0.027, -0.003, -0.005, snout);
    cheek.scale.set(0.62, 0.75, 1.9);
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.02, 0.02);
  snout.add(jaw);
  const chin = new THREE.CylinderGeometry(0.014, 0.03, 0.09, 8);
  chin.rotateX(-Math.PI / 2);
  mesh(chin, white, 0, -0.006, -0.05, jaw).scale.set(1, 0.4, 1);
  mesh(new THREE.BoxGeometry(0.02, 0.005, 0.07), pink, 0, 0.006, -0.055, jaw);

  const paws = [-1, 1].map((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.105, -0.2, -0.16);
    camera.add(leg);
    const shin = new THREE.CylinderGeometry(0.022, 0.028, 0.14, 7);
    shin.rotateX(-Math.PI / 2);
    mesh(shin, orange, 0, 0, 0, leg);
    mesh(new THREE.IcosahedronGeometry(0.032, 1), white, 0, 0, -0.08, leg).scale.set(1, 0.75, 1.2);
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

function createSquirrel() {
  const fur = lambert(0x8a4b2a);
  const dark = lambert(0x6b3519);
  const belly = lambert(0xf0dcc0);
  const black = lambert(0x1d1512);
  const ball = new THREE.IcosahedronGeometry(1, 1);

  const root = new THREE.Group();
  const body = new THREE.Group(); // faces +x
  root.add(body);
  const part = (material, x, y, z, sx, sy, sz, parent = body) => {
    const m = mesh(ball, material, x, y, z, parent);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    return m;
  };
  part(fur, 0, 0.1, 0, 0.13, 0.075, 0.07);
  part(belly, 0.03, 0.075, 0, 0.1, 0.055, 0.055);
  part(fur, 0.14, 0.17, 0, 0.065, 0.055, 0.05);
  part(black, 0.2, 0.165, 0, 0.013, 0.012, 0.012);
  for (const side of [-1, 1]) {
    part(dark, 0.115, 0.23, side * 0.03, 0.014, 0.032, 0.012);
    part(black, 0.165, 0.185, side * 0.04, 0.012, 0.014, 0.01);
  }
  const tail = new THREE.Group();
  tail.position.set(-0.11, 0.11, 0);
  body.add(tail);
  part(dark, -0.05, 0.06, 0, 0.055, 0.075, 0.045, tail);
  part(fur, -0.09, 0.16, 0, 0.065, 0.085, 0.055, tail);
  part(dark, -0.06, 0.25, 0, 0.06, 0.05, 0.045, tail);
  const legs = [0.08, 0.05, -0.06, -0.09].map((x, i) =>
    part(dark, x, 0.035, i % 2 ? 0.04 : -0.04, 0.018, 0.04, 0.016),
  );

  let stride = 0;
  let heading = 0;
  return {
    root,
    update(sim, x, { yard }, dt) {
      const { vx } = sim.squirrel;
      root.visible = sim.mode === "playing" || sim.mode === "lost";
      const speed = Math.abs(vx);
      stride += dt * speed * 7;
      root.position.set(x, yard.railHeight + Math.abs(Math.sin(stride)) * 0.03 * Math.min(1, speed / 3), 0);

      // Turning through the camera side makes a juke visible as it starts.
      const target = sim.squirrel.direction > 0 ? 0 : -Math.PI;
      heading += (target - heading) * (1 - Math.exp(-dt * 16));
      body.rotation.y = heading;
      body.rotation.z = Math.sin(stride) * 0.08;
      tail.rotation.z = Math.sin(stride + 1) * 0.18 - sim.squirrel.burst * 0.35;
      legs.forEach((leg, i) => {
        leg.rotation.z = Math.sin(stride + i * 1.7) * 0.8;
      });
    },
  };
}

function createPuff(scene) {
  const COUNT = 22;
  const material = new THREE.MeshBasicMaterial({ color: 0xfff0b8 });
  const cloud = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.035, 0), material, COUNT);
  cloud.frustumCulled = false;
  cloud.visible = false;
  scene.add(cloud);
  const bits = Array.from({ length: COUNT }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3() }));
  const dummy = new THREE.Object3D();
  let life = 0;
  return {
    burst(x, y) {
      life = 0.6;
      for (const { p, v } of bits) {
        p.set(x, y, 0.05);
        v.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() * 0.8 - 0.2).multiplyScalar(3.6);
      }
    },
    update(dt) {
      life = Math.max(0, life - dt);
      cloud.visible = life > 0;
      if (!cloud.visible) return;
      bits.forEach(({ p, v }, i) => {
        v.y -= 5 * dt;
        p.addScaledVector(v, dt);
        dummy.position.copy(p);
        dummy.scale.setScalar(life / 0.6);
        dummy.updateMatrix();
        cloud.setMatrixAt(i, dummy.matrix);
      });
      cloud.instanceMatrix.needsUpdate = true;
    },
  };
}
