import { createStage } from './stage.js';
import { createRide } from './ride.js';
import { pack, unpack, picture, kept, keep, parked } from './trip.js';
import { createStrike } from './strike.js';
import { createTour } from './tour.js';
import { sound, crack, shatter, wake, knock, rush, land, mixRide, playRide } from './sound.js';
import './book.js';

const root = document.documentElement;
const $ = (s) => document.querySelector(s);
const scenes = [...document.querySelectorAll('.scene')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const LIGHT_INK = new Set([1, 2, 5, 7, 8]);

/* ---------- dock ---------- */
const menu = $('#menu'), panel = $('#contents'), here = $('#here');
const book = $('#book'), stops = [...scenes, book];
panel.querySelector('ol').append(...stops.map((s) => {
  const li = document.createElement('li'), a = document.createElement('a');
  a.href = `#${s.id}`; a.textContent = s.dataset.name; li.append(a); return li;
}));
const items = [...panel.querySelectorAll('a')];
function toggleMenu(open, refocus) {
  panel.hidden = !open; menu.setAttribute('aria-expanded', open);
  if (!open && refocus) menu.focus();
}
menu.addEventListener('click', () => toggleMenu(panel.hidden));
panel.addEventListener('click', (e) => { if (e.target.closest('a')) toggleMenu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) toggleMenu(false, true); });
addEventListener('pointerdown', (e) => { if (!panel.hidden && !e.target.closest('.dock')) toggleMenu(false); });

/* ---------- toggles ---------- */
const state = { held: 0, holding: false, broken: 0, target: 0, moving: !calm.matches, pointer: [0.3, 0.7] };
const soundBtn = $('#sound'), motionBtns = document.querySelectorAll('.motion');
// both pages share what has been chosen, so the sound stays off all the way round
const setSound = (on) => { sound.on = on; soundBtn.classList.toggle('off', !on); soundBtn.lastElementChild.textContent = `Sound ${on ? 'on' : 'off'}`; };
const setMotion = (on) => { state.moving = on; for (const b of motionBtns) b.textContent = `Motion ${on ? 'on' : 'off'}`; };
const recall = () => { const k = kept(); setSound(k.sound ?? true); setMotion(k.motion ?? !calm.matches); };
recall();
soundBtn.addEventListener('click', () => { setSound(!sound.on); keep({ sound: sound.on }); });
for (const b of motionBtns) b.addEventListener('click', () => { setMotion(!state.moving); keep({ motion: state.moving }); });
calm.addEventListener('change', () => setMotion(!calm.matches));

/* ---------- scroll to world ---------- */
let bounds = [];
const measure = () => { bounds = scenes.map((s) => [s.offsetTop, s.offsetHeight]); };
// While a scene is pinned the world holds still and q runs 0 to 1; between pins it crosses to the next.
function locate(y) {
  const vh = innerHeight, last = bounds.length - 1;
  for (let i = 0; i <= last; i++) {
    const [top, h] = bounds[i], end = top + h - vh;
    if (y <= end || i === last) return { i, f: 0, q: clamp((y - top) / Math.max(1, end - top)) };
    if (y < top + h) return { i, f: clamp((y - end) / vh), q: 1 };
  }
}

/* ---------- the gate ---------- */
const hold = $('#hold'), dock = $('.dock');
let left = false, glide = 0;
function smash() {
  if (state.target === 1) return;
  state.target = 1; state.holding = false; state.shake = 1; hold.disabled = true;
  shatter();
  if (!strike.idle && strike.alone) return; // the tour goes on by itself
  const pause = strike.idle ? 1300 : 1850; // long enough to watch the pearl come to rest
  // The shards leave, then the page follows them to the first project unless the visitor takes over.
  const token = ++glide, from = scrollY;
  setTimeout(() => {
    if (token !== glide || Math.abs(scrollY - from) > 4) return;
    const to = bounds[1][0];
    if (calm.matches) return scrollTo(0, to);
    const t0 = performance.now(), len = 1900;
    const go = (t) => {
      if (token !== glide) return;
      const k = clamp((t - t0) / len), e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      scrollTo(0, from + (to - from) * e);
      if (k < 1) requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  }, pause);
}
for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, () => { glide++; }, { passive: true, capture: true });
/** Where the pearl comes down: on the bar at the bottom, or on the ground beside the car if that stands in the way. */
function landing() {
  const b = dock.getBoundingClientRect(), tall = stage.place.height, unit = innerHeight / tall; let x = b.left + b.width / 2, y = b.top - strike.dip, half = b.width / 2, floor = false;
  if (ride.parked && ride.spot) {
    const [l, t, w, h] = ride.box(), edge = innerWidth - $('.scene--hero .lede').getBoundingClientRect().left;
    if (l < b.right && l + w > b.left && t + h > b.top - 120) { floor = true; half = Math.max(20, (edge - l - w) / 2); x = edge - half; y = Math.min(innerHeight * 0.86, b.top - 10) - 12; }
  }
  return { ...stage.place.toWorld(x, y), half: half / unit, floor, tall, wide: stage.place.width / 2, scale: stage.place.tall ? 0.8 : 0.62 };
}
const strike = createStrike({ landing, broke: smash, say: { knock(n) { knock(n); state.shake = 0.34 + n * 0.18; }, run: rush, land } });
const press = (e) => { if (!hold.disabled) { if (stage && strike.idle && !state.held && !ride.busy) stage.place.aim(); wake(); state.holding = true; if (!quiet()) strike.hold(); e.preventDefault?.(); } };
const release = () => { state.holding = false; strike.release(); };
hold.addEventListener('pointerdown', (e) => { if (e.button === 0) { press(e); hold.focus({ preventScroll: true }); } });
for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, release);
hold.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter')) press(e); });
hold.addEventListener('keyup', release);
hold.addEventListener('contextmenu', (e) => e.preventDefault());
// Assistive tech sends a bare click with no press behind it.
hold.addEventListener('click', (e) => { if (e.detail !== 0 || state.held || !strike.idle) return; if (quiet()) smash(); else { stage?.place.aim(); strike.go(); } });
addEventListener('pointermove', (e) => { state.pointer = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; }, { passive: true });

/* ---------- the drive to the game and back ---------- */
const hero = scenes[0], still = $('.still'), trip = unpack(), seat = document.createElement('a');
let stage, ride, tour, y = scrollY, leaving = false, grip = null; // y: where the picture is, a little behind the scroll bar
seat.className = 'seat'; seat.href = '/drive/'; seat.tabIndex = -1; seat.hidden = true; seat.setAttribute('aria-hidden', 'true'); hero.querySelector('.stage').append(seat);
const quiet = () => calm.matches || !state.moving, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), soon = (ms) => new Promise((_, no) => setTimeout(no, ms, new Error('The car takes too long to load')));

/** The gaps on the first screen a car could stand in: left, right, top, ground. */
function rooms() {
  const y = hero.querySelector('.stage').getBoundingClientRect().top, box = (s) => { const b = $(s).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top - y, b: b.bottom - y }; };
  const head = box('.lockup--hero'), words = box('.scene--hero .lede'), btn = box('#hold'), g = words.l, w = innerWidth, floor = Math.min(innerHeight * 0.86, $('.dock').getBoundingClientRect().top - 10);
  const above = words.t - Math.max(14, innerHeight * 0.034); // its mirror image must not run into the words
  return [[words.r + 20, btn.l - 20, head.b + 4, floor], [g, w - g, head.b + 8, btn.t - 14], [g, btn.l - 14, head.b + 8, above], [words.r + 16, w - g, btn.b + 8, floor]];
}
function park() {
  ride.park(rooms()); if (!ride.spot) return stage.place.nook(null);
  const [x, y, w, h] = ride.box(), left = hero.querySelector('.stage').getBoundingClientRect().left; stage.place.nook(nook([x, y, x + w, y + h])); Object.entries({ x: x - left, y, w, h }).forEach(([k, v]) => seat.style.setProperty(`--${k}`, `${v.toFixed(1)}px`));
}
/** If the car needs the pearl's place, the largest free circle at the right, between the top of the pane and the car: x, y, radius. */
function nook(car) {
  const [px, py, R] = stage.place.pearl(), far = (x, y, [l, t, r, b]) => Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b)); if (far(px, py, car) > R * 0.45) return null;
  const page = hero.querySelector('.stage').getBoundingClientRect().top, h1 = $('.lockup--hero'), em = parseFloat(getComputedStyle(h1).fontSize), text = document.createRange(), b = $('#hold').getBoundingClientRect(); text.selectNodeContents(h1);
  const taken = [...text.getClientRects()].map((r) => { const m = (r.top + r.bottom) / 2 - page; return [r.left, m - em * 0.38, r.right, m + em * 0.38]; }); taken.push(car, [b.left, b.top - page, b.right, b.bottom - page]);
  const top = innerHeight / 2 - (stage.place.size()[1] / 2 / stage.place.height) * innerHeight + 8, x0 = innerWidth - parseFloat(getComputedStyle(hero.querySelector('.stage')).paddingRight);
  const beside = Math.max(...taken.slice(0, -2).map((k) => k[3])); // beside the headline if it fits there at a good size, else anywhere
  for (const [least, low] of [[0.7, beside], [0.4, car[1]]]) for (let r = R; r > R * least; r *= 0.95) { let best = null; for (let y = top + r; y < low; y += 3) { const room = Math.min(...taken.map((k) => far(x0 - r, y, k))) - r; if (room > 9 && (!best || room > best[3])) best = [x0 - r, y, r, room]; } if (best) return best; }
  return [px, py, 0]; // no room anywhere: it waits out of sight
}
/** From further down, or with the pane already in pieces: one blink, and it stands whole again for the car to break. */
async function whole() {
  if (scrollY < 8 && y < 8 && state.broken < 0.02 && !state.target && strike.idle) return;
  const cv = $('#glass'); glide++; cv.classList.add('blink'); await wait(170);
  scrollTo({ top: 0, behavior: 'instant' }); y = 0; left = false; Object.assign(state, { target: 0, held: 0, holding: false, broken: 0, shake: 0 }); strike.reset(); hold.disabled = false;
  await wait(60); cv.classList.remove('blink'); await wait(90);
}
/** Into the game: the car breaks the pane from this side, and the last picture is the first one over there. */
async function drive(e) {
  const to = e.currentTarget.href;
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab stays a new tab
  tour?.stop(); parked(true); if (!ride || quiet()) return; e.preventDefault(); if (leaving) return; leaving = true;
  root.dataset.ride = 'in'; toggleMenu(false); grip = new AbortController(); for (const k of ['wheel', 'touchmove']) addEventListener(k, (x) => x.preventDefault(), { passive: false, signal: grip.signal });
  try {
    await Promise.all([Promise.race([ride.ready(), soon(1600)]), whole()]); if (!ride.spot) throw new Error('No room for the car');
    ride.paint(kept().paint); stage.place.cut(ride.spot.hit);
    ride.leave(() => { pack('in', { still: picture($('#glass')) }); location.href = to; });
  } catch (err) { console.warn(err); location.href = to; }
}
for (const a of document.querySelectorAll('a[href="/drive/"]')) {
  a.addEventListener('click', drive); a.addEventListener('pointerdown', () => { if (ride && !quiet()) wake(); });
  for (const e of ['pointerenter', 'focus']) a.addEventListener(e, () => { if (ride && !quiet()) { warm(); ride.glow(true); } });
  for (const e of ['pointerleave', 'blur']) a.addEventListener(e, () => ride?.glow(false));
}
const warm = () => ride.ready().then(() => sound.on && ride.spot && mixRide(...ride.cue())).catch(() => {});
/** Back from the game: with a trip to finish, out through the glass; otherwise the car simply stands there. */
async function home(o) {
  try {
    await Promise.race([ride.ready(), soon(3000)]); ride.paint(kept().paint); if (!ride.spot) throw new Error('No room for the car'); parked(true);
    if (!o) { ride.show(true); setTimeout(warm, 1500); return; }
    if (o.empty) { const pic = new Image(); pic.src = o.empty; await pic.decode(); await ride.street(pic, [1, 1], o.light); }
    stage.place.cut(ride.spot.hit); ride.arrive(o, () => { delete root.dataset.ride; setTimeout(warm, 800); });
    requestAnimationFrame(() => requestAnimationFrame(() => { still?.classList.add('gone'); setTimeout(() => still?.remove(), 400); }));
  } catch (err) {
    console.warn(err); delete root.dataset.ride; still?.remove();
    ride.ready().then(() => { if (leaving || !ride.spot || ride.busy || ride.parked) return; parked(true); ride.paint(kept().paint); ride.show(true); setTimeout(warm, 1500); }).catch(() => {}); // a slow connection: the page did not wait, the car still comes
  }
}
for (const e of ['wheel', 'touchmove', 'keydown']) addEventListener(e, () => ride?.hurry(), { passive: true });
// the browser's own way back finds this page as it was left, in the middle of the street
if (matchMedia('(pointer: coarse)').matches) addEventListener('pagehide', () => stage?.rest()); // the game needs the memory of a phone for itself
addEventListener('pageshow', (e) => { if (!e.persisted) return; stage?.wakeUp(); recall(); if (!leaving) return; leaving = false; grip?.abort(); if (quiet()) location.reload(); else { root.dataset.ride = 'out'; home({}); } });

/* ---------- run ---------- */
let current = -1;
function chrome(w) {
  const n = w > scenes.length - 1.01 && book.getBoundingClientRect().top < innerHeight / 2 ? scenes.length : Math.round(w);
  if (n === current) return;
  current = n;
  here.textContent = stops[n].dataset.name;
  items.forEach((a, i) => (i === n ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  root.dataset.tone = LIGHT_INK.has(n) ? 'light' : 'dark';
}

async function start() {
  await Promise.all([document.fonts.load('80px Gloock'), document.fonts.load('80px "Luxurious Script"', 'DGRTLMSAB')]).catch(() => {});
  root.classList.add('gl'); // the hold button must be laid out before the glass is cut around it
  measure();
  try { stage = createStage($('#glass'), scenes); } catch (err) {
    console.warn('No WebGL2 here, showing the still page.', err);
    root.classList.remove('gl'); root.classList.add('flat');
    addEventListener('scroll', () => { const p = locate(scrollY); chrome(p.i + p.f); }, { passive: true });
    chrome(0);
    return;
  }
  // The page keeps its own headings and colours until the canvas has really drawn them, and takes them back if it stops.
  $('#glass').addEventListener('webglcontextlost', () => root.classList.remove('inked'));
  $('#glass').addEventListener('webglcontextrestored', () => location.reload());
  ride = createRide(stage.place, { lite: matchMedia('(pointer: coarse)').matches || innerWidth < 832, base: __FILES__, say: playRide }); park(); if (trip?.kind === 'out' && sound.on && !quiet() && ride.spot) { mixRide(...ride.cue(true)).catch(() => {}); wake(); } // the crash comes soon
  const tours = [...document.querySelectorAll('.tour')]; for (const b of tours) b.addEventListener('click', () => toggleMenu(false));
  tour = createTour({
    stops, buttons: tours, still: quiet, watched: () => strike.watched, close: () => strike.release(true),
    open() { if (state.target || leaving || ride.busy) return false; stage.place.aim(); wake(); strike.hold(true); return !strike.idle; },
    async rewind() { root.dataset.rewind = ''; await whole(); delete root.dataset.rewind; },
  });
  const typing = () => document.activeElement?.matches('#book-name, #book-email') && innerWidth === wide; let wide = innerWidth; // the keyboard of a phone makes the window shorter, the picture can stay as it is
  const refit = () => { measure(); if (typing()) return; wide = innerWidth; drawnAt = -1; stage.resize(); park(); strike.refit(); };
  $('#book-form').addEventListener('focusout', () => setTimeout(refit, 400));
  addEventListener('resize', refit);
  new ResizeObserver(refit).observe(document.body);

  y = scrollY; let last = performance.now(), T = 0, tick = 0, drawn = false;
  let byHand = false, drawnAt = -1; const coarse = matchMedia('(pointer: coarse)');
  const frame = (now) => {
    if (!byHand) requestAnimationFrame(frame);
    const gone = (now - last) / 1000, dt = clamp(gone, 0, 0.05); last = now;
    if (document.hidden) return;
    if (state.moving) T += dt;
    const led = tour.step(dt); // on the tour the picture is exactly where the page is, in the same frame
    y = led ?? (calm.matches ? scrollY : y + (scrollY - y) * (1 - Math.exp(-Math.min(gone, 0.3) * 10)));
    // the world may trail the text a little, never so far that the text sits on the wrong colour
    y = clamp(y, scrollY - innerHeight * 0.3, scrollY + innerHeight * 0.3);
    if (led === null && Math.abs(scrollY - y) < 0.2) y = scrollY;
    const at = locate(y);

    // hold and the pearl goes for the glass, let go and both recover
    if (at.i > 0 && state.holding) release();
    strike.step(dt);
    if (!strike.idle && state.target === 0) state.held = strike.crack;
    else if (state.target === 0) {
      state.held = clamp(state.held + (state.holding ? dt / 1.0 : -dt / 0.45));
      if (state.holding && (tick -= dt) < 0) { crack(state.held); tick = 0.16 - state.held * 0.11; }
      if (state.held >= 1) smash();
    }
    if (scrollY > innerHeight) left = true;
    if (left && scrollY < 8) { left = false; state.target = 0; state.held = 0; strike.home(); hold.disabled = false; }
    hold.style.setProperty('--held', (strike.idle ? state.held : strike.ring).toFixed(3));
    dock.style.transform = Math.abs(strike.dip) + Math.abs(strike.lean) > 0.05 ? `translateY(${strike.dip.toFixed(2)}px) rotate(${strike.lean.toFixed(3)}deg)` : '';
    state.broken = calm.matches ? state.target : state.broken + (state.target - state.broken) * (1 - Math.exp(-dt * strike.rate * (state.target ? 2.6 : 5)));
    state.shake = Math.max(0, (state.shake || 0) - dt * 3.2);

    chrome(at.i + at.f);
    const under = book.getBoundingClientRect().top; // the last words and then the booking sheet pass through the header's strip as well
    root.toggleAttribute('data-crossing', (at.f > 0.12 && at.f < 0.97) || (under < innerHeight && !(under > -8 && under < 110)));
    // on a phone the booking sheet covers the glass: nothing is drawn behind it while the page stands still
    const covered = coarse.matches && under < 110 && y === scrollY && y === drawnAt; if (covered) return; drawnAt = y;
    const scene = ride.frame(dt, at.i === 0 ? at.q : 1); seat.hidden = !(ride.parked && scene && ride.metres < 1);
    stage.draw({ ...at, y, T, strike, ride: scene, car: ride.here, dt, gone, now, held: state.held, broken: state.broken, shake: calm.matches ? 0 : state.shake, pointer: state.pointer, calm: calm.matches });
    ride.after();
    if (!drawn) { drawn = true; root.classList.add('inked'); }
  };
  requestAnimationFrame(frame);
  if (trip?.kind === 'out' && !quiet()) home(trip); else { delete root.dataset.ride; still?.remove(); if (parked()) home(); else if (!navigator.connection?.saveData && !quiet()) setTimeout(warm, matchMedia('(pointer: coarse)').matches ? 9000 : 2500); }
  if (import.meta.env.DEV) window.__ride = { ride, home, state, stage, strike, tour, stop: () => { byHand = true; }, step: (ms) => frame(last + ms) };
}
start();
