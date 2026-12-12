// Draws one frame from a decoded view (the same data on host and clients).
import { VIEW_W, VIEW_H, TEAMS, COURT, RULES } from '../config.js';
import { paintBackground, crowdSeats, PX, PY, rng } from './background.js';
import { sprite, lookOf, SPR_W, SPR_H } from './sprites.js';
import { drawText, measureText } from './font.js';

const R = rng(42);

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
    this.bg = paintBackground();
    this.seats = crowdSeats();
    this.anim = new Map();   // per-player walk cycle
    this.parts = [];
    this.shake = 0;
    this.cheer = 0;
    this.popups = [];
    this.banner = null;
    this.lastBannerId = -1;
  }

  /** React to match events (both host and clients receive the same list). */
  onEvents(events, view) {
    for (const e of events) {
      const p = e.id != null && view ? view.P[e.id] : null;
      const at = p ? { x: PX(p.x), y: PY(p.y) } : null;
      if (e.k === 'touch' && at) { this.burst(at.x, at.y - 8, '#fff7b0', 7); this.popup('TOUCH', at.x, at.y - 22, '#fff7b0'); }
      if (e.k === 'tackle' && at) { this.burst(at.x, at.y, '#d9a77a', 12); this.shake = Math.max(this.shake, 3); }
      if (e.k === 'slip' && at) { this.burst(at.x, at.y, '#c08a5a', 6); this.popup('SLIP!', at.x, at.y - 22, '#ffd0a0'); }
      if (e.k === 'lunge' && at) this.burst(at.x, at.y, '#b07850', 4);
      if (e.k === 'bonus') this.popup('BONUS!', VIEW_W / 2, 64, '#7dff9a');
      if (e.k === 'point') this.cheer = Math.min(1.5, this.cheer + 0.5 * e.n);
      if (e.k === 'allout') { this.cheer = 2; this.shake = 4; }
      if (e.k === 'super') { this.cheer = 2; this.shake = 5; }
    }
  }

  burst(x, y, c, n) {
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, s = 10 + R() * 30;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6 - 8, t: 0.35 + R() * 0.3, c });
    }
  }
  popup(text, x, y, c) { this.popups.push({ text, x, y, c, t: 1.1 }); }

  /**
   * view: decoded snapshot { ph, ck, hf, sc, rt, rd, br, rc, dd, hd, rf, P:[{x,y,on,held,touched,chant,left,holding,dive,raider,ctrl}], H, bn }
   * me:   local human id (or -1 for a spectator)
   */
  draw(view, me, dt, opts = {}) {
    const g = this.g, t = performance.now() / 1000;
    this.shake = Math.max(0, this.shake - dt * 12);
    this.cheer = Math.max(0, this.cheer - dt * 0.6);
    const sx = this.shake ? Math.round((R() - 0.5) * this.shake) : 0, sy = this.shake ? Math.round((R() - 0.5) * this.shake) : 0;
    g.setTransform(1, 0, 0, 1, sx, sy);
    g.drawImage(this.bg, 0, 0);
    this.drawLights(t);
    this.drawCrowd(t);
    if (!view) { g.setTransform(1, 0, 0, 1, 0, 0); return; }

    const myPid = view.H.find((h) => h[0] === me)?.[3] ?? -1;
    const names = new Map(view.H.map((h) => [h[3], h[1]]));
    const order = view.P.map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y);
    // shadows
    for (const { p } of order) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(PX(p.x) - 4, PY(p.y) - 1, 9, 2); }
    for (const { p, i } of order) this.drawPlayer(p, i, view, t, dt, i === myPid, names.get(i));

    // particles
    for (const q of this.parts) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 60 * dt; g.fillStyle = q.c; g.fillRect(Math.round(q.x), Math.round(q.y), 1, 1); }
    this.parts = this.parts.filter((q) => q.t > 0);
    for (const u of this.popups) { u.t -= dt; u.y -= dt * 14; if (u.t > 0) drawText(g, u.text, Math.round(u.x), Math.round(u.y), u.c, { align: 'center', shadow: '#000' }); }
    this.popups = this.popups.filter((u) => u.t > 0);

    g.setTransform(1, 0, 0, 1, 0, 0);
    if (opts.hud !== false) { this.drawHud(view, t, me, myPid); this.drawBanner(view, dt); }
    if (opts.hint) this.drawHint(opts.hint);
  }

  drawLights(t) {
    const g = this.g, cols = ['#ff4a4a', '#ffd34a', '#4aff7a', '#4ab8ff', '#ff7af0'];
    for (let x = 2, i = 0; x < VIEW_W; x += 6, i++) {
      const on = (Math.floor(t * 3) + i) % 3 !== 0;
      const y = 37 + Math.round(Math.sin(x / 26) * 1.5);
      g.fillStyle = on ? cols[i % cols.length] : '#3a2a2a';
      g.fillRect(x, y, 1, 1);
    }
  }

  drawCrowd(t) {
    const g = this.g, hop = this.cheer;
    for (const s of this.seats) {
      const b = hop > 0.05 ? Math.round(Math.max(0, Math.sin(t * 12 + s.ph)) * Math.min(2, hop * 2)) : 0;
      const y = s.y - b;
      g.fillStyle = s.c; g.fillRect(s.x - 2, y + 2, 5, 4);
      g.fillStyle = '#a8703f'; g.fillRect(s.x - 1, y - 1, 3, 3);
      g.fillStyle = '#16100c'; g.fillRect(s.x - 1, y - 2, 3, 1);
      if (b && s.ph > 3) { g.fillStyle = '#a8703f'; g.fillRect(s.x - 3, y - 2, 1, 2); g.fillRect(s.x + 3, y - 2, 1, 2); }
    }
  }

  drawPlayer(p, i, view, t, dt, isMe, humanName) {
    const g = this.g, team = i < 7 ? 0 : 1, look = lookOf(i);
    const x = PX(p.x), y = PY(p.y);
    let a = this.anim.get(i);
    if (!a) { a = { x: p.x, y: p.y, ph: 0 }; this.anim.set(i, a); }
    const moved = Math.hypot(p.x - a.x, p.y - a.y);
    a.x = p.x; a.y = p.y;
    if (moved > 0.004 && moved < 1) a.ph += moved * 3.2; else if (moved <= 0.004) a.ph = 0;
    const step = Math.floor(a.ph) % 4;

    let name = 'idle';
    if (!p.on) name = 'sit';
    else if (p.held || p.holding) name = 'arms';
    else if (p.chant) name = moved > 0.004 ? (step % 2 ? 'chantA' : 'chantB') : ((Math.floor(t * 6) % 2) ? 'chantI' : 'idle');
    else if (moved > 0.004) name = ['idle', 'walkA', 'idle', 'walkB'][step];
    const spr = sprite(team, look.skin, look.mustache, name, p.left);
    let ox = x - (SPR_W >> 1), oy = y - SPR_H + 1;
    if (p.held) ox += Math.round(Math.sin(t * 40) * 1);
    if (p.dive && p.on && !p.holding) {
      g.save(); g.translate(x, y - 4); g.rotate((p.left ? -1 : 1) * Math.PI / 2); g.drawImage(spr, -(SPR_W >> 1), -SPR_H + 4); g.restore();
    } else g.drawImage(spr, ox, oy);

    if (!p.on) return;
    if (p.touched && view.ph === 'raid') { if (Math.floor(t * 8) % 2) drawText(g, '!', x, oy - 8, '#ffef6a', { align: 'center', shadow: '#000' }); }
    if (p.raider && view.ph !== 'result') {
      // breath bar, then struggle meter
      const w = 14, bx = x - 7, by = oy - 5;
      g.fillStyle = '#000'; g.fillRect(bx - 1, by - 1, w + 2, 4);
      const br = view.br / 100;
      g.fillStyle = br > 0.5 ? '#5cff6a' : br > 0.25 ? '#ffd34a' : '#ff4a4a';
      g.fillRect(bx, by, Math.round(w * br), 2);
      if (p.held) { g.fillStyle = '#ff3030'; g.fillRect(bx, by + 3, Math.round(w * view.hd / 100), 2); }
      if (p.chant) {
        const word = Math.floor(t * 2.5) % 2 ? 'கபடி' : 'சடுகுடு';
        drawText(g, word, x, oy - 22, '#ffffff', { align: 'center', shadow: '#000' });
      }
    }
    if (humanName) {
      const label = isMe ? 'YOU' : humanName;
      const col = isMe ? '#ffef6a' : '#ffffff';
      const ly = p.raider && p.chant ? oy - 36 : p.raider ? oy - 15 : oy - 10;
      drawText(g, label, x, ly, col, { align: 'center', shadow: '#000' });
      if (isMe) { g.fillStyle = '#ffef6a'; g.fillRect(x - 1, ly + 8, 3, 1); g.fillRect(x, ly + 9, 1, 1); }
    }
  }

  drawHud(v, t, me, myPid) {
    const g = this.g;
    for (const team of [0, 1]) {
      const T = TEAMS[team], left = team === 0;
      const x0 = left ? 2 : VIEW_W - 122;
      g.fillStyle = 'rgba(10,6,16,0.72)'; g.fillRect(x0, 2, 120, 27);
      g.fillStyle = T.color; g.fillRect(left ? x0 : x0 + 118, 2, 2, 27);
      const ax = left ? x0 + 6 : x0 + 114, al = left ? 'left' : 'right';
      drawText(g, T.name, ax, 5, '#ffffff', { align: al });
      drawText(g, String(v.sc[team]), left ? x0 + 114 : x0 + 6, 9, T.light, { align: left ? 'right' : 'left', scale: 2, shadow: '#000' });
      const on = v.P.filter((p, i) => (i < 7 ? 0 : 1) === team && p.on).length;
      for (let k = 0; k < 7; k++) {
        g.fillStyle = k < on ? T.light : '#3a3040';
        g.fillRect(ax + (left ? k * 6 : -k * 6 - 4), 16, 4, 4);
      }
      if (v.em && v.em[team] >= 2 && v.ph !== 'over') drawText(g, 'DO OR DIE NEXT', ax, 22, '#ff9a6a', { align: al });
    }
    // centre: clock, half, raid side
    g.fillStyle = 'rgba(10,6,16,0.72)'; g.fillRect(VIEW_W / 2 - 34, 2, 68, 27);
    const mm = String(Math.floor(v.ck / 60)).padStart(2, '0'), ss = String(v.ck % 60).padStart(2, '0');
    drawText(g, `${mm}:${ss}`, VIEW_W / 2, 4, v.ck <= 10 && Math.floor(t * 2) % 2 ? '#ff6a6a' : '#ffffff', { align: 'center', scale: 2 });
    if (v.ph === 'raid' || v.ph === 'prep') {
      const T = TEAMS[v.rt];
      const label = v.dd ? (Math.floor(t * 3) % 2 ? 'DO OR DIE' : `DIE ${v.rc}`) : `RAID ${v.rc}`;
      const arrow = v.rt === 0 ? `${label} >` : `< ${label}`;
      drawText(g, arrow, VIEW_W / 2, 19, T.light, { align: 'center' });
    } else drawText(g, v.hf === 1 ? '1ST HALF' : '2ND HALF', VIEW_W / 2, 19, '#b9a9d0', { align: 'center' });
  }

  drawBanner(v, dt) {
    const g = this.g;
    if (v.bn && v.bn[3] !== this.lastBannerId) { this.lastBannerId = v.bn[3]; this.banner = { text: v.bn[0], sub: v.bn[1], team: v.bn[2], t: 0 }; }
    const b = this.banner;
    if (!b) return;
    b.t += dt;
    const life = v.ph === 'over' ? 1e9 : (v.ph === 'raid' ? 1.1 : 2.2);
    if (b.t > life) { this.banner = null; return; }
    const col = b.team >= 0 ? TEAMS[b.team].light : '#ffef6a';
    if (v.ph === 'raid') { // raid call: a small tag at the top of the court, out of the way
      const txt = b.sub ? `${b.text} ${b.sub}` : b.text;
      const w2 = measureText(txt) + 10;
      g.fillStyle = 'rgba(8,4,14,0.75)'; g.fillRect(Math.round(VIEW_W / 2 - w2 / 2), 40, Math.round(w2), 15);
      drawText(g, txt, VIEW_W / 2, 43, col, { align: 'center', shadow: '#000' });
      return;
    }
    const cy = 98;
    const w = Math.max(measureText(b.text, 2), measureText(b.sub || '', 1)) + 20;
    g.fillStyle = 'rgba(8,4,14,0.78)'; g.fillRect(Math.round(VIEW_W / 2 - w / 2), cy - 8, Math.round(w), b.sub ? 40 : 30);
    g.fillStyle = col; g.fillRect(Math.round(VIEW_W / 2 - w / 2), cy - 8, Math.round(w), 1);
    drawText(g, b.text, VIEW_W / 2, cy, col, { align: 'center', scale: 2, shadow: '#000' });
    if (b.sub) drawText(g, b.sub, VIEW_W / 2, cy + 22, '#ffffff', { align: 'center', shadow: '#000' });
  }

  drawHint(text) {
    const g = this.g, w = measureText(text) + 8;
    g.fillStyle = 'rgba(8,4,14,0.7)'; g.fillRect(Math.round(VIEW_W / 2 - w / 2), 199, Math.round(w), 11);
    drawText(g, text, VIEW_W / 2, 201, '#ffef6a', { align: 'center' });
  }
}

/** Decode the compact network snapshot into the view the renderer draws. */
export function decodeSnap(s) {
  return {
    ...s,
    P: s.P.map(([x, y, f, ctrl]) => ({
      x: x / 100, y: y / 100, on: !!(f & 1), held: !!(f & 2), touched: !!(f & 4), chant: !!(f & 8),
      left: !!(f & 16), holding: !!(f & 32), dive: !!(f & 64), raider: !!(f & 128), ctrl,
    })),
  };
}

/** Blend two decoded views for smooth motion on clients. */
export function lerpView(a, b, k) {
  if (!a) return b;
  return { ...b, P: b.P.map((p, i) => { const q = a.P[i]; if (!q || q.on !== p.on || Math.hypot(q.x - p.x, q.y - p.y) > 1.5) return p; return { ...p, x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k }; }) };
}
