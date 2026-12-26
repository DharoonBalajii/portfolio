// The dust of a blow: tiny slivers of glass that catch the light as they tumble, and one short flare where it was struck.
import { InstancedBufferGeometry, InstancedBufferAttribute, Mesh, Scene, ShaderMaterial, CustomBlending, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { splinterVert, splinterFrag } from './shaders.js';

const MOST = 110, { random, cos, sin, exp, min, PI } = Math;
export function createSplinters(quad, shared) {
  const geo = new InstancedBufferGeometry(), at = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4), look = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4), list = [], scene = new Scene();
  geo.setAttribute('position', quad.getAttribute('position')); geo.setIndex(quad.getIndex()); geo.setAttribute('iAt', at); geo.setAttribute('iLook', look);
  const mesh = new Mesh(geo, new ShaderMaterial({ vertexShader: splinterVert, fragmentShader: splinterFrag, uniforms: shared, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }));
  mesh.frustumCulled = false; scene.add(mesh);
  return {
    burst({ x, y, z, r, n, power }) {
      list.push({ flare: 1, x, y, z, vx: 0, vy: 0, vz: 0, size: r * (1.5 + power * 0.7), age: 0, life: 0.13 + power * 0.06, turn: random() * 6, w: 0, seed: random() });
      for (let i = 0; i < n && list.length < MOST; i++) {
        const a = random() * PI * 2, fast = (1.5 + random() ** 2 * 9) * power;
        list.push({ flare: 0, x: x + cos(a) * 0.25, y: y + sin(a) * 0.25, z, vx: cos(a) * fast, vy: sin(a) * fast + 1.6 * power, vz: (0.5 + random() * 6) * power, size: 0.03 + random() ** 2 * 0.1, age: 0, life: 0.5 + random() * 1.1, turn: random() * 6, w: (random() - 0.5) * 26, seed: random() });
      }
    },
    clear() { list.length = 0; },
    draw(renderer, camera, dt, real) {
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i], drag = exp(-dt * 1.5); if ((s.age += s.flare ? real : dt) > s.life) { list.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vx *= drag; s.vz *= drag; s.vy = s.vy * drag - (s.flare ? 0 : 15 * dt); s.turn += s.w * dt;
      }
      const n = min(MOST, list.length); if (!n) return;
      for (let i = 0; i < n; i++) { const s = list[i]; at.setXYZW(i, s.x, s.y, s.z, s.size); look.setXYZW(i, s.age / s.life, s.seed, s.turn, s.flare); }
      at.needsUpdate = look.needsUpdate = true; geo.instanceCount = n; renderer.render(scene, camera);
    },
    compile: (renderer, camera) => renderer.compileAsync(scene, camera),
  };
}
