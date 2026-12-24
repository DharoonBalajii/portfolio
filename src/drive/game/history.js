// Everything that is simulated is also written down, sixty times a second of world time, so it can run backwards.
import { ROW } from './car.js';
export const FRONT = ROW, BALL = ROW + 1, N = ROW + 6;   // then: the break's position, the ball (s, d, h, roll, live)
export class History {
  constructor() { this.cap = 60 * 60 * 6; this.t = new Float64Array(this.cap); this.d = new Float32Array(this.cap * N); this.n = 0; this.tmp = new Float32Array(N); }
  clear() { this.n = 0; }
  push(T, car, front, ball) { if (this.n && T <= this.t[this.n - 1] + 1e-6) return; if (this.n && T - this.t[this.n - 1] < 1 / 130 && this.n > 1 && T - this.t[this.n - 2] < 1 / 65) this.n--; if (this.n >= this.cap) { for (let i = 0; i < this.cap / 2; i++) { this.t[i] = this.t[i * 2]; this.d.copyWithin(i * N, i * 2 * N, i * 2 * N + N); } this.n = this.cap / 2; } const i = this.n++; this.t[i] = T; car.row(this.d, i * N); const o = i * N; this.d[o + FRONT] = front; for (let k = 0; k < 5; k++) this.d[o + BALL + k] = ball[k]; }
  index(T) { let a = 0, b = this.n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.t[m] <= T) a = m; else b = m - 1; } return a; }
  /** The state at time T, blended between the two nearest rows. */
  at(T, out = this.tmp) { const i = this.index(T), j = Math.min(this.n - 1, i + 1), k = j > i ? Math.min(1, Math.max(0, (T - this.t[i]) / (this.t[j] - this.t[i]))) : 0, a = i * N, b = j * N, d = this.d; for (let q = 0; q < N; q++) out[q] = d[a + q] + (d[b + q] - d[a + q]) * k; return out; }
  /** Forget everything after T. */
  cut(T) { if (this.n) this.n = this.index(T) + 1; }
}
