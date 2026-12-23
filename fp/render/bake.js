// Procedural textures, drawn once on the GPU. That takes milliseconds where the
// same noise in JavaScript would take seconds.
import * as THREE from "../vendor/three.module.js";

// Integer hashing, so every GPU draws the same yard.
const NOISE = /* glsl */ `
  uvec3 pcg(uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return v;
  }
  vec3 rand3(vec2 cell, float seed) {
    return vec3(pcg(uvec3(ivec3(cell, seed))) >> 8u) / 16777215.0;
  }
  float slope(vec2 cell, vec2 offset, float seed) {
    float a = rand3(cell, seed).x * 6.2831853;
    return dot(vec2(cos(a), sin(a)), offset);
  }
  // Gradient noise, about -0.7 to 0.7, repeating every "period" cells.
  float noise(vec2 p, vec2 period, float seed) {
    vec2 i = floor(p), f = p - i;
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 a = mod(i, period), b = mod(i + 1.0, period);
    return mix(
      mix(slope(a, f, seed), slope(vec2(b.x, a.y), f - vec2(1, 0), seed), u.x),
      mix(slope(vec2(a.x, b.y), f - vec2(0, 1), seed), slope(b, f - 1.0, seed), u.x), u.y);
  }
  float noise(vec2 p, float seed) { return noise(p, vec2(65536.0), seed); }
  float fbm(vec2 p, float period, int octaves, float seed) {
    float sum = 0.0, gain = 0.5;
    for (int k = 0; k < octaves; k++) {
      sum += gain * noise(p, vec2(period), seed + float(k));
      p *= 2.0; period *= 2.0; gain *= 0.5;
    }
    return sum;
  }`;

export function createBaker(renderer) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const jobs = [];

  const shader = (main, uniforms) =>
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `varying vec2 vUv;\n${NOISE}\n${main}`,
    });

  const target = (width, height, options) =>
    new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, ...options });

  const paint = (material, output) => {
    quad.material = material;
    renderer.setRenderTarget(output);
    renderer.render(quad, camera);
    renderer.setRenderTarget(null);
  };

  const add = (job) => {
    jobs.push(job);
    job();
  };

  return {
    // main writes gl_FragColor from vUv. color marks RGB as colour, not data;
    // slanted asks for sharper (and dearer) sampling at shallow angles.
    texture({ width, height = width, main, color = false, mipmaps = true, slanted = true, wrap = THREE.RepeatWrapping }) {
      const output = target(width, height, {
        colorSpace: color ? THREE.SRGBColorSpace : THREE.NoColorSpace,
        generateMipmaps: mipmaps,
        minFilter: mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
        wrapS: wrap,
        wrapT: wrap,
        anisotropy: mipmaps && slanted ? anisotropy : 1,
      });
      const material = shader(main, {});
      add(() => paint(material, output));
      return output.texture;
    },

    // For surfaces with relief: main defines vec3 surface(vec2 uv), returning
    // two data channels and a height in metres. The result keeps the channels in
    // RG and the slope of the surface in BA. size is the texture's extent in metres.
    relief({ width, height, size, main }) {
      const output = target(width, height, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        anisotropy,
      });
      const raw = shader(`${main}
        void main() {
          vec3 s = surface(vUv);
          float h = clamp(s.z * 100.0 + 0.5, 0.0, 1.0) * 255.0; // split over two bytes
          gl_FragColor = vec4(s.xy, floor(h) / 255.0, fract(h));
        }`, {});
      const uniforms = { uRaw: { value: null }, uTexel: { value: new THREE.Vector2(size[0] / width, size[1] / height) } };
      const pack = shader(`
        uniform sampler2D uRaw;
        uniform vec2 uTexel;
        float level(ivec2 offset) {
          ivec2 last = textureSize(uRaw, 0) - 1;
          vec4 t = texelFetch(uRaw, clamp(ivec2(gl_FragCoord.xy) + offset, ivec2(0), last), 0);
          return (t.b + t.a / 255.0) / 100.0;
        }
        void main() {
          vec2 slope = vec2(level(ivec2(1, 0)) - level(ivec2(-1, 0)), level(ivec2(0, 1)) - level(ivec2(0, -1)))
            / (2.0 * uTexel);
          gl_FragColor = vec4(texelFetch(uRaw, ivec2(gl_FragCoord.xy), 0).rg, 0.5 - 0.5 * clamp(slope, -1.0, 1.0));
        }`, uniforms);
      add(() => {
        const temporary = target(width, height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        paint(raw, temporary);
        uniforms.uRaw.value = temporary.texture;
        paint(pack, output);
        temporary.dispose();
      });
      return output.texture;
    },

    // Render targets do not survive a lost WebGL context, unlike other textures.
    repeat() {
      jobs.forEach((job) => job());
    },
  };
}
