// Which hours can be booked. The working day is in Dharoon's time zone, wherever the visitor is.
export const HOUR = 3_600_000;
export const HOURS = { zone: 'Asia/Kolkata', days: [1, 2, 3, 4, 5, 6], from: 10, to: 18, months: 6, notice: 3 * HOUR, off: [] }; // days: 0 is Sunday. off: ['2027-01-15', …]

const makers = new Map();
function parts(t, zone) {
  if (!makers.has(zone)) makers.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  return Object.fromEntries(makers.get(zone).formatToParts(t).map((p) => [p.type, +p.value]));
}
const ahead = (t, zone) => { const p = parts(t, zone); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000; };
/** A clock time in a zone as a moment. */
export function moment(year, month, day, hour, zone) { const wall = Date.UTC(year, month - 1, day, hour); return wall - ahead(wall - ahead(wall, zone), zone); }

export function knownZone(zone) { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } }

/** The start of every free hour from now to the same date some months ahead. taken: a set of starts. */
export function free(now, taken = new Set(), h = HOURS) {
  const p = parts(now, h.zone), last = new Date(Date.UTC(p.year, p.month - 1 + h.months + 1, 0)); // the last day of that month, for the 31st
  const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(p.day, last.getUTCDate())), out = [];
  for (let day = Date.UTC(p.year, p.month - 1, p.day); day <= end; day += 24 * HOUR) {
    const d = new Date(day); if (!h.days.includes(d.getUTCDay()) || h.off.includes(d.toISOString().slice(0, 10))) continue;
    for (let hour = h.from; hour < h.to; hour++) { const t = moment(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hour, h.zone); if (t >= now + h.notice && !taken.has(t)) out.push(t); }
  }
  return out;
}
