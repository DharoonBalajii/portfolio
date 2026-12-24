// Plays what bake.js made: the car, the city coming down, and the score.
import { Vector3 } from 'three';
import { at, GAP } from '../track.js';
import { R } from './bake.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, P = new Vector3();
const RPM = [1500, 2700, 4300, 6200, 8400], STEPS = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24], ARP = [0, 3, 7, 12, 15, 19, 24], KINDS = { boom: 3, crumble: 3, impact: 3, shatter: 2, clang: 2, hit: 2, snap: 2, groan: 2, pass: 2 };
const SCORE = { run: ['drums', 'bass', 'strings', 'theme'], rest: ['pad', 'pluck'], back: ['-drums', '-strings', '-pad'] };

export class Sound {
  constructor(cam, lite) {
    this.cam = cam; this.on = true; this.b = new Map(); this.live = new Set(); this.loops = {}; this.mix = {}; this.state = 'title'; this.grind = 0; this.combo = 0; this.slow = 0; this.kind = null; this.next = 0; this.since = 0; this.over = 0; this.drag = 1; this.gone = {};
    // whatever goes wrong in here, the drive goes on without it
    for (const k of ['wake', 'hold', 'event', 'boom', 'update', 'tick']) { const f = this[k]; this[k] = (...a) => { if (this.broken) return; try { f.apply(this, a); } catch (e) { this.broken = true; console.warn('Sound is off', e); try { this.ctx?.close(); } catch { /* already gone */ } } }; }
    try { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { if (!data) { this.baked = true; return; } const [name, c, k] = data, b = new AudioBuffer({ length: c[0].length, numberOfChannels: c.length, sampleRate: R / k }); c.forEach((x, i) => b.copyToChannel(x, i)); this.b.set(name, b); if (name === 'echo' && this.echo) this.echo.buffer = this.fit(b); }; w.onerror = (e) => console.warn('No sound', e.message); w.postMessage(!!lite); } catch (e) { console.warn('No sound', e); }
  }
  /* ---------- switching ---------- */
  build() {
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return; const x = this.ctx = new Ctx({ latencyHint: 'interactive' }), gain = (v, to) => { const g = x.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const lim = x.createDynamicsCompressor(); lim.threshold.value = -15; lim.knee.value = 12; lim.ratio.value = 9; lim.attack.value = 0.003; lim.release.value = 0.22; lim.connect(x.destination); this.out = lim; this.master = gain(0, lim); this.f = {}; this.bus = {};
    for (const [n, v] of [['world', 0.68], ['car', 1.2], ['music', 0.54]]) { const f = this.f[n] = x.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = 0.4; f.connect(this.master); this.bus[n] = gain(v, f); } this.bus.touch = gain(0.8, this.master);
    this.echo = x.createConvolver(); this.wet = gain(0.9, this.f.world); this.echo.connect(this.wet); if (this.b.has('echo')) this.echo.buffer = this.fit(this.b.get('echo')); this.dip = gain(1, this.bus.car); this.load = x.createBiquadFilter(); this.load.type = 'lowpass'; this.load.frequency.value = 5000; this.load.Q.value = 0.5; this.load.connect(this.dip);
  }
  /** The echo has to be at the sound card's own rate. */
  fit(b) { const k = b.sampleRate / this.ctx.sampleRate; if (k === 1) return b; const n = Math.floor(b.length / k), o = new AudioBuffer({ length: n, numberOfChannels: b.numberOfChannels, sampleRate: this.ctx.sampleRate }); for (let c = 0; c < b.numberOfChannels; c++) { const s = b.getChannelData(c), d = o.getChannelData(c); for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p); d[i] = s[j] + ((s[j + 1] || 0) - s[j]) * (p - j); } } return o; }
  /** Browsers only allow sound after a tap or a key. */
  wake() { if (!this.on) return; if (!this.ctx) this.build(); if (!this.ctx || this.held) return; if (this.ctx.state !== 'running') this.ctx.resume(); this.to(this.master.gain, 1, 0.08); }
  set(on) { this.on = on; if (on) return this.wake(); this.hush(); }
  hold(on) { this.held = on; if (on) this.hush(); else if (this.on && this.ctx) this.wake(); }
  hush() { if (!this.ctx) return; this.to(this.master.gain, 0, 0.03); clearTimeout(this.off); this.off = setTimeout(() => { if (this.held || !this.on) this.ctx.suspend(); }, 160); }
  to(param, v, tau) { param.cancelScheduledValues(this.ctx.currentTime); param.setTargetAtTime(v, this.ctx.currentTime, tau); }

  /* ---------- playing ---------- */
  get(name) { if (name[0] !== '-') return this.b.get(name); if (this.b.has(name)) return this.b.get(name); const s = this.b.get(name.slice(1)); if (!s) return; const b = new AudioBuffer({ length: s.length, numberOfChannels: s.numberOfChannels, sampleRate: s.sampleRate }); for (let i = 0; i < s.numberOfChannels; i++) b.copyToChannel(s.getChannelData(i).slice().reverse(), i); this.b.set(name, b); return b; }
  play(name, { gain = 1, rate = 1, pan = 0, send = 0, bus = 'world', delay = 0, vary = 0.05, dull = 0 } = {}) {
    const x = this.ctx; if (!x || x.state !== 'running' || this.live.size > 30 || gain < 0.012) return; const n = KINDS[name.replace('-', '')], b = this.get(n ? name + Math.floor(Math.random() * n) : name) || (n && this.get(name + 0)); if (!b) return;
    const s = x.createBufferSource(), g = x.createGain(); s.buffer = b; const r = rate * (1 + (Math.random() * 2 - 1) * vary); s.playbackRate.value = r * this.drag; g.gain.value = gain; s.connect(g); let o = g; if (dull > 0.05) { const f = x.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 18000 * Math.exp(-dull * 3.4) + 240; o.connect(f); o = f; } if (pan && x.createStereoPanner) { const q = x.createStereoPanner(); q.pan.value = clamp(pan, -1, 1); o.connect(q); o = q; } o.connect(this.bus[bus]);
    if (send) { const e = x.createGain(); e.gain.value = send; o.connect(e); e.connect(this.echo); } s.start(x.currentTime + delay); const it = { s, r }; this.live.add(it); s.onended = () => { this.live.delete(it); o.disconnect(); };
  }
  /** Not every brick needs its own sound: at most one of a kind in this many seconds. */
  gate(k, sec) { const t = this.ctx?.currentTime || 0; if (t - (this.gone[k] ?? -9) < sec || this.live.size > 20) return false; this.gone[k] = t; return true; }
  /** How a place in the world reaches the camera. */
  from(p, far = 60) { const m = this.cam.matrixWorld.elements, x = p.x - m[12], y = p.y - m[13], z = p.z - m[14], d = Math.hypot(x, y, z) || 1; return { d, pan: (x * m[0] + y * m[1] + z * m[2]) / d * 0.85, gain: 1 / (1 + (d / far) ** 1.7), dull: clamp((d - 20) / 260), delay: Math.min(0.35, d / 700) }; }
  there(name, s, d, h, o = {}, far = 60) { const w = this.from(at(s, d, h, P), far); this.play(name, { ...o, pan: w.pan, dull: w.dull, delay: w.delay + (o.delay || 0), gain: (o.gain ?? 1) * w.gain }); }
  loop(name, bus) { let l = this.loops[name]; if (l) return l; const b = this.get(name); if (!b) return null; const x = this.ctx, s = x.createBufferSource(), g = x.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(bus); s.start(0, Math.random() * b.duration); return (this.loops[name] = { s, g, v: 0 }); }
  bed(name, bus, gain, rate = 1, tau = 0.05) { const l = this.loop(name, bus); if (!l) return; const t = this.ctx.currentTime; if (Math.abs(gain - l.v) > 0.002 || gain === 0) { l.g.gain.setTargetAtTime(gain, t, tau); l.v = gain; } l.s.playbackRate.setTargetAtTime(rate, t, 0.03); }
  /** Swap the music; every layer of a piece starts on the same beat. */
  score(kind) { const names = SCORE[kind]; if (names.some((n) => !this.get(n))) return; const x = this.ctx, t = x.currentTime; for (const o of Object.values(this.mix)) { o.g.gain.cancelScheduledValues(t); o.g.gain.setTargetAtTime(0, t, kind === 'run' ? 0.05 : 0.35); o.s.stop(t + 2.2); } this.mix = {}; for (const n of names) { const s = x.createBufferSource(), g = x.createGain(); s.buffer = this.get(n); s.loop = true; g.gain.value = 0; s.connect(g); g.connect(this.bus.music); if (n === 'pluck' || n === 'theme' || n === 'strings') { const e = x.createGain(); e.gain.value = 0.5; g.connect(e); e.connect(this.echo); } s.start(t + 0.03); this.mix[n] = { s, g }; } this.kind = kind; }
  layer(n, v, tau = 0.25) { const m = this.mix[n]; if (!m || m.v === v) return; m.v = v; m.g.gain.cancelScheduledValues(this.ctx.currentTime); m.g.gain.setTargetAtTime(v, this.ctx.currentTime, tau); }
  tick() { this.play('tick', { gain: 0.35, bus: 'touch', vary: 0, rate: 0.75 }); }

  /* ---------- what happened ---------- */
  boom(t0, p, size, game) { if (size < 6 && !this.gate('boom', 0.3)) return; const w = this.from(p, 55 + size * 9); this.play('boom', { gain: clamp(0.45 + size * 0.1, 0, 1.35) * w.gain, rate: clamp(1.25 - size * 0.045, 0.7, 1.3), pan: w.pan, dull: w.dull * 0.8, delay: Math.max(0, t0 - game.T) + w.delay, send: 0.35 }); }
  event(k, a, b, g) {
    const c = g.car, near = (s) => clamp(1 - (c.s - s) / 160); switch (k) {
      case 'state': this.state = a; this.since = 0; this.over = 0; if (a === 'intro') { this.leap = this.edge = false; this.combo = 0; this.play('riser', { gain: 0.55, bus: 'music', vary: 0 }); this.play('shift', { gain: 0.5, rate: 0.6, bus: 'car' }); } else if (a === 'run') { if (this.kind !== 'run' || g.time < 1) this.want = 'run'; if (g.time < 1) this.kind = null; } else if (a === 'rewind') this.play('rewind', { gain: 0.8, vary: 0 }); else if (a === 'finish') { this.want = 'rest'; this.play('stinger', { gain: 0.85, bus: 'music', vary: 0, send: 0.25 }); } else if (a === 'rebuild') this.want = 'back'; else if (a === 'end') { this.want = 'rest'; this.play('land', { gain: 0.8, rate: 0.7 }); this.play('ring', { gain: 0.4, vary: 0, send: 0.6 }); } break;
      case 'quake': this.play('boom', { gain: 1, rate: 0.72, send: 0.5 }); this.play('crumble', { gain: 0.8, delay: 0.25, dull: 0.25 }); break;
      case 'gear': { const t = this.ctx?.currentTime; if (!t) break; const d = this.dip.gain; d.cancelScheduledValues(t); d.setTargetAtTime(0.28, t, 0.008); d.setTargetAtTime(1, t + 0.075, 0.03); this.play('shift', { gain: 0.3, bus: 'car', rate: 1.05 }); break; }
      case 'near': this.play('pass', { gain: 0.85, pan: a * 0.8, bus: 'touch' }); break;
      case 'pearl': { const i = STEPS[Math.min(this.combo++, STEPS.length - 1)]; this.last = 0; this.play('pearl', { gain: 0.34, rate: 0.5 * 2 ** (i / 12), vary: 0, bus: 'touch', send: 0.25 }); break; }
      case 'project': this.play('project', { gain: b ? 0.4 : 0.9, vary: 0, bus: 'touch', send: 0.5 }); break;
      case 'ring': this.play('ring', { gain: 0.6, rate: 2 ** (ARP[Math.min(6, Math.max(0, a - 1))] / 12), vary: 0, bus: 'touch', send: 0.6 }); this.play('pass', { gain: 0.4, rate: 0.8 }); break;
      case 'build': this.play('swell', { gain: 0.32, vary: 0, send: 0.4, dull: 0.2 }); break;
      case 'glass': this.play('shatter', { gain: 0.8, send: 0.35 }); this.play('shatter', { gain: 0.45, delay: 0.09, rate: 0.82, pan: -0.4 }); break;
      case 'crack': this.there('snap', a, b * 3, 0, { gain: 1.1, rate: 0.42, send: 0.3 }, 80); this.there('impact', a, b * 3, 0, { gain: 0.9, rate: 0.62, send: 0.2 }, 80); break;
      case 'crumble': if (this.gate(k, 0.5)) this.there('crumble', a, b * 14, 8, { gain: 1.05, rate: 0.95, vary: 0.12, send: 0.15 }, 75); break;
      case 'impact': if (this.gate(k, 0.2)) this.there('impact', a, 0, 1, { gain: 0.85 * (b || 1), rate: 0.85, vary: 0.15, send: 0.12 }, 55); break;
      case 'snap': if (this.gate(k, 0.18)) this.there('snap', a, 0, 6, { gain: 0.8, send: 0.4 }, 70); break;
      case 'groan': if (this.gate(k, 0.8)) this.there('groan', a, 0, 6, { gain: 0.75, send: 0.3, vary: 0.12 }, 80); break;
      case 'clang': if (this.gate(k, 0.24)) this.there('clang', a, 0, 3, { gain: 0.7, send: 0.35, vary: 0.1 }, 70); break;
      case 'loose': this.play('groan', { gain: 0.9, rate: 0.7, send: 0.5 }); this.play('snap', { gain: 0.8, delay: 0.5, rate: 0.7, send: 0.4 }); break;
      case 'slam': this.play('slam', { gain: 0.5 + 0.6 * near(a), send: 0.35, vary: 0.03 }); break;
      case 'creak': if (this.gate(k, 0.3)) this.there('snap', a, b * 9, 3, { gain: 0.9, rate: 0.55, send: 0.3, vary: 0.15 }, 80); break;
      case 'crush': this.play('slam', { gain: 1, rate: 0.9, send: 0.3 }); this.play('hit', { gain: 1, rate: 0.6 }); this.play('clang', { gain: 0.35, rate: 0.8, delay: 0.05 }); break;
      case 'hurry': if (this.gate(k, 1) && !g.auto) { this.play('ring', { gain: 0.5, rate: 0.84, vary: 0, bus: 'touch' }); this.play('ring', { gain: 0.55, rate: 1.26, vary: 0, bus: 'touch', delay: 0.13 }); } break;
      case 'stopped': this.play('land', { gain: 0.5, rate: 0.75, bus: 'car' }); this.play('kerb', { gain: 0.5, rate: 0.7, bus: 'car', delay: 0.16 }); break;
      case 'thud': this.there('impact', a, 0, 2, { gain: 1.2, rate: 0.6 }, 90); break;
      case 'hit': { if (!this.gate(k, 0.07)) break; const m = clamp(a, 0.1, 1); this.play('hit', { gain: 0.35 + 0.6 * m, rate: lerp(1.35, 0.85, m), pan: (g.dir && d4(b)) || 0 }); if (m > 0.55) this.play('clang', { gain: 0.25 * m, rate: 1.4 }); break; }
      case 'wallhit': this.play('hit', { gain: 1, rate: 0.7 }); this.play('slam', { gain: 0.6, rate: 1.2 }); break;
      case 'scrape': this.grind = Math.max(this.grind, clamp(0.3 + b * 0.09)); if (b > 3) this.play('hit', { gain: clamp(b * 0.07, 0.2, 0.8), pan: a * 0.6 }); break;
      case 'rub': this.grind = Math.max(this.grind, 0.45); break;
      case 'kerb': case 'bump': this.play('kerb', { gain: 0.5, bus: 'car' }); break;
      case 'land': this.play('land', { gain: clamp(a * 0.09, 0.15, 1), bus: 'touch' }); if (this.leap) { this.leap = this.edge = false; this.play('slam', { gain: 0.7, rate: 1.1 }); this.play('hit', { gain: 0.6, rate: 0.75 }); } break;
      case 'bridge': this.edge = true; this.play('build', { gain: 0.6, bus: 'music', vary: 0 }); break;
      case 'splash': this.play('splash', { gain: 1.1, send: 0.3, vary: 0 }); this.play('hit', { gain: 0.45, rate: 0.6 }); break;
      case 'fall': this.over = 1; this.play('boost', { gain: 0.6, rate: 0.55 }); break;
      default:
    }
  }
  /* ---------- every frame ---------- */
  update(g, dt) {
    const x = this.ctx; this.last = (this.last || 0) + dt; if (this.last > 1.5) this.combo = 0; this.since += dt; if (!x || x.state !== 'running') return; const c = g.car, st = this.state, run = st === 'run', t = x.currentTime, u = clamp((c.sl ? c.speed : c.v) / 88), calm = st === 'title' || st === 'end'; if (calm && !this.want) this.want = 'rest'; if (this.want && this.kind !== this.want) this.score(this.want);
    // slow motion: everything drops in pitch and goes behind a wall
    const slow = run ? smooth(0.05, 0.72, 1 - g.ts) : 0; this.slow += (slow - this.slow) * Math.min(1, dt * 14); const z = this.slow; if (Math.abs(z - (this.z ?? -1)) > 0.004) { this.z = z; this.drag = lerp(1, 0.42, z); this.f.world.frequency.setTargetAtTime(20000 * 0.055 ** z, t, 0.02); this.f.car.frequency.setTargetAtTime(20000 * 0.03 ** z, t, 0.02); this.f.music.frequency.setTargetAtTime(20000 * 0.07 ** z, t, 0.03); for (const o of this.live) o.s.playbackRate.setTargetAtTime(o.r * this.drag, t, 0.03); }
    // the engine: five recordings of the same model at different speeds, blended by revs
    let rpm = c.rpm; if (st === 'intro') { const s = this.since; rpm = Math.max(rpm, 0.1 + 0.55 * Math.exp(-(((s - 0.42) / 0.2) ** 2)) + 0.62 * smooth(1.15, 1.95, s)); } if (this.over) rpm = 0.97; if (c.air && !c.falling) rpm = Math.min(1, rpm + 0.12); this.rev = lerp(this.rev ?? rpm, rpm, Math.min(1, dt * 22)); const hz = 1050 + 7450 * this.rev, driving = run || st === 'intro' || (st === 'finish' && c.speed > 0.5), vol = driving ? lerp(0.34, 0.62, this.rev) * (run && g.fallen > 0.8 ? 0 : 1) : st === 'finish' ? 0.2 : 0;
    this.load.frequency.setTargetAtTime(lerp(2600, 11000, this.rev) * (c.air ? 0.7 : 1) * (1 + c.boosting * 0.5), t, 0.04); let i = 0; while (i < 3 && hz > RPM[i + 1]) i++; const m = clamp(Math.log(hz / RPM[i]) / Math.log(RPM[i + 1] / RPM[i])); for (let k = 0; k < 5; k++) { const w = k === i ? Math.cos(m * Math.PI / 2) : k === i + 1 ? Math.sin(m * Math.PI / 2) : 0; this.bed('eng' + k, this.load, w * vol, clamp(hz / RPM[k], 0.4, 2.4) * lerp(1, 0.5, z), 0.025); }
    if (c.boosting > 0.25 && !this.jet && run) this.play('boost', { gain: 0.6, bus: 'car', vary: 0.02 }); this.jet = c.boosting > (this.jet ? 0.08 : 0.25);
    const go = driving ? 1 : 0, air = c.air ? 1 : 0; this.bed('wind', this.bus.car, go * (0.24 * u * u + air * 0.26), lerp(0.7, 1.35, u) * this.drag, 0.08); this.bed('tarmac', this.bus.car, go * (1 - air) * 0.32 * u, lerp(0.55, 1.4, u) * this.drag, air ? 0.02 : 0.06); this.bed('squeal', this.bus.car, go * (1 - air) * clamp(Math.max((c.slip - 1.8) / 8, st === 'finish' && c.brake > 0.4 && c.v > 6 ? 0.35 : 0)) * (c.sl ? 0.4 * smooth(0, 7, c.speed) : 0.26), lerp(0.86, 1.08, u) * this.drag, 0.05); this.grind *= Math.exp(-dt * 9); this.bed('scrape', this.bus.car, go * (this.grind > 0.02 ? this.grind * 0.3 : 0), lerp(0.8, 1.2, u) * this.drag, 0.03);
    // the edge behind you
    const close = run || (st === 'intro' && this.since > 0.6) ? clamp(1 - (g.near - 16) / 150) : 0, shake = driving ? g.dir.quake || 0 : 0, back = st === 'rebuild' ? 0.55 : 0; this.bed('rumble', this.bus.world, clamp(close * close * 0.62 + shake * 0.22 + back * 0.6 + (st === 'finish' ? 0.08 : 0), 0, 0.8), lerp(1, 0.6, z), 0.12); this.bed('debris', this.bus.world, clamp(close ** 3 * 0.55 + back * 0.4), lerp(0.85, 1.1, close) * lerp(1, 0.5, z), 0.15);
    // the score
    if (this.kind === 'run') { const s = c.s, over = c.air && s > GAP[0] - 6 && s < GAP[1] + 40 && run; if (over) this.leap = true; const duck = over ? 0.22 : 1; if (duck !== this.duck) { this.duck = duck; this.to(this.bus.world.gain, 0.68 * duck, over ? 0.09 : 0.03); } const off = st === 'rewind' || (run && g.fallen > 0.1 && c.falling), hush = off ? 0 : over ? 0.05 : 1, tau = off ? 0.05 : over ? 0.06 : 0.12, past = s > GAP[1]; this.layer('drums', hush * (this.edge && !past ? 0.22 : z > 0.4 ? 0.4 : 0.8), tau); this.layer('bass', hush * 0.72, tau); this.layer('strings', off ? 0 : over ? 0.25 : s > 640 ? 1.15 : 0.6, tau); this.layer('theme', off || !past || over ? 0 : 0.62, 0.3); }
    else if (this.kind === 'rest') { this.layer('pad', 0.85, 0.9); this.layer('pluck', 1.35, 0.25); } else if (this.kind === 'back') { this.layer('-drums', 0.4, 0.8); this.layer('-strings', 1.1, 0.5); this.layer('-pad', 0.55, 0.6); if ((this.next -= dt) < 0) { this.next = 0.35 + Math.random() * 0.55; this.play(Math.random() < 0.4 ? '-boom' : '-crumble', { gain: 0.32, pan: Math.random() * 1.6 - 0.8, rate: 1.15, vary: 0.2, dull: 0.2 }); } }
  }
}
const d4 = (graze) => (graze ? 0.6 * (Math.random() < 0.5 ? -1 : 1) : 0);
