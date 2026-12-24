// The drive between the two pages as one finished piece of sound per direction, mixed from the same parts as the game's.
import { R, LIST, rng, reverse } from './bake.js';
const { min, max, floor, exp, sin, cos, tan, tanh, abs, PI } = Math, RPM = [1500, 2700, 4300, 6200, 8400];
const make = (name) => LIST.find(([n]) => n === name)[1]();
/** Straight lines through [time, value] marks. */
const line = (m) => (t) => { let i = 0; while (i < m.length - 2 && t > m[i + 1][0]) i++; const [a, x] = m[i], [b, y] = m[i + 1]; return x + (y - x) * min(1, max(0, (t - a) / (b - a))); };

/** kind: 'away' from the parking place, 'past' the visitor's ear, 'home' backwards out of the street. contact: when it meets the glass. */
export function ride(kind, contact) {
  const T = contact, home = kind === 'home', past = kind === 'past', sec = home ? T + 1.75 : 1.78, n = floor(sec * R), out = [new Float32Array(n), new Float32Array(n)];
  const lay = (src, at, gain, { pan = 0, from = 0, long = 1e9, loop = false, shape = () => 1 } = {}) => {
    const w = [cos((pan + 1) * PI / 4) * 1.414, sin((pan + 1) * PI / 4) * 1.414], i0 = floor(at * R), L = src[0].length;
    out.forEach((o, k) => { const s = src[k % src.length], g = gain * w[k], N = min(n - i0, loop ? 1e9 : L - from, long * R); for (let i = max(0, -i0); i < N; i++) o[i0 + i] += s[(from + i) % L] * g * shape(i / R); });
  };

  /* the engine: five speeds of the same model, blended by revs */
  const revs = line(home ? [[0, 1900], [0.12, 5200], [0.35, 4300], [T - 0.05, 6400], [T + 0.25, 4400], [T + 0.62, 2000], [T + 1.2, 1500], [T + 1.7, 900]]
    : past ? [[0, 6600], [0.22, 7900], [T, 6900], [T + 0.12, 7800], [T + 0.18, 5600], [1.1, 7300], [1.25, 4600], [1.7, 1800]]
    : [[0, 1700], [0.14, 7700], [0.3, 6500], [T + 0.12, 7900], [T + 0.18, 5500], [1.1, 7300], [1.25, 4600], [1.7, 1800]]);
  const loud = line(home ? [[0, 0.08], [0.1, 0.3], [T - 0.05, 0.4], [T, 0.22], [T + 0.3, 0.42], [T + 0.7, 0.24], [T + 1.35, 0.13], [T + 1.7, 0]] : past ? [[0, 0.08], [0.2, 0.66], [T - 0.04, 0.42], [T, 0.24], [T + 0.3, 0.42], [T + 0.6, 0.3], [1.4, 0.15], [1.76, 0]] : [[0, 0.1], [0.12, 0.5], [T - 0.04, 0.54], [T, 0.28], [T + 0.3, 0.46], [T + 0.6, 0.32], [1.4, 0.15], [1.76, 0]]);
  const near = line(home ? [[0, 1500], [T - 0.1, 2600], [T + 0.1, 9000], [sec, 5000]] : past ? [[0, 2500], [0.2, 12000], [T, 9000], [1, 3200], [sec, 2000]] : [[0, 6000], [T, 10000], [1, 3200], [sec, 2000]]);
  const where = line(home ? [[0, -0.35], [T, -0.3], [T + 0.6, 0.05], [sec, 0]] : past ? [[0, 0.7], [0.22, 0.5], [T, -0.1], [sec, 0.15]] : [[0, 0], [T, -0.15], [sec, 0.15]]);
  const pitch = line(past ? [[0, 1.12], [0.14, 1.1], [0.3, 0.93], [sec, 0.93]] : [[0, 1], [sec, 1]]);
  const eng = RPM.map((_, i) => make('eng' + i)), pos = RPM.map(() => 0), low = [[0, 0], [0, 0]]; let g = 0.5;
  for (let i = 0; i < n; i++) {
    const t = i / R, f = revs(t) * pitch(t); let k = 0; while (k < 3 && f > RPM[k + 1]) k++;
    const m = min(1, max(0, Math.log(f / RPM[k]) / Math.log(RPM[k + 1] / RPM[k]))), w = [cos(m * PI / 2), sin(m * PI / 2)], x = [0, 0];
    for (let j = 0; j < 5; j++) { const s = eng[j], L = s[0].length; pos[j] = (pos[j] + f / RPM[j]) % L; if (j !== k && j !== k + 1) continue; const p = floor(pos[j]), fr = pos[j] - p, q = (p + 1) % L; for (const c of [0, 1]) x[c] += (s[c][p] + (s[c][q] - s[c][p]) * fr) * w[j - k]; }
    if (!(i & 31)) g = 1 - exp((-2 * PI * near(t)) / R); const v = loud(t) * 0.75, pn = where(t);
    for (const c of [0, 1]) { const z = low[c]; z[0] += (x[c] - z[0]) * g; z[1] += (z[0] - z[1]) * g; out[c][i] += z[1] * v * (c ? 1 + pn * 0.6 : 1 - pn * 0.6); }
  }

  /* tyres, the glass, the air */
  const tyre = make('squeal'), glass = [make('shatter0'), make('shatter1')], blow = make('impact0');
  if (kind === 'away') lay(tyre, 0.02, 0.34, { loop: true, long: 0.5, shape: line([[0, 0], [0.06, 1], [0.28, 0.8], [0.46, 0]]) });
  if (past) lay(make('pass0'), 0.02, 0.8, { pan: 0.4 });
  if (home) { lay(tyre, T + 0.22, 0.36, { loop: true, from: 9000, long: 0.62, shape: line([[0, 0], [0.07, 1], [0.36, 0.9], [0.6, 0]]) }); let p = 0; for (let i = 0; i < T * R; i++) { const t = i / R; p += (2 * PI * (260 + 620 * (t / T) ** 1.4)) / R; const s = (sin(p) + 0.4 * sin(p * 2.01)) * 0.05 * min(1, t * 6) * min(1, (T - t) * 14); out[0][i] += s; out[1][i] += s * 0.7; } } // the whine of a reverse gear
  lay(blow, T - 0.004, 0.75, { pan: -0.1 }); lay(glass[0], T, 1.2, { pan: -0.15 }); lay(glass[1], T + 0.055, 0.8, { pan: 0.25 });
  if (home) { // the pieces find their way back: the same glass, backwards and thinner, ending in one clean click as the pane closes
    const back = reverse(glass[1].map((o) => o.slice(0, floor(0.95 * R)))), end = T + 1.5; for (const o of back) { let y = 0; const a = tan((PI * 1800) / R) / (1 + tan((PI * 1800) / R)); for (let i = 0; i < o.length; i++) { y += (o[i] - y) * a * 2; o[i] -= y; } }
    lay(back, end - 0.95, 0.42, { shape: line([[0, 0], [0.2, 0.25], [0.95, 1]]) }); const r = rng(77), c = [new Float32Array(floor(0.24 * R))]; for (const [f, a] of [[3140, 1], [5210, 0.5], [7830, 0.3]]) for (let i = 0, q = r() * 6; i < c[0].length; i++) c[0][i] += sin((2 * PI * f * i) / R + q) * a * exp(-i / (0.035 * R)) * min(1, i / 40); lay(c, end, 0.12);
  }
  let top = 0; for (const o of out) for (let i = 0; i < n; i++) { o[i] = tanh(o[i] * 1.15); const e = min(1, i / 90, (n - i) / (0.05 * R)); o[i] *= e; top = max(top, abs(o[i])); }
  for (const o of out) for (let i = 0; i < n; i++) o[i] *= 0.92 / top; return out;
}
