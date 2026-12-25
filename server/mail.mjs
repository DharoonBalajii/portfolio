// The emails around an appointment, and how they are sent.
import { HOUR } from './slots.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (t, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(t).replace(',', '');
const shortDay = (t, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(t).replace(',', '');
const clock = (t, zone) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(t).replace(/\s/g, ' ').toLowerCase();
const place = (t, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'long' }).formatToParts(t).find((p) => p.type === 'timeZoneName').value;
const part = (t, zone, o) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...o }).format(t);
export const when = (t, zone) => ({ month: part(t, zone, { month: 'long' }), date: part(t, zone, { day: 'numeric' }), week: part(t, zone, { weekday: 'long' }), day: day(t, zone), short: shortDay(t, zone), from: clock(t, zone), to: clock(t + HOUR, zone), zone: place(t, zone) });

/* one look for all of them. Mail programs know neither variables nor oklch, so these are the page's colours in hex */
export const LOOK = { sky: '#bfe3ea', paper: '#faf7ee', ink: '#0d2a33', soft: '#48626b', rule: '#d9ddd3', tint: '#d3ecea', light: '#faf7ee', serif: "Georgia, 'Times New Roman', serif", sans: "'Helvetica Neue', Helvetica, Arial, sans-serif" };
const LINKS = [['dharoonbalajii.space', 'https://dharoonbalajii.space'], ['GitHub', 'https://github.com/DharoonBalajii'], ['LinkedIn', 'https://www.linkedin.com/in/dharoonbalajii/']];
const table = (style, inside, more = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${more} style="${style}">${inside}</table>`;
/** Dharoon's template: his name in the glass, the day as a calendar leaf, and for clients his signature. The two pictures are in public/mail; every email also reads well without them. */
function page({ peek, title, lead, w, who, link, action, after, bye }, site) {
  const L = LOOK, text = `font-family:${L.sans};font-size:16px;line-height:1.55;color:${L.ink};`, small = `font-family:${L.sans};font-size:14px;line-height:1.5;color:${L.soft};`, a = `color:${L.ink};text-decoration:underline;`;
  const row = (k, v) => `<tr><td valign="top" style="padding:12px 14px 12px 0;width:48px;border-top:1px solid ${L.rule};${text}color:${L.soft};">${k}</td><td valign="top" style="padding:12px 0;border-top:1px solid ${L.rule};${text}word-break:break-word;">${v}</td></tr>`;
  const rows = [...(who ? [row('Name', esc(who.name)), row('Email', `<a href="mailto:${esc(who.email)}" style="${a}">${esc(who.email)}</a>`)] : []), ...(link ? [row('Join', `<a href="${esc(link)}" style="${a}">${esc(link)}</a>`)] : [])].join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${L.sky};"><div style="display:none;max-height:0;overflow:hidden;">${esc(peek)}</div>
${table(`background:${L.sky};`, `<tr><td align="center" style="padding:24px 12px 32px;">
${table(`max-width:560px;background:${L.paper};border-radius:24px;overflow:hidden;`, `<tr><td bgcolor="${L.tint}" style="background:${L.tint};border-radius:24px 24px 0 0;"><img src="${esc(site)}/mail/header.jpg" width="560" alt="Dharoon Balajii" style="display:block;width:100%;height:auto;border:0;border-radius:24px 24px 0 0;font-family:${L.serif};font-size:30px;line-height:1.6;color:${L.ink};text-align:center;"></td></tr>
<tr><td style="padding:32px 24px 32px;">
<h1 style="margin:0 0 12px;font-family:${L.serif};font-weight:normal;font-size:32px;line-height:1.15;color:${L.ink};">${esc(title)}</h1>
<p style="margin:0 0 24px;${text}">${esc(lead)}</p>
${table('', `<tr><td width="104" align="center" valign="middle" bgcolor="${L.tint}" style="width:104px;background:${L.tint};border-radius:16px;padding:14px 0 12px;"><div style="${small}color:${L.ink};">${w.month}</div><div style="font-family:${L.serif};font-size:44px;line-height:1.05;padding-bottom:6px;color:${L.ink};">${w.date}</div><div style="${small}color:${L.ink};">${w.week}</div></td>
<td valign="middle" style="padding:0 0 0 18px;"><div style="font-family:${L.serif};font-size:20px;line-height:1.3;color:${L.ink};"><span style="white-space:nowrap;">${w.from}</span> <span style="white-space:nowrap;">to ${w.to}</span></div><div style="margin-top:6px;${small}">${esc(w.day)}<br>${esc(w.zone)}</div></td></tr>`)}
${rows ? table('margin-top:24px;', rows) : ''}
${action ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:${rows ? 12 : 24}px;"><tr><td bgcolor="${L.ink}" style="background:${L.ink};border-radius:999px;"><a href="${esc(action[1])}" style="display:inline-block;padding:14px 26px;font-family:${L.sans};font-size:16px;font-weight:bold;color:${L.light};text-decoration:none;">${esc(action[0])}</a></td></tr></table>` : ''}
${after ? `<p style="margin:24px 0 0;${text}${bye ? '' : `color:${L.soft};`}">${esc(after)}</p>` : ''}
${bye ? `<p style="margin:24px 0 0;${text}">${esc(bye)}</p><img src="${esc(site)}/mail/signature.png" width="248" height="80" alt="Dharoon Balajii" style="display:block;margin:0 0 -8px -2px;border:0;font-family:${L.serif};font-style:italic;font-size:24px;color:${L.ink};">` : ''}
</td></tr>`)}
${bye ? `<p style="margin:20px 0 0;${small}">${LINKS.map(([name, url]) => `<a href="${url}" style="${a}white-space:nowrap;">${name}</a>`).join(' &nbsp;&nbsp;&nbsp; ')}</p>` : ''}
</td></tr>`)}</body></html>`;
}
const plain = ({ title, lead, w, who, link, action, after, bye }) => [title, '', lead, '', ...(who ? [`Name: ${who.name}`, `Email: ${who.email}`] : []), `Day: ${w.day}`, `Time: ${w.from} to ${w.to}, ${w.zone}`, ...(link ? [`Join: ${link}`] : []), ...(action ? ['', `${action[0]}: ${action[1]}`] : []), ...(after ? ['', after] : []), ...(bye ? ['', bye, 'Dharoon Balajii', LINKS[0][1]] : [])].join('\n');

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
  const c = {
    confirm: { subject: `Confirmed: ${w.short}, ${w.from}`, peek: `${w.day}, ${w.from} to ${w.to}`, title: 'Your appointment is confirmed', lead: `Hi ${first}, thanks for booking an hour with me. The hour is yours.`, after: 'I’ll remind you one hour before. If you need to change anything, just reply to this email.', bye: 'See you then,' },
    notify: { subject: `New appointment: ${b.name}, ${w.short}, ${w.from}`, peek: `${b.name}, ${b.email}`, title: 'New appointment', lead: `${b.name} booked an hour with you. The confirmation goes out by itself.`, who: b, action: ['Cancel this appointment', stop], after: `Leave it as it is and the appointment stands. If you cancel, ${first} gets an email and the hour is free again.` },
    remind: { subject: `In one hour: your appointment at ${w.from}`, peek: `${w.day}, ${w.from} to ${w.to}`, title: 'See you in an hour', lead: `Hi ${first}, a quick reminder of your appointment with me.`, after: 'Something came up? Reply to this email and let me know.', bye: 'See you soon,' },
    'remind-owner': { subject: `In one hour: ${b.name}, ${w.from}`, peek: `${b.name}, ${b.email}`, title: 'Appointment in one hour', lead: `${b.name} is expecting you at ${w.from}.`, who: b },
    cancelled: { subject: `Cancelled: ${w.short}, ${w.from}`, peek: `The appointment on ${w.day} is cancelled`, title: 'Your appointment is cancelled', lead: `Hi ${first}, I am sorry, I have to cancel our appointment.`, action: ['Pick another time', `${o.site}/#book`], after: 'You can also reply to this email.', bye: 'Sorry again,' },
  }[kind]; c.w = w; if (kind !== 'cancelled') c.link = o.link;
  return { from: `Dharoon Balajii <${o.from}>`, to: [mine ? o.owner : b.email], reply_to: mine ? b.email : o.owner, subject: c.subject, html: page(c, o.site), text: plain(c), ...(kind === 'confirm' || kind === 'cancelled' ? { attachments: [calendar(b, o, kind === 'cancelled')] } : {}) };
}

/** Sends through Resend. The key stays in here: it is never logged and never leaves the server. */
export const resend = (key, get = fetch) => async (mail, id) => {
  const r = await get('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': id }, body: JSON.stringify(mail) });
  if (r.ok) return; const said = await r.json().catch(() => ({}));
  throw Object.assign(new Error(`Resend answered ${r.status}: ${said.message || said.name || 'no reason given'}`), { status: r.status });
};
