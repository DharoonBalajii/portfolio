// The emails around an appointment, and how they are sent.
import { HOUR } from './slots.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (t, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(t).replace(',', '');
const shortDay = (t, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(t).replace(',', '');
const clock = (t, zone) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(t).replace(/\s/g, ' ').toLowerCase();
const place = (t, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'long' }).formatToParts(t).find((p) => p.type === 'timeZoneName').value;
export const when = (t, zone) => ({ day: day(t, zone), short: shortDay(t, zone), from: clock(t, zone), to: clock(t + HOUR, zone), zone: place(t, zone) });

/* one look for all of them. Mail programs know neither variables nor oklch, so these are the page's colours in hex */
export const LOOK = { sky: '#bfe3ea', paper: '#faf7ee', ink: '#0d2a33', soft: '#48626b', rule: '#d5dcd8', tint: '#d3ecea', light: '#faf7ee', serif: "Georgia, 'Times New Roman', serif", sans: "'Helvetica Neue', Helvetica, Arial, sans-serif" };
function page({ peek, title, lead, rows, action, after }) {
  const L = LOOK, text = `font-family:${L.sans};font-size:16px;line-height:1.55;color:${L.ink};`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;background:${L.sky};"><div style="display:none;max-height:0;overflow:hidden;">${esc(peek)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${L.sky};"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${L.paper};border-radius:24px;"><tr><td style="padding:32px 24px 28px;">
<p style="margin:0 0 28px;${text}font-weight:bold;">Dharoon Balajii</p>
<h1 style="margin:0 0 12px;font-family:${L.serif};font-weight:normal;font-size:32px;line-height:1.15;color:${L.ink};">${esc(title)}</h1>
<p style="margin:0 0 24px;${text}">${esc(lead)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${L.tint};border-radius:16px;"><tr><td style="padding:8px 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.map(([k, v], i) => `<tr><td valign="top" style="padding:12px 14px 12px 0;width:48px;${text}font-size:14px;color:${L.soft};${i ? `border-top:1px solid ${L.rule};` : ''}">${esc(k)}</td><td valign="top" style="padding:12px 0;${text}font-weight:bold;${i ? `border-top:1px solid ${L.rule};` : ''}">${[].concat(v).map((x) => (/^https:/.test(x) ? `<a href="${esc(x)}" style="color:${L.ink};">${esc(x)}</a>` : esc(x))).join('<br>')}</td></tr>`).join('')}</table>
</td></tr></table>
${action ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td style="background:${L.ink};border-radius:999px;"><a href="${esc(action[1])}" style="display:inline-block;padding:14px 26px;font-family:${L.sans};font-size:16px;font-weight:bold;color:${L.light};text-decoration:none;">${esc(action[0])}</a></td></tr></table>` : ''}
${after ? `<p style="margin:24px 0 0;${text}color:${L.soft};">${esc(after)}</p>` : ''}
</td></tr></table></td></tr></table></body></html>`;
}
const plain = ({ title, lead, rows, action, after }) => [title, '', lead, '', ...rows.map(([k, v]) => `${k}: ${[].concat(v).join(', ')}`), ...(action ? ['', `${action[0]}: ${action[1]}`] : []), ...(after ? ['', after] : [])].join('\n');

/* a calendar entry, so the hour lands in the client's calendar and leaves it again when it is cancelled */
const stamp = (t) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, ''), tidy = (s) => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const fold = (line) => { let out = '', n = 0; for (const c of line) { const w = Buffer.byteLength(c); if (n + w > 74) { out += '\r\n '; n = 1; } out += c; n += w; } return out; };
export function calendar(b, o, gone) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dharoonbalajii.space//Appointments//EN', `METHOD:${gone ? 'CANCEL' : 'REQUEST'}`, 'BEGIN:VEVENT', `UID:${b.id}@${o.host}`, `SEQUENCE:${gone ? 1 : 0}`, `DTSTAMP:${stamp(gone ? b.cancelled : b.made)}`, `DTSTART:${stamp(b.start)}`, `DTEND:${stamp(b.start + HOUR)}`, `SUMMARY:${tidy(`${b.name} and Dharoon Balajii`)}`,
    ...(o.link ? [`LOCATION:${tidy(o.link)}`] : []), `STATUS:${gone ? 'CANCELLED' : 'CONFIRMED'}`, `ORGANIZER;CN=Dharoon Balajii:mailto:${o.owner}`, `ATTENDEE;CN="${b.name.replace(/"/g, '')}";PARTSTAT=ACCEPTED:mailto:${b.email}`, 'END:VEVENT', 'END:VCALENDAR'];
  return { filename: gone ? 'cancelled.ics' : 'appointment.ics', content: Buffer.from(lines.map(fold).join('\r\n') + '\r\n').toString('base64'), content_type: `text/calendar; charset=utf-8; method=${gone ? 'CANCEL' : 'REQUEST'}` };
}

/** kind: confirm, notify, remind, remind-owner or cancelled. o: { owner, from, host, site, zone, link }. stop: the address of the cancel page. */
export function letter(kind, b, o, stop) {
  const mine = kind === 'notify' || kind === 'remind-owner', zone = mine ? o.zone : b.zone, w = when(b.start, zone), first = b.name.split(' ')[0];
  const rows = [['Day', w.day], ['Time', [`${w.from} to ${w.to}`, w.zone]], ...(o.link && kind !== 'cancelled' ? [['Join', o.link]] : [])];
  const c = {
    confirm: { subject: `Confirmed: ${w.short}, ${w.from}`, peek: `${w.day}, ${w.from} to ${w.to}`, title: 'Your appointment is confirmed', lead: `Hi ${first}, thanks for booking an hour with me.`, rows, after: 'You will get a reminder one hour before. If you need to change anything, just reply to this email.' },
    notify: { subject: `New appointment: ${b.name}, ${w.short}, ${w.from}`, peek: `${b.name}, ${b.email}`, title: 'New appointment', lead: `${b.name} booked an hour with you. The confirmation goes out by itself.`, rows: [['Name', b.name], ['Email', b.email], ...rows], action: ['Cancel this appointment', stop], after: `Leave it as it is and the appointment stands. If you cancel, ${first} gets an email and the hour is free again.` },
    remind: { subject: `In one hour: your appointment at ${w.from}`, peek: `${w.day}, ${w.from} to ${w.to}`, title: 'See you in an hour', lead: `Hi ${first}, a quick reminder of your appointment with me.`, rows, after: 'Something came up? Reply to this email and let me know.' },
    'remind-owner': { subject: `In one hour: ${b.name}, ${w.from}`, peek: `${b.name}, ${b.email}`, title: 'Appointment in one hour', lead: `${b.name} is expecting you at ${w.from}.`, rows: [['Name', b.name], ['Email', b.email], ...rows] },
    cancelled: { subject: `Cancelled: ${w.short}, ${w.from}`, peek: `The appointment on ${w.day} is cancelled`, title: 'Your appointment is cancelled', lead: `Hi ${first}, I am sorry, I have to cancel our appointment.`, rows, action: ['Pick another time', `${o.site}/#book`], after: 'You can also reply to this email.' },
  }[kind];
  return { from: `Dharoon Balajii <${o.from}>`, to: [mine ? o.owner : b.email], reply_to: mine ? b.email : o.owner, subject: c.subject, html: page(c), text: plain(c), ...(kind === 'confirm' || kind === 'cancelled' ? { attachments: [calendar(b, o, kind === 'cancelled')] } : {}) };
}

/** Sends through Resend. The key stays in here: it is never logged and never leaves the server. */
export const resend = (key, get = fetch) => async (mail, id) => {
  const r = await get('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': id }, body: JSON.stringify(mail) });
  if (r.ok) return; const said = await r.json().catch(() => ({}));
  throw Object.assign(new Error(`Resend answered ${r.status}: ${said.message || said.name || 'no reason given'}`), { status: r.status });
};
