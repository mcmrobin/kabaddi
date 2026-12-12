// Direct browser-to-browser links over the local network (WebRTC data channels).
// No signalling server: the host's invite code and the guest's reply code are swapped by
// QR code, link or copy-paste. No STUN/TURN servers either, so play stays on the LAN.
import { packSdp, unpackSdp } from './compactSdp.js';

const RTC = { iceServers: [] };

function waitIce(pc, ms = 3000) {
  return new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, ms);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}

/** One peer connection with a reliable channel (lobby, events) and a fast lossy one (inputs, snapshots). */
export class Link {
  constructor(pc) {
    this.pc = pc; this.r = null; this.u = null; this.open = false; this.closed = false;
    this.onmessage = null; this.onopen = null; this.onclose = null;
    pc.addEventListener('connectionstatechange', () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') this.close();
      if (st === 'disconnected') setTimeout(() => { if (pc.connectionState === 'disconnected') this.close(); }, 5000);
    });
  }
  attach(ch) {
    if (ch.label === 'r') this.r = ch; else this.u = ch;
    ch.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this.onmessage?.(m); };
    ch.onopen = () => this.check();
    ch.onclose = () => this.close();
    if (ch.readyState === 'open') this.check();
  }
  check() {
    if (!this.open && this.r?.readyState === 'open' && this.u?.readyState === 'open') { this.open = true; this.onopen?.(); }
  }
  send(msg, fast = false) {
    const ch = fast ? this.u : this.r;
    if (ch && ch.readyState === 'open') { try { ch.send(JSON.stringify(msg)); } catch { /* channel closing */ } }
  }
  close() {
    if (this.closed) return;
    this.closed = true; this.open = false;
    try { this.pc.close(); } catch { /* already closed */ }
    this.onclose?.();
  }
}

export const newTag = () => Math.random().toString(36).slice(2, 5).padEnd(3, '0');

/** Host side: make an invite. Call accept(replyCode) with the guest's reply. */
export async function createInvite(tag = newTag()) {
  if (!window.RTCPeerConnection) throw new Error('This browser cannot make direct connections (WebRTC is missing).');
  const pc = new RTCPeerConnection(RTC);
  const link = new Link(pc);
  link.attach(pc.createDataChannel('r', { ordered: true }));
  link.attach(pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
  await pc.setLocalDescription(await pc.createOffer());
  await waitIce(pc);
  const code = packSdp(pc.localDescription.sdp, 'o', tag);
  return {
    tag, code, link,
    async accept(reply) {
      const a = unpackSdp(reply);
      if (a.kind !== 'a') throw new Error('That is an invite code, not a reply code.');
      if (a.tag !== tag) throw new Error('That reply belongs to a different invite.');
      await pc.setRemoteDescription({ type: 'answer', sdp: a.sdp });
    },
    cancel() { link.close(); },
  };
}

/** Guest side: answer an invite code and get the reply code to show the host. */
export async function answerInvite(inviteCode) {
  if (!window.RTCPeerConnection) throw new Error('This browser cannot make direct connections (WebRTC is missing).');
  const o = unpackSdp(inviteCode);
  if (o.kind !== 'o') throw new Error('That is a reply code. Scan the host\'s invite instead.');
  const pc = new RTCPeerConnection(RTC);
  const link = new Link(pc);
  pc.ondatachannel = (e) => link.attach(e.channel);
  await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await waitIce(pc);
  return { tag: o.tag, code: packSdp(pc.localDescription.sdp, 'a', o.tag), link };
}

/**
 * Same-device pairing: tabs of the same browser find each other automatically through a
 * BroadcastChannel (handy for trying multiplayer on one computer). LAN devices use codes.
 */
export const LOCAL_BUS = 'sadugudu-lan-v1';
