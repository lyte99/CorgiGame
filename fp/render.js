// Draws the simulation. Reads sim state and never changes it.
import * as THREE from "./vendor/three.module.js";
import { createBaker } from "./render/bake.js";
import { createDogView } from "./render/dog.js";
import { createEinstein } from "./render/einstein.js";
import { addFence } from "./render/fence.js";
import { createStrands } from "./render/fur.js";
import { addGround } from "./render/ground.js";
import { addHouse } from "./render/house.js";
import { addPlants } from "./render/plants.js";
import { createPuff } from "./render/puff.js";
import { shared } from "./render/shared.js";
import { addLights, addSky } from "./render/sky.js";
import { createSquirrel } from "./render/squirrel.js";

const FOV = 80;

// Highest first. Pixel ratio is a ceiling; grass is the share of tufts drawn.
const DETAIL = [
  { pixelRatio: 1.5, grass: 1 },
  { pixelRatio: 1, grass: 0.75 },
  { pixelRatio: 0.75, grass: 0.5 },
];

export function createRenderer(canvas, config) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  // Everything that casts a shadow stands still, so one rendering will do.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const baker = createBaker(renderer);
  const strands = createStrands(baker);
  const scene = new THREE.Scene();
  addSky(scene, baker);
  addLights(scene);
  const ground = addGround(scene, config.yard, baker);
  addFence(scene, config.yard, baker);
  addPlants(scene, config.yard, baker);
  addHouse(scene, config.yard);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.03, 120);
  camera.rotation.order = "YXZ";
  scene.add(camera);
  const dog = createDogView(camera, strands);

  const squirrel = createSquirrel(strands);
  scene.add(squirrel.root);
  const einstein = createEinstein(strands);
  scene.add(einstein.root);
  const puff = createPuff(scene);

  let level = 0;
  const resize = () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, DETAIL[level].pixelRatio));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    shared.uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / canvas.height;
  };
  window.addEventListener("resize", resize);
  resize();

  const lowerDetail = createFrameWatch(() => {
    if (level === DETAIL.length - 1) return;
    level += 1;
    ground.setDensity(DETAIL[level].grass);
    resize();
  });

  canvas.addEventListener("webglcontextrestored", () => {
    baker.repeat();
    renderer.shadowMap.needsUpdate = true;
  });

  // Compile now, including what is hidden in the menu, not during the chase.
  renderer.compile(scene, camera);

  return {
    info: renderer.info,

    handleEvent(event) {
      if (event.type === "snap") dog.snap();
      if (event.type === "bump") einstein.snap();
      if (event.type === "catch") {
        puff.burst(event.x, config.yard.railHeight + config.squirrel.bodyHeight);
      }
    },

    // pose holds interpolated positions; yaw and pitch come straight from input
    // so that looking around never lags behind the mouse.
    draw(sim, pose, yaw, pitch, dt) {
      lowerDetail(dt);
      camera.position.set(pose.x, pose.y + config.murphy.eyeHeight, pose.z);
      camera.rotation.set(pitch, yaw, 0);
      shared.uTime.value += dt;
      shared.uDogs.value[0].set(pose.x, camera.position.y, pose.z, yaw);
      einstein.update(sim, pose, dt);
      ground.update(camera, yaw);
      dog.update(sim.murphy, dt);
      squirrel.update(sim, pose.squirrelX, config, dt);
      puff.update(dt);
      renderer.render(scene, camera);
    },
  };
}

// Calls onSlow after about two seconds below 45 frames per second. Detail only
// ever goes down, so it cannot flicker between two levels.
function createFrameWatch(onSlow) {
  const LIMIT = 1 / 45;
  let average = 0;
  let watched = 0;
  return (dt) => {
    if (dt === 0) return;
    average += (dt - average) * 0.03;
    watched += dt;
    if (watched < 2 || average < LIMIT) return;
    onSlow();
    average = 0;
    watched = 0;
  };
}
