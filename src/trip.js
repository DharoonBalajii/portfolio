// The two pages hand over to each other: a word about what is going on and a picture of the last moment,
// so the next page can open on exactly what was on screen. A short script in each page's HTML shows the
// picture before anything else is drawn.
const KEY = 'pearl-trip', FRESH = 15000, KEPT = 'pearl-run';

/** What the visitor has chosen on either page: sound, motion, paint, quality. */
export const kept = () => { try { return JSON.parse(localStorage.getItem(KEPT)) || {}; } catch { return {}; } };
export const keep = (o) => { try { localStorage.setItem(KEPT, JSON.stringify({ ...kept(), ...o })); } catch { /* private window */ } };
/** Whether the car has been out: from then on it is parked on the portfolio, for as long as this tab lives. */
export const parked = (yes) => { try { if (yes) sessionStorage.setItem('pearl-car', '1'); return !!sessionStorage.getItem('pearl-car'); } catch { return false; } };

/** Leave word for the next page. kind: 'in' through the glass into the game, 'out' back to the portfolio, 'same' the game again at another quality. */
export function pack(kind, o = {}) {
  const t = { kind, at: Date.now(), ...o };
  for (const x of [t, { ...t, empty: undefined }, { ...t, empty: undefined, still: undefined }]) try { sessionStorage.setItem(KEY, JSON.stringify(x)); return; } catch { /* too big, or a private window */ }
}
/** What the last page said. It is told once. */
export function unpack() {
  try { const t = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); return t && Date.now() - t.at < FRESH ? t : null; } catch { return null; }
}
/** A picture of a canvas. Call it in the same breath as the drawing, before the browser clears it. */
export function picture(canvas, most = 1600, quality = 0.84) {
  const k = Math.min(1, most / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas');
  c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
  const g = c.getContext('2d', { alpha: false }); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
