// Keys, touch and gamepads, all read as the same five numbers.
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost', KeyC: 'back' };
export class Input {
  constructor(el) {
    this.down = {}; this.steer = this.gas = this.brake = this.drift = this.boost = this.back = 0; this.used = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'; this.active = false; this.hooks = {};
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; const k = KEYS[e.code]; if (this.active && k) { this.down[k] = 1; this.used = 'keys'; e.preventDefault(); } if (!e.repeat) this.hooks.key?.(e); });
    addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) this.down[k] = 0; }); addEventListener('blur', () => { this.down = {}; this.t = {}; });
    this.t = {}; const ids = new Map(); const set = () => { const v = [...ids.values()]; this.t = { left: v.includes('left') ? 1 : 0, right: v.includes('right') ? 1 : 0, brake: v.includes('brake') ? 1 : 0, boost: v.includes('boost') ? 1 : 0, drift: v.includes('drift') ? 1 : 0 }; };
    el.addEventListener('pointerdown', (e) => { if (!this.active || e.pointerType === 'mouse') return; this.used = 'touch'; const b = e.target.closest?.('[data-pad]'); ids.set(e.pointerId, b ? b.dataset.pad : e.clientX < innerWidth / 2 ? 'left' : 'right'); set(); });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { if (ids.delete(e.pointerId)) set(); });
  }
  release() { this.down = {}; this.t = {}; }
  read() {
    const d = this.down, t = this.t; let s = (d.right || t.right ? 1 : 0) - (d.left || t.left ? 1 : 0), gas = d.gas || 0, brake = d.brake || t.brake || 0, drift = d.drift || t.drift || 0, boost = d.boost || t.boost || 0, back = d.back || 0;
    const p = navigator.getGamepads?.() || []; for (const g of p) { if (!g || !g.connected) continue; const x = Math.abs(g.axes[0]) > 0.12 ? g.axes[0] : 0, b = (i) => g.buttons[i]?.value || 0; if (x || b(7) > 0.05 || b(6) > 0.05 || b(0) || b(14) || b(15)) this.used = 'pad'; if (this.used === 'pad') { s = x || b(15) - b(14) || s; gas = Math.max(gas, b(7)); brake = Math.max(brake, b(6)); boost = Math.max(boost, b(0), b(5)); drift = Math.max(drift, b(2), b(1)); back = Math.max(back, b(4)); } if (b(9) && !this.pp) this.hooks.pause?.(); this.pp = b(9); }
    gas = brake > 0.05 ? 0 : 1; // the city is falling down: nobody lifts off
    Object.assign(this, { steer: s, gas, brake, drift, boost, back }); return this;
  }
}
