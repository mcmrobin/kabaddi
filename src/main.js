// Sadugudu · சடுகுடு — app shell: menus, solo play, LAN host and LAN guest.
// Made by Robin (https://robinsons.page).
import { AUTHOR, VERSION, VIEW_W, VIEW_H, TEAMS, RULES, DIFFICULTY, COURT } from './config.js';
import { Match } from './game/match.js';
import { depthIn } from './game/geom.js';
import { Renderer, decodeSnap, lerpView } from './render/render.js';
import { loadFonts } from './render/font.js';
import { Input } from './input.js';
import { sfx, unlockAudio, setMuted, isMuted, startDrums, stopDrums, startChant, stopChant } from './audio.js';
import { createInvite, answerInvite, LOCAL_BUS } from './net/peer.js';
import { findCode } from './net/compactSdp.js';
import { qrImage, scanQr } from './net/qr.js';

// ── DOM helpers ────────────────────────────────────────────────────────────
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const btn = (label, onclick, cls = '') => el('button', { class: `btn ${cls}`, onclick: (e) => { unlockAudio(); sfx.ui(); onclick(e); } }, label);

const stage = document.getElementById('stage');
const canvas = document.getElementById('game');
const ui = document.getElementById('ui');
const renderer = new Renderer(canvas);
const input = new Input();
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('is-touch');

// ── persistent prefs ───────────────────────────────────────────────────────
const store = {
  get(k, d) { try { const v = localStorage.getItem('sadugudu.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sadugudu.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const NICKS = ['KUTTY', 'MANI', 'RAJA', 'PANDI', 'SELVI', 'MUTHU', 'DEVA', 'KANNAN', 'MEENA', 'VELU'];

const app = {
  mode: 'menu',            // menu | solo | host | client
  screen: 'title',
  name: store.get('name', NICKS[(Math.random() * NICKS.length) | 0]),
  settings: store.get('settings', { difficulty: 1, halfMinutes: 3, autoChant: false }),
  match: null, view: null, prevView: null, snapAt: 0, snapGap: 33, lastSeq: -1,
  paused: false, inMatch: false,
  // host
  humans: [], guests: new Map(), invites: new Map(), nextHid: 1, bus: null,
  // client
  link: null, myHid: -1, lobby: null,
  demo: null,
};

// ── layout: fit a 16:9 stage, scale the 640x360 UI layer to it ─────────────
function fit() {
  const w = innerWidth, h = innerHeight;
  const s = Math.min(w / VIEW_W, h / VIEW_H);
  const cw = Math.floor(VIEW_W * s), ch = Math.floor(VIEW_H * s);
  stage.style.width = `${cw}px`; stage.style.height = `${ch}px`;
  canvas.style.width = `${cw}px`; canvas.style.height = `${ch}px`;
  // menus use the whole window; narrower logical width on portrait phones keeps text readable
  const portrait = h > w;
  const lw = portrait ? 400 : Math.max(640, w / 2.6);
  const sc = w / lw;
  ui.style.width = `${lw}px`; ui.style.height = `${h / sc}px`;
  ui.style.transform = `scale(${sc})`;
  document.body.classList.toggle('portrait', portrait);
}
addEventListener('resize', fit);
fit();

// ── phones: landscape and full screen only ─────────────────────────────────
// A touch device in portrait sees "rotate"; in landscape but not full screen it sees one big
// button (browsers only allow full screen from a tap). The installed app counts as full screen.
// iPhone Safari has no full-screen API, so there only rotation is enforced and installing is offered.
const gate = document.getElementById('gate');
const fsSupported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
if (fsSupported) document.body.classList.add('can-fs');
const isStandalone = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement) || isStandalone();
let fsRefused = false;   // some in-app browsers (chat apps opening an invite link) refuse full screen: let them play

function updateGate() {
  if (!isTouch) return;
  const portrait = innerHeight > innerWidth;
  const state = portrait ? 'rotate' : (fsSupported && !fsRefused && !isFullscreen()) ? 'fs' : '';
  document.body.dataset.gate = state;
  gate.hidden = !state;
  if (state && app.screen === 'game') togglePause();   // solo pauses; online shows the menu, match runs on
}

async function goFullscreen() {
  const r = document.documentElement;
  const settle = (fn) => Promise.race([new Promise((ok) => ok(fn())).catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))]);   // never hang on a browser that does not answer
  await settle(() => (r.requestFullscreen ? r.requestFullscreen({ navigationUI: 'hide' }) : r.webkitRequestFullscreen?.()));
  if (!isFullscreen()) fsRefused = true;
  await settle(() => screen.orientation?.lock?.('landscape'));
  updateGate();
}

document.getElementById('gate-go').addEventListener('click', () => { unlockAudio(); goFullscreen(); });
for (const ev of ['resize', 'orientationchange']) addEventListener(ev, () => setTimeout(updateGate, 50));
document.addEventListener('fullscreenchange', updateGate);
document.addEventListener('webkitfullscreenchange', updateGate);
updateGate();

// ── install (PWA) ──────────────────────────────────────────────────────────
let installPrompt = null;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (app.screen === 'title') titleScreen(); });
addEventListener('appinstalled', () => { installPrompt = null; if (app.screen === 'title') titleScreen(); });
const canInstall = () => !isStandalone() && (installPrompt || isIOS);

async function installApp() {
  if (installPrompt) {
    const p = installPrompt; installPrompt = null;
    p.prompt();
    try { await p.userChoice; } catch { /* dismissed */ }
    if (app.screen === 'title') titleScreen();
    return;
  }
  app.screen = 'install';
  show(el('div', { class: 'panel small' },
    el('h2', {}, 'INSTALL SADUGUDU'),
    el('p', {}, '1. Tap ', el('span', { class: 'iosicon' }, 'Share ⇧'), ' in the browser bar.'),
    el('p', {}, '2. Choose ', el('b', {}, 'Add to Home Screen'), '.'),
    el('p', { class: 'dim' }, 'Open Sadugudu from your home screen: it plays full screen, even offline against the computer.'),
    btn('BACK', titleScreen)));
}

if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});

// ── screens ────────────────────────────────────────────────────────────────
function show(...nodes) { ui.replaceChildren(...nodes); }

function credit() {
  return el('a', { class: 'credit', href: AUTHOR.site, target: '_blank', rel: 'noopener author' }, 'made by ', el('b', {}, AUTHOR.name));
}

function settingsRow(onChange = () => {}) {
  const s = app.settings;
  const pick = (label, opts, cur, set) => el('div', { class: 'opt' }, el('span', {}, label),
    ...opts.map(([v, t]) => el('button', { class: `chip ${cur === v ? 'on' : ''}`, onclick: () => { set(v); store.set('settings', s); sfx.ui(); onChange(); } }, t)));
  return el('div', { class: 'settings' },
    pick('COMPUTER', DIFFICULTY.map((d, i) => [i, d]), s.difficulty, (v) => { s.difficulty = v; }),
    pick('HALF', [[2, '2 MIN'], [3, '3 MIN'], [5, '5 MIN']], s.halfMinutes, (v) => { s.halfMinutes = v; }),
    pick('AUTO CHANT', [[false, 'OFF'], [true, 'ON']], s.autoChant, (v) => { s.autoChant = v; }));
}

function nameField() {
  const inp = el('input', { class: 'name', maxlength: 10, value: app.name, spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Your name' });
  inp.addEventListener('input', () => { app.name = inp.value.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 10) || 'PLAYER'; store.set('name', app.name); });
  return el('label', { class: 'namebox' }, el('span', {}, 'YOUR NAME'), inp);
}

function titleScreen() {
  app.screen = 'title';
  startDemo();
  show(el('div', { class: 'panel title' },
    el('h1', {}, el('span', { class: 'ta' }, 'சடுகுடு'), el('span', { class: 'en' }, 'SADUGUDU')),
    el('p', { class: 'tag' }, 'Village Kabaddi · play on your Wi-Fi'),
    nameField(),
    el('div', { class: 'menu' },
      btn('▶ PLAY VS COMPUTER', startSolo, 'big'),
      btn('HOST LAN GAME', startHost),
      btn('JOIN LAN GAME', () => joinScreen()),
      btn('HOW TO PLAY', howTo, 'ghost'),
      canInstall() ? btn('⬇ INSTALL GAME', installApp, 'install') : null),
    settingsRow(titleScreen),
    el('div', { class: 'foot' }, credit(), el('span', {}, `v${VERSION}`),
      el('button', { class: 'chip', onclick: () => { setMuted(!isMuted()); titleScreen(); } }, isMuted() ? 'SOUND OFF' : 'SOUND ON'))));
}

function howTo() {
  const k = isTouch;
  show(el('div', { class: 'panel howto' },
    el('h2', {}, 'HOW TO PLAY ', el('span', { class: 'ta' }, 'எப்படி விளையாடுவது')),
    el('ul', {},
      el('li', {}, el('b', {}, 'Raid: '), 'cross into the other half while ', el('b', {}, k ? 'holding CHANT' : 'holding SPACE'), ' (your chant: சடுகுடு / கபடி). Let go over there and you are out. Your breath bar runs down.'),
      el('li', {}, 'Touch defenders and get back over the midline: each one touched is out and you score a point each.'),
      el('li', {}, 'Cross the ', el('b', {}, 'baulk line'), ' or you are out. Cross the dotted ', el('b', {}, 'bonus line'), ' when 6 or more defend: +1.'),
      el('li', {}, el('b', {}, 'Defend: '), k ? 'TACKLE' : 'X', ' grabs the raider when close. Grabs can slip, and anyone the raider touched is out if he escapes. Hold him until the red bar fills: +1, or +2 with 3 or fewer defenders (super tackle).'),
      el('li', {}, el('b', {}, k ? 'SWAP' : 'Q / TAB'), ' jumps to another teammate. Points revive your out players. Lose everyone and the others get +2 (all out).'),
      el('li', {}, 'Two empty raids in a row and the third is ', el('b', {}, 'do or die'), ': score or you are out.')),
    el('p', { class: 'keys' }, k ? 'Left thumb: move. Right: CHANT, TACKLE, SWAP.' : 'Move: arrows / WASD · Chant: SPACE · Tackle: X · Swap: Q · Pause: P · Mute: M · Fullscreen: F'),
    el('div', { class: 'row' }, btn('BACK', titleScreen),
      el('span', { class: 'dim' }, 'Made by ', el('a', { class: 'credit', href: AUTHOR.site, target: '_blank', rel: 'noopener author' }, el('b', {}, AUTHOR.name)),
        ' · ', el('a', { class: 'credit', href: AUTHOR.site, target: '_blank', rel: 'noopener' }, 'robinsons.page'),
        ' · ', el('a', { class: 'credit', href: AUTHOR.linkedin, target: '_blank', rel: 'noopener me' }, 'LinkedIn')))));
}

// ── attract mode: computer vs computer behind the menus ────────────────────
function startDemo() {
  if (app.mode !== 'menu') return;
  if (!app.demo || app.demo.phase === 'over') app.demo = new Match([], { difficulty: 1, halfMinutes: 9 });
}

// ── solo ───────────────────────────────────────────────────────────────────
function startSolo() {
  closeNet();
  app.mode = 'solo';
  app.humans = [{ hid: 0, name: app.name, team: 0 }];
  beginMatch();
}

function beginMatch() {
  app.demo = null;
  app.match = new Match(app.humans, app.settings);
  app.myHid = 0;
  app.inMatch = true; app.paused = false;
  enterGameUI();
  if (app.mode === 'host') broadcast({ t: 'start' });
}

function enterGameUI() {
  app.screen = 'game';
  renderer.banner = null;
  const bar = el('div', { class: 'gamebar' },
    el('button', { class: 'chip', title: 'Pause / menu', onclick: () => togglePause() }, '❚❚'),
    el('button', { class: 'chip', title: 'Sound', onclick: (e) => { setMuted(!isMuted()); e.target.textContent = isMuted() ? '♪̸' : '♪'; } }, isMuted() ? '♪̸' : '♪'));
  show(bar);
  if (isTouch) { if (!input.touchEl) input.mountTouch(stage); input.touchEl.hidden = false; }
  document.body.classList.add('in-game');
  startDrums();
}

function leaveGameUI() {
  if (input.touchEl) input.touchEl.hidden = true;
  document.body.classList.remove('in-game');
  stopDrums(); stopChant();
}

function togglePause() {
  if (app.screen !== 'game' && app.screen !== 'pause') return;
  if (app.screen === 'pause') { app.paused = false; enterGameUI(); return; }
  app.paused = app.mode === 'solo';
  app.screen = 'pause';
  if (input.touchEl) input.touchEl.hidden = true;
  const quit = () => { endSession(); };
  show(el('div', { class: 'panel small' },
    el('h2', {}, app.mode === 'solo' ? 'PAUSED' : 'MENU'),
    app.mode !== 'solo' ? el('p', {}, 'The match keeps running for everyone else.') : null,
    btn('RESUME', togglePause, 'big'),
    app.mode === 'host' ? btn('END MATCH → LOBBY', () => backToLobby()) : null,
    btn(app.mode === 'client' ? 'LEAVE GAME' : 'QUIT TO MENU', quit, 'ghost')));
}

function toggleFullscreen() {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const r = document.documentElement; (r.requestFullscreen || r.webkitRequestFullscreen)?.call(r)?.catch?.(() => {}); }
}

function overScreen(v) {
  app.screen = 'over';
  leaveGameUI();
  const w = v.w;
  const meTeam = (v.H.find((h) => h[0] === app.myHid) || [])[2];
  const title = w < 0 ? 'DRAW · சமநிலை' : (meTeam === w ? 'YOU WIN! வெற்றி!' : `${TEAMS[w].name} WINS`);
  show(el('div', { class: 'panel small over' },
    el('h2', {}, title),
    el('p', { class: 'final' }, el('span', { style: `color:${TEAMS[0].light}` }, `${TEAMS[0].name} ${v.sc[0]}`), '  —  ', el('span', { style: `color:${TEAMS[1].light}` }, `${v.sc[1]} ${TEAMS[1].name}`)),
    app.mode === 'client' ? el('p', {}, 'Waiting for the host…') : btn('PLAY AGAIN', () => beginMatch(), 'big'),
    app.mode === 'host' ? btn('BACK TO LOBBY', () => backToLobby()) : null,
    btn(app.mode === 'client' ? 'LEAVE' : 'MENU', endSession, 'ghost'),
    el('div', { class: 'foot' }, credit())));
}

function endSession() {
  leaveGameUI();
  if (app.mode === 'client' && app.link) app.link.close();
  closeNet();
  app.mode = 'menu'; app.match = null; app.view = null; app.prevView = null; app.inMatch = false; app.paused = false;
  history.replaceState(null, '', location.pathname + location.search);
  titleScreen();
}

// ── LAN host ───────────────────────────────────────────────────────────────
function startHost() {
  closeNet();
  app.mode = 'host';
  app.humans = [{ hid: 0, name: app.name, team: 0 }];
  app.guests = new Map(); app.invites = new Map(); app.nextHid = 1;
  openHostBus();
  hostLobby();
}

const sideCount = (team) => app.humans.filter((h) => h.team === team).length;

function assignTeam(g) {
  const total = app.humans.length;
  if (total === 2) g.team = 1 - app.humans[0].team;                    // two players: opposite sides
  else if (sideCount(0) >= RULES.perSide) g.team = 1;
  else if (sideCount(1) >= RULES.perSide) g.team = 0;
  else g.team = null;                                                  // third player onwards: pick a side
}

function lobbyList() { return app.humans.map((h) => [h.hid, h.name, h.team]); }
function pushLobby(st = app.inMatch ? 'match' : 'lobby') { broadcast({ t: 'lobby', L: lobbyList(), s: app.settings, st }); }

function broadcast(msg, fast = false) { for (const g of app.guests.values()) g.link.send(msg, fast); }

function teamColumns(list, myHid, onMove) {
  const col = (team) => {
    const T = TEAMS[team], mine = list.filter((h) => h[2] === team);
    return el('div', { class: 'teamcol', style: `--tc:${T.color};--tl:${T.light}` },
      el('h3', {}, el('span', { class: 'ta' }, T.ta), T.name),
      el('ol', {},
        ...mine.map((h) => el('li', { class: h[0] === myHid ? 'me' : '' }, h[1], h[0] === 0 ? el('em', {}, ' host') : null,
          onMove ? el('button', { class: 'mini', title: 'Move to the other side', onclick: () => onMove(h[0], 1 - team) }, '⇄') : null)),
        ...Array.from({ length: RULES.perSide - mine.length }, () => el('li', { class: 'cpu' }, 'computer'))));
  };
  const unpicked = list.filter((h) => h[2] == null);
  return el('div', { class: 'teams' }, col(0),
    el('div', { class: 'vs' }, 'VS', unpicked.length ? el('div', { class: 'unpicked' }, 'choosing a side:', ...unpicked.map((h) => el('div', {}, h[1],
      onMove ? el('span', {}, el('button', { class: 'mini', onclick: () => onMove(h[0], 0) }, '◄'), el('button', { class: 'mini', onclick: () => onMove(h[0], 1) }, '►')) : null))) : null),
    col(1));
}

function moveHuman(hid, team) {
  const h = app.humans.find((x) => x.hid === hid);
  if (!h || h.team === team) return;
  if (sideCount(team) >= RULES.perSide) return;
  h.team = team;
  pushLobby();
  if (app.screen === 'lobby') hostLobby(app.invitePanel);
}

function hostLobby(keepPanel = null) {
  app.screen = 'lobby';
  startDemo();
  const ready = app.humans.every((h) => h.team === 0 || h.team === 1);
  const right = keepPanel || el('div', { class: 'invite' },
    el('p', {}, 'Friends on the same Wi-Fi join by scanning your invite.'),
    btn('+ INVITE A PLAYER', () => invitePanel(), 'big'),
    el('p', { class: 'dim' }, 'Up to 14 players, 7 a side. The computer fills empty places.'),
    el('p', { class: 'dim' }, 'Other tabs on this device that are on the JOIN screen connect by themselves.'));
  app.invitePanel = keepPanel;
  show(el('div', { class: 'panel lobby' },
    el('h2', {}, 'LAN LOBBY ', el('span', { class: 'dim' }, `· ${app.humans.length} player${app.humans.length > 1 ? 's' : ''}`)),
    el('div', { class: 'lobbygrid' }, teamColumns(lobbyList(), 0, moveHuman), right),
    settingsRow(() => { pushLobby(); hostLobby(app.invitePanel); }),
    el('div', { class: 'row' },
      btn('BACK', () => { endSession(); }, 'ghost'),
      ready ? btn(app.humans.length === 1 ? '▶ START VS COMPUTER' : '▶ START MATCH', () => { app.invitePanel = null; cancelInvites(); beginMatch(); }, 'big')
        : el('span', { class: 'dim' }, 'Everyone needs a side first'))));
}

function cancelInvites() { for (const inv of app.invites.values()) inv.cancel(); app.invites.clear(); }

async function invitePanel() {
  cancelInvites();
  const status = el('p', { class: 'status' }, 'Making an invite…');
  const panel = el('div', { class: 'invite' }, status);
  hostLobby(panel);
  let inv;
  try { inv = await createInvite(); } catch (e) { status.textContent = String(e.message || e); return; }
  if (app.invitePanel !== panel) { inv.cancel(); return; }
  app.invites.set(inv.tag, inv);
  wireGuest(inv);
  const link = `${location.origin}${location.pathname}#j=${inv.code}`;
  const replyBox = el('input', { class: 'code', placeholder: 'paste their reply code', spellcheck: 'false', autocomplete: 'off' });
  const scanHost = el('div', { class: 'scanhost' });
  const accept = async (text) => {
    const code = findCode(text);
    if (!code) { status.textContent = 'That does not look like a reply code.'; return; }
    try { await inv.accept(code); status.textContent = 'Connecting…'; } catch (e) { status.textContent = String(e.message || e); }
  };
  panel.replaceChildren(
    el('div', { class: 'qrwrap' }, qrImage(link, 150)),
    el('div', { class: 'steps' },
      el('p', {}, el('b', {}, '1.'), ' They scan this with their phone camera (or open the link).'),
      el('div', { class: 'row' },
        btn('COPY LINK', async () => { try { await navigator.clipboard.writeText(link); status.textContent = 'Link copied.'; } catch { prompt('Copy this link', link); } }, 'small'),
        navigator.share ? btn('SHARE', () => navigator.share({ title: 'Sadugudu invite', text: 'Join my Kabaddi match (same Wi-Fi):', url: link }).catch(() => {}), 'small') : null),
      el('p', {}, el('b', {}, '2.'), ' Their screen shows a reply. Scan it here:'),
      el('div', { class: 'row' },
        btn('SCAN REPLY', async () => {
          status.textContent = 'Point the camera at their reply QR…';
          const s = scanQr(scanHost);
          app.scan = s;
          try { await accept(await s.promise); } catch (e) { if (e.message !== 'cancelled') status.textContent = String(e.message || e); }
        }, 'small'),
        replyBox,
        btn('OK', () => accept(replyBox.value), 'small')),
      status),
    scanHost,
    btn('CANCEL INVITE', () => { app.scan?.stop(); cancelInvites(); app.invitePanel = null; hostLobby(); }, 'ghost small'));
  status.textContent = 'Waiting for a reply…';
}

function wireGuest(inv) {
  const link = inv.link;
  let g = null;
  link.onopen = () => {
    app.scan?.stop();
    app.invites.delete(inv.tag);
    if (app.humans.length >= RULES.perSide * 2) { link.send({ t: 'full' }); setTimeout(() => link.close(), 500); return; }
    g = { hid: app.nextHid++, name: 'GUEST', team: null, link, inp: null };
    app.guests.set(g.hid, g);
    app.humans.push(g);
    assignTeam(g);
    link.send({ t: 'you', hid: g.hid });
    pushLobby();
    sfx.point();
    if (app.inMatch) { link.send({ t: 'start' }); }
    if (app.screen === 'lobby') { app.invitePanel = null; hostLobby(); }
  };
  link.onmessage = (m) => {
    if (!g) return;
    if (m.t === 'in') { g.inp = m; return; }
    if (m.t === 'hi') { g.name = String(m.name || 'GUEST').toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 10) || 'GUEST'; pushLobby(); if (app.screen === 'lobby') hostLobby(app.invitePanel); }
    if (m.t === 'side' && !app.inMatch) moveHuman(g.hid, m.team === 1 ? 1 : 0);
  };
  link.onclose = () => {
    if (!g) return;
    app.guests.delete(g.hid);
    app.humans = app.humans.filter((h) => h.hid !== g.hid);
    if (app.match) app.match.dropHuman(g.hid);
    pushLobby();
    if (app.screen === 'lobby') hostLobby(app.invitePanel);
  };
}

function backToLobby() {
  app.inMatch = false; app.match = null; app.view = null;
  leaveGameUI();
  pushLobby('lobby');
  hostLobby();
}

// Same-device pairing: JOIN tabs say "seek", the host tab answers with an invite.
function openHostBus() {
  if (!('BroadcastChannel' in window)) return;
  const bus = new BroadcastChannel(LOCAL_BUS);
  app.bus = bus;
  const pending = new Map();
  bus.onmessage = async (e) => {
    const m = e.data || {};
    if (m.t === 'seek' && app.mode === 'host' && !app.inMatch && app.humans.length < 14) {
      if (pending.has(m.id)) return;
      const inv = await createInvite();
      pending.set(m.id, inv);
      app.invites.set(inv.tag, inv);
      wireGuest(inv);
      bus.postMessage({ t: 'offer', to: m.id, code: inv.code, host: app.name });
      setTimeout(() => { if (pending.get(m.id) === inv) { pending.delete(m.id); if (!inv.link.open) { inv.cancel(); app.invites.delete(inv.tag); } } }, 15000);
    }
    if (m.t === 'answer') {
      const inv = pending.get(m.id);
      if (inv) { pending.delete(m.id); try { await inv.accept(m.code); } catch { /* stale */ } }
    }
  };
}

function closeNet() {
  app.scan?.stop();
  cancelInvites();
  for (const g of app.guests.values()) { g.link.onclose = null; g.link.close(); }
  app.guests.clear();
  if (app.bus) { app.bus.close(); app.bus = null; }
  if (app.joinBus) { app.joinBus.close(); app.joinBus = null; }
  if (app.link) { app.link.onclose = null; app.link.close(); app.link = null; }
}

// ── LAN guest ──────────────────────────────────────────────────────────────
function joinScreen(code = null, err = '') {
  closeNet();
  app.mode = 'client';
  app.screen = 'join';
  startDemo();
  if (code) return joinWithCode(code);
  const box = el('input', { class: 'code', placeholder: 'paste the invite link or code', spellcheck: 'false', autocomplete: 'off' });
  const status = el('p', { class: 'status' }, err);
  const scanHost = el('div', { class: 'scanhost' });
  show(el('div', { class: 'panel join' },
    el('h2', {}, 'JOIN A LAN GAME'),
    nameField(),
    el('p', {}, el('b', {}, 'Phone: '), 'scan the host\'s QR code with your camera app. It opens this game and joins.'),
    el('div', { class: 'row' }, box, btn('JOIN', () => { const c = findCode(box.value); if (c) joinWithCode(c); else status.textContent = 'No invite code found in that text.'; })),
    el('div', { class: 'row' }, btn('SCAN INVITE WITH CAMERA', async () => {
      const s = scanQr(scanHost); app.scan = s;
      try { const t = await s.promise; const c = findCode(t); if (c) joinWithCode(c); else status.textContent = 'That QR is not a Sadugudu invite.'; } catch (e) { if (e.message !== 'cancelled') status.textContent = String(e.message || e); }
    }, 'small')),
    scanHost,
    el('p', { class: 'dim' }, 'Another tab on this device with a LAN lobby open? This tab finds it by itself.'),
    status,
    btn('BACK', endSession, 'ghost')));
  seekLocalHost(status);
}

function seekLocalHost(status) {
  if (!('BroadcastChannel' in window)) return;
  const bus = new BroadcastChannel(LOCAL_BUS);
  app.joinBus = bus;
  const id = Math.random().toString(36).slice(2);
  let busy = false;
  bus.onmessage = async (e) => {
    const m = e.data || {};
    if (m.t !== 'offer' || m.to !== id || busy) return;
    busy = true;
    status.textContent = `Found ${m.host || 'a host'} on this device. Connecting…`;
    try {
      const res = await answerInvite(m.code);
      wireClient(res.link);
      bus.postMessage({ t: 'answer', id, code: res.code });
    } catch (err) { status.textContent = String(err.message || err); busy = false; }
  };
  const ping = () => { if (app.joinBus === bus && !busy) bus.postMessage({ t: 'seek', id }); };
  ping();
  const iv = setInterval(() => { if (app.joinBus !== bus) clearInterval(iv); else ping(); }, 2500);
}

async function joinWithCode(code) {
  app.mode = 'client';
  app.screen = 'join';
  const status = el('p', { class: 'status' }, 'Preparing your reply…');
  const holder = el('div', { class: 'replywrap' });
  const go = async () => {
    holder.replaceChildren();
    status.textContent = 'Preparing your reply…';
    let res;
    try { res = await answerInvite(code); } catch (e) { status.textContent = String(e.message || e); return; }
    wireClient(res.link);
    holder.replaceChildren(
      el('div', { class: 'qrwrap' }, qrImage(res.code, 150)),
      el('div', { class: 'steps' },
        el('p', {}, 'Show this to the host. They tap ', el('b', {}, 'SCAN REPLY'), ' and point their camera here.'),
        el('p', { class: 'dim' }, 'No camera on the host? Send them this code:'),
        el('textarea', { class: 'code', readonly: true, rows: 3, onclick: (e) => e.target.select() }, res.code),
        el('div', { class: 'row' },
          btn('COPY CODE', async () => { try { await navigator.clipboard.writeText(res.code); status.textContent = 'Code copied.'; } catch { /* select instead */ } }, 'small'),
          navigator.share ? btn('SHARE', () => navigator.share({ text: res.code }).catch(() => {}), 'small') : null)));
    status.textContent = 'Waiting for the host…';
  };
  show(el('div', { class: 'panel join' },
    el('h2', {}, 'JOINING A LAN GAME'),
    nameField(),
    holder, status,
    el('div', { class: 'row' }, btn('BACK', endSession, 'ghost'))));
  go();
}

function wireClient(link) {
  app.link = link;
  link.onopen = () => { app.joinBus?.close(); app.joinBus = null; app.scan?.stop(); link.send({ t: 'hi', name: app.name }); sfx.point(); };
  link.onmessage = (m) => {
    switch (m.t) {
      case 'you': app.myHid = m.hid; break;
      case 'full': joinScreen(null, 'That game is full (14 players).'); break;
      case 'lobby':
        app.lobby = m;
        if (m.s) app.settingsRemote = m.s;
        if (m.st === 'lobby' && (app.screen === 'join' || app.screen === 'clientLobby' || app.inMatch)) {
          if (app.inMatch) { app.inMatch = false; leaveGameUI(); }
          clientLobby();
        }
        break;
      case 'start':
        app.inMatch = true; app.curView = null; app.prevView = null; app.lastSeq = -1;
        history.replaceState(null, '', location.pathname + location.search);
        enterGameUI();
        break;
      case 's':
        if (m.q <= app.lastSeq) break;
        app.lastSeq = m.q;
        app.prevView = app.curView || null;
        app.curView = decodeSnap(m.S);
        { const now = performance.now(); app.snapGap = Math.min(80, Math.max(16, now - app.snapAt)); app.snapAt = now; }
        break;
      case 'ev': handleEvents(m.E, app.curView); break;
      default: break;
    }
  };
  link.onclose = () => {
    if (app.mode !== 'client') return;
    leaveGameUI();
    app.inMatch = false; app.link = null;
    joinScreen(null, 'Lost the connection to the host.');
  };
}

function clientLobby() {
  app.screen = 'clientLobby';
  startDemo();
  const L = app.lobby?.L || [];
  const me = L.find((h) => h[0] === app.myHid);
  const s = app.lobby?.s || {};
  const sideBtn = (team) => btn(`JOIN ${TEAMS[team].name}`, () => app.link?.send({ t: 'side', team }), team === 0 ? 'red' : 'blue');
  const count = (team) => L.filter((h) => h[2] === team).length;
  show(el('div', { class: 'panel lobby' },
    el('h2', {}, 'LAN LOBBY ', el('span', { class: 'dim' }, '· connected')),
    teamColumns(L, app.myHid, null),
    el('div', { class: 'row' },
      me && me[2] == null ? el('b', { class: 'pick' }, 'Pick your side:') : el('span', { class: 'dim' }, 'Switch side:'),
      count(0) < RULES.perSide && me?.[2] !== 0 ? sideBtn(0) : null,
      count(1) < RULES.perSide && me?.[2] !== 1 ? sideBtn(1) : null),
    el('p', { class: 'dim' }, `Computer: ${DIFFICULTY[s.difficulty ?? 1]} · ${s.halfMinutes ?? 3} min halves · auto chant ${s.autoChant ? 'on' : 'off'}. Waiting for the host to start…`),
    el('div', { class: 'row' }, btn('LEAVE', endSession, 'ghost'), credit())));
}

// ── events → sound and effects ─────────────────────────────────────────────
function handleEvents(events, view) {
  if (!events || !events.length) return;
  renderer.onEvents(events, view);
  for (const e of events) {
    if (e.k === 'whistle') sfx.whistle();
    else if (e.k === 'touch') sfx.touch();
    else if (e.k === 'tackle') sfx.tackle();
    else if (e.k === 'slip') sfx.slip();
    else if (e.k === 'out') sfx.out();
    else if (e.k === 'point') { sfx.point(); sfx.cheer(Math.min(2, e.n)); }
    else if (e.k === 'allout' || e.k === 'super') sfx.cheer(2.5);
    else if (e.k === 'half' || e.k === 'over') { sfx.whistle(); sfx.cheer(2); }
  }
}

// ── keyboard shortcuts ─────────────────────────────────────────────────────
input.onKey = (code) => {
  unlockAudio();
  if (code === 'KeyM') { setMuted(!isMuted()); if (isMuted()) { stopDrums(); stopChant(); } else if (app.inMatch) startDrums(); }
  if (code === 'KeyF') toggleFullscreen();
  if ((code === 'KeyP' || code === 'Escape') && (app.screen === 'game' || app.screen === 'pause')) togglePause();
};
addEventListener('pointerdown', unlockAudio, { once: true });

// ── hints for the local player ─────────────────────────────────────────────
function hintFor(v) {
  const meH = v.H.find((h) => h[0] === app.myHid);
  if (!meH) return '';
  const pid = meH[3], team = meH[2], p = v.P[pid];
  if (!p || !p.on) return 'OUT · WAIT FOR A REVIVAL';
  const chantKey = isTouch ? 'HOLD CHANT' : 'HOLD SPACE';
  if (p.raider && (v.ph === 'raid' || v.ph === 'prep')) {
    const d = depthIn(p, team);
    const auto = (app.match ? app.match.cfg.autoChant : app.lobby?.s?.autoChant);
    if (p.held) return 'STRUGGLE! REACH THE MIDLINE';
    if (d <= 0) return auto ? 'YOU RAID! CROSS, TOUCH, COME BACK' : `YOU RAID! ${chantKey}, THEN CROSS`;
    if (!(v.rf & 1) && !(v.P.some((q) => q.touched))) return auto ? 'CROSS THE BAULK LINE' : `${chantKey} · CROSS THE BAULK LINE`;
    return 'TOUCH SOMEONE, GET BACK HOME';
  }
  if (v.ph === 'raid' && team !== v.rt) return isTouch ? 'TACKLE WHEN CLOSE · SWAP' : 'X TACKLE WHEN CLOSE · Q SWAP';
  return '';
}

// ── main loop ──────────────────────────────────────────────────────────────
const STEP = 1 / 60;
let acc = 0, last = performance.now(), seq = 0, frame = 0, lastSend = 0, sentKey = '';

function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  let view = null;

  if ((app.mode === 'solo' || app.mode === 'host') && app.match && app.inMatch) {
    const m = app.match;
    while (acc >= STEP) {
      acc -= STEP;
      if (app.paused) continue;
      const inputs = new Map([[0, { ...input.read() }]]);
      for (const g of app.guests.values()) if (g.inp) inputs.set(g.hid, g.inp);
      m.step(STEP, inputs);
      frame++;
      if (m.events.length) {
        const ev = m.events.splice(0);
        if (app.mode === 'host') broadcast({ t: 'ev', E: ev });
        handleEvents(ev, decodeSnap(m.snapshot()));
      }
      if (app.mode === 'host' && frame % 2 === 0) broadcast({ t: 's', q: ++seq, S: m.snapshot() }, true);
    }
    view = decodeSnap(m.snapshot());
    if (view.ph === 'over' && app.screen === 'game') overScreen(view);
  } else if (app.mode === 'client' && app.inMatch) {
    acc = 0;
    const st = input.read();
    const key = `${st.mx},${st.my},${st.ch},${st.tk},${st.sw}`;
    if (app.link && (key !== sentKey || now - lastSend > 100) && now - lastSend > 30) {
      app.link.send({ t: 'in', mx: st.mx, my: st.my, ch: st.ch, tk: st.tk, sw: st.sw }, true);
      sentKey = key; lastSend = now;
    }
    if (app.curView) {
      const k = Math.min(1, (now - app.snapAt) / app.snapGap);
      view = lerpView(app.prevView, app.curView, k);
      if (view.ph === 'over' && app.screen === 'game') overScreen(view);
    }
  } else {
    // attract mode behind the menus
    if (app.demo) {
      while (acc >= STEP) { acc -= STEP; app.demo.step(STEP); app.demo.events.length = 0; }
      if (app.demo.phase === 'over') app.demo = new Match([], { difficulty: 1, halfMinutes: 9 });
      view = decodeSnap(app.demo.snapshot());
      view.bn = null;
    } else acc = 0;
  }

  const playing = app.inMatch && view && (app.screen === 'game' || app.screen === 'pause' || app.screen === 'over');
  if (playing && view.ph === 'raid' && view.P[view.rd]?.chant && !isMuted()) startChant(view.rd % 2 ? 'sadugudu' : 'kabadi'); else stopChant();
  renderer.draw(view, playing ? app.myHid : -1, dt, { hud: !!playing, hint: playing && app.screen === 'game' ? hintFor(view) : '' });
  ui.classList.toggle('dimmed', !playing);
  requestAnimationFrame(loop);
}

// ── boot ───────────────────────────────────────────────────────────────────
(async () => {
  await loadFonts();
  const code = findCode(location.hash);
  if (code && /^SG1\.o/.test(code)) joinScreen(code);
  else titleScreen();
  requestAnimationFrame(loop);
})();

// tiny console signature
console.log('%cSadugudu · சடுகுடு%c by Robin · ' + AUTHOR.site, 'color:#ffe08a;font-weight:bold', 'color:inherit');
export { app };
