// The route. Everything in the world is placed in road coordinates:
// s metres along the road, d metres to the right of the centre line, h metres above it.
// World axes: y up. At heading 0 the road runs along +z and "right" is -x.
import { Vector3 } from 'three';

export const LEN = 4900;          // metres modelled
export const FINISH = 4260;       // the break stops here
export const PARK = 4470;         // where the car comes to rest
export const START = 46;
export const GAP = [2946, 3004];  // the missing stretch of bridge
export const CITY_END = 2905, PORT = [3004, 3720], COAST = 3720;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// [from, to, degrees to the right]
const TURNS = [[260, 480, 30], [500, 640, -12], [700, 840, 12], [880, 1080, 35], [1400, 1620, -25], [2050, 2350, 30], [2480, 2660, 42], [3180, 3400, -28], [3700, 3880, 46]];
// [s, height]; the sea is at 0
const HILLS = [[-200, 15], [0, 15], [320, 14.5], [700, 11], [1080, 10], [1400, 17], [1700, 30], [1950, 40], [2040, 39.5], [2160, 33], [2480, 14], [2660, 9.5], [2800, 9], [2900, 9.6], [2946, 14.4], [3004, 9.2], [3090, 6.2], [3220, 5.2], [3700, 5], [3900, 2.9], [4100, 2.5], [5100, 2.5]];

/** Half width of the island where the road forks round the Gitpath landmark. */
export const island = (s) => 9.5 * smooth(478, 556, s) * (1 - smooth(668, 752, s));
/** Half width of each carriageway. */
export const half = (s) => s < CITY_END ? 8.4 - 0.6 * smooth(470, 560, s) * (1 - smooth(668, 752, s)) : s < PORT[0] ? 7.2 : s < 3760 ? 8.6 : 6.4;
/** Outer edge of the tarmac. */
export const edge = (s) => island(s) + half(s);
/** Pavement width beyond the kerb. */
export const walk = (s) => s < 2700 ? 4.6 : s < CITY_END ? 4.6 - 2.6 * smooth(2700, 2790, s) : s < 3060 ? 0.9 : s < 3760 ? 1.6 : 0.8;
export const CROSS = [236, 436, 862, 1110, 1330, 1636, 1838, 2206, 2408, 2622];   // side streets
export const crossAt = (s, w = 8) => CROSS.some((c) => Math.abs(c - s) < w);

function hillFn() {
  const n = HILLS.length, m = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const h0 = HILLS[i][0] - HILLS[i - 1][0], h1 = HILLS[i + 1][0] - HILLS[i][0], d0 = (HILLS[i][1] - HILLS[i - 1][1]) / h0, d1 = (HILLS[i + 1][1] - HILLS[i][1]) / h1;
    m[i] = d0 * d1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
  }
  const lipIn = HILLS.findIndex((h) => h[0] === GAP[0]); m[lipIn] = 0.14; m[lipIn + 1] = -0.05;   // the broken deck kicks upwards
  return (s) => {
    let i = 0; while (i < n - 2 && HILLS[i + 1][0] <= s) i++;
    const h = HILLS[i + 1][0] - HILLS[i][0], t = clamp((s - HILLS[i][0]) / h), a = 1 - t;
    return HILLS[i][1] * (1 + 2 * t) * a * a + h * m[i] * t * a * a + HILLS[i + 1][1] * t * t * (3 - 2 * t) + h * m[i + 1] * t * t * (t - 1);
  };
}
export const hill = hillFn();
const angleAt = (s) => { let a = 0; for (const [p, q, deg] of TURNS) a += deg * smooth(p, q, s); return (a * Math.PI) / 180; };

const N = LEN + 1, X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N), ANG = new Float64Array(N);
for (let i = 0; i < N; i++) {
  ANG[i] = angleAt(i); Y[i] = hill(i);
  if (i) { const a = angleAt(i - 0.5); X[i] = X[i - 1] - Math.sin(a); Z[i] = Z[i - 1] + Math.cos(a); }
}
const idx = (s) => { const c = clamp(s, 0, LEN - 0.001), i = Math.floor(c); return [i, c - i, s - c]; };
export const heading = (s) => { const [i, f] = idx(s); return ANG[i] + (ANG[i + 1] - ANG[i]) * f; };
export const curvature = (s) => { const [i] = idx(s); return ANG[i + 1] - ANG[i]; };   // radians per metre, + is right
export const height = (s) => { const [i, f] = idx(s); return Y[i] + (Y[i + 1] - Y[i]) * f; };
export const grade = (s) => { const [i] = idx(s); const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 2); return (Y[b] - Y[a]) / (b - a); };

/** World position of a road coordinate. */
export function at(s, d = 0, h = 0, out = new Vector3()) {
  const [i, f, over] = idx(s), a = ANG[i] + (ANG[i + 1] - ANG[i]) * f, sn = Math.sin(a), cs = Math.cos(a);
  return out.set(X[i] + (X[i + 1] - X[i]) * f - cs * d - sn * over, Y[i] + (Y[i + 1] - Y[i]) * f + h, Z[i] + (Z[i + 1] - Z[i]) * f - sn * d + cs * over);
}
export const forward = (s, out = new Vector3()) => { const a = heading(s); return out.set(-Math.sin(a), 0, Math.cos(a)); };
export const rightOf = (s, out = new Vector3()) => { const a = heading(s); return out.set(-Math.cos(a), 0, -Math.sin(a)); };
/** Yaw for an object whose own forward is +z. */
export const yaw = (s) => -heading(s);

/** Nearest road coordinate to a world point, starting from a guess. */
export function locate(x, z, guess) {
  let s = guess, d = 0;
  for (let k = 0; k < 4; k++) {
    const [i, f] = idx(s), a = ANG[i] + (ANG[i + 1] - ANG[i]) * f, sn = Math.sin(a), cs = Math.cos(a);
    const dx = x - (X[i] + (X[i + 1] - X[i]) * f), dz = z - (Z[i] + (Z[i + 1] - Z[i]) * f);
    d = -cs * dx - sn * dz; s = clamp(s + (-sn * dx + cs * dz) / Math.max(0.3, 1 - (ANG[i + 1] - ANG[i]) * d), 0, LEN - 1);
  }
  return [s, d];
}

export function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const onBridge = (s) => s > CITY_END - 20 && s < PORT[0] + 40;
export const inGap = (s) => s > GAP[0] && s < GAP[1];
