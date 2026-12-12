// The village ground, painted once: red-earth maidhanam, lime-powder court lines, a temple wall
// with red and white stripes, a gopuram and palmyra palms against a dusk sky, a woven mat for the
// players who are out, and the spots where the crowd sits.
import { VIEW_W, VIEW_H, PPM, ORIGIN, COURT } from '../config.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const PX = (x) => Math.round(ORIGIN.x + x * PPM);
export const PY = (y) => Math.round(ORIGIN.y + y * PPM);

const SKY_H = 30;

function px(g, x, y, c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); }
function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }

function palm(g, x, base, h, c) {
  rect(g, x, base - h, 1, h, c);
  if (h > 8) rect(g, x + 1, base - h + 3, 1, h - 3, c);
  const top = base - h;
  const fronds = [[-5, 1], [-4, -1], [-3, -2], [-1, -3], [0, -3], [1, -3], [3, -2], [4, -1], [5, 1], [-2, 2], [2, 2]];
  for (const [dx, dy] of fronds) {
    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    for (let i = 0; i <= steps; i++) px(g, x + Math.round(dx * i / steps), top + Math.round(dy * i / steps), c);
  }
}

function gopuram(g, cx, base, c, lit) {
  const tiers = [[26, 3], [22, 3], [18, 3], [14, 3], [10, 3]];
  let y = base;
  for (const [w, h] of tiers) { y -= h; rect(g, cx - (w >> 1), y, w, h, c); for (let i = -(w >> 1) + 2; i < (w >> 1) - 1; i += 3) px(g, cx + i, y + 1, lit); }
  rect(g, cx - 7, y - 2, 14, 2, c);
  for (const dx of [-5, -2, 1, 4]) { px(g, cx + dx, y - 3, '#e8b84a'); px(g, cx + dx, y - 4, '#e8b84a'); }
  rect(g, cx - 4, base - 5, 8, 5, '#120a16');
}

function hut(g, x, base, w, c) {
  for (let i = 0; i < w / 2; i++) rect(g, x + i, base - Math.floor(i * 0.7), w - i * 2, 1, c);
}

/** Paint the static scene into an offscreen canvas. */
export function paintBackground() {
  const cv = document.createElement('canvas');
  cv.width = VIEW_W; cv.height = VIEW_H;
  const g = cv.getContext('2d');
  const R = rng(1969);

  // ground: red earth with grit
  rect(g, 0, 0, VIEW_W, VIEW_H, '#6e3a22');
  for (let i = 0; i < 2600; i++) {
    const x = (R() * VIEW_W) | 0, y = (R() * VIEW_H) | 0;
    px(g, x, y, R() < 0.5 ? '#5e311c' : '#7e4529');
  }
  for (let i = 0; i < 90; i++) { // grass tufts in the margins
    const x = (R() * VIEW_W) | 0, y = SKY_H + 6 + ((R() * (VIEW_H - SKY_H - 6)) | 0);
    if (x > 80 && x < 304) continue;
    px(g, x, y, '#4f6b2a'); px(g, x + 1, y - 1, '#5f7d30'); px(g, x - 1, y - 1, '#5f7d30');
  }

  // dusk sky
  const sky = ['#1d1433', '#2b1a42', '#45204a', '#6b2a4a', '#93374a', '#b84b44', '#d4663f', '#e8873f'];
  for (let y = 0; y < SKY_H; y++) rect(g, 0, y, VIEW_W, 1, sky[Math.min(sky.length - 1, Math.floor(y / SKY_H * sky.length))]);
  for (let i = 0; i < 26; i++) px(g, (R() * VIEW_W) | 0, (R() * 9) | 0, R() < 0.3 ? '#fff6d0' : '#9c8fc0');
  rect(g, 330, 4, 5, 5, '#fff2c4'); rect(g, 331, 3, 3, 7, '#fff2c4'); rect(g, 329, 5, 7, 3, '#fff2c4'); // moon
  rect(g, 332, 4, 3, 3, '#f1dfa2');

  // skyline silhouettes
  const sil = '#1a1022';
  hut(g, 6, SKY_H, 24, sil); hut(g, 40, SKY_H, 18, sil); hut(g, 300, SKY_H, 22, sil); hut(g, 352, SKY_H, 26, sil);
  gopuram(g, 192, SKY_H, '#24142c', '#3d2440');
  for (const [x, h] of [[22, 20], [62, 24], [74, 16], [120, 22], [150, 14], [238, 18], [262, 25], [284, 15], [318, 21], [372, 19]]) palm(g, x, SKY_H, h, sil);

  // temple compound wall: red and white stripes
  for (let x = 0; x < VIEW_W; x++) rect(g, x, SKY_H, 1, 5, Math.floor(x / 5) % 2 ? '#e9e1cf' : '#b8322a');
  rect(g, 0, SKY_H + 5, VIEW_W, 1, '#3a1d12');

  // court surface (lobbies included)
  const cx0 = PX(0), cy0 = PY(-COURT.LOBBY), cw = COURT.L * PPM, ch = (COURT.W + 2 * COURT.LOBBY) * PPM;
  rect(g, cx0, cy0, cw, ch, '#9a4f2c');
  for (let i = 0; i < 1500; i++) {
    const x = cx0 + ((R() * cw) | 0), y = cy0 + ((R() * ch) | 0);
    px(g, x, y, R() < 0.5 ? '#8f4828' : '#a65731');
  }
  // slightly worn lobby strips
  rect(g, cx0, cy0, cw, PPM, 'rgba(0,0,0,0.06)'); rect(g, cx0, PY(COURT.W), cw, PPM, 'rgba(0,0,0,0.06)');

  // lime-powder lines, a little uneven
  const lime = (x, y, w, h, dashed = false) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      if (dashed && Math.floor((xx + yy) / 3) % 2) continue;
      const r = R();
      if (r < 0.06) continue;
      px(g, xx, yy, r < 0.25 ? '#d8cfb6' : '#f3ecd8');
    }
  };
  const xL = PX(0), xR = PX(COURT.L) - 1, yT = PY(-COURT.LOBBY), yB = PY(COURT.W + COURT.LOBBY) - 1;
  lime(xL, yT, xR - xL + 1, 1); lime(xL, yB, xR - xL + 1, 1);                 // outer side lines
  lime(xL, PY(0), xR - xL + 1, 1); lime(xL, PY(COURT.W) - 1, xR - xL + 1, 1);  // lobby lines
  lime(xL, yT, 1, yB - yT + 1); lime(xR, yT, 1, yB - yT + 1);                 // end lines
  lime(PX(COURT.MID) - 1, yT, 2, yB - yT + 1);                                 // midline
  for (const s of [-1, 1]) {
    lime(PX(COURT.MID + s * COURT.BAULK), PY(0), 1, COURT.W * PPM);            // baulk lines
    lime(PX(COURT.MID + s * COURT.BONUS), PY(0), 1, COURT.W * PPM, true);      // bonus lines
  }

  // woven mats (pai) beyond each end line where out players sit
  for (const side of [0, 1]) {
    const mx = side === 0 ? PX(-2.2) : PX(COURT.L + 0.35), my = PY(0.5), mw = 30, mh = 7.4 * PPM;
    rect(g, mx, my, mw, mh, '#c9a45c');
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) if ((x + (y >> 1)) % 4 === 0 || (y % 4 === 0)) px(g, mx + x, my + y, '#a8843f');
    rect(g, mx, my, mw, 1, '#8a2a20'); rect(g, mx, my + mh - 1, mw, 1, '#8a2a20');
  }

  // banana-tree poles at the four court corners (festival style)
  for (const [x, y] of [[xL - 4, yT - 2], [xR + 2, yT - 2], [xL - 4, yB - 8], [xR + 2, yB - 8]]) {
    rect(g, x, y, 2, 10, '#c9b47a');
    rect(g, x - 3, y - 2, 3, 2, '#3f8a2a'); rect(g, x + 2, y - 3, 3, 2, '#4fa232'); rect(g, x - 1, y - 4, 4, 2, '#5bb83a');
  }

  // tube-light poles with soft pools of light
  for (const x of [44, 340]) {
    const grad = g.createRadialGradient(x, 60, 2, x, 70, 70);
    grad.addColorStop(0, 'rgba(230,255,240,0.18)'); grad.addColorStop(1, 'rgba(230,255,240,0)');
    g.fillStyle = grad; g.fillRect(x - 80, 0, 160, 150);
    rect(g, x, 40, 2, 34, '#5a5a62');
    rect(g, x - 6, 39, 14, 2, '#e8fff4');
  }
  // the loudspeaker horn on the left pole (for the commentary)
  rect(g, 46, 44, 2, 2, '#9a9aa4'); rect(g, 48, 43, 2, 4, '#b8b8c4'); rect(g, 50, 42, 2, 6, '#c8c8d4');
  // a parked cycle in the right margin
  const cy = 186, cxp = 336;
  for (const wx of [cxp, cxp + 14]) { g.strokeStyle = '#1b1b1f'; g.lineWidth = 1; g.beginPath(); g.arc(wx + 0.5, cy + 0.5, 4, 0, Math.PI * 2); g.stroke(); }
  rect(g, cxp + 1, cy - 3, 12, 1, '#1d3f7a'); rect(g, cxp + 6, cy - 6, 1, 4, '#1d3f7a'); rect(g, cxp + 4, cy - 7, 4, 1, '#222');
  rect(g, cxp + 13, cy - 7, 1, 5, '#1d3f7a'); rect(g, cxp + 12, cy - 8, 3, 1, '#ccc');

  return cv;
}

/** Fixed seats for the crowd: side columns facing the court and a strip along the bottom. */
export function crowdSeats() {
  const R = rng(7), seats = [];
  const colors = ['#e8d84a', '#e05a9a', '#4ab8e0', '#f2f2f2', '#e07a3a', '#7ad04a', '#b04ae0', '#f0a0a0', '#2a6fdb', '#d23b2f'];
  for (let y = 46; y < 196; y += 9) {
    for (const x of [6, 15, 24, 33]) if (R() < 0.82) seats.push({ x: x + ((R() * 3) | 0), y: y + ((R() * 3) | 0), c: colors[(R() * colors.length) | 0], face: 1, ph: R() * 6 });
    for (const x of [352, 361, 370]) if (R() < 0.82) seats.push({ x: x + ((R() * 3) | 0), y: y + ((R() * 3) | 0), c: colors[(R() * colors.length) | 0], face: -1, ph: R() * 6 });
  }
  for (let x = 92; x < 296; x += 7) if (R() < 0.9) seats.push({ x: x + ((R() * 2) | 0), y: 205 + ((R() * 4) | 0), c: colors[(R() * colors.length) | 0], face: 0, ph: R() * 6 });
  return seats.sort((a, b) => a.y - b.y);
}
