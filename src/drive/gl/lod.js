// Lighter copies of the baked models, made while loading: corners closer together than `cell` metres become one.
import { BufferGeometry, BufferAttribute } from 'three';

/** For the eye, faces that look different ways keep their own corners, so edges stay hard. For shadows only the shape counts. */
export function thin(geo, cell, shadow = false) {
  const P = geo.getAttribute('position'), N = geo.getAttribute('normal'), A = geo.getAttribute('aux'), I = geo.index.array, n = P.count, spot = new Map(), at = new Int32Array(n), kind = new Map(), to = new Uint32Array(n), Q = new Float32Array(n * 3), k = 1 / cell;
  for (let i = 0; i < n; i++) {
    const q = `${Math.round(P.getX(i) * k)},${Math.round(P.getY(i) * k)},${Math.round(P.getZ(i) * k)}`; let c = spot.get(q); if (c === undefined) spot.set(q, (c = i)); at[i] = c; Q[i * 3] = P.getX(c); Q[i * 3 + 1] = P.getY(c); Q[i * 3 + 2] = P.getZ(c);
    if (shadow) { to[i] = c; continue; } const f = `${c},${Math.round(N.getX(i) * 1.5)},${Math.round(N.getY(i) * 1.5)},${Math.round(N.getZ(i) * 1.5)},${A.getY(i)}`; let r = kind.get(f); if (r === undefined) kind.set(f, (r = i)); to[i] = r;
  }
  const out = new (n < 65536 ? Uint16Array : Uint32Array)(I.length); let m = 0;
  for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2]; if (at[a] === at[b] || at[b] === at[c] || at[a] === at[c]) continue; out[m++] = to[a]; out[m++] = to[b]; out[m++] = to[c]; }
  const g = new BufferGeometry(); for (const key of Object.keys(geo.attributes)) g.setAttribute(key, geo.getAttribute(key)); g.setAttribute('position', new BufferAttribute(Q, 3)); g.setIndex(new BufferAttribute(out.slice(0, m), 1)); g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere; return g;
}
