// The way back. The whole flight is laid out before it starts: a lane through the standing city that touches nothing, and a timetable that never stops.
import { smooth, lerp, START, FINISH } from '../track.js';
import { MARKS } from '../world/glass.js';
import { FRONT, BALL, N } from './history.js';
import { STEP, SIDE, HIGH } from './lane.js';

const PACE = 122, LEAD = 50, BEHIND = 36, LONGEST = 78, HZ = 60;   // metres a second; metres ahead of the break; metres behind the ball; seconds at most; steps a second
const blur = (a, n, r) => { const out = new Float64Array(n); let sum = 0; for (let i = -r; i <= r; i++) sum += a[Math.min(n - 1, Math.max(0, i))]; for (let i = 0; i < n; i++) { out[i] = sum / (2 * r + 1); sum += a[Math.min(n - 1, i + r + 1)] - a[Math.max(0, i - r)]; } return out; };
/** The largest value within r places. */
const peak = (a, n, r) => { const out = new Float64Array(n), q = []; let k = 0; for (let i = 0; i < n + r; i++) { if (i < n) { while (q.length > k && a[q[q.length - 1]] <= a[i]) q.pop(); q.push(i); } if (i >= r) { while (q[k] < i - 2 * r) k++; out[i - r] = a[q[k]]; } } return out; };
/** A smooth line through the numbers of a list. */
const through = (a, x) => { const n = a.length; x = Math.min(n - 2.001, Math.max(1, x)); const i = Math.floor(x), t = x - i, p = a[i - 1], q = a[i], r = a[i + 1], w = a[Math.min(n - 1, i + 2)]; return q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - w + t * (3 * (q - r) + w - p))); };

export class Flight {
  /** Where the lane is at s: [d, h]. */
  over(s) { return [through(SIDE, s / STEP) / 20, through(HIGH, s / STEP) / 20]; }
  /** The timetable for this run, from the world time TS back to the start. Returns how many seconds it takes. */
  plan(log, TS) {
    const T0 = this.T0 = log.t[0], n = Math.max(3, Math.ceil((TS - T0) * HZ) + 1), h = (TS - T0) / (n - 1), at = new Float64Array(n); let c = new Float64Array(n), top = 0;
    // how far along the camera has to be at least: ahead of the break, behind the ball for as long as that is down on the road, and near the start behind the car
    for (let i = 0; i < n; i++) { const o = log.at(T0 + i * h), s = at[i] = o[14], ball = o[BALL + 4] > 0.4 && o[BALL + 2] < 32 ? o[BALL] + BEHIND : 0; top = c[i] = Math.max(top, ball, o[FRONT] + LEAD, s < 900 ? s + lerp(12, -8, smooth(START, 420, s)) : 0); }
    for (let i = n - 2; i >= 0; i--) c[i] = Math.max(c[i], c[i + 1] - 150 * h); c = blur(blur(peak(c, n, 24), n, 12), n, 12);
    // how long each step takes: a steady pace over the ground, time never at a crawl whatever the car did, and the last slide slowly enough to be seen
    let step = new Float64Array(n); for (let i = 0; i < n - 1; i++) { const dc = c[i + 1] - c[i]; let v = PACE * lerp(0.2, 1, smooth(START, 420, c[i])) * lerp(1, 0.3, smooth(4180, 4340, c[i])); for (const m of MARKS) v *= 1 - 0.42 * smooth(170, 60, Math.abs(c[i] + 25 - m.s)); step[i] = Math.max(dc / v, h / Math.min(lerp(6, 3, smooth(8, 40, dc / h)), lerp(6, 1.5, smooth(FINISH - 60, FINISH + 120, at[i])))); }
    step[n - 1] = step[n - 2]; step = blur(blur(step, n, 26), n, 26); const way = new Float64Array(n); for (let i = n - 2; i >= 0; i--) way[i] = way[i + 1] + (step[i] + step[i + 1]) / 2; const k = Math.min(1, LONGEST / way[0]), len = way[0] * k, m = Math.ceil(len * HZ) + 1;
    // the same thing read off sixty times a second of the flight, rounded once more so that no change of pace is felt
    let T = new Float64Array(m), S = new Float64Array(m); for (let j = 0, i = n - 1; j < m; j++) { const x = (j / (m - 1)) * way[0]; while (i > 1 && way[i - 1] < x) i--; const u = Math.min(1, Math.max(0, (x - way[i]) / Math.max(1e-9, way[i - 1] - way[i]))); T[j] = T0 + (i - u) * h; S[j] = lerp(c[i], c[i - 1], u); }
    this.T = blur(blur(T, m, 18), m, 18); this.S = blur(blur(S, m, 24), m, 24); this.m = m; this.len = len; return len;
  }
  /** World time x seconds into the flight; s is then how far along the camera is. */
  look(x) { const j = Math.min(1, Math.max(0, x / this.len)) * (this.m - 1), i = Math.min(this.m - 2, Math.floor(j)), t = j - i; this.s = lerp(this.S[i], this.S[i + 1], t); return x >= this.len ? this.T0 : lerp(this.T[i], this.T[i + 1], t); }
}
