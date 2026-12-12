// Every sound is synthesised with Web Audio: referee whistle, thuds, the crowd, a parai drum
// rhythm and a buzzy "ka-ba-di" chant. No audio files are needed.

let ac = null, master = null, muted = false, noiseBuf = null;
let drumTimer = null, chantTimer = null;

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

export function unlockAudio() { ctx(); }
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.6; try { localStorage.setItem('sadugudu.muted', m ? '1' : '0'); } catch { /* private mode */ } }
export function isMuted() { return muted; }
try { muted = localStorage.getItem('sadugudu.muted') === '1'; } catch { /* ignore */ }

function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }

function noise(t, dur, freq, q, peak, type = 'bandpass') {
  const c = ctx(); if (!c) return;
  const s = c.createBufferSource(); s.buffer = noiseBuf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); env(g, t, 0.005, peak, dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

function tone(t, freq, dur, type = 'sine', peak = 0.2, slideTo = null) {
  const c = ctx(); if (!c) return;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = c.createGain(); env(g, t, 0.005, peak, dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  whistle() {
    const c = ctx(); if (!c) return;
    const t = c.currentTime;
    for (const [s, d] of [[0, 0.18], [0.24, 0.42]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 2900;
      const lfo = c.createOscillator(); lfo.frequency.value = 38; const lg = c.createGain(); lg.gain.value = 140;
      lfo.connect(lg); lg.connect(o.frequency);
      const g = c.createGain(); env(g, t + s, 0.01, 0.16, d);
      o.connect(g); g.connect(master); o.start(t + s); lfo.start(t + s); o.stop(t + s + d + 0.05); lfo.stop(t + s + d + 0.05);
      noise(t + s, d, 3000, 4, 0.05);
    }
  },
  touch() { const c = ctx(); if (!c) return; const t = c.currentTime; tone(t, 880, 0.08, 'square', 0.08); tone(t + 0.05, 1320, 0.1, 'square', 0.06); },
  tackle() { const c = ctx(); if (!c) return; const t = c.currentTime; noise(t, 0.25, 180, 0.8, 0.5, 'lowpass'); tone(t, 110, 0.2, 'sine', 0.4, 50); },
  slip() { const c = ctx(); if (!c) return; const t = c.currentTime; noise(t, 0.18, 600, 1, 0.2); tone(t, 300, 0.15, 'triangle', 0.1, 120); },
  out() { const c = ctx(); if (!c) return; const t = c.currentTime; tone(t, 392, 0.12, 'square', 0.08); tone(t + 0.12, 262, 0.25, 'square', 0.08); },
  point() { const c = ctx(); if (!c) return; const t = c.currentTime; [523, 659, 784].forEach((f, i) => tone(t + i * 0.07, f, 0.12, 'square', 0.07)); },
  ui() { const c = ctx(); if (!c) return; tone(c.currentTime, 660, 0.05, 'square', 0.05); },
  cheer(level = 1) {
    const c = ctx(); if (!c) return; const t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.6;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18 * level, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 + level * 0.5);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + 2.4);
  },
};

// Parai drum: a steady "ta-ka-dhi-mi" with an accent, under the match.
export function startDrums() {
  const c = ctx(); if (!c || drumTimer) return;
  let n = 0;
  const pattern = [1, 0, 0.5, 0, 0.8, 0.4, 0.5, 0];
  drumTimer = setInterval(() => {
    const t = c.currentTime + 0.02, v = pattern[n % pattern.length];
    if (v) { tone(t, 95, 0.16, 'sine', 0.22 * v, 55); noise(t, 0.06, 1800, 1.2, 0.08 * v); }
    n++;
  }, 150);
}
export function stopDrums() { clearInterval(drumTimer); drumTimer = null; }

// The raider's chant: a buzzy voice with vowel formants, "ka-ba-di" or "sa-du-gu-du".
const VOWEL = { a: [800, 1200], i: [300, 2300], u: [320, 800] };
function syllable(t, cons, vowel, pitch) {
  const c = ctx(); if (!c) return;
  const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch, t); o.frequency.linearRampToValueAtTime(pitch * 0.94, t + 0.14);
  const g = c.createGain(); env(g, t, 0.015, 0.12, 0.13);
  for (const fq of VOWEL[vowel]) {
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fq; f.Q.value = 6;
    o.connect(f); f.connect(g);
  }
  g.connect(master); o.start(t); o.stop(t + 0.2);
  noise(t, 0.03, cons === 's' ? 5000 : 2200, 2, cons === 's' ? 0.08 : 0.12);
}
export function startChant(word = 'kabadi') {
  const c = ctx(); if (!c || chantTimer) return;
  const sy = word === 'kabadi' ? [['k', 'a'], ['b', 'a'], ['d', 'i']] : [['s', 'a'], ['d', 'u'], ['g', 'u'], ['d', 'u']];
  let n = 0;
  chantTimer = setInterval(() => { const [k, v] = sy[n % sy.length]; syllable(c.currentTime + 0.01, k, v, 170 + (n % sy.length === 0 ? 12 : 0)); n++; }, 165);
}
export function stopChant() { clearInterval(chantTimer); chantTimer = null; }
