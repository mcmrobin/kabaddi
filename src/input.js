// Keyboard and touch controls, folded into one input state:
// { mx, my } movement, ch = chant held, tk / sw = press counters for tackle and swap.

export class Input {
  constructor() {
    this.keys = new Set();
    this.state = { mx: 0, my: 0, ch: 0, tk: 0, sw: 0 };
    this.stick = { x: 0, y: 0 };
    this.touchChant = false;
    this.onKey = null; // (code) => void for menu shortcuts
    addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        if (e.code === 'KeyX' || e.code === 'KeyK' || e.code === 'Enter' || e.code === 'NumpadEnter') this.state.tk++;
        if (e.code === 'KeyQ' || e.code === 'Tab' || e.code === 'KeyE') this.state.sw++;
        this.onKey?.(e.code);
      }
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  read() {
    const k = this.keys;
    let mx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    let my = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0);
    if (this.stick.x || this.stick.y) { mx = this.stick.x; my = this.stick.y; }
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    this.state.mx = Math.round(mx * 100) / 100;
    this.state.my = Math.round(my * 100) / 100;
    this.state.ch = (k.has('Space') || k.has('KeyZ') || this.touchChant) ? 1 : 0;
    return this.state;
  }

  /** On-screen joystick (left half) and CHANT / TACKLE / SWAP buttons for phones. */
  mountTouch(root) {
    const pad = document.createElement('div');
    pad.className = 'touch';
    pad.innerHTML = `
      <div class="stick-zone"><div class="stick-base"><div class="stick-knob"></div></div></div>
      <div class="tbtns">
        <button class="tbtn swap" data-b="sw">SWAP</button>
        <button class="tbtn tackle" data-b="tk">TACKLE<small>பிடி</small></button>
        <button class="tbtn chant" data-b="ch">CHANT<small>சடுகுடு</small></button>
      </div>`;
    root.appendChild(pad);
    const zone = pad.querySelector('.stick-zone'), base = pad.querySelector('.stick-base'), knob = pad.querySelector('.stick-knob');
    let sid = null, ox = 0, oy = 0;
    const R = 46;
    zone.addEventListener('pointerdown', (e) => {
      sid = e.pointerId; zone.setPointerCapture(sid);
      const r = zone.getBoundingClientRect();
      ox = e.clientX; oy = e.clientY;
      base.style.left = `${e.clientX - r.left}px`; base.style.top = `${e.clientY - r.top}px`;
      base.classList.add('on');
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== sid) return;
      let dx = e.clientX - ox, dy = e.clientY - oy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const dead = 6;
      this.stick.x = Math.abs(dx) < dead ? 0 : dx / R;
      this.stick.y = Math.abs(dy) < dead ? 0 : dy / R;
    });
    const end = (e) => { if (e.pointerId !== sid) return; sid = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; base.classList.remove('on'); };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    for (const b of pad.querySelectorAll('.tbtn')) {
      const kind = b.dataset.b;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down');
        if (kind === 'ch') this.touchChant = true;
        if (kind === 'tk') this.state.tk++;
        if (kind === 'sw') this.state.sw++;
        navigator.vibrate?.(10);
      });
      const up = () => { b.classList.remove('down'); if (kind === 'ch') this.touchChant = false; };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.touchEl = pad;
    return pad;
  }
}
