// Appointments: which hours are free, booking one, cancelling it, and the emails around it.
import { DatabaseSync } from 'node:sqlite';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { free, knownZone, HOUR, HOURS } from './slots.mjs';
import { letter, when, LOOK } from './mail.mjs';

const QUARTER = HOUR / 4, DAY = 24 * HOUR, KEEP = 90 * DAY; // names and addresses are deleted this long after the appointment
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]{0,78}[\p{L}\p{M}.]$/u, EMAIL = /^[A-Z0-9._%+-]{1,64}@(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z]{2,24}$/i;

/**
 * file: the database. send(mail, id): delivers one email, or null while no key is set. now: the clock.
 * o: { site, owner, from, link }. handle(req, res) answers everything under /api/appointments, tick() sends what is due.
 */
export function appointments({ file, send, now = Date.now, log = console, hours = HOURS, ...o }) {
  o = { host: new URL(o.site).hostname, zone: hours.zone, ...o };
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS secret (value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, start INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, zone TEXT NOT NULL, made INTEGER NOT NULL, cancelled INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS one_an_hour ON bookings (start) WHERE cancelled IS NULL;
    CREATE TABLE IF NOT EXISTS mails (id INTEGER PRIMARY KEY, booking TEXT NOT NULL REFERENCES bookings ON DELETE CASCADE, kind TEXT NOT NULL, due INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, sent INTEGER, error TEXT, UNIQUE (booking, kind));`);
  if (!db.prepare('SELECT 1 FROM secret').get()) db.prepare('INSERT INTO secret VALUES (?)').run(randomBytes(32).toString('hex'));
  const secret = db.prepare('SELECT value FROM secret').get().value;
  const q = {
    taken: db.prepare('SELECT start FROM bookings WHERE cancelled IS NULL AND start > ?'), one: db.prepare('SELECT * FROM bookings WHERE id = ?'),
    add: db.prepare('INSERT INTO bookings (id, start, name, email, zone, made) VALUES (?, ?, ?, ?, ?, ?)'), post: db.prepare('INSERT OR IGNORE INTO mails (booking, kind, due) VALUES (?, ?, ?)'),
    coming: db.prepare('SELECT count(*) n FROM bookings WHERE cancelled IS NULL AND start > ? AND lower(email) = lower(?)'), today: db.prepare('SELECT count(*) n FROM bookings WHERE made > ?'),
    cancel: db.prepare('UPDATE bookings SET cancelled = ? WHERE id = ? AND cancelled IS NULL'), drop: db.prepare('DELETE FROM mails WHERE booking = ? AND sent IS NULL'),
    due: db.prepare('SELECT * FROM mails WHERE sent IS NULL AND due <= ? AND tries < 12 ORDER BY due, id LIMIT 20'), sent: db.prepare('UPDATE mails SET sent = ?, error = NULL WHERE id = ?'),
    failed: db.prepare('UPDATE mails SET tries = ?, due = ?, error = ? WHERE id = ?'), skip: db.prepare('DELETE FROM mails WHERE id = ?'), old: db.prepare('DELETE FROM bookings WHERE start < ?'),
  };
  const all = (work) => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const open = () => free(now(), new Set(q.taken.all(now()).map((r) => r.start)), hours);
  /* Working out six months of hours takes a while, so the answer for the page is kept. It is made again after a booking or a cancellation, and every quarter of an hour, because hours and days only ever run out on one. Booking itself always looks afresh. */
  let kept = null;
  function list() { const until = Math.ceil(now() / QUARTER); if (kept?.until !== until) kept = { until, text: JSON.stringify({ zone: hours.zone, open: open().map((t) => t / 1000) }) }; return kept.text; }

  /* the cancel link in Dharoon's email: nobody can guess it, and it is worked out again instead of being stored */
  const sign = (id) => createHmac('sha256', secret).update(`cancel:${id}`).digest('base64url'), stop = (b) => `${o.site}/api/appointments/cancel/${b.id}.${sign(b.id)}`;
  function known(token) { const [id, mac = ''] = String(token).split('.'), want = Buffer.from(sign(id)), got = Buffer.from(mac); return want.length === got.length && timingSafeEqual(want, got) ? q.one.get(id) : undefined; }

  /* somebody trying again and again is asked to wait */
  const seen = new Map();
  function often(who, most, span) { if (o.dev) return false; const t = now(), list = (seen.get(who) || []).filter((x) => x > t - span); list.push(t); seen.set(who, list); if (seen.size > 5000) for (const [k, v] of seen) if (v.at(-1) < t - DAY) seen.delete(k); return list.length > most; }

  function book(d, who) {
    const no = (status, field, error) => ({ status, body: { error, field } });
    if (often(`try ${who}`, 12, 10 * 60_000)) return no(429, null, 'That was a lot of tries. Please wait ten minutes.');
    const name = String(d.name ?? '').normalize('NFC').trim().replace(/\s+/g, ' '), email = String(d.email ?? '').trim(), start = Number(d.start) * 1000, zone = typeof d.zone === 'string' && d.zone.length < 64 && knownZone(d.zone) ? d.zone : hours.zone;
    if (d.website) return no(400, null, 'This looks like an automatic entry. Please email me instead.');
    if (!NAME.test(name)) return no(400, 'name', name ? 'Please use letters only.' : 'Please enter your name.');
    if (email.length > 254 || /\.\.|^\.|\.@/.test(email) || !EMAIL.test(email)) return no(400, 'email', email ? 'This address does not look complete.' : 'Please enter your email address.');
    if (!Number.isFinite(start)) return no(400, 'start', 'Please pick a day and a time.');
    if (!open().includes(start)) return no(409, 'start', 'That hour is no longer free. Please pick another one.');
    if (q.coming.get(now(), email).n >= 2) return no(429, null, 'You already have two appointments coming up. Reply to one of the emails to change it.');
    if (q.today.get(now() - DAY).n >= 25) return no(429, null, 'No more bookings today. Please email me instead.');
    if (often(`book ${who}`, 8, DAY)) return no(429, null, 'That is enough for one day. Please email me instead.');
    const id = randomUUID(), t = now();
    try { all(() => { q.add.run(id, start, name, email, zone, t); q.post.run(id, 'confirm', t); q.post.run(id, 'notify', t); q.post.run(id, 'remind', start - HOUR); q.post.run(id, 'remind-owner', start - HOUR); }); kept = null; }
    catch (e) { if (/UNIQUE/.test(e.message)) return no(409, 'start', 'Someone just took that hour. Please pick another one.'); throw e; }
    return { status: 201, body: { start: start / 1000, name, email } };
  }
  function cancel(b) { kept = null; return all(() => { const t = now(); if (!q.cancel.run(t, b.id).changes) return false; q.drop.run(b.id); q.post.run(b.id, 'cancelled', t); return true; }); }

  let busy = null;
  /** Sends every email that is due. What fails is tried again, later and later. */
  function tick() { return busy ||= work().finally(() => { busy = null; }); }
  async function work() {
    q.old.run(now() - KEEP); if (!send) return;
    for (const m of q.due.all(now())) {
      const b = q.one.get(m.booking); if (m.kind.startsWith('remind') && (b.cancelled || b.start <= now())) { q.skip.run(m.id); continue; } // too late to remind anybody
      try { await send(letter(m.kind, b, o, stop(b)), `${b.id}-${m.kind}`); q.sent.run(now(), m.id); }
      catch (e) {
        const key = e.status === 401 || e.status === 403, never = e.status === 400 || e.status === 422; // a wrong key is not this email's fault, a refused address is
        q.failed.run(never ? 99 : key ? m.tries : m.tries + 1, now() + (key ? 10 * 60_000 : Math.min(30_000 * 2 ** m.tries, HOUR)), String(e.message).slice(0, 300), m.id);
        log.error(`Email ${m.kind} for ${b.id} not sent${never ? ', giving up' : ''}: ${e.message}`);
      }
    }
  }

  /* ---------- web ---------- */
  const reply = (res, status, body, type = 'application/json') => { res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...(type === 'text/html' ? { 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" } : {}) }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  const read = async (req) => { let s = ''; for await (const c of req) { s += c; if (s.length > 4096) throw Object.assign(new Error('Too long'), { status: 413 }); } return s; };
  async function handle(req, res) {
    try {
      const path = new URL(req.url, o.site).pathname.replace(/\/$/, ''), who = req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
      if (path === '/api/appointments' && req.method === 'GET') return send ? reply(res, 200, list()) : reply(res, 503, { error: 'Booking is not switched on yet.' });
      if (path === '/api/appointments' && req.method === 'POST') {
        if (!send) return reply(res, 503, { error: 'Booking is not switched on yet.' });
        if (req.headers.origin && new URL(req.headers.origin).host !== (o.dev ? req.headers.host : new URL(o.site).host)) return reply(res, 403, { error: 'Please book on the page itself.' });
        if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return reply(res, 415, { error: 'JSON only.' });
        let d; try { d = JSON.parse(await read(req)); } catch (e) { return reply(res, e.status || 400, { error: 'That could not be read.' }); }
        const r = book(d && typeof d === 'object' ? d : {}, who); reply(res, r.status, r.body); if (r.status === 201) tick(); return;
      }
      const token = /^\/api\/appointments\/cancel\/([\w.-]{20,120})$/.exec(path)?.[1];
      if (token && (req.method === 'GET' || req.method === 'POST')) {
        if (often(`link ${who}`, 40, 10 * 60_000)) return reply(res, 429, note('Please wait a little', 'That was a lot of tries. Try again in ten minutes.'), 'text/html');
        const b = known(token); if (!b) return reply(res, 404, note('This link does not work', 'The appointment is long past, or part of the link is missing.'), 'text/html');
        const w = when(b.start, hours.zone), text = `${b.name}, ${w.day}, ${w.from} to ${w.to}`, first = b.name.split(' ')[0];
        if (b.cancelled) return reply(res, 200, note('Already cancelled', text), 'text/html');
        if (b.start <= now()) return reply(res, 200, note('This one is over', text), 'text/html');
        if (req.method === 'GET') return reply(res, 200, note('Cancel this appointment?', text, `${first} gets an email, and the hour is free again.`, 'Yes, cancel it'), 'text/html'); // opening the link changes nothing: mail programs open links by themselves
        cancel(b); reply(res, 200, note('Cancelled', text, `${first} is being told by email.`), 'text/html'); tick(); return;
      }
      reply(res, 404, { error: 'Nothing here.' });
    } catch (e) { log.error(e); if (!res.headersSent) reply(res, 500, { error: 'Something broke on my side. Please try again, or email me.' }); }
  }
  return { handle, tick, open, close: () => db.close(), db };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const note = (title, text, more, button) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>
:root { --sky: ${LOOK.sky}; --paper: ${LOOK.paper}; --ink: ${LOOK.ink}; --soft: ${LOOK.soft}; --serif: ${LOOK.serif}; --sans: ${LOOK.sans}; }
* { box-sizing: border-box; } body { margin: 0; min-height: 100vh; min-height: 100svh; display: grid; place-items: center; padding: 20px; background: var(--sky); color: var(--ink); font: 1rem/1.55 var(--sans); }
main { width: 100%; max-width: 32rem; padding: clamp(28px, 6vw, 44px); border-radius: 24px; background: var(--paper); } h1 { margin: 0 0 12px; font: 400 clamp(1.8rem, 6vw, 2.4rem)/1.1 var(--serif); overflow-wrap: break-word; } p { margin: 0 0 8px; } .soft { color: var(--soft); }
form { margin: 24px 0 0; } button { min-height: 48px; padding: 0 26px; border: 0; border-radius: 999px; background: var(--ink); color: var(--paper); font: 700 1rem var(--sans); cursor: pointer; } button:active { transform: translateY(1px); } :focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
</style></head><body><main><h1>${esc(title)}</h1><p>${esc(text)}</p>${more ? `<p class="soft">${esc(more)}</p>` : ''}${button ? `<form method="post"><button>${esc(button)}</button></form>` : ''}</main></body></html>`;
