// Squeeze a data-channel-only WebRTC offer/answer into a short code (about 120-200 characters)
// that fits in a link or a QR code, and rebuild a valid SDP from it on the other side.
//
// Code layout:  SG1.<kind><setup>.<tag>.<ufrag>.<pwd>.<fingerprint b64>.<cand>~<cand>...
//   kind  o = offer, a = answer          setup  A = actpass, C = active, P = passive
//   cand  m<uuid b64>,<port b36>   (mDNS host name: <uuid>.local)
//         4<ipv4>,<port b36>        6<ipv6>,<port b36>
// LAN only: no STUN/TURN servers, so only "host" candidates exist.

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function toB64(bytes) {
  let out = '', i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) { const n = bytes[i] << 16; out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63]; }
  if (rest === 2) { const n = (bytes[i] << 16) | (bytes[i + 1] << 8); out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63]; }
  return out;
}

function fromB64(s) {
  const out = [];
  let buf = 0, bits = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error('bad code');
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
  }
  return out;
}

const hexToBytes = (h) => h.match(/../g).map((x) => parseInt(x, 16));
const bytesToHex = (b) => b.map((x) => x.toString(16).padStart(2, '0'));

const SETUP_TO = { actpass: 'A', active: 'C', passive: 'P' };
const SETUP_FROM = { A: 'actpass', C: 'active', P: 'passive' };

export function packSdp(sdp, kind, tag) {
  const get = (re) => { const m = re.exec(sdp); if (!m) throw new Error('SDP is missing ' + re); return m[1]; };
  const ufrag = get(/a=ice-ufrag:(\S+)/), pwd = get(/a=ice-pwd:(\S+)/);
  const fp = get(/a=fingerprint:sha-256 (\S+)/i);
  const setup = SETUP_TO[get(/a=setup:(\S+)/)] || 'A';
  const cands = [];
  for (const line of sdp.split(/\r?\n/)) {
    const m = /^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/i.exec(line);
    if (!m) continue;
    const addr = m[1], port = (+m[2]).toString(36);
    const uu = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i.exec(addr);
    let c = null;
    if (uu) c = 'm' + toB64(hexToBytes(uu.slice(1).join('').toLowerCase())) + ',' + port;
    else if (/^\d+\.\d+\.\d+\.\d+$/.test(addr)) c = '4' + addr + ',' + port;
    else if (/^[0-9a-f:]+$/i.test(addr)) c = '6' + addr + ',' + port;
    if (c && !cands.includes(c)) cands.push(c);
  }
  if (!cands.length) throw new Error('No local network address found. Are you connected to Wi-Fi?');
  const fpb = toB64(fp.split(':').map((x) => parseInt(x, 16)));
  return ['SG1', kind + setup, tag, ufrag, pwd, fpb, cands.slice(0, 6).join('~')].join('.');
}

export function unpackSdp(code) {
  const parts = String(code).trim().split('.');
  if (parts[0] !== 'SG1' || parts.length < 7) throw new Error('That is not a Sadugudu code.');
  const [, ks, tag, ufrag, pwd, fpb] = parts;
  const candStr = parts.slice(6).join('.');
  const kind = ks[0], setup = SETUP_FROM[ks[1]] || (kind === 'o' ? 'actpass' : 'active');
  const fp = bytesToHex(fromB64(fpb)).join(':').toUpperCase();
  const lines = [
    'v=0', `o=- ${Date.now()} 2 IN IP4 127.0.0.1`, 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  ];
  candStr.split('~').filter(Boolean).forEach((c, i) => {
    const [a, portB36] = c.slice(1).split(',');
    let addr = a;
    if (c[0] === 'm') {
      const h = bytesToHex(fromB64(a)).join('');
      addr = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}.local`;
    }
    lines.push(`a=candidate:${i + 1} 1 udp ${2122260223 - i} ${addr} ${parseInt(portB36, 36)} typ host generation 0`);
  });
  lines.push(`a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`, 'a=ice-options:trickle', `a=fingerprint:sha-256 ${fp}`,
    `a=setup:${setup}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', '');
  return { kind, tag, sdp: lines.join('\r\n') };
}

/** Find a code inside pasted text or a scanned link. */
export function findCode(text) {
  let s = String(text || '');
  try { s = decodeURIComponent(s); } catch { /* keep raw */ }
  const m = /SG1\.[A-Za-z]{2}\.[^\s#&?"'<>]+/.exec(s);
  return m ? m[0] : null;
}
