// The route as a texture, so vertex programs can place things in road coordinates.
import { DataTexture, RGBAFormat, FloatType, NearestFilter } from 'three';
import { LEN, at, heading } from '../track.js';
export function routeTexture() {
  const d = new Float32Array(1024 * 5 * 4); for (let i = 0; i <= LEN; i++) { const p = at(Math.min(i, LEN - 0.001)); d.set([p.x, p.y, p.z, heading(i)], i * 4); }
  const t = new DataTexture(d, 1024, 5, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; return t;
}
