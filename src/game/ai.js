// Computer players: a raider brain and a defender brain. Returns the same input shape a human sends.
import { COURT, RULES } from '../config.js';
import { dirOf, depthIn, ownX, ownD, dist, clamp } from './geom.js';

const LEVEL = [
  { react: 0.34, greed: 0.15, nerve: 0.35, sense: 1.3, aim: 0.55 },
  { react: 0.22, greed: 0.35, nerve: 0.55, sense: 1.6, aim: 0.75 },
  { react: 0.13, greed: 0.55, nerve: 0.8, sense: 1.9, aim: 0.95 },
];

function toward(p, tx, ty, slow = 1) {
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if (d < 0.06) return { mx: 0, my: 0 };
  const s = Math.min(1, d / 0.35) * slow;
  return { mx: (dx / d) * s, my: (dy / d) * s };
}

export function botInput(m, p, dt) {
  const r = m.raid, L = LEVEL[m.cfg.difficulty] || LEVEL[1];
  p.ai.think = (p.ai.think ?? Math.random() * L.react) - dt;
  const raider = m.players[r.raider];
  if (p.id === r.raider) return raiderBrain(m, p, L);
  if (p.team === r.team) return toward(p, ownX(p.team, p.home.d), p.home.y, 0.4); // waiting attackers
  return defenderBrain(m, p, raider, L);
}

function raiderBrain(m, p, L) {
  const r = m.raid, a = p.ai, att = p.team, dir = dirOf(att), depth = depthIn(p, att);
  const defs = m.onCourt(1 - att);
  if (r.holders.length) return { mx: -dir, my: Math.sin(m.t * 11 + p.id) * 0.5, ch: 1 };

  if (a.think <= 0 || !a.mode) {
    a.think = L.react * (0.7 + Math.random() * 0.6);
    const threats = defs.filter((d) => dist(d, p) < 1.45).length;
    const scared = threats >= 2 || r.breath < 0.32 + (1 - L.greed) * 0.18 || r.clock < 7;
    if (!a.mode) a.mode = defs.length >= 6 && Math.random() < 0.3 ? 'bonus' : 'hunt';
    if (a.mode !== 'retreat') {
      if (r.touched.length) {
        const greedy = r.touched.length === 1 && threats === 0 && r.breath > 0.6 && Math.random() < L.greed * 0.5;
        a.mode = greedy ? 'hunt' : 'retreat';
      } else if (r.bonus) a.mode = threats === 0 && Math.random() < L.greed * 0.5 ? 'hunt' : 'retreat';
      if (scared) a.mode = 'retreat';
    }
    if (a.mode === 'hunt') {
      const tgt = a.target != null ? m.players[a.target] : null;
      if (!tgt || !tgt.on || r.touched.includes(tgt.id) || Math.random() < 0.15) {
        let best = null, bs = -1e9;
        for (const d of defs) {
          if (r.touched.includes(d.id)) continue;
          const iso = Math.min(3, ...defs.filter((o) => o !== d).map((o) => dist(o, d)));
          const s = iso - dist(d, p) * 0.2 + Math.random() * 0.5;
          if (s > bs) { bs = s; best = d; }
        }
        a.target = best ? best.id : null;
        if (!best) a.mode = 'retreat';
      }
    }
    if (a.mode === 'bonus' && a.by == null) a.by = defs.filter((d) => d.y < COURT.W / 2).length <= defs.length / 2 ? 0.7 : COURT.W - 0.7;
  }

  // evade the closest defender a little whatever we are doing
  let ex = 0, ey = 0;
  for (const d of defs) {
    const dd = dist(d, p);
    if (dd < 1.25 && dd > 0.01) { ex += (p.x - d.x) / dd * (1.25 - dd); ey += (p.y - d.y) / dd * (1.25 - dd); }
  }

  let out;
  if (a.mode === 'retreat') {
    const needBaulk = !r.baulk && !r.bonus && !r.touched.length && defs.filter((d) => dist(d, p) < 1.3).length < 2;
    const tx = needBaulk ? COURT.MID + dir * (COURT.BAULK + 0.35) : COURT.MID - dir * 0.8;
    out = toward(p, tx, clamp(p.y + ey * 1.5, 0.5, COURT.W - 0.5));
    if (!needBaulk) { out.mx += ex * 0.2; out.my += ey * 0.9; }
  } else if (a.mode === 'bonus') {
    if (r.bonus || defs.some((d) => dist(d, p) < 1.05)) a.mode = 'retreat';
    out = toward(p, COURT.MID + dir * (COURT.BONUS + 0.35), a.by);
    out.my += ey * 0.6;
  } else {
    const t = m.players[a.target];
    if (!t) out = toward(p, COURT.MID - dir, p.y);
    else {
      const dd = dist(t, p);
      // stalk at arm's length, then dart in for the touch
      const dart = dd < 1.05 && Math.random() < L.aim;
      const tx = dart ? t.x : t.x - dir * 0.95, ty = t.y;
      out = toward(p, tx, ty);
      if (!dart) { out.mx += ex * 0.5; out.my += ey * 0.5; }
    }
  }
  // stay in bounds
  if (p.y < 0.45) out.my = Math.max(out.my, 0.6);
  if (p.y > COURT.W - 0.45) out.my = Math.min(out.my, -0.6);
  if (depth > COURT.L / 2 - 0.5) out.mx = -dir;
  return { mx: out.mx, my: out.my, ch: 1 };
}

function defenderBrain(m, p, raider, L) {
  const r = m.raid, a = p.ai, def = p.team, att = r.team, dirA = dirOf(att);
  const rd = depthIn(raider, att);
  const dr = dist(p, raider);
  const defs = m.onCourt(def);

  if (r.holders.length) {
    if (dr < 3.2 && rd > 0.2) {
      const g = toward(p, raider.x, raider.y);
      return { ...g, tk: dr < RULES.tackleDist ? 1 : 0 };
    }
  }

  if (a.think <= 0) {
    a.think = L.react * (0.7 + Math.random() * 0.6);
    const order = defs.slice().sort((x, y) => dist(x, raider) - dist(y, raider));
    const rank = order.indexOf(p);
    const support = defs.filter((o) => o !== p && dist(o, raider) < 1.9).length;
    const fleeing = r.touched.length > 0 || raider.vx * dirA < -0.6;
    const tired = r.breath < 0.3;
    a.attack = rd > 0.7 && rank <= 1 && dr < L.sense + 0.5 &&
      (support >= 1 || tired || (fleeing && rd > 2.2 && Math.random() < L.nerve * 0.5)) &&
      Math.random() < L.nerve;
  }
  if (a.attack && rd > 0.3) {
    const g = toward(p, raider.x + raider.vx * 0.18, raider.y + raider.vy * 0.18);
    return { ...g, tk: dr < RULES.tackleDist * 0.95 && Math.random() < 0.6 ? 1 : 0 };
  }

  // chain: shuffle with the raider, back away when he comes close
  let hd = p.home.d - Math.max(0, rd - 2.0) * 0.35;
  let hy = p.home.y + (raider.y - p.home.y) * 0.22;
  hd = clamp(hd, 0.5, COURT.L / 2 - 0.5);
  let out = toward(p, ownX(def, hd), hy, 0.85);
  if (dr < 1.2 && rd > 0) {
    const ax = (p.x - raider.x) / (dr || 1), ay = (p.y - raider.y) / (dr || 1);
    out = { mx: ax * 0.9 + out.mx * 0.3, my: ay * 0.9 + out.my * 0.3 };
  }
  // never step out of bounds or over the midline
  if (p.y < 0.4) out.my = Math.max(out.my, 0.5);
  if (p.y > COURT.W - 0.4) out.my = Math.min(out.my, -0.5);
  if (ownD(def, p.x) < 0.4) out.mx = def === 0 ? Math.max(out.mx, 0.5) : Math.min(out.mx, -0.5);
  if (depthIn(p, att) < 0.4) out.mx = def === 0 ? Math.min(out.mx, -0.3) : Math.max(out.mx, 0.3);
  return out;
}
