// Booking an hour: the month, the free times of a day in the visitor's own time zone, and two fields.
const $ = (id) => document.getElementById(`book-${id}`);
const box = document.getElementById('book'), form = $('form'), days = $('days'), hours = $('hours'), HOUR = 3600, WHERE = '/api/appointments';
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const say = (o, lang = 'en-GB') => { const f = new Intl.DateTimeFormat(lang, o); return (d) => f.format(d).replace(',', '').replace(/\s/g, ' '); };
const long = say({ weekday: 'long', day: 'numeric', month: 'long' }), full = say({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), date = say({ day: 'numeric', month: 'long', year: 'numeric' }), short = say({ day: 'numeric', month: 'long' }), month = say({ month: 'long', year: 'numeric' });
const time = say({ hour: 'numeric', minute: '2-digit' }, 'en-US'), clock = (t) => time(new Date(t * 1000)).toLowerCase(), span = (t) => `${clock(t)} to ${clock(t + HOUR)}`;
const place = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'long' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName').value;
const key = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(), unkey = (k) => new Date(Math.floor(k / 10000), Math.floor(k / 100) % 100 - 1, k % 100);
const make = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };

let open = new Map(), first, last, shown, day = 0, start = 0, loaded = 0, sending = false; // open: day -> its free starts in seconds

const view = (name) => { for (const v of ['form', 'plain', 'done']) $(v).hidden = v !== name; $('facts').hidden = name !== 'form'; box.dataset.view = name; };
const wrong = (field, text = '') => { $(`${field}-error`).textContent = text; const e = field === 'name' || field === 'email' ? $(field) : null; if (text) e?.setAttribute('aria-invalid', 'true'); else e?.removeAttribute('aria-invalid'); };

let asking = null;
function load() { return asking ||= fetchHours().finally(() => { asking = null; }); }
async function fetchHours() {
  try {
    const r = await fetch(WHERE, { signal: AbortSignal.timeout(12_000) }); if (!r.ok) throw new Error(`The calendar answered ${r.status}`);
    const d = await r.json(); if (!d.open.length) throw new Error('No free hours'); open = new Map();
    for (const t of d.open) { const k = key(new Date(t * 1000)); open.has(k) ? open.get(k).push(t) : open.set(k, [t]); }
    loaded = Date.now(); const had = chosen(), all = [...open.keys()]; first = unkey(all[0]); last = unkey(all.at(-1));
    if (!open.has(day)) { day = all.find((k) => k > day) ?? all[0]; shown = undefined; }
    start = open.get(day).includes(had) ? had : 0; if (had && !start) wrong('start', `${clock(had)} is no longer free. Please pick another time.`);
    shown ||= new Date(unkey(day).getFullYear(), unkey(day).getMonth()); $('until').textContent = date(last);
    drawMonth(); drawTimes(); form.removeAttribute('aria-busy'); form.inert = false; view('form');
  } catch (e) { console.warn(e); $('word').textContent = 'The calendar did not load. Write to me and we will find a time.'; $('retry').hidden = false; view('plain'); }
}

function drawMonth(focus) {
  const y = shown.getFullYear(), m = shown.getMonth(), n = new Date(y, m + 1, 0).getDate(), at = (i) => y * 10000 + (m + 1) * 100 + i;
  $('month').textContent = month(shown); $('prev').disabled = shown <= new Date(first.getFullYear(), first.getMonth()); $('next').disabled = shown >= new Date(last.getFullYear(), last.getMonth());
  const all = Array.from({ length: n }, (_, i) => at(i + 1)), free = all.filter((k) => open.has(k)), stop = free.includes(focus) ? focus : free.includes(day) ? day : free[0]; // one day can be reached with Tab, the arrows do the rest
  days.replaceChildren(...all.map((k, i) => {
    const few = open.get(k)?.length || 0, b = make('button', { type: 'button', textContent: i + 1, disabled: !few, tabIndex: k === stop ? 0 : -1 }); b.dataset.day = k; if (!i) b.style.gridColumnStart = (shown.getDay() + 6) % 7 + 1;
    b.setAttribute('aria-pressed', String(k === day)); b.setAttribute('aria-label', `${long(unkey(k))}, ${few ? `${few} ${few === 1 ? 'hour' : 'hours'} free` : 'nothing free'}`); return b;
  }));
  const week = new Date(first); week.setDate(week.getDate() - (week.getDay() + 6) % 7); // a phone leaves out the weeks that are over
  for (const b of days.children) b.toggleAttribute('data-over', +b.dataset.day < key(week));
  if (focus) days.querySelector('[tabindex="0"]')?.focus();
}

const parts = [['Night', 0, 5], ['Morning', 5, 12], ['Afternoon', 12, 18], ['Evening', 18, 24]];
const part = (name, ...inside) => make('div', { className: 'book__part' }, make('p', { textContent: name }), make('div', { className: 'book__row' }, ...inside));
function drawTimes() {
  $('day').textContent = long(unkey(day)); const list = [];
  for (const [name, a, b] of parts) {
    const now = open.get(day).filter((t) => { const h = new Date(t * 1000).getHours(); return h >= a && h < b; });
    if (now.length) list.push(part(name, ...now.map((t) => make('label', {}, make('input', { type: 'radio', name: 'start', value: t, checked: t === start }), make('span', { textContent: clock(t) })))));
  }
  hours.replaceChildren(...list); drawPick(full(unkey(day)));
}
/** The time that is marked on the page. What the visitor sees is what gets booked. */
const chosen = () => +(hours.querySelector('input:checked')?.value || 0);
const drawPick = (text) => $('pick').replaceChildren(make('strong', { textContent: start ? span(start) : 'No time picked yet' }), make('span', { textContent: text }));
const pickDay = (k) => { if (k !== day) { day = k; start = 0; wrong('start'); } drawMonth(k); drawTimes(); };

days.addEventListener('click', (e) => { const k = +e.target.dataset?.day; if (k) pickDay(k); });
days.addEventListener('keydown', (e) => { // arrows walk over the free days, into the next month if need be
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], at = +e.target.dataset?.day; if (!step || !at) return; e.preventDefault();
  const all = [...open.keys()], d = unkey(at); d.setDate(d.getDate() + step); const want = key(d), to = step > 0 ? all.find((k) => k >= want) : all.findLast((k) => k <= want); if (!to) return;
  const t = unkey(to); shown = new Date(t.getFullYear(), t.getMonth()); drawMonth(to);
});
for (const [id, by] of [['prev', -1], ['next', 1]]) $(id).addEventListener('click', () => { shown = new Date(shown.getFullYear(), shown.getMonth() + by); drawMonth(); });
for (const e of ['change', 'click']) hours.addEventListener(e, () => { const t = chosen(); if (!t || t === start) return; start = t; wrong('start'); wrong('any'); drawPick(full(unkey(day))); });
for (const f of ['name', 'email']) $(f).addEventListener('input', () => wrong(f));

form.addEventListener('submit', async (e) => {
  e.preventDefault(); if (sending) return; const name = $('name').value.trim(), email = $('email').value.trim(), go = $('go'); start = chosen(); wrong('any');
  wrong('start', start ? '' : 'Pick a time first.'); wrong('name', name ? '' : 'Please enter your name.'); wrong('email', !email ? 'Please enter your email address.' : $('email').validity.typeMismatch ? 'This address does not look complete.' : '');
  const bad = !start ? hours.querySelector('input') : !name ? $('name') : $('email-error').textContent ? $('email') : null; if (bad) return bad.focus();
  sending = true; go.setAttribute('aria-disabled', 'true'); go.textContent = 'Booking it';
  try {
    const r = await fetch(WHERE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20_000), body: JSON.stringify({ start, name, email, zone, website: form.elements.website.value }) }), d = await r.json().catch(() => ({}));
    if (r.ok) done(d);
    else {
      const f = ['name', 'email', 'start'].includes(d.field) ? d.field : 'any'; if (r.status === 409) { start = 0; await load(); }
      wrong(f, d.error || 'That did not work. Please try again, or email me.'); (f === 'start' ? hours.querySelector('input') : f === 'any' ? go : $(f))?.focus();
    }
  } catch (err) { console.warn(err); wrong('any', 'No answer from the server. Look into your inbox before you try again: it may have gone through.'); }
  sending = false; go.removeAttribute('aria-disabled'); go.textContent = 'Confirm appointment';
});
function done(d) {
  const at = new Date(d.start * 1000), put = (id, s) => { document.getElementById(`done-${id}`).textContent = s; };
  $('see').replaceChildren(make('span', { className: 'sw', textContent: 'S' }), `ee you on ${short(at)}`); put('day', full(at)); put('time', `${span(d.start)}, ${place}`); put('email', d.email);
  start = 0; loaded = 0; view('done'); $('see').focus({ preventScroll: true }); if (box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: 'start' });
}
$('more').addEventListener('click', async () => { await load(); $('title').focus({ preventScroll: true }); });
$('retry').addEventListener('click', load);
// a page that was left open: by now some of the hours on it may be gone
const back = () => { if (!document.hidden && loaded && Date.now() - loaded > 60_000 && box.dataset.view === 'form' && !sending) load(); };
document.addEventListener('visibilitychange', back); addEventListener('pageshow', back);

// until the free hours are here, the sheet stands there in its full size with an empty month, so nothing jumps when they come
first = last = new Date(); shown = new Date(first.getFullYear(), first.getMonth()); drawMonth(); shown = undefined; $('day').textContent = 'Free hours'; $('zone').textContent = place; $('where').textContent = `Times in ${place}`; drawPick('Looking for free hours');
hours.replaceChildren(part('Morning', make('i'), make('i')), part('Afternoon', ...Array.from({ length: 6 }, () => make('i')))); form.inert = true; form.setAttribute('aria-busy', 'true'); view('form');

// they are asked for shortly before the section is reached, and again if they have been lying around
new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting) && Date.now() - loaded > 300_000 && box.dataset.view !== 'done' && !sending) load(); }, { rootMargin: '150% 0px' }).observe(box);
// the bottom eighth of the screen belongs to the dock, unless there is something to press or to fill in there
const low = new Set(), strip = new IntersectionObserver((list) => {
  for (const e of list) low[e.isIntersecting ? 'add' : 'delete'](e.target);
  document.documentElement.toggleAttribute('data-asking', low.size > 0);
}, { rootMargin: '-88% 0px 0px 0px' });
for (const e of form.children) strip.observe(e);
