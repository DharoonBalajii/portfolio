// The heads-up display: a string of six pearls whose thread snaps behind you, and the dash.
import { FINISH } from '../track.js';
import { FRONT } from '../game/history.js';
const $ = (s) => document.querySelector(s), clamp = (v) => Math.min(1, Math.max(0, v)), hash = (k) => { const x = Math.sin(k * 91.7) * 43758.5; return x - Math.floor(x); };
const ARROW = { left: '<svg viewBox="0 0 24 24"><path d="M14 5l-7 7 7 7M7 12h13"/></svg>', right: '<svg viewBox="0 0 24 24"><path d="M10 5l7 7-7 7M17 12H4"/></svg>' };

export class Hud {
  constructor(list) {
    this.at = Array.from({ length: 6 }, (_, i) => { const L = list.filter((q) => q.big === i + 1); return L.reduce((a, q) => a + q.s, 0) / L.length; }); this.pop = new Float32Array(6); this.had = new Set(); this.kmh = 0; this.next = 0;
    this.a = $('#string'); this.b = $('#dash'); this.toast = $('#toast'); this.warn = $('#hurry'); this.how = ''; this.late = 0; const css = getComputedStyle(document.documentElement), c = (n) => css.getPropertyValue(n).trim(); this.ink = c('--color-light'); this.deep = c('--color-deep'); this.coral = c('--color-coral'); this.ember = c('--color-ember'); this.pearl = ['a', 'b', 'c', 'd'].map((k) => c('--pearl-' + k)); this.fit();
  }
  fit() {
    const k = this.k = Math.min(2, devicePixelRatio || 1); for (const el of [this.a, this.b]) { const w = el.clientWidth, h = el.clientHeight; el.width = Math.round(w * k); el.height = Math.round(h * k); } this.w = this.a.clientWidth; this.u = this.b.clientWidth / 320;
    const R = Math.ceil(26 * k), s = this.sprite = document.createElement('canvas'); s.width = s.height = R * 2; const g = s.getContext('2d'), f = g.createRadialGradient(R * 0.68, R * 0.56, 0, R, R, R); this.pearl.forEach((x, i) => f.addColorStop([0, 0.42, 0.76, 1][i], x)); g.fillStyle = f; g.beginPath(); g.arc(R, R, R - 1, 0, 7); g.fill();
    const F = 104 * this.u * k, cw = this.cw = Math.ceil(F * 0.60), ch = this.ch = Math.ceil(F * 1.1), d = this.digits = document.createElement('canvas'); this.cs = Math.ceil(cw * 1.5); d.width = this.cs * 10; d.height = ch; const q = d.getContext('2d'); q.font = `${F}px Gloock`; q.textAlign = 'center'; q.textBaseline = 'alphabetic'; q.fillStyle = this.ink; q.shadowColor = this.deep; q.shadowBlur = 10 * k; for (let i = 0; i < 10; i++) q.fillText(String(i), this.cs * (i + 0.5), ch * 0.84);
  }
  /** A line of text under the string, with an arrow if it is about where to go. */
  say(text, way) { const t = this.toast; t.textContent = text; if (way) t.insertAdjacentHTML(way === 'left' ? 'afterbegin' : 'beforeend', ARROW[way]); t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); }
  hush() { this.toast.classList.remove('on'); this.hurry(false); }
  /** The warning that only boosting helps now. It stays up until the car is boosting or out of danger. */
  hurry(on, used) {
    if (on && this.how !== used) { this.how = used; this.warn.innerHTML = used === 'touch' ? 'Hold <b>Boost</b> or you will not make it' : `Hold <kbd>${used === 'pad' ? 'A' : 'Shift'}</kbd> or you will not make it`; }
    if (on !== this.up) { this.up = on; if (!on) { this.warn.textContent = this.how = ''; } this.warn.classList.toggle('on', on); document.body.classList.toggle('hurry', on); }
  }
  under(c, w, a = 1) { c.globalAlpha = 0.4 * a; c.strokeStyle = this.deep; c.lineWidth = w; c.stroke(); c.globalAlpha = 1; }
  bead(c, x, y, r, a = 1) { c.globalAlpha = a; c.drawImage(this.sprite, x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; }
  draw(g, now, dt) { for (let i = 0; i < 6; i++) { const has = g.dir.got.has(i) || (g.last && g.state === 'rebuild' && g.last.got.includes(i)); if (has && !this.had.has(i)) { this.had.add(i); this.pop[i] = 1; } else if (!has) this.had.delete(i); this.pop[i] = Math.max(0, this.pop[i] - dt * 1.6); } if (now < this.next) return; this.next = now + 30; this.line(g, now / 1000); if (g.state !== 'finish' && g.state !== 'rebuild') this.board(g); }
  line(g, t) {
    const c = this.a.getContext('2d'), k = this.k, W = this.w, pad = 16, end = W - pad - 16, X = (s) => pad + (end - pad) * clamp(s / FINISH), front = g.row[FRONT], me = g.row[14], P = this.at.map(X), near = clamp(1 - (g.near - 26) / 40) * (g.state === 'run' ? 1 : 0), y0 = 22;
    const sag = (x) => { const L = [pad, ...P, end]; let i = 0; while (i < L.length - 2 && x > L[i + 1]) i++; const u = clamp((x - L[i]) / (L[i + 1] - L[i])); return y0 + 4 * u * (1 - u) * Math.min(6, (L[i + 1] - L[i]) * 0.07); };
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, 60); c.lineCap = 'round'; const xf = front > 0 ? X(front) : pad; c.beginPath(); for (let x = xf; x <= end; x += 4) x === xf ? c.moveTo(x, sag(x)) : c.lineTo(x, sag(x)); c.lineTo(end, sag(end)); this.under(c, 6); c.strokeStyle = near > 0.4 && t % 0.3 < 0.15 ? this.coral : this.ink; c.lineWidth = 2; c.stroke();
    // what has already gone: loose ends of thread
    if (front > 0) { c.strokeStyle = this.coral; for (let i = 0; i < 9; i++) { const x = pad + (Math.floor((xf - pad) / 8) - i) * 8; if (x < pad - 4) break; const f = clamp((xf - x) / 62), a = (hash(Math.round(x)) - 0.5) * 5 * f; c.globalAlpha = 1 - f; c.save(); c.translate(x + 3, sag(x) + f * f * 26); c.rotate(a); c.beginPath(); c.moveTo(-3, 0); c.lineTo(3, 0); c.stroke(); c.restore(); } c.globalAlpha = 1; c.strokeStyle = this.coral; c.lineWidth = 2; c.beginPath(); const j = (n) => (hash(Math.floor(t * 18) + n) - 0.5) * 4; c.moveTo(xf - 2 + j(1), y0 - 9); c.lineTo(xf + 3 + j(2), y0 - 3); c.lineTo(xf - 3 + j(3), y0 + 3); c.lineTo(xf + 2 + j(4), y0 + 9); c.stroke(); }
    P.forEach((x, i) => { const y = y0, has = this.had.has(i), p = this.pop[i]; if (has) { if (p > 0) { c.globalAlpha = p; c.strokeStyle = this.ink; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 8 + (1 - p) * 20, 0, 7); c.stroke(); c.globalAlpha = 1; } this.bead(c, x, y, 8 + 5 * p); } else { const f = clamp((front - this.at[i]) / 260); if (f >= 1) return; c.globalAlpha = 1 - f; c.fillStyle = this.deep; c.strokeStyle = this.ink; c.lineWidth = 2; c.beginPath(); c.arc(x, y + f * f * 28, 6.5, 0, 7); c.fill(); this.under(c, 5, 1 - f); c.globalAlpha = 1 - f; c.strokeStyle = this.ink; c.lineWidth = 2; c.stroke(); c.globalAlpha = 1; } });
    c.fillStyle = this.ink; c.beginPath(); const L = end + 9; c.moveTo(L - 4.5, y0 + 9); c.lineTo(L - 2.8, y0 - 8); c.lineTo(L + 2.8, y0 - 8); c.lineTo(L + 4.5, y0 + 9); c.fill(); c.fillStyle = this.ember; c.fillRect(L - 3.6, y0 - 1, 7.2, 4); c.fillRect(L - 2.6, y0 - 12, 5.2, 4);
    const x = X(me), y = sag(x); c.fillStyle = this.ember; c.strokeStyle = this.ink; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 9, y); c.lineTo(x - 5, y - 6); c.lineTo(x - 2, y); c.lineTo(x - 5, y + 6); c.closePath(); this.under(c, 6); c.strokeStyle = this.ink; c.lineWidth = 2; c.stroke(); c.fill();
  }
  board(g) {
    const c = this.b.getContext('2d'), k = this.k * this.u, car = g.car; c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, 320, 184); const rw = g.state === 'rewind'; this.kmh += ((rw ? g.row[13] : car.v) * 3.6 - this.kmh) * 0.5; const n = String(Math.max(0, Math.round(this.kmh)));
    for (let i = 0; i < 24; i++) { const h = 7 + i * 0.55, x = 58 + i * 8.6, on = i / 24 < car.rpm; c.globalAlpha = on ? 1 : 0.28; c.fillStyle = i > 19 ? this.coral : this.ink; c.beginPath(); c.moveTo(x, 34); c.lineTo(x + 4.6, 34); c.lineTo(x + 6.4, 34 - h); c.lineTo(x + 1.8, 34 - h); c.fill(); } c.globalAlpha = 1;
    const cw = this.cw / k, ch = this.ch / k; for (let i = 0; i < n.length; i++) c.drawImage(this.digits, +n[i] * this.cs, 0, this.cs, this.ch, 232 - (n.length - i) * cw - cw * 0.25, 134 - ch * 0.84, this.cs / k, ch);
    c.textAlign = 'left'; c.lineJoin = 'round'; const word = (text, y, font) => { c.font = font; c.globalAlpha = 0.45; c.strokeStyle = this.deep; c.lineWidth = 4; c.strokeText(text, 240, y); c.globalAlpha = 1; c.fillStyle = this.ink; c.fillText(text, 240, y); }; word('km/h', 133, '650 18px "Hanken Grotesk"'); word(`gear ${car.gear}`, 110, '550 16px "Hanken Grotesk"');
    const q = car.charge * 11; for (let i = 0; i < 11; i++) { const x = 66 + i * 20, y = 160, f = clamp(q - i); c.globalAlpha = 0.55; c.strokeStyle = this.ink; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 7, 0, 7); c.stroke(); c.globalAlpha = 1; if (f > 0.02) this.bead(c, x, y, 7.5 * Math.sqrt(f) * (car.boosting > 0.3 ? 1 + 0.12 * Math.sin(performance.now() * 0.03 + i) : 1)); }
  }
}
