// QR codes: drawing (vendor/qrcode.mjs, MIT, Kazuhiko Arase) and scanning with the camera
// (the browser's BarcodeDetector where it exists, otherwise vendor/jsQR.js, Apache-2.0).
import qrcode from '../../vendor/qrcode.mjs';

/** An <img> holding a crisp QR code for text. */
export function qrImage(text, px = 220) {
  const q = qrcode(0, 'L');
  q.addData(text, 'Byte');
  q.make();
  const n = q.getModuleCount() + 8;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
  g.fillStyle = '#000';
  for (let y = 0; y < n - 8; y++) for (let x = 0; x < n - 8; x++) if (q.isDark(y, x)) g.fillRect(x + 4, y + 4, 1, 1);
  const img = new Image();
  img.src = cv.toDataURL();
  img.width = img.height = px;
  img.className = 'qr';
  img.alt = 'QR code';
  return img;
}

let jsqrLoading = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (!jsqrLoading) {
    jsqrLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = new URL('../../vendor/jsQR.js', import.meta.url).href;
      s.onload = () => res(window.jsQR);
      s.onerror = () => rej(new Error('Could not load the QR scanner.'));
      document.head.appendChild(s);
    });
  }
  return jsqrLoading;
}

/**
 * Open the camera inside `host` (an element) and resolve with the first QR text seen.
 * Returns { promise, stop }.
 */
export function scanQr(host) {
  let stream = null, raf = 0, stopped = false;
  const video = document.createElement('video');
  video.setAttribute('playsinline', ''); video.muted = true; video.className = 'scan-video';
  host.appendChild(video);
  const stop = () => {
    stopped = true; cancelAnimationFrame(raf);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    video.remove();
  };
  const promise = (async () => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('No camera access here. Camera scanning needs https:// (GitHub Pages is fine). Paste the code instead.');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    if (stopped) { stream.getTracks().forEach((t) => t.stop()); throw new Error('cancelled'); }
    video.srcObject = stream;
    await video.play();
    let detector = null;
    if ('BarcodeDetector' in window) {
      try { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('qr_code')) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { detector = null; }
    }
    const jsQR = detector ? null : await loadJsQR();
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    return await new Promise((res) => {
      const tick = async () => {
        if (stopped) return;
        if (video.readyState >= 2) {
          try {
            if (detector) {
              const codes = await detector.detect(video);
              if (codes.length) { res(codes[0].rawValue); return; }
            } else {
              const w = video.videoWidth, h = video.videoHeight, s = Math.min(1, 640 / Math.max(w, h));
              cv.width = Math.round(w * s); cv.height = Math.round(h * s);
              g.drawImage(video, 0, 0, cv.width, cv.height);
              const img = g.getImageData(0, 0, cv.width, cv.height);
              const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
              if (hit && hit.data) { res(hit.data); return; }
            }
          } catch { /* keep trying */ }
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    });
  })().finally(stop);
  return { promise, stop };
}
