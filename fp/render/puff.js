// Tufts of fur that fly when Murphy makes a catch.
import * as THREE from "../vendor/three.module.js";

const COUNT = 26;
const LIFE = 0.7;

export function createPuff(scene) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uFade: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      varying float vSeed;
      void main() {
        vAt = uv * 2.0 - 1.0;
        vSeed = float(gl_InstanceID);
        vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        centre.xy += mat2(instanceMatrix) * position.xy;
        gl_Position = projectionMatrix * centre;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying vec2 vAt;
      varying float vSeed;
      void main() {
        // A few curved hairs fanning out from one end.
        float x = vAt.x * 0.5 + 0.5;
        float hairs = 0.0;
        for (int k = 0; k < 9; k++) {
          float spread = float(k) - 4.0 + 0.6 * sin(vSeed * 5.0 + float(k) * 9.0);
          float curve = spread * 0.12 * x + 0.5 * x * x * sin(vSeed) - 0.2;
          float thin = 0.07 * (1.1 - x);
          hairs = max(hairs, (1.0 - smoothstep(thin * 0.4, thin, abs(vAt.y - curve))) * step(0.02, x));
        }
        vec3 color = mix(vec3(0.8, 0.6, 0.38), vec3(0.42, 0.15, 0.05), fract(vSeed * 0.618));
        gl_FragColor = vec4(color, hairs * uFade * smoothstep(1.0, 0.8, x));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const cloud = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, COUNT);
  cloud.frustumCulled = false;
  cloud.visible = false;
  scene.add(cloud);
  const bits = Array.from({ length: COUNT }, (_, i) => ({
    p: new THREE.Vector3(), v: new THREE.Vector3(), spin: (i % 5) - 2, size: 0.035 + (i % 7) * 0.006,
  }));
  const dummy = new THREE.Object3D();
  let life = 0;
  return {
    burst(x, y) {
      life = LIFE;
      for (const { p, v } of bits) {
        p.set(x, y, 0.05);
        v.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() * 0.8 - 0.2).multiplyScalar(4.2);
      }
    },
    update(dt) {
      life = Math.max(0, life - dt);
      cloud.visible = life > 0;
      if (!cloud.visible) return;
      material.uniforms.uFade.value = Math.min(1, (life / LIFE) * 1.6);
      const drag = Math.exp(-dt * 4.5); // fluff stops quickly, then drifts down
      for (let i = 0; i < COUNT; i += 1) {
        const { p, v, spin, size } = bits[i];
        v.multiplyScalar(drag);
        v.y -= 1.4 * dt;
        p.addScaledVector(v, dt);
        dummy.position.copy(p);
        dummy.rotation.z = i + spin * life * 3;
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        cloud.setMatrixAt(i, dummy.matrix);
      }
      cloud.instanceMatrix.needsUpdate = true;
    },
  };
}
