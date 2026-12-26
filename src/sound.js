// Every sound is synthesised here, so there is nothing to license.
let ctx, out;
export const sound = { on: true };

function ready() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createGain(); out.gain.value = 0.35; out.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function ping(freq, at, len, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * 0.985, at + len);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
}

function burst(at, len, freq, q, vol) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  s.connect(f).connect(g).connect(out); s.start(at);
}

export function crack(level) {
  if (!sound.on) return;
  ready();
  burst(ctx.currentTime, 0.03 + Math.random() * 0.03, 2600 + Math.random() * 3800, 5, 0.35 + level * 0.6);
}

export function shatter() {
  if (!sound.on) return;
  ready();
  const t = ctx.currentTime;
  burst(t, 0.16, 900, 0.7, 0.9); burst(t, 0.5, 5200, 0.8, 0.8);
  for (let i = 0; i < 46; i++) {
    const at = t + 0.02 + Math.pow(Math.random(), 1.8) * 1.5;
    ping(1900 + Math.random() * 6200, at, 0.06 + Math.random() * 0.4, 0.05 * (1 - (at - t) / 1.9));
  }
}

/** A solid ball against the pane: a dull body, the ring of the glass, and a few cracks running out of it. */
export function knock(n) {
  if (!sound.on) return;
  ready();
  const t = ctx.currentTime, v = n ? 1 : 0.7;
  thud(n ? 150 : 185, t, 0.2, 0.9 * v); burst(t, 0.05, 1700, 1.2, 0.9 * v); ping(1240 - n * 160, t, 0.55, 0.12 * v); ping(2730 - n * 240, t, 0.4, 0.07 * v);
  for (let i = 0; i < 4 + n * 5; i++) burst(t + 0.03 + Math.random() * 0.3, 0.02 + Math.random() * 0.03, 2600 + Math.random() * 4200, 5, (0.3 + Math.random() * 0.4) * v);
}
/** The long run at the glass: air that rises with it. */
export function rush() {
  if (!sound.on) return;
  ready();
  const t = ctx.currentTime, len = 0.38, b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(240, t); f.frequency.exponentialRampToValueAtTime(1900, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + len * 0.94); g.gain.linearRampToValueAtTime(0, t + len); s.connect(f).connect(g).connect(out); s.start(t);
}
/** It lands: each bounce a little softer and higher than the last. */
export function land(force) {
  if (!sound.on) return;
  ready();
  const t = ctx.currentTime; thud(210 + (1 - force) * 90, t, 0.13, 0.75 * force); ping(640 + (1 - force) * 260, t, 0.12, 0.16 * force); burst(t, 0.025, 2100, 1.4, 0.55 * force);
}
function thud(freq, at, len, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * 0.45, at + len);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
}

/** Starting the audio takes a tenth of a second and stops everything else, so do it before something moves. */
export const wake = () => { if (sound.on) ready(); };

/* The drive to the game and back comes as one finished piece per direction, mixed in the background. */
const rides = {};
export function mixRide(kind, contact) {
  const key = `${kind} ${contact.toFixed(2)}`;
  return (rides[key] ||= new Promise((ok, no) => {
    const w = new Worker(new URL('./drive/audio/ride-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { w.terminate(); ok(data); }; w.onerror = (e) => { w.terminate(); delete rides[key]; no(e); }; w.postMessage([kind, contact]);
  }));
}
/** Plays it in step with the picture, from the middle if it is ready late, and not at all where the browser wants a tap first. */
export async function playRide(kind, contact) {
  if (!sound.on) return;
  try {
    const t0 = performance.now(), awake = ready().resume(), c = await mixRide(kind, contact); await Promise.race([awake, new Promise((r) => setTimeout(r, 300))]); // a browser that wants a tap first never answers
    const late = (performance.now() - t0) / 1000; if (!sound.on || ctx.state !== 'running' || late > c[0].length / 44100) return;
    const b = ctx.createBuffer(2, c[0].length, 44100), s = ctx.createBufferSource(), g = ctx.createGain(); c.forEach((x, i) => b.copyToChannel(x, i)); s.buffer = b; g.gain.value = 0.55; s.connect(g).connect(ctx.destination); s.start(0, late);
  } catch (err) { console.warn('No sound', err); }
}
