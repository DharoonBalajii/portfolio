// try.mjs file: sends Dharoon one sample confirmation with the key in that file, to see that the key and the domain work and how the email looks.
import { readFileSync } from 'node:fs';
import { letter, resend } from './mail.mjs';
import { free, HOURS } from './slots.mjs';

const site = process.env.SITE || 'https://dharoonbalajii.space', owner = process.env.OWNER || 'hello@dharoonbalajii.space', from = process.env.FROM || 'appointments@dharoonbalajii.space', now = Date.now();
const sample = { id: 'sample', start: free(now)[0], name: 'Dharoon Balajii', email: owner, zone: HOURS.zone, made: now };
const { attachments, ...mail } = letter('confirm', sample, { site, owner, from, host: new URL(site).hostname, zone: HOURS.zone }); // no calendar entry: this is not a real appointment
try { await resend(readFileSync(process.argv[2], 'utf8').trim())({ ...mail, subject: 'Test: this is the confirmation your clients get' }, `try-${now}`); console.log(`Test email sent to ${owner}.`); }
catch (e) { console.error(e.message); process.exit(1); }
