// The tour: the page travels through all its sections by itself, in one continuous move, and hands over as soon as somebody touches it.
// Everything hangs on one clock. The way is a smooth curve through marks of [second, section, how far through it], so the page never stops dead and never jumps ahead.
const { min, max, abs } = Math, clamp = (v, a, b) => min(b, max(a, v));
const CROSS = 2.1, FIRST = 2.9; // seconds from one section to the next, and out of the first one
const TAKE = 0.7, GIVE = 0.35; // how gently it sets off and comes to rest
/* Some worlds have a moment that wants its own speed: [share of the stay or seconds, how far]. */
const PACE = {
  5: () => [[1.05, 0.42], [2.4, 0.78]], // the fall takes as long as a fall, then time to read
  8: () => [[3.2, 0.72]], // the oyster is open before the facts are read
};

/** stops: the sections, the last one is where it ends. open(): breaks the glass, or false if there is nothing to break. close(): calls that off. watched(): it has been seen. still(): no movement, please. rewind(): back to the start. */
export function createTour({ stops, buttons, still, open, close, watched, rewind }) {
  const root = document.documentElement, last = stops.length - 1;
  let on = false, busy = false, opening = 0, marks = [], total = 0, clock = 0, rate = 0, pos = null, put = 0, shown = -1, stay = 0, first = true;
  const top = (n) => stops[n].offsetTop, end = (n) => (n === last ? top(n) : max(top(n), top(n) + stops[n].offsetHeight - innerHeight));
  const read = stops.map((s) => { const words = s.querySelector('.copy, .pieces')?.textContent.trim().split(/\s+/).length ?? 0; return clamp(words / 5.5 + 1, 5, 8.5); });

  /* the whole way, once */
  marks.push([0, 0, 0]); total = FIRST;
  for (let n = 1; n < last; n++) { marks.push([total, n, 0]); for (const [t, q] of PACE[n]?.() ?? []) marks.push([total + t, n, q]); marks.push([total += read[n], n, 1]); total += CROSS; }
  marks.push([total, last, 0]);

  let ys = [], slopes = [], layout = '';
  /** The marks in pixels, and the speed at each: never faster than its neighbours allow, so the curve does not overshoot. */
  function survey() {
    const key = `${innerHeight} ${stops[last].offsetTop}`; if (key === layout) return; layout = key;
    ys = marks.map(([, n, q]) => top(n) + (end(n) - top(n)) * q); const d = ys.slice(1).map((y, k) => (y - ys[k]) / (marks[k + 1][0] - marks[k][0]));
    slopes = ys.map((_, k) => (k === 0 || k === ys.length - 1 || d[k - 1] <= 0 || d[k] <= 0 ? 0 : 2 / (1 / d[k - 1] + 1 / d[k])));
  }
  function at(t) {
    let k = 0; while (k < marks.length - 2 && t > marks[k + 1][0]) k++;
    const w = marks[k + 1][0] - marks[k][0], x = clamp((t - marks[k][0]) / w, 0, 1), y = 1 - x;
    return ys[k] * y * y * (1 + 2 * x) + slopes[k] * w * x * y * y + ys[k + 1] * x * x * (3 - 2 * x) - slopes[k + 1] * w * x * x * y;
  }
  /** The second of the tour at which the page is where it is now. */
  function find(y) { let a = 0, b = total; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (at(m) < y) a = m; else b = m; } return (a + b) / 2; }

  function show() {
    root.toggleAttribute('data-touring', on);
    for (const b of buttons) { b.classList.toggle('on', on); const w = b.querySelector('.word'), text = on ? b.dataset.on : b.dataset.off; if (w.textContent !== text) w.textContent = text; }
  }
  /** soft: it rolls out. Otherwise the page is let go at once, because somebody else is moving it. */
  function stop(soft) { if (!on && !rate) return; const was = on; on = false; if (opening) close(); opening = 0; if (!soft) { rate = 0; pos = null; } if (was) show(); }

  async function start() {
    if (on || busy) return; busy = true;
    try { if (scrollY >= top(last) - 8 || scrollY >= root.scrollHeight - innerHeight - 8) { await rewind(); clock = 0; } } finally { busy = false; }
    survey(); on = true; put = scrollY; pos = null; stay = 0; first = true;
    if (still()) { clock = find(scrollY); rate = 0; } else if (scrollY < 8 && open()) { opening = 0.001; clock = rate = 0; } else if (abs(at(clock) - scrollY) > 4) { clock = find(scrollY); rate = 0; }
    show();
  }

  /** One picture. Returns where the page is, to the fraction of a pixel, or null when the tour is not moving it. */
  function step(dt) {
    if (!on && !rate) return null;
    if (abs(scrollY - put) > 24) { stop(); return null; } // something else has moved the page
    if (still()) return jump(dt);
    if (opening) { opening += dt; if (!watched() && opening < 9) return null; opening = 0; }
    survey(); rate = clamp(rate + (on ? dt / TAKE : -dt / GIVE), 0, 1); clock = min(total, clock + dt * rate * rate * (3 - 2 * rate));
    pos = at(clock); scrollTo({ top: pos, behavior: 'instant' }); put = scrollY; mark();
    const now = pos; if (clock >= total) { rate = 0; stop(); } else if (!on && !rate) pos = null;
    return now;
  }
  /** Without motion: one section after the other, each shown at its middle. */
  function jump(dt) {
    if (!on) { rate = 0; return null; }
    if ((stay -= dt) > 0) return null;
    let n = 0; while (n < last && scrollY >= top(n + 1) - 8) n++;
    if (!first) n = min(n + 1, last); first = false;
    scrollTo({ top: n === last ? top(n) : (top(n) + end(n)) / 2, behavior: 'instant' }); put = scrollY; stay = read[n]; survey(); clock = find(scrollY); mark();
    if (n === last) stop();
    return null;
  }
  function mark() { const p = (clock / total).toFixed(3); if (p !== shown) { shown = p; for (const b of buttons) b.style.setProperty('--gone', p); } }

  for (const b of buttons) b.addEventListener('click', () => (on ? stop(true) : start()));
  const mine = (e) => buttons.some((b) => b.contains(e.target));
  for (const e of ['wheel', 'touchmove']) addEventListener(e, () => stop(), { passive: true });
  addEventListener('pointerdown', (e) => { if (!mine(e)) stop(true); }, { capture: true });
  addEventListener('keydown', (e) => {
    if (!on) return;
    if (e.key === 'Escape' || (e.key === ' ' && !e.target.closest('a, button, input'))) { e.preventDefault(); stop(true); } else if (/^(Arrow|Page|Home|End|Tab)/.test(e.key)) stop();
  });
  show();
  return { step, stop, start, get on() { return on; }, get seconds() { return total; }, get clock() { return clock; } };
}
