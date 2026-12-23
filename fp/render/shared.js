// Pieces used by more than one part of the scene.
import * as THREE from "../vendor/three.module.js";

// Towards the sun: behind Murphy's left shoulder when he faces the fence, so
// the planks and the squirrel are lit from the side he sees.
export const SUN = new THREE.Vector3(-9, 9, 9.5).normalize();

// One set of uniforms for every custom shader; render.js updates them.
export const shared = {
  uSun: { value: SUN },
  uTime: { value: 0 }, // stops while the game is paused
  // Murphy, then Einstein: eye x, eye height, eye z, yaw
  uDogs: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uPixel: { value: 0.001 }, // size of a pixel one metre away
};

// Repeatable scatter, so the yard looks the same on every load.
export function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

// Adds GLSL to a built-in material. vertex and fragment map the name of a
// Three.js shader chunk to code placed straight after it. Materials that share
// a key must share their code.
export function customize(material, { key, uniforms = {}, vertex = {}, fragment = {} }) {
  const inject = (source, parts) =>
    Object.entries(parts).reduce(
      (text, [chunk, code]) => text.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}\n`),
      source,
    );
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, uniforms);
    shader.vertexShader = inject(shader.vertexShader, vertex);
    shader.fragmentShader = inject(shader.fragmentShader, fragment);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// Replaces how a Lambert material takes direct light. The body sees n (normal),
// v (towards the eye), l (towards the sun) and light (colour, shadow included),
// and returns the diffuse light received.
export const directLight = (body) => /* glsl */ `
  vec3 receiveLight(vec3 n, vec3 v, vec3 l, vec3 light) { ${body} }
  void RE_Direct_Custom(const in IncidentLight directLight, const in vec3 position, const in vec3 normal,
      const in vec3 viewDir, const in vec3 coatNormal, const in LambertMaterial material,
      inout ReflectedLight reflectedLight) {
    reflectedLight.directDiffuse += receiveLight(normal, viewDir, directLight.direction, directLight.color)
      * BRDF_Lambert(material.diffuseColor);
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Custom`;

export const VALUE_NOISE = /* glsl */ `
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float valueNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f *= f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
      mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }`;

// Collects vertices for one merged geometry. Attribute sizes are given once;
// every vertex then supplies all of them, flat, in the same order.
export function createBuilder(sizes) {
  const data = Object.fromEntries(Object.keys(sizes).map((name) => [name, []]));
  const index = [];
  const builder = {
    count: 0,
    vertex(values) {
      for (const name in sizes) data[name].push(...values[name]);
      builder.count += 1;
      return builder.count - 1;
    },
    triangle(a, b, c) {
      index.push(a, b, c);
    },
    quad(a, b, c, d) {
      index.push(a, b, c, a, c, d);
    },
    build(geometry = new THREE.BufferGeometry()) {
      for (const [name, size] of Object.entries(sizes)) {
        geometry.setAttribute(name, new THREE.Float32BufferAttribute(data[name], size));
      }
      geometry.setIndex(index);
      return geometry;
    },
  };
  return builder;
}

export function linear(hex) {
  return new THREE.Color(hex).toArray();
}

export function mix(a, b, t) {
  return a.map((value, i) => value + (b[i] - value) * t);
}

export function smoothstep(from, to, x) {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}
