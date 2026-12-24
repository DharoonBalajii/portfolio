// Keeps the frame rate even: steady time steps, and a lighter picture when the graphics card falls behind. It never gets blurred for speed: effects give way first,
// the size only down to LEAST, and a machine that still can't keep up gets every second refresh, an even 30 a second, instead of a rate that comes and goes.
// It judges by pictures that really came late. GPU timer queries would be finer, but on some machines asking for them halves the frame rate,
// and the time a picture takes says little either: a card with time to spare slows its own clock until the time is used up.
import { LEAST } from './gl/pipeline.js';

export class Pace {
  /** cost: milliseconds for a picture at full size and at the smallest, timed while loading. hold: what a race settled on last time. keep: called with a new one. */
  constructor(engine, { cost = null, hold = 0, keep = () => {} } = {}) { Object.assign(this, { cost, hold, keep, e: engine, idle: true, cap: false, half: false, halves: 0, seen: null, last: 0, gaps: [], hz: 60, step: 1, n: 0, slow: 0, since: 0, floor: LEAST, wait: 6, stuck: 0, tried: 0 }); }
  /** Seconds to advance, or 0 to leave this refresh out. */
  tick(now) {
    const gap = now - this.last; this.last = now; if (this.ask) return this.listen(gap, now); if (gap > 0 && gap < 60) { this.gaps.push(gap); if (this.gaps.length > 90) this.gaps.shift(); } this.n++;
    if (this.n % 15 === 0) { const b = this.beat(); if (b && this.cap && b.gap > 26) this.hz = 1000 / b.gap; else if (b && b.hz > 45) { this.hz = b.hz; if (b.gap < 22) { if (this.cap) this.was = this.e.pipe.dyn; this.cap = false; this.seen = null; } } } // a slow beat may be the screen or a graphics card that can't keep up: tune() finds out
    // a fast display gets every second refresh, kept even, instead of a rate that comes and goes
    this.step = (this.hz > 95 ? Math.round(this.hz / 60) : 1) * (this.half && this.hz > 45 ? 2 : 1); this.sum = (this.sum || 0) + gap; if (this.step > 1 && this.n % this.step) return 0;
    const got = this.sum, even = (1000 / this.hz) * this.step; this.sum = 0; this.real = got; if (got > 250) return even / 1000; const near = Math.max(1, Math.round(got / even)) * even; return Math.min(50, Math.abs(near - got) < 5 ? near : got) / 1000;
  }
  /** Is it the browser that is slow, or the drawing? Nothing is drawn for a dozen refreshes: a rhythm that stays slow is the browser's own (Chrome keeps to about 30 on a low battery, with short bursts of 60, and a hot phone does the same). */
  listen(gap, now) {
    // free: the browser keeps up, so a slow picture is the card's doing
    this.sum = 0; if (gap < 250) this.ask.push(gap); if (this.ask.length < 12) return 0;
    const late = this.ask.slice(3).filter((g) => g > 26).sort((a, b) => a - b), n = late.length; this.ask = null; if (n > 2) { this.capped((this.known = late[n >> 1]), now); } else this.free = now; this.slow = 0; this.since = now; this.gaps.length = 0; return 0;
  }
  /** The browser itself keeps to a slow rhythm, so there is time for a full picture. */
  capped(gap, now) { this.cap = true; this.hz = 1000 / gap; this.tried = this.stuck = 0; const k = Math.max(this.e.pipe.dyn, this.was || 0, this.fit(26)); if (k > this.e.pipe.dyn) this.set(k, now); }
  /** The largest size that should stay within so many milliseconds. */
  fit(ms) { if (!this.cost) return 0; const [full, small] = this.cost; return full <= ms ? 1 : small >= ms ? this.floor : this.floor + ((1 - this.floor) * (ms - small)) / (full - small); }
  /** The rhythm since the last change of size: the screen's likely rate, the usual gap, and whether it is even. */
  beat(least = 24) { const s = [...this.gaps].sort((a, b) => a - b), n = s.length, at = (k) => s[Math.floor(n * k)]; return n < least ? null : { hz: 1000 / at(0.2), gap: at(0.5), even: at(0.9) - at(0.1) < 5 }; }
  /** Called after each drawn frame; changes the drawing scale only now and then. idle: nobody is driving yet. */
  tune(now, cut, idle) {
    const want = (1000 / this.hz) * this.step, late = this.real > want * 1.4 && this.real < 250; this.slow += ((late ? 1 : 0) - this.slow) * 0.03; this.since ||= now; if (late) this.lately = now;
    if (this.idle && !idle) this.launch(now); this.idle = idle; const t = (now - this.since) / 1000, p = this.e.pipe;
    if (p.zoom > 1 && this.slow > 0.08 && t > 0.3) { this.e.tired = true; this.e.finer(false); this.since = now; this.slow = 0; this.gaps.length = 0; return; } // the finer picture of an easy scene is the first thing to go
    if (t < (!idle && (this.slow > 0.3 || (this.tried && this.slow > 0.15)) ? 0.25 : 1.4)) return; // a dozen late pictures in a row are no accident, and after a step up five are enough. The start screen can wait
    if (this.slow > 0.08 && now - this.lately > 350) return; // a hiccup that is already over, as when a race starts, is no reason to change anything
    if (this.slow > 0.08) { // about five late pictures a second: a softer reflection is hard to see, a stutter is not
      const b = this.beat(10); if (b?.gap > 26 && !this.cap && !this.half) {
        if (Math.abs(b.gap - this.known) < 4) { this.capped(b.gap, now); this.slow = 0; this.since = now; if (!idle) this.note(); return; } // the browser lifts its limit for a moment after a click or a key; this is the same limit coming back
        if (idle ? !(now - this.asked < 3e4) : p.dyn <= this.floor && !this.raced) { this.raced = !idle; this.asked = now; this.was = this.idle ? 1 : this.was; this.ask = []; return; } // in a race only once, before the card gets the blame
      }
      if (b?.gap > 26 && !this.cap && !this.half && !(now - this.free < 3e4)) { // a slow, even beat. If it stays the same with a lighter picture, it is the screen's own (a phone saving power), so all of it comes back
        if (!this.seen || Math.abs(b.gap - this.seen.gap) > 2) this.seen = { k: p.dyn, gap: b.gap }; else if (p.dyn < this.seen.k * 0.78 && b.even) { this.was = this.seen.k; this.capped((this.known = b.gap), now); if (!idle) this.note(); return; }
      } else if (b) this.seen = null;
      const back = this.tried; if (back) { this.wait = Math.min(90, this.wait * 2.5); this.tried = 0; } // the last step up was one too many
      if (p.dyn > this.floor) { this.set(back || Math.max(this.floor, p.dyn * (this.slow > 0.25 ? 0.82 : 0.91)), now); if (!idle) this.note(); }
      else if (this.slow > 0.14) { this.stuck += want / 1000; if (this.stuck > 1.2 && !this.half && !this.cap && this.hz > 45) { this.half = true; this.halves++; this.stuck = 0; this.set(this.fit(27) || 0.85, now); } }
      return;
    }
    this.stuck = Math.max(0, this.stuck - want / 1000); if (t > 5) this.tried = 0;
    const able = this.fit(want * 0.75); // the timing knows what this machine can do: when something else kept it busy for a while, all of that comes back at once
    if (p.dyn < 1 && this.slow < 0.01 && t > this.wait * (cut || able > p.dyn ? 1 : 2)) { const was = p.dyn; this.set(Math.min(1, Math.max(was * 1.1, able)), now); this.tried = was; if (!idle) this.note(); }
  }
  /** A race asks more of the machine than the start screen. It begins a step above where the last one settled, and the very first one where the timing said. */
  launch(now) { if (this.half && this.halves < 2) this.half = false; const room = (1000 / this.hz) * (this.half ? 2 : 1), k = this.hold >= 0.97 ? 1 : this.cost || this.hold ? Math.min(this.cost ? this.fit(room * 0.78) : 1, this.hold ? Math.max(this.floor, this.hold * 1.15) : 1) : 1; if (this.cost?.[1] > 23 && this.hz > 45 && !this.hold) { this.half = true; this.halves = 2; this.set(this.fit(27), now); return; } if (k < this.e.pipe.dyn) this.set(k, now); }
  note() { this.hold = this.e.pipe.dyn; if (!this.half) this.keep(this.hold); }
  set(k, now) { this.e.pipe.dyn = k; if (this.e.css) this.e.resize(...this.e.css); this.since = now; this.slow = 0; this.gaps.length = 0; }
}
/** What this machine is, and a first guess at what it can draw. null without WebGL 2. */
export function guess() {
  let name = ''; try { const gl = document.createElement('canvas').getContext('webgl2'), x = gl?.getExtension('WEBGL_debug_renderer_info'); if (!gl) return null; name = gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''; gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { return null; }
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, is = (re) => re.test(name); let tier = 'high';
  if (is(/swiftshader|llvmpipe|software|basic render/i)) tier = 'low'; else if (phone) tier = devicePixelRatio < 2.5 ? 'low' : is(/apple/i) && Math.min(screen.width, screen.height) >= 390 ? 'high' : is(/apple|adreno \(tm\) (7[3-9]|8)|mali-g7[1-9]\d|immortalis|xclipse/i) ? 'medium' : 'low'; else if (!is(/rtx|radeon (rx|pro)|arc\(tm\) [ab]|apple/i) && is(/intel|uhd|iris|vega|radeon\(tm\) graphics|mx\d{3}/i)) tier = 'medium';
  return { name, phone, tier };
}
