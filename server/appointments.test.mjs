import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { appointments } from './appointments.mjs';
import { free, moment, HOUR, HOURS } from './slots.mjs';
import { resend } from './mail.mjs';

const NOW = Date.UTC(2026, 11, 25, 4, 30), DAY = 24 * HOUR; // Friday 25 December 2026, 10:00 in India
const ist = (t) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);

async function shop(o = {}) {
  const box = [], clock = { t: NOW }; let fail = null;
  const app = appointments({ file: ':memory:', now: () => clock.t, log: { error() {} }, site: 'https://dharoonbalajii.space', owner: 'owner@example.com', from: 'hello@dharoonbalajii.space', send: async (m, id) => { if (fail) throw fail; box.push({ ...m, id }); }, ...o });
  const s = createServer(app.handle); await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); const at = `http://127.0.0.1:${s.address().port}`;
  const post = (d, headers = {}) => fetch(`${at}/api/appointments`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof d === 'string' ? d : JSON.stringify(d) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  return { app, box, clock, at, post, fail: (e) => { fail = e; }, open: () => fetch(`${at}/api/appointments`).then((r) => r.json()), good: (n = 0) => ({ start: app.open()[n] / 1000, name: 'Asha Raman', email: 'asha@example.com', zone: 'Europe/Berlin' }), end: () => { s.close(); app.close(); } };
}

test('hours: Monday to Saturday, 10 to 6 in India, three hours of notice, six months ahead', () => {
  const f = free(NOW); assert.equal(ist(f[0]), 'Fri 13:00'); assert.equal(f.at(-1) <= moment(2027, 6, 25, 17, 'Asia/Kolkata'), true); assert.equal(f.at(-1), moment(2027, 6, 25, 17, 'Asia/Kolkata'));
  assert.ok(f.every((t) => !ist(t).startsWith('Sun'))); assert.deepEqual([...new Set(f.map((t) => ist(t).slice(4)))].sort(), ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']);
  assert.equal(free(NOW, new Set([f[0]]))[0], f[1]); assert.ok(!free(NOW, new Set(), { ...HOURS, off: ['2026-12-26'] }).some((t) => t > moment(2026, 12, 26, 0, HOURS.zone) && t < moment(2026, 12, 27, 0, HOURS.zone)));
});
test('hours: 31 August leads to the last day of February, and summer time keeps the clock time', () => {
  assert.equal(new Date(free(moment(2026, 8, 31, 9, 'Asia/Kolkata')).at(-1)).toISOString(), '2027-02-27T11:30:00.000Z'); // the 28th is a Sunday
  const h = { ...HOURS, zone: 'Europe/Berlin' }, at = (t) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(t); assert.equal(at(free(Date.UTC(2027, 1, 1), new Set(), h).at(-1)), '17');
});
test('a booking takes the hour, confirms to the client and tells the owner', async () => {
  const s = await shop(), d = s.good(3), r = await s.post(d); assert.equal(r.status, 201); await s.app.tick();
  assert.deepEqual(s.box.map((m) => m.to[0]), ['asha@example.com', 'owner@example.com']); const [client, owner] = s.box;
  assert.match(client.subject, /^Confirmed: Fri 25 Dec, 11:30 am$/); assert.match(client.text, /Central European Standard Time/); assert.equal(client.reply_to, 'owner@example.com'); assert.ok(s.box.every((m) => m.from === 'Dharoon Balajii <hello@dharoonbalajii.space>')); assert.match(client.html, /space\/mail\/header\.jpg/); assert.match(client.html, /space\/mail\/signature\.png/); assert.match(client.text, /See you then,\nDharoon Balajii/); assert.doesNotMatch(client.html + owner.html, /undefined|null/); assert.doesNotMatch(client.html + client.text, /cancel\//);
  assert.match(owner.text, /4:00 pm to 5:00 pm, India Standard Time/); assert.match(owner.text, /api\/appointments\/cancel\/[\w-]+\.[\w-]{43}/); assert.equal(owner.reply_to, 'asha@example.com');
  const ics = Buffer.from(client.attachments[0].content, 'base64').toString(); assert.match(ics, /DTSTART:20261225T103000Z\r\nDTEND:20261225T113000Z/); assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(!(await s.open()).open.includes(d.start)); assert.equal((await s.post({ ...d, email: 'b@example.com' })).status, 409); s.end();
});
test('two people at the same moment: only one gets the hour', async () => {
  const s = await shop(), d = s.good(); const r = await Promise.all(['a', 'b', 'c', 'd'].map((x) => s.post({ ...d, email: `${x}@example.com` }))); assert.deepEqual(r.map((x) => x.status).sort(), [201, 409, 409, 409]); s.end();
});
test('the reminder goes out one hour before, once, to both', async () => {
  const s = await shop(), d = s.good(20); await s.post(d); await s.app.tick(); assert.equal(s.box.length, 2);
  s.clock.t = d.start * 1000 - HOUR - 1000; await s.app.tick(); assert.equal(s.box.length, 2); s.clock.t += 1000; await s.app.tick(); await s.app.tick();
  assert.deepEqual(s.box.slice(2).map((m) => [m.to[0], m.subject.slice(0, 11)]), [['asha@example.com', 'In one hour'], ['owner@example.com', 'In one hour']]); s.end();
});
test('no reminder after the appointment has begun', async () => { const s = await shop(), d = s.good(20); await s.post(d); await s.app.tick(); s.clock.t = d.start * 1000 + 1; await s.app.tick(); assert.equal(s.box.length, 2); s.end(); });
test('the owner cancels: opening the link does nothing, the button tells the client and frees the hour', async () => {
  const s = await shop(), d = s.good(9); await s.post(d); await s.app.tick(); const link = s.at + new URL(/https:\S+cancel\S+/.exec(s.box[1].text)[0]).pathname;
  const look = await (await fetch(link)).text(); assert.match(look, /Cancel this appointment\?/); assert.ok(!(await s.open()).open.includes(d.start));
  assert.match(await (await fetch(link, { method: 'POST' })).text(), /Cancelled/); await s.app.tick(); assert.match(s.box[2].subject, /^Cancelled: /); assert.equal(s.box[2].to[0], 'asha@example.com'); assert.match(s.box[2].text, /#book/);
  assert.match(Buffer.from(s.box[2].attachments[0].content, 'base64').toString(), /METHOD:CANCEL[\s\S]*STATUS:CANCELLED/); assert.ok((await s.open()).open.includes(d.start));
  assert.match(await (await fetch(link, { method: 'POST' })).text(), /Already cancelled/); s.clock.t = d.start * 1000 - HOUR; await s.app.tick(); assert.equal(s.box.length, 3, 'no reminder and no second email');
  assert.equal((await s.post({ ...d, email: 'next@example.com' })).status, 409, 'now too soon'); s.end();
});
test('a changed cancel link is refused', async () => {
  const s = await shop(); await s.post(s.good()); await s.app.tick(); const link = s.at + new URL(/https:\S+cancel\S+/.exec(s.box[1].text)[0]).pathname; assert.equal((await fetch(link.slice(0, -2) + (link.endsWith('AA') ? 'BB' : 'AA'), { method: 'POST' })).status, 404); s.end();
});
test('wrong entries name the field', async () => {
  const s = await shop(), d = s.good(), bad = [[{ name: '' }, 400, 'name'], [{ name: 'Win at http://x.io' }, 400, 'name'], [{ name: '<b>Bo</b>' }, 400, 'name'], [{ email: 'asha@' }, 400, 'email'], [{ email: 'a@b.com, c@d.com' }, 400, 'email'], [{ email: 'a@b.com\nBcc: c@d.com' }, 400, 'email'], [{ start: d.start + 1800 }, 409, 'start'], [{ start: 'x' }, 400, 'start'], [{ start: d.start - 7 * 86400 }, 409, 'start'], [{ website: 'x' }, 400, null]];
  for (const [change, status, field] of bad) { const r = await s.post({ ...d, ...change }); assert.deepEqual([r.status, r.field], [status, field], JSON.stringify(change)); }
  s.clock.t += 11 * 60_000; for (const x of ['{', 'null', '[]']) assert.equal((await s.post(x)).status, 400); assert.equal((await s.post('x'.repeat(5000))).status, 413); assert.equal((await s.post(d, { Origin: 'https://elsewhere.example' })).status, 403); assert.equal(s.box.length, 0);
  s.clock.t += 11 * 60_000; for (const name of ['Bo', "Siobhán O'Neill-Murphy", 'தரூண் பாலாஜி', 'José M. García']) assert.equal((await s.post({ ...s.good(5), name, email: `${name.length}@example.com` }, { 'cf-connecting-ip': name.length + '' })).status, 201, name); s.end();
});
test('limits: two appointments per address, eight a day per visitor, twelve tries', async () => {
  const s = await shop(); for (const want of [201, 201, 429]) assert.equal((await s.post(s.good())).status, want);
  for (const [i, want] of [201, 201, 201, 201, 201, 201, 429].entries()) /* eight a day from one address: a whole campus can share it */ assert.equal((await s.post({ ...s.good(), email: `p${i}@example.com` })).status, want); for (let i = 0; i < 6; i++) await s.post({}); assert.match((await s.post({})).error, /ten minutes/); s.end();
});
test('an email that fails is tried again; a refused address is not; a wrong key costs no tries', async () => {
  const s = await shop(); s.fail(Object.assign(new Error('busy'), { status: 429 })); await s.post(s.good(9)); await s.app.tick(); assert.equal(s.box.length, 0); s.fail(null); await s.app.tick(); assert.equal(s.box.length, 0, 'waits first'); s.clock.t += 31_000; await s.app.tick(); assert.equal(s.box.length, 2); s.end();
  const r = await shop(); r.fail(Object.assign(new Error('no such address'), { status: 422 })); await r.post(r.good(9)); await r.app.tick(); r.fail(null); r.clock.t += DAY / 8; await r.app.tick(); assert.equal(r.box.length, 0); r.end();
  const k = await shop(); k.fail(Object.assign(new Error('bad key'), { status: 401 })); await k.post(k.good(40)); for (let i = 0; i < 20; i++) { await k.app.tick(); k.clock.t += 11 * 60_000; } k.fail(null); await k.app.tick(); assert.equal(k.box.length, 2); k.end();
});
test('old bookings are deleted', async () => { const s = await shop(); await s.post(s.good()); await s.app.tick(); s.clock.t += 91 * DAY; await s.app.tick(); assert.equal(s.app.db.prepare('SELECT count(*) n FROM bookings').get().n, 0); assert.equal(s.app.db.prepare('SELECT count(*) n FROM mails').get().n, 0); s.end(); });
test('without a key the page is told, and nothing is booked', async () => { const s = await shop({ send: null }); assert.equal((await fetch(`${s.at}/api/appointments`)).status, 503); assert.equal((await s.post(s.good())).status, 503); s.end(); });
test('Resend: the request it gets, and errors that never contain the key', async () => {
  let got; await resend('test-key', async (url, r) => { got = { url, ...r }; return { ok: true }; })({ subject: 'x' }, 'abc'); assert.equal(got.url, 'https://api.resend.com/emails'); assert.equal(got.headers.Authorization, 'Bearer test-key'); assert.equal(got.headers['Idempotency-Key'], 'abc');
  await assert.rejects(resend('test-key', async () => ({ ok: false, status: 403, json: async () => ({ message: 'The domain is not verified.' }) }))({}, 'x'), (e) => e.status === 403 && /not verified/.test(e.message) && !/test-key/.test(e.message));
});
test('the kept list is always the true one: after a booking, after a cancellation, and as time goes by', async () => {
  const s = await shop(), same = async (why) => assert.deepEqual((await s.open()).open, s.app.open().map((t) => t / 1000), why);
  await same('at first'); const d = s.good(2); await s.post(d); assert.ok(!(await s.open()).open.includes(d.start)); await same('booked');
  await s.app.tick(); await fetch(s.box.find((m) => m.to[0] === 'owner@example.com').text.match(/https:\S+cancel\/\S+/)[0].replace('https://dharoonbalajii.space', s.at), { method: 'POST' }); assert.ok((await s.open()).open.includes(d.start)); await same('cancelled');
  for (const t of [1, HOUR - 1, HOUR, HOUR + 1, 5 * HOUR, 14 * HOUR - 1, 14 * HOUR + 1, DAY, 3 * DAY + 7]) { s.clock.t = NOW + t; await same(`after ${t} ms`); } s.end();
});
