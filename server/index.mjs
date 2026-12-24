// The appointment service on the server. nginx passes /api/appointments to it; systemd hands it the Resend key as a private file.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appointments } from './appointments.mjs';
import { resend } from './mail.mjs';
import { HOURS } from './slots.mjs';

const env = process.env, number = (v, or) => (v?.trim() ? Number(v) : or), list = (v) => (v || '').split(/[\s,]+/).filter(Boolean);
let key = ''; try { key = readFileSync(join(env.CREDENTIALS_DIRECTORY || '', 'resend'), 'utf8').trim(); } catch { /* not set yet */ }
if (!key) console.warn('No Resend key yet: the page offers the email address instead of the calendar.');
const app = appointments({
  file: join(env.STATE_DIRECTORY || '.', 'appointments.db'), send: key ? resend(key) : null,
  site: env.SITE || 'https://dharoonbalajii.space', owner: env.OWNER || 'hello@dharoonbalajii.space', from: env.FROM || 'appointments@dharoonbalajii.space', link: env.MEETING_LINK || '',
  hours: { ...HOURS, days: env.DAYS ? list(env.DAYS).map(Number) : HOURS.days, from: number(env.OPENS, HOURS.from), to: number(env.CLOSES, HOURS.to), off: list(env.DAYS_OFF) },
});
const server = createServer(app.handle).listen(number(env.PORT, 8795), '127.0.0.1', () => console.log('Appointments are open'));
const timer = setInterval(() => app.tick().catch(console.error), 20_000); app.tick().catch(console.error);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { clearInterval(timer); server.close(() => app.tick().catch(() => {}).finally(() => { app.close(); process.exit(0); })); server.closeAllConnections?.(); });
