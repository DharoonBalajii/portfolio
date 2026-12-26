// Pearl Run: loads the city, runs the drive and joins it to the page around it.
import { Engine } from './engine.js';
import { Game } from './game/game.js';
import { Input } from './game/input.js';
import { Hud } from './ui/hud.js';
import { Sheet } from './ui/sheet.js';
import { Pace, guess } from './pace.js';
import { Sound } from './audio/sound.js';
import { leave, ready } from './home.js';
import { pack, unpack, picture, parked } from '../trip.js';

const CRASH = { palm: 'Too slow for the palm', house: 'Too slow. The street is blocked', mast: 'Too slow for the mast', bridge: 'The footbridge is solid', heap: 'Rubble is solid. Steer round it' };
const $ = (s) => document.querySelector(s), body = document.body, q = new URLSearchParams(location.search), KEY = 'pearl-run';
const store = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })(), save = (o) => { Object.assign(store, o); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private window */ } };
const calmQ = matchMedia('(prefers-reduced-motion: reduce)'), label = $('#drive-label'), drive = $('#drive'), status = $('#status');
const sorry = (text) => { label.textContent = 'Not on this browser'; $('.title .lede').textContent = text; drive.disabled = true; body.classList.add('sorry'); };

if (store.auto && !(Date.now() - (store.autoAt || 0) < 12 * 36e5)) delete store.auto; // a hot laptop or a low battery passes, so half a day later Auto tries the full picture again
const came = unpack(), gpu = guess(), auto = gpu?.tier, phone = !!gpu?.phone, ALIVE = 'pearl-alive';
/* A phone that runs out of memory closes the page without a word and opens it again. The note left here tells the next start, so it begins lighter instead of ending the same way. */
const note = (o) => { try { if (o) localStorage.setItem(ALIVE, JSON.stringify(o)); else localStorage.removeItem(ALIVE); } catch { /* private window */ } };
let loadedOnce = false, gone = false, gaveUp = false;
if (phone) {
  let last = null; try { last = JSON.parse(localStorage.getItem(ALIVE)); } catch { /* nothing there */ }
  if (last && Date.now() - last.at < 60_000) { const L = ['low', 'medium', 'high', 'ultra']; if (last.tier === 'low') gaveUp = true; else save({ picture: 'auto', auto: last.ready ? L[Math.max(0, L.indexOf(last.tier) - 1)] : 'low', autoAt: Date.now() + 30 * 864e5 }); }
  note(null);
}
const wanted = q.get('tier') || (store.picture && store.picture !== 'auto' ? store.picture : store.auto || auto); let engine;
try { if (!auto) throw new Error('No WebGL 2'); if (!gaveUp) engine = new Engine($('#view'), wanted || 'medium', phone); } catch (err) { console.warn(err); sorry('This drive needs WebGL 2. The portfolio works without it.'); }
if (gaveUp) { sorry('This phone ran out of memory for the drive. Close a few tabs or apps and load the page again.'); label.textContent = 'Not enough memory'; }
if (engine && phone) {
  const beat = () => { if (!gone && !document.hidden) note({ at: Date.now(), tier: engine.tierName, ready: loadedOnce }); }; beat(); setInterval(beat, 4000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) note(null); else beat(); });
  addEventListener('pagehide', () => { gone = true; note(null); engine.r.forceContextLoss(); }); // the next page needs the memory
}
if (engine) boot().catch((err) => { console.error(err); sorry('The city did not load. A refresh usually fixes it.'); });

async function boot() {
  let game;
  /* ---------- paint and quality: they work from the first moment, even while the city loads ---------- */
  const LEVEL = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' }, select = $('#picture'), levels = [...document.getElementsByName('quality')], paints = [...document.getElementsByName('paint')];
  const showLevel = () => { const v = store.picture || 'auto'; select.value = v; for (const r of levels) r.checked = r.value === v; $('#picked').textContent = ` (${LEVEL[store.auto || auto]})`; };
  const setLevel = (v, from) => {
    if (v === (store.picture || 'auto')) return; save({ picture: v, auto: undefined }); showLevel(); if ((v === 'auto' ? auto : v) === engine.tierName) { status.textContent = `Quality is ${LEVEL[v]}`; return; }
    // the city is built again at the new quality, behind a picture of itself
    const o = { from, keys: !!document.activeElement?.matches(':focus-visible'), still: came?.kind === 'same' ? came.still : undefined }; if (game?.state === 'title') { game.draw(); Object.assign(o, { still: picture(engine.canvas), a0: game.rig.a0, T: game.T }); } pack('same', o); location.reload();
  };
  showLevel(); for (const r of levels) r.addEventListener('change', () => setLevel(r.value, 'title')); select.addEventListener('change', () => setLevel(select.value, 'sheet'));
  for (const r of paints) { r.checked = r.value === (store.paint || 'pearl'); r.addEventListener('change', () => { save({ paint: r.value }); engine.car?.setPaint(r.value); if (game) sound.tick(); }); }
  const sound = new Sound(engine.cam, matchMedia('(pointer: coarse)').matches); let shown = 0; const bar = (k) => { shown = Math.max(shown, k); drive.style.setProperty('--p', shown.toFixed(3)); };
  await Promise.all(['40px Gloock', '40px "Luxurious Script"', '600 40px "Hanken Grotesk"'].map((f) => document.fonts.load(f))); bar(0.06);
  await engine.load((k) => bar(0.06 + k * 1.15)); engine.resize(innerWidth, innerHeight, +q.get('dpr') || devicePixelRatio);
  if (store.paint) engine.car.setPaint(store.paint); const input = new Input(body); game = new Game(engine, input); if (came?.kind === 'same' && came.a0 >= 0) { game.T = came.T; game.rig.shot = 'still'; game.rig.a0 = came.a0; } const hud = new Hud(engine.pearls.list); await engine.warm((k) => bar(0.86 + 0.12 * k));
  const cost = await engine.trial(game.wheels), isAuto = !q.has('tier') && (store.picture || 'auto') === 'auto', L = ['low', 'medium', 'high', 'ultra'], lower = () => { const i = L.indexOf(engine.tierName); if (i > 0) save({ auto: L[i - 1], autoAt: Date.now() }); return i > 0; };
  if (isAuto && gpu.phone && engine.tierName !== 'low' && cost[1] > 17 && lower()) { location.reload(); return; } // Auto guessed too high for this phone: a lighter city runs better than half the pictures
  const pace = new Pace(engine, { cost, hold: store.held?.[engine.tierName], keep: (k) => save({ held: { ...store.held, [engine.tierName]: +k.toFixed(2) } }) }); game.frame(1 / 60); loadedOnce = true;
  const finger = () => input.used === 'touch';
  let hand, told = 0, held = false, away = false, card = 0, cardAt = -1, lastNear = 0, late = 0, tried = store.boosted;

  /* ---------- settings ---------- */
  const soundBtns = document.querySelectorAll('.sound'), motionBtns = document.querySelectorAll('.motion');
  const setSound = (on, keep = true) => { sound.set(on); for (const b of soundBtns) { b.classList.toggle('off', !on); (b.querySelector('.word') || b).textContent = `Sound ${on ? 'on' : 'off'}`; } if (keep) save({ sound: on }); }, setMotion = (on, keep = true) => { game.calm(!on); body.classList.toggle('calm', !on); for (const b of motionBtns) b.textContent = `Motion ${on ? 'on' : 'off'}`; if (keep) save({ motion: on }); };
  setSound(store.sound ?? true, false); setMotion(store.motion ?? !calmQ.matches, false); for (const b of soundBtns) b.addEventListener('click', () => { setSound(!sound.on); }); for (const b of motionBtns) b.addEventListener('click', () => setMotion(game.rig.calm)); calmQ.addEventListener('change', () => setMotion(!calmQ.matches, false));

  /* ---------- the sheet ---------- */
  const busy = () => ['intro', 'run', 'rewind'].includes(game.state), sheet = new Sheet({ closed: (redo) => { if (away) return; held = false; input.release(); sound.hold(false); if (redo) begin(game.auto); else if (busy()) { game.ts = 0.05; pace.last = performance.now(); } } });
  const pause = (i) => { if (sheet.open) return; held = true; input.release(); sound.hold(true); $('#picture-note').hidden = !busy(); sheet.up(busy(), kept(), i); }, kept = () => new Set(game.state === 'end' ? game.last?.got : [...game.dir.got]);
  $('#open').addEventListener('click', () => pause()); input.hooks.pause = () => (sheet.open ? sheet.close() : busy() && pause());
  input.hooks.key = (e) => { if (sheet.open) { if (e.code === 'KeyP') sheet.close(); return; } if ((e.code === 'KeyP' || e.code === 'Escape') && busy()) { e.preventDefault(); pause(); } else if (e.code === 'Enter' && busy() && !shard.hidden) { e.preventDefault(); pause(cardAt); } else if (e.code === 'KeyM') setSound(!sound.on); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { sound.hold(true); if (busy()) pause(); } else if (!held) sound.hold(false); });

  /* ---------- back to the portfolio: the car drives out through the glass ---------- */
  const cover = async (src) => { const i = new Image(); i.className = 'still now'; i.alt = ''; i.src = src; await i.decode(); $('#view').after(i); body.dataset.state = 'leave'; };
  for (const a of document.querySelectorAll('a.home')) a.addEventListener('click', async (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab stays a new tab
    parked(true); if (game.rig.calm) return; e.preventDefault(); if (away) return; away = held = true; input.release(); sheet.close(); hideCard();
    try { await leave(engine, game, cover); } catch (err) { console.warn(err); } location.href = a.href;
  });
  addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); // the browser's own way back finds this page as it was left: without the car

  /* ---------- a project's piece of glass ---------- */
  const shard = $('#shard'), parts = ['name', 'lede', 'more'].map((k) => shard.querySelector('.shard__' + k)); shard.addEventListener('click', () => pause(cardAt));
  const showCard = (i) => { const p = sheet.pages[i]; cardAt = i; card = 5.2; shard.dataset.world = p.dataset.world; parts[0].innerHTML = [...p.querySelectorAll('.lockup .ln')].map((x) => x.innerHTML).join(' '); parts[1].textContent = p.querySelector('.lede').textContent; parts[2].textContent = finger() ? 'Tap to read more' : 'Enter to read more'; shard.hidden = false; shard.classList.remove('off', 'on'); void shard.offsetWidth; shard.classList.add('on'); status.textContent = `${p.dataset.name}. ${parts[1].textContent}`; }, hideCard = () => { card = 0; if (shard.hidden) return; shard.classList.replace('on', 'off'); setTimeout(() => { if (card <= 0) shard.hidden = true; }, 280); };

  /* ---------- the run ---------- */
  const caption = $('#caption'), skip = $('#skip'), end = $('#end'), title = $('#title'); let capT; const tell = (text) => { clearTimeout(capT); caption.hidden = true; void caption.offsetWidth; caption.textContent = text; caption.hidden = false; capT = setTimeout(() => { caption.hidden = true; }, 5200); };
  const begin = (watch) => { document.activeElement?.blur(); sound.wake(); hideCard(); caption.hidden = true; game.start(watch); };
  drive.addEventListener('click', () => begin(false)); $('#watch').addEventListener('click', () => begin(true)); $('#again').addEventListener('click', () => begin(false)); skip.addEventListener('click', () => game.skip());
  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor((t * 10) % 10)}`;
  const results = (r) => {
    if (!r.auto && (!store.best || r.time < store.best)) save({ best: +r.time.toFixed(2) }); const rows = [[r.auto ? 'Autopilot time' : 'Time', clock(r.time)], ['Top speed', `${Math.round(r.top)} km/h`], ['Longest jump', `${Math.round(r.jump)} m`], ['Small pearls', `${r.pearls} of ${r.of}`]]; if (r.fails) rows.push(['Rewinds', String(r.fails)]); if (store.best && !r.auto) rows.push(['Best time', clock(store.best)]);
    $('#facts').replaceChildren(...rows.slice(0, 4).map(([a, b]) => { const d = document.createElement('div'), x = document.createElement('dt'), y = document.createElement('dd'); x.textContent = a; y.textContent = b; d.append(x, y); return d; }));
    $('#found').replaceChildren(...sheet.pages.map((p, i) => { const li = document.createElement('li'), dot = document.createElement('span'), b = document.createElement('button'), a = p.querySelector('.links a')?.cloneNode(true); dot.className = 'dot'; dot.dataset.got = r.got.includes(i); dot.title = r.got.includes(i) ? 'Pearl collected' : 'Pearl missed'; b.type = 'button'; b.textContent = p.dataset.name; b.addEventListener('click', () => pause(i)); li.append(dot, b); if (a) li.append(a); return li; })); $('#again').textContent = r.auto ? 'Now you drive' : 'Drive again';
  };
  engine.fx.on = (k, t0, p, size) => sound.boom(t0, p, size, game); for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (sound.ctx?.state !== 'running') sound.wake(); });
  game.on((k, a, b) => {
    sound.event(k, a, b, game);
    if (k === 'state') {
      body.dataset.state = a; const run = a === 'run' || a === 'intro' || a === 'rewind'; $('#open').textContent = run ? 'Pause' : 'Projects'; title.inert = a !== 'title'; skip.hidden = a !== 'rebuild'; end.hidden = a !== 'end'; input.active = run; if (a !== 'run') hideCard(); if (a === 'finish') hud.hush();
      if (a === 'rewind') hud.say('Rewinding'); if (a === 'finish') tell('You made it out.'); if (a === 'rebuild') tell('Now it puts itself back together.'); if (a === 'end') { caption.hidden = true; results(game.last); $('#end-name').focus({ preventScroll: true }); }
      if (a === 'run' && game.time < 1) hud.say(game.auto ? 'Sit back' : 'Steer for the pearls');
    } else if (k === 'project' && !b) showCard(a); else if (k === 'crack') hud.say(b > 0 ? 'Keep left' : 'Keep right', b > 0 ? 'left' : 'right'); else if (k === 'slam') hud.say('That is right behind you'); else if (k === 'near' && performance.now() - lastNear > 5000) { lastNear = performance.now(); hud.say('Close one'); } else if (k === 'bridge') hud.say('The bridge is out. Do not brake'); else if (k === 'palms') hud.say('The palms are coming down. Stay fast'); else if (k === 'crush') hud.say(CRASH[b] || CRASH.house);
  });

  /* ---------- every frame ---------- */
  let resized; addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(() => { engine.resize(innerWidth, innerHeight, +q.get('dpr') || devicePixelRatio); hud.fit(); game.cut = true; if (held) game.draw(); }, 120); });
  $('#view').addEventListener('webglcontextlost', () => {
    if (gone) return;
    // once is bad luck: come back a step lighter. Twice in two minutes means this machine cannot do it.
    const L = ['low', 'medium', 'high', 'ultra'], before = +(sessionStorage.getItem('pearl-lost') || 0); sessionStorage.setItem('pearl-lost', Date.now()); save({ auto: L[Math.max(0, L.indexOf(engine.tierName) - 1)], autoAt: Date.now(), picture: 'auto' }); if (Date.now() - before > 120000) location.reload(); else { held = true; sound.hold(true); body.dataset.state = 'title'; document.documentElement.classList.remove('live'); sorry('The graphics card stopped the drive. The portfolio works without it.'); }
  });
  const frame = (now) => {
    let dt = pace.tick(now); if (dt && game.state === 'rebuild' && pace.real > 50) dt = Math.min(0.25, pace.real / 1000); /* slow pictures must never slow the way back */ if (!dt || document.hidden || held) return; /* sizes change before drawing: a canvas that is resized is blank */ pace.tune(now, game.rig.cut, game.state === 'title'); game.frame(dt); hud.draw(game, now, dt); sound.update(game, dt); const D = game.dir; late = game.state === 'run' && !game.auto && D.hurry && !D.caught && game.car.boosting < 0.5 ? 0.7 : Math.max(0, game.state === 'run' && game.car.boosting < 0.5 && !D.caught ? late - dt : 0); hud.hurry(late > 0, input.used); if (input.used !== hand) body.classList.toggle('touch', (hand = input.used) === 'touch');
    if (card > 0 && (card -= dt) <= 0) hideCard(); if (!tried && game.state === 'run' && !game.auto) { if (game.car.boosting > 0.5) { tried = true; save({ boosted: true }); } else if (game.car.charge > 0.55 && game.time > 8 && !(game.hint > game.time)) { game.hint = game.time + 14; hud.say(finger() ? 'Boost is ready. Tap it' : 'Shift to boost'); } }
    if (isAuto && (pace.stuck > 2.5 || pace.halves > told)) { told = pace.halves; pace.stuck = 0; if (lower() && game.state === 'title') location.reload(); } // next time Auto starts a level lower
  };
  const loop = (now) => { requestAnimationFrame(loop); frame(now); }; if (!q.has('dev')) requestAnimationFrame(loop);
  bar(1); body.dataset.state = 'title'; document.documentElement.classList.add('live'); setTimeout(() => $('.still:not(.now)')?.remove(), 1000); setTimeout(() => ready(engine).catch(console.warn), 1200); drive.disabled = $('#watch').disabled = false; label.textContent = 'Drive';
  if (came?.kind === 'same') { status.textContent = `Quality is ${LEVEL[store.picture || 'auto']}`; if (document.activeElement === body) levels.find((r) => r.checked).focus({ preventScroll: true, focusVisible: came.keys && came.from === 'title' }); } else if (document.activeElement === body) drive.focus({ preventScroll: true, focusVisible: false });
  if (import.meta.env.DEV) (await import('./dev.js')).dev({ engine, game, hud, pace, sound, sheet, input, frame, begin, pause });
}
