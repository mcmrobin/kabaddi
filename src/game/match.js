// The authoritative Kabaddi simulation. Runs on the host (or alone for solo play).
// Clients never run this: they only render snapshots.
import { COURT, RULES, BOT_NAMES, SAY, TEAMS } from '../config.js';
import { dirOf, depthIn, ownX, ownD, dist, clamp, arcSlot, benchPos } from './geom.js';
import { botInput } from './ai.js';

const ZERO = { mx: 0, my: 0, ch: 0, tk: 0, sw: 0 };

/**
 * humans: [{ hid, name, team }]   (hid 0 is the host / local player)
 * opts:   { difficulty 0..2, halfMinutes, autoChant }
 */
export class Match {
  constructor(humans = [], opts = {}) {
    this.cfg = { difficulty: opts.difficulty ?? 1, halfMinutes: opts.halfMinutes ?? 3, autoChant: !!opts.autoChant };
    this.players = [];
    for (let i = 0; i < 14; i++) {
      const team = i < 7 ? 0 : 1, slot = i % 7;
      this.players.push({
        id: i, team, slot, name: BOT_NAMES[i], x: 0, y: 0, vx: 0, vy: 0, face: dirOf(team),
        on: true, outSeq: 0, ctrl: -1, home: { d: 2, y: 4 },
        lungeT: 0, lungeCd: 0, lx: 0, ly: 0, diveT: 0, stunT: 0, hold: null, ai: {}, _in: ZERO, _tk: false,
      });
    }
    this.humans = humans.map((h) => ({ hid: h.hid, name: String(h.name || 'PLAYER').slice(0, 10), team: h.team, pid: -1, lastTk: null, lastSw: null, tkEdge: false, gone: false }));
    for (const t of [0, 1]) {
      this.humans.filter((h) => h.team === t).forEach((h, i) => { const p = this.players[t * 7 + i]; h.pid = p.id; p.ctrl = h.hid; });
    }
    this.score = [0, 0];
    this.half = 1;
    this.clock = this.cfg.halfMinutes * 60;
    this.firstRaidTeam = this.humans.length && Math.random() < 0.6 ? this.humans[0].team : (Math.random() < 0.5 ? 0 : 1);
    this.raidTeam = this.firstRaidTeam;
    this.empty = [0, 0];
    this.rot = [0, 0];
    this.hrot = [0, 0];
    this.outCounter = 0;
    this.events = [];
    this.banner = null;
    this.bannerId = 0;
    this.t = 0;
    this.winner = -1;
    this.setupRaid();
    this.phase = 'prep';
    this.phaseT = 2.2;
  }

  // ── helpers ──────────────────────────────────────────────────────────────
  onCourt(team) { return this.players.filter((p) => p.on && p.team === team); }
  human(hid) { return this.humans.find((h) => h.hid === hid); }
  emit(k, data = {}) { this.events.push({ k, ...data }); }
  say(text, team = -1, sub = '') { this.banner = { text, sub, team, id: ++this.bannerId }; }

  /** Move a human to another body of their team that nobody else is driving. */
  takeFreeBody(h, after = -1) {
    const mates = this.players.filter((p) => p.team === h.team && p.on && p.ctrl < 0);
    if (!mates.length) return null;
    mates.sort((a, b) => ((a.id - after + 14) % 14) - ((b.id - after + 14) % 14));
    const next = mates.find((p) => p.id !== after) || mates[0];
    const old = this.players[h.pid];
    if (old && old.ctrl === h.hid) old.ctrl = -1;
    next.ctrl = h.hid;
    h.pid = next.id;
    return next;
  }

  /** A human left mid-match: their body becomes a bot again. */
  dropHuman(hid) {
    const h = this.human(hid);
    if (!h) return;
    h.gone = true;
    const p = this.players[h.pid];
    if (p && p.ctrl === hid) p.ctrl = -1;
    h.pid = -1;
  }

  trySwap(h) {
    if (h.gone) return;
    const cur = this.players[h.pid];
    if (this.phase === 'raid' && this.raid && cur && cur.id === this.raid.raider && cur.on) return; // a raider cannot leave mid-raid
    const p = this.takeFreeBody(h, h.pid);
    if (p) this.emit('swap', { hid: h.hid });
  }

  pickRaider(t) {
    const hs = this.humans.filter((h) => h.team === t && !h.gone);
    for (let k = 0; k < hs.length; k++) {
      const h = hs[(this.hrot[t] + k) % hs.length];
      let p = this.players[h.pid];
      if (!p || !p.on) p = this.takeFreeBody(h);
      if (p && p.on) { this.hrot[t] = (this.hrot[t] + k + 1) % hs.length; return p; }
    }
    for (let k = 0; k < 7; k++) {
      const idx = (this.rot[t] + k) % 7, p = this.players[t * 7 + idx];
      if (p.on && p.ctrl < 0) { this.rot[t] = idx + 1; return p; }
    }
    return this.onCourt(t)[0];
  }

  layoutTeam(team) {
    const alive = this.onCourt(team).sort((a, b) => a.slot - b.slot);
    alive.forEach((p, i) => { p.home = arcSlot(i, alive.length); });
  }

  placeBench() {
    for (const t of [0, 1]) {
      this.players.filter((p) => p.team === t && !p.on).sort((a, b) => a.outSeq - b.outSeq)
        .forEach((p, i) => { const b = benchPos(t, i); p.x = b.x; p.y = b.y; p.vx = p.vy = 0; p.face = dirOf(t); });
    }
  }

  setupRaid() {
    const t = this.raidTeam, def = 1 - t;
    const raider = this.pickRaider(t);
    this.layoutTeam(0); this.layoutTeam(1);
    for (const p of this.players) {
      p.vx = p.vy = 0; p.lungeT = 0; p.lungeCd = 0; p.diveT = 0; p.stunT = 0; p.hold = null; p.ai = {}; p.face = dirOf(p.team);
      if (p.on) { p.x = ownX(p.team, p.home.d); p.y = p.home.y; }
    }
    raider.x = COURT.MID - dirOf(t) * 0.75;
    raider.y = COURT.W / 2;
    this.placeBench();
    this.raid = {
      team: t, raider: raider.id, touched: [], holders: [], holdT: 0,
      crossed: false, baulk: false, bonus: false, breath: 1, cantT: 0, clock: RULES.raidClock,
      doOrDie: this.empty[t] >= RULES.emptyForDoOrDie, defStart: this.onCourt(def).length, chant: false, over: false,
    };
  }

  putOut(p) {
    if (!p.on) return;
    p.on = false;
    p.outSeq = ++this.outCounter;
    p.hold = null;
    if (p.ctrl >= 0) {
      const h = this.human(p.ctrl);
      if (h) this.takeFreeBody(h, p.id); // keep playing with a teammate if one is free
    }
  }

  revive(team, n) {
    const outs = this.players.filter((p) => p.team === team && !p.on).sort((a, b) => a.outSeq - b.outSeq);
    const back = outs.slice(0, n);
    for (const p of back) { p.on = true; p.outSeq = 0; }
    // a human whose body was benched and had nobody free gets this body back
    for (const p of back) {
      if (p.ctrl >= 0) continue;
      const h = this.humans.find((x) => x.team === team && !x.gone && (!this.players[x.pid] || !this.players[x.pid].on));
      if (h) { const old = this.players[h.pid]; if (old && old.ctrl === h.hid) old.ctrl = -1; p.ctrl = h.hid; h.pid = p.id; }
    }
    if (back.length) this.emit('revive', { team, n: back.length });
    return back.length;
  }

  // ── main step ────────────────────────────────────────────────────────────
  step(dt, inputs = new Map()) {
    this.t += dt;
    for (const h of this.humans) {
      const inp = inputs.get(h.hid);
      h.tkEdge = false;
      if (!inp) continue;
      if (h.lastSw === null) h.lastSw = inp.sw;
      if (h.lastTk === null) h.lastTk = inp.tk;
      if (inp.sw !== h.lastSw) { h.lastSw = inp.sw; this.trySwap(h); }
      if (inp.tk !== h.lastTk) { h.lastTk = inp.tk; h.tkEdge = true; }
    }

    switch (this.phase) {
      case 'prep':
        this.phaseT -= dt;
        if (this.phaseT <= 0) {
          this.phase = 'raid';
          this.emit('whistle');
          const r = this.raid;
          this.say(r.doOrDie ? 'DO OR DIE!' : SAY.raid, r.team, `${this.players[r.raider].name} RAIDS`);
        }
        break;
      case 'raid':
        this.clock = Math.max(0, this.clock - dt);
        this.stepRaid(dt, inputs);
        break;
      case 'result':
        this.phaseT -= dt;
        for (const p of this.players) { p.vx *= 0.85; p.vy *= 0.85; if (p.on) { p.x += p.vx * dt; p.y += p.vy * dt; } p.diveT = Math.max(0, p.diveT - dt); }
        if (this.phaseT <= 0) this.afterResult();
        break;
      case 'half':
        this.phaseT -= dt;
        if (this.phaseT <= 0) { this.setupRaid(); this.phase = 'prep'; this.phaseT = 1.6; }
        break;
      default: break;
    }
  }

  stepRaid(dt, inputs) {
    const r = this.raid, att = r.team, def = 1 - att, dir = dirOf(att);
    const raider = this.players[r.raider];
    const struggle = r.holders.length > 0;

    // 1. inputs
    for (const p of this.players) {
      if (!p.on) continue;
      const h = p.ctrl >= 0 ? this.human(p.ctrl) : null;
      if (h && !h.gone) { p._in = inputs.get(h.hid) || ZERO; p._tk = h.tkEdge; }
      else { p._in = botInput(this, p, dt); p._tk = !!p._in.tk; }
    }

    // 2. movement
    const bot = RULES.botSpeed[this.cfg.difficulty] ?? RULES.speed;
    for (const p of this.players) {
      if (!p.on || p.hold) continue;
      const inp = p._in;
      let mx = inp.mx || 0, my = inp.my || 0;
      const m = Math.hypot(mx, my);
      if (m > 1) { mx /= m; my /= m; }
      let sp = p.ctrl >= 0 ? RULES.speed : bot;
      if (p === raider && !struggle && mx * dir < -0.3) sp *= 1.12; // sprinting home
      if (p === raider && struggle) sp *= Math.max(0.12, 0.62 - 0.16 * (r.holders.length - 1));
      p.lungeCd = Math.max(0, p.lungeCd - dt);
      p.diveT = Math.max(0, p.diveT - dt);
      if (p.lungeT > 0) { p.lungeT -= dt; mx = p.lx; my = p.ly; sp *= 2.1; }
      if (p.stunT > 0) { p.stunT -= dt; mx = 0; my = 0; }
      const k = Math.min(1, dt * 14);
      p.vx += (mx * sp - p.vx) * k;
      p.vy += (my * sp - p.vy) * k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (Math.abs(p.vx) > 0.25) p.face = Math.sign(p.vx);

      if (p.team === def) {
        // defenders may not cross the midline
        const dd = depthIn(p, att);
        if (dd < 0.15) p.x = COURT.MID + dir * 0.15;
      } else if (p !== raider) {
        // waiting attackers stay inside their own half
        if (depthIn(p, att) > -0.2) p.x = COURT.MID - dir * 0.2;
        p.y = clamp(p.y, 0.25, COURT.W - 0.25);
        const od = ownD(att, p.x);
        if (od < 0.25) p.x = ownX(att, 0.25);
      }
    }
    // holders cling to the raider
    for (const id of r.holders) {
      const p = this.players[id];
      if (!p.on || !p.hold) continue;
      p.x = raider.x + Math.cos(p.hold.a) * 0.42;
      p.y = raider.y + Math.sin(p.hold.a) * 0.42;
      p.vx = raider.vx; p.vy = raider.vy;
    }

    const depth = depthIn(raider, att);

    // 3. touches
    if (depth > -0.2) {
      for (const d of this.players) {
        if (!d.on || d.team !== def || r.touched.includes(d.id)) continue;
        if (dist(d, raider) < RULES.touchDist) { r.touched.push(d.id); this.emit('touch', { id: d.id }); }
      }
    }

    // 4. tackles and lunges
    for (const d of this.players) {
      if (!d.on || d.team !== def || d.hold) continue;
      const dr = dist(d, raider);
      const tryGrab = d._tk || (d.lungeT > 0 && dr < RULES.tackleDist * 0.85);
      if (!tryGrab) continue;
      if (dr <= RULES.tackleDist && depth > 0) {
        if (!r.touched.includes(d.id)) { r.touched.push(d.id); this.emit('touch', { id: d.id }); }
        // a grab can slip: harder alone, against a raider already running home, easier on a tired raider
        const away = -(raider.vx * dir);
        let chance = (d.ctrl >= 0 ? 0.7 : RULES.botGrip[this.cfg.difficulty]) + 0.25 * r.holders.length
          - (away > 1.5 ? 0.2 : 0) + (r.breath < 0.25 ? 0.15 : 0);
        if (Math.random() > chance) {
          d.stunT = 0.7; d.diveT = 0.6; d.lungeT = 0; d.lungeCd = RULES.lungeCooldown;
          this.emit('slip', { id: d.id });
          continue;
        }
        d.hold = { a: Math.atan2(d.y - raider.y, d.x - raider.x) };
        d.diveT = 0.45; d.lungeT = 0;
        r.holders.push(d.id);
        this.emit('tackle', { id: d.id, n: r.holders.length });
      } else if (d._tk && d.lungeCd <= 0 && d.lungeT <= 0) {
        let lx = raider.x - d.x, ly = raider.y - d.y;
        if (dr > 2.6 || dr < 0.01) { lx = d._in.mx || d.face; ly = d._in.my || 0; }
        const l = Math.hypot(lx, ly) || 1;
        d.lx = lx / l; d.ly = ly / l; d.lungeT = RULES.lungeTime; d.lungeCd = RULES.lungeCooldown; d.diveT = 0.35;
        this.emit('lunge', { id: d.id });
      }
    }

    // 5. boundaries (the lobbies only count during a struggle)
    const nowStruggle = r.holders.length > 0;
    const yMin = nowStruggle ? -COURT.LOBBY : 0, yMax = nowStruggle ? COURT.W + COURT.LOBBY : COURT.W;
    for (const d of this.players) {
      if (!d.on || d.team !== def || d.hold) continue;
      if (d.y < yMin - 0.12 || d.y > yMax + 0.12 || ownD(def, d.x) < -0.12) {
        this.putOut(d);
        this.score[att] += 1;
        this.revive(att, 1);
        this.emit('out', { id: d.id, why: 'oob' });
        this.emit('point', { team: att, n: 1 });
        this.layoutTeam(def);
        this.placeBench();
        if (this.onCourt(def).length === 0) return this.endRaid('return');
      }
    }
    if (raider.y < yMin - 0.08 || raider.y > yMax + 0.08 || raider.x < -0.08 || raider.x > COURT.L + 0.08) return this.endRaid('oob');

    // 6. chant, breath, bonus, struggle, return
    const chanting = raider.ctrl < 0 || this.cfg.autoChant || !!raider._in.ch;
    r.chant = chanting && depth > -1.2;
    if (depth > 0) {
      r.crossed = true;
      if (chanting) { r.breath -= dt / RULES.breath; r.cantT = 0; }
      else { r.cantT += dt; if (r.cantT > RULES.cantGrace) return this.endRaid('cant'); }
      if (r.breath <= 0) return this.endRaid('breath');
      if (depth >= COURT.BAULK) r.baulk = true;
      if (!r.bonus && depth >= COURT.BONUS && !nowStruggle && r.touched.length === 0 && this.onCourt(def).length >= 6) {
        r.bonus = true; this.emit('bonus');
      }
    }
    if (nowStruggle) {
      r.holdT += dt * (0.25 + 0.45 * r.holders.length);
      if (depth <= RULES.escapeDist) return this.endRaid('return');
      if (r.holdT >= RULES.holdToOut) return this.endRaid('tackled');
    } else if (r.crossed && depth <= 0) {
      return this.endRaid('return');
    }
    r.clock -= dt;
    if (r.clock <= 0) return this.endRaid('time');
  }

  endRaid(kind) {
    const r = this.raid;
    if (r.over) return;
    r.over = true;
    const att = r.team, def = 1 - att, raider = this.players[r.raider];
    let attPts = 0, defPts = 0, msg = '', sub = '', col = att;

    if (kind === 'return' && !r.baulk && !r.bonus && !r.touched.some((id) => this.players[id].on) && this.onCourt(def).length) kind = 'baulk';
    if (kind === 'return') {
      const hit = r.touched.filter((id) => this.players[id].on);
      attPts = hit.length + (r.bonus ? 1 : 0);
      if (r.doOrDie && attPts === 0) kind = 'doordie';
      else {
        for (const id of hit) { this.putOut(this.players[id]); this.emit('out', { id, why: 'touch' }); }
        this.revive(att, hit.length);
        this.empty[att] = attPts ? 0 : this.empty[att] + 1;
        if (hit.length) { msg = `+${attPts}  ${SAY.touch}`; sub = r.bonus ? 'WITH BONUS' : `${hit.length} OUT`; }
        else if (r.bonus) { msg = `+1  ${SAY.bonus}`; sub = 'BONUS POINT'; }
        else { msg = SAY.empty; sub = 'EMPTY RAID'; col = -1; }
      }
    }
    if (kind !== 'return') {
      const superT = kind === 'tackled' && r.defStart <= 3;
      defPts = superT ? 2 : 1;
      attPts = r.bonus ? 1 : 0;
      this.putOut(raider);
      this.emit('out', { id: raider.id, why: kind });
      this.revive(def, 1);
      this.empty[att] = 0;
      col = def;
      ({
        tackled: () => { msg = superT ? SAY.superTackle : SAY.caught; sub = superT ? 'SUPER TACKLE +2' : 'TACKLED'; },
        cant: () => { msg = SAY.cant; sub = 'CANT LOST'; },
        breath: () => { msg = SAY.cant; sub = 'OUT OF BREATH'; },
        oob: () => { msg = SAY.out; sub = 'OUT OF BOUNDS'; },
        time: () => { msg = SAY.out; sub = 'RAID TIME UP'; },
        baulk: () => { msg = SAY.out; sub = 'BAULK LINE NOT CROSSED'; },
        doordie: () => { msg = SAY.out; sub = 'DO OR DIE FAILED'; },
      }[kind] || (() => { msg = SAY.out; }))();
      if (superT) this.emit('super');
    }
    this.score[att] += attPts;
    this.score[def] += defPts;
    if (attPts) this.emit('point', { team: att, n: attPts });
    if (defPts) this.emit('point', { team: def, n: defPts });

    for (const t of [0, 1]) {
      if (this.onCourt(t).length === 0) {
        this.score[1 - t] += RULES.allOutBonus;
        this.revive(t, 7);
        this.emit('allout', { team: 1 - t });
        msg = SAY.allOut; sub = `${TEAMS[1 - t].name} +2`; col = 1 - t;
      }
    }
    for (const p of this.players) p.hold = null;
    this.placeBench();
    this.say(msg, col, sub);
    this.emit('result', { kind, attPts, defPts });
    this.phase = 'result';
    this.phaseT = 2.0;
  }

  afterResult() {
    if (this.clock <= 0) {
      if (this.half === 1) {
        this.half = 2;
        this.clock = this.cfg.halfMinutes * 60;
        this.raidTeam = 1 - this.firstRaidTeam;
        this.phase = 'half';
        this.phaseT = 3.2;
        this.say(SAY.interval, -1, 'HALF TIME');
        this.emit('half');
        return;
      }
      this.phase = 'over';
      this.winner = this.score[0] === this.score[1] ? -1 : (this.score[0] > this.score[1] ? 0 : 1);
      this.say(this.winner < 0 ? 'DRAW' : SAY.win, this.winner, this.winner < 0 ? 'சமநிலை' : `${TEAMS[this.winner].name} WINS`);
      this.emit('over', { winner: this.winner });
      return;
    }
    this.raidTeam = 1 - this.raid.team;
    this.setupRaid();
    this.phase = 'prep';
    this.phaseT = 1.3;
  }

  // ── network snapshot ─────────────────────────────────────────────────────
  snapshot() {
    const r = this.raid;
    return {
      ph: this.phase, ck: Math.ceil(this.clock), hf: this.half, sc: this.score.slice(),
      rt: r.team, rd: r.raider, br: Math.round(Math.max(0, r.breath) * 100), rc: Math.ceil(Math.max(0, r.clock)),
      dd: r.doOrDie ? 1 : 0, hd: Math.min(100, Math.round(r.holdT / RULES.holdToOut * 100)),
      rf: (r.baulk ? 1 : 0) | (r.bonus ? 2 : 0) | (r.crossed ? 4 : 0) | (r.chant ? 8 : 0),
      em: this.empty.slice(), w: this.winner,
      P: this.players.map((p) => [
        Math.round(p.x * 100), Math.round(p.y * 100),
        (p.on ? 1 : 0) | (p.id === r.raider && r.holders.length ? 2 : 0) | (r.touched.includes(p.id) ? 4 : 0)
        | (p.id === r.raider && r.chant ? 8 : 0) | (p.face < 0 ? 16 : 0) | (p.hold ? 32 : 0) | (p.diveT > 0 ? 64 : 0)
        | (p.id === r.raider ? 128 : 0),
        p.ctrl,
      ]),
      H: this.humans.filter((h) => !h.gone).map((h) => [h.hid, h.name, h.team, h.pid]),
      bn: this.banner ? [this.banner.text, this.banner.sub, this.banner.team, this.banner.id] : null,
    };
  }
}
