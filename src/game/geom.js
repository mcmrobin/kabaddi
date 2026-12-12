// Court geometry helpers (metres). Team 0 defends the left half, team 1 the right half.
import { COURT } from '../config.js';

export const dirOf = (team) => (team === 0 ? 1 : -1);               // direction towards the opponents
export const depthIn = (p, team) => (p.x - COURT.MID) * dirOf(team); // > 0: inside the half team attacks
export const ownX = (team, d) => (team === 0 ? d : COURT.L - d);      // x of a point d metres from team's own end line
export const ownD = (team, x) => (team === 0 ? x : COURT.L - x);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Spread n players on an arc in front of their own end line (the classic chain). */
export function arcSlot(i, n) {
  const y = n <= 1 ? COURT.W / 2 : 0.9 + i * ((COURT.W - 1.8) / (n - 1));
  const d = 1.55 + 1.15 * Math.sin(Math.PI * (y - 0.9) / (COURT.W - 1.8));
  return { d, y };
}

/** Where out players sit: beyond their own end line, in up to two columns. */
export function benchPos(team, idx) {
  const col = Math.floor(idx / 4), row = idx % 4;
  const off = 0.85 + col * 0.95;
  return { x: team === 0 ? -off : COURT.L + off, y: 1.3 + row * 1.8 };
}
