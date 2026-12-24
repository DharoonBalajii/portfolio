// try.mjs file: sends one test email to Dharoon with the key in that file, to see that the key and the domain work.
import { readFileSync } from 'node:fs';
import { resend } from './mail.mjs';

const owner = process.env.OWNER || 'hello@dharoonbalajii.space', from = process.env.FROM || 'appointments@dharoonbalajii.space';
try {
  await resend(readFileSync(process.argv[2], 'utf8').trim())({ from: `Dharoon Balajii <${from}>`, to: [owner], subject: 'Appointments are switched on', text: 'This is the test email of the booking page on dharoonbalajii.space. Every booking will arrive here.' }, `try-${Date.now()}`);
  console.log(`Test email sent to ${owner}.`);
} catch (e) { console.error(e.message); process.exit(1); }
