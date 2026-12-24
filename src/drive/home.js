// The way back to the portfolio. The next page needs two pictures of this moment, one with the car and one without,
// where the camera stood, and the light. It opens on the first picture, lets the car out of the second, and the street closes behind it.
import { Matrix4, Mesh, Scene, WebGLRenderTarget, NearestFilter } from 'three';
import { pack, picture } from '../trip.js';
import { light as lighting } from './gl/common.js';

const breath = () => new Promise((r) => requestAnimationFrame(r)), short = (a) => [...a].map((x) => +x.toFixed(4));

/* the six sides of the reflection map next to each other, squeezed into eight bits */
const SIDES = /* glsl */`
uniform samplerCube uCube; uniform float uLod; out vec4 o;
void main() {
  float f = floor(uv.x * 6.); vec2 p = vec2(fract(uv.x * 6.), uv.y) * 2. - 1.;
  vec3 d = f < 1. ? vec3(1., -p.y, -p.x) : f < 2. ? vec3(-1., -p.y, p.x) : f < 3. ? vec3(p.x, 1., p.y) : f < 4. ? vec3(p.x, -1., -p.y) : f < 5. ? vec3(p.x, -p.y, 1.) : vec3(-p.x, -p.y, -1.);
  o = vec4(sqrt(sat(textureLod(uCube, d, uLod).rgb / 12.)), 1.);
}`;

const sides = (pipe) => pipe.pass('sides', SIDES, { uLod: { value: 0 } }), sunny = (pipe, car) => pipe.pass('shine', SHADE, { uAt: { value: car.pose.M } });
/** Prepares both measurements in the background, so nobody waits for them on the way out. */
export async function ready({ pipe, car }) {
  const s = new Scene(), t = new WebGLRenderTarget(1, 1, { depthBuffer: false }), was = pipe.r.getRenderTarget();
  for (const m of [sides(pipe), sunny(pipe, car)]) { const q = new Mesh(pipe.tri.geometry, m); q.frustumCulled = false; s.add(q); }
  pipe.r.setRenderTarget(t); const done = pipe.r.compileAsync(s, pipe.fsCam); pipe.r.setRenderTarget(was); await done; t.dispose();
}

/** The light around the car as the game measures it, small enough to hand over: sky, sun, and what the paint reflects. */
export function light({ U, car, look, pipe }, size = 128) {
  const N = pipe.cube.width, n = Math.min(size, N), t = new WebGLRenderTarget(n * 6, n, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }), px = new Uint8Array(n * n * 24);
  pipe.draw(sides(pipe), t, { uLod: Math.log2(N / n) }); pipe.r.readRenderTargetPixels(t, 0, 0, n * 6, n, px); pipe.r.setRenderTarget(null); t.dispose();
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = n * 6; c.height = n; g.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), n * 6, n), 0, 0);
  const m = car.pose.M.elements;
  return { sides: c.toDataURL('image/webp', 0.9), blur: +Math.log2(n / N).toFixed(3), sky: short(U.uSH.value.flatMap((v) => v.toArray())), sun: short(U.uSun.value), sunlight: short(U.uSunCol.value), exposure: +look.exposure.toFixed(4), turn: short([0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => m[i])), lamps: short(car.fx) };
}

/* two dozen points inside the place where the car stood: how many of them does the sun reach? */
const SHADE = /* glsl */`${lighting}
uniform mat4 uAt; out vec4 o;
void main() {
  float s = 0.; for (int i = 0; i < 24; i++) s += shadowAt((uAt * vec4(float(i % 3) - 1., .45 + .45 * float(i / 12), (float(i / 3 % 4) - 1.5) * 1.3, 1.)).xyz, vec3(0., 1., 0.), vec2(i, i * 7));
  o = vec4(s / 24.);
}`;
/** From 0, in the shadow of a building, to 1, in full sun. Asked once the car is gone, or it would stand in its own shadow. */
function shine({ car, pipe }) {
  const t = new WebGLRenderTarget(1, 1, { depthBuffer: false }), px = new Uint8Array(4);
  pipe.draw(sunny(pipe, car), t, {}); pipe.r.readRenderTargetPixels(t, 0, 0, 1, 1, px); pipe.r.setRenderTarget(null); t.dispose(); return +(px[0] / 255).toFixed(3);
}

/** cover: shows a picture over the canvas while the car is taken out of the scene behind it. */
export async function leave(engine, game, cover) {
  const { cam, car, canvas, scene, shadow } = engine;
  game.draw();
  const o = { still: picture(canvas), view: new Matrix4().multiplyMatrices(cam.matrixWorldInverse, car.pose.M).toArray(), fov: cam.fov };
  await cover(o.still);
  o.light = light(engine);
  scene.remove(car.root); shadow.remove(car.shadow); car.shadow = {}; engine.fx.trail.ev.clear(); // the ribbons of light belong to the car
  // a dozen frames are enough for the image to settle; a slow machine gets fewer
  for (let i = 0, end = performance.now() + 380; i < 14; i++) {
    game.cut = i === 0; game.rig.cut = false; game.draw();
    if (i === 13 || performance.now() > end) { o.empty = picture(canvas); break; }
    await breath();
  }
  o.light.shine = shine(engine); pack('out', o);
}
