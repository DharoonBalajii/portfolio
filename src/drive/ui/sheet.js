// The six projects in full, on one sheet. Open it any time; the run waits.
const $ = (s, r = document) => r.querySelector(s);
export class Sheet {
  constructor(hooks) {
    const el = this.el = $('#sheet'); this.hooks = hooks; this.pages = [...el.querySelectorAll('.page')]; const list = $('.tabs', el);
    this.tabs = this.pages.map((p, i) => { const b = document.createElement('button'), id = 'page-' + (i + 1); b.type = 'button'; b.role = 'tab'; b.id = 'tab-' + (i + 1); b.innerHTML = '<span class="dot" aria-hidden="true"></span><span></span>'; b.lastChild.textContent = p.dataset.name; b.setAttribute('aria-controls', id); p.id = id; p.role = 'tabpanel'; p.tabIndex = 0; p.setAttribute('aria-labelledby', b.id); b.addEventListener('click', () => this.show(i)); list.append(b); return b; });
    list.addEventListener('keydown', (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; const to = d ? (this.i + d + 6) % 6 : e.key === 'Home' ? 0 : e.key === 'End' ? 5 : -1; if (to < 0) return; e.preventDefault(); this.show(to); this.tabs[to].focus(); });
    $('#resume').addEventListener('click', () => this.close()); $('#restart').addEventListener('click', () => { this.redo = true; this.close(); }); el.addEventListener('click', (e) => { if (e.target === el) this.close(); });
    el.addEventListener('close', () => { const redo = this.redo; this.redo = false; hooks.closed(redo); }); this.show(0);
  }
  show(i) { this.i = i; this.pages.forEach((p, k) => { p.hidden = k !== i; }); this.tabs.forEach((b, k) => { b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1; }); }
  get open() { return this.el.open; }
  /** running: a run is waiting behind the sheet. */
  up(running, got, i) { if (this.open) return; this.tabs.forEach((b, k) => { b.firstChild.dataset.got = got.has(k); }); $('#sheet-name').textContent = running ? 'Paused' : 'Six projects'; $('#resume').textContent = running ? 'Keep driving' : 'Close'; $('#restart').hidden = !running; if (i !== undefined) this.show(i); this.el.showModal(); (i !== undefined ? this.tabs[i] : $('#resume')).focus({ preventScroll: true }); }
  close() { if (this.open) this.el.close(); }
}
