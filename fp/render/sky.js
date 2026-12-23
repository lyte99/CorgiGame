import * as THREE from "../vendor/three.module.js";
import { SUN, shared } from "./shared.js";

export const HAZE = 0xbfd3e2; // the sky at the horizon, and distant things

export function addSky(scene, baker) {
  // Haze lifts the trees behind the fence, so that the squirrel stands out as
  // the darker shape and not by its colour alone.
  scene.fog = new THREE.FogExp2(HAZE, 0.023);

  // Cumulus on a flat layer overhead, seen in perspective. R is cover, G is how
  // much sun reaches that part of the cloud. Drawn in x, z directions so that it
  // has no seam: the texture is the sky dome seen from below.
  const clouds = baker.texture({
    width: 2048,
    mipmaps: false,
    wrap: THREE.ClampToEdgeWrapping,
    main: /* glsl */ `
      float cover(vec2 p) {
        vec2 warp = vec2(noise(p * 1.7, 3.0), noise(p * 1.7, 4.0)) * 0.35;
        float large = noise(p * 0.55 + 7.3, 11.0) * 0.62;
        float billow = 0.0, gain = 0.34;
        vec2 q = p * 1.35 + warp;
        for (int k = 0; k < 6; k++) {
          billow += gain * (0.36 - abs(noise(q, 20.0 + float(k))) * 1.25);
          q = q * 2.03 + 5.1; gain *= 0.5;
        }
        return large + billow;
      }
      void main() {
        vec2 d = vUv * 2.0 - 1.0;
        float r = length(d);
        // Radius to elevation, giving most of the texture to the low sky.
        float up = max(0.0, 1.0 - r);
        vec2 plane = d / max(r, 1e-4) * sqrt(1.0 - up * up) / (up + 0.14) * 1.5;
        float here = cover(plane);
        vec2 sun = normalize(vec2(${SUN.x.toFixed(4)}, ${SUN.z.toFixed(4)}));
        float thick = smoothstep(0.1, 0.5, here);
        float shade = max(0.0, cover(plane + sun * 0.09) - here + 0.02) * 3.6 + thick * 0.4;
        gl_FragColor = vec4(smoothstep(0.085, 0.24, here), clamp(1.0 - shade, 0.0, 1.0), 0.0, 1.0);
      }`,
  });

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uSun: shared.uSun, uClouds: { value: clouds }, uHaze: { value: new THREE.Color(HAZE) } },
      vertexShader: /* glsl */ `
        varying vec3 vDirection;
        void main() {
          vDirection = position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position.z = gl_Position.w; // behind everything
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uHaze;
        uniform sampler2D uClouds;
        varying vec3 vDirection;
        void main() {
          vec3 d = normalize(vDirection);
          float up = max(d.y, 0.0);
          float toSun = max(dot(d, uSun), 0.0);
          vec3 color = mix(vec3(0.5, 0.71, 0.95), vec3(0.09, 0.24, 0.62), 1.0 - exp(-up * 2.9));
          color += vec3(1.0, 0.86, 0.62) * (0.16 * pow(toSun, 6.0) + 0.5 * pow(toSun, 60.0));

          vec2 dome = normalize(d.xz + 1e-5) * (1.0 - up);
          vec2 cloud = texture2D(uClouds, dome * 0.5 + 0.5).rg;
          vec3 lit = mix(vec3(0.5, 0.59, 0.72), vec3(1.25, 1.2, 1.12), cloud.g);
          lit += vec3(0.5, 0.42, 0.3) * pow(toSun, 8.0);
          color = mix(color, lit, cloud.r * smoothstep(0.02, 0.16, up) * 0.95);
          color += vec3(30.0, 27.0, 20.0) * smoothstep(0.99955, 0.9998, toSun);

          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // Fog is mixed in after tone mapping, so the horizon has to be as well.
          vec3 haze = pow(uHaze, vec3(1.0 / 2.2));
          gl_FragColor.rgb = mix(haze, gl_FragColor.rgb, smoothstep(-0.02, 0.2, d.y));
        }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 1; // after the solid scene, so hidden sky costs nothing
  scene.add(sky);
}

export function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xc4d9fb, 0x7d7a52, 2.3));
  const sun = new THREE.DirectionalLight(0xffe3b8, 4.6);
  sun.position.copy(SUN).multiplyScalar(24);
  sun.target.position.set(0, 0, 5);
  sun.position.add(sun.target.position);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 11, bottom: -11, near: 1, far: 50 });
  sun.shadow.normalBias = 0.02;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 1.6;
  scene.add(sun, sun.target);
}
