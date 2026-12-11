const PREFIX = 'tanks3d-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const OPTS = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
    ],
  },
};
const randomCode = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

export function hostRoom(h, tries = 0) {
  const code = randomCode();
  const peer = new Peer(PREFIX + code, OPTS);
  const conns = new Map();
  const api = {
    code,
    send(id, m) { const c = conns.get(id); if (c && c.open) c.send(m); },
    broadcast(m) { for (const c of conns.values()) if (c.open) c.send(m); },
    kick(id) { const c = conns.get(id); if (c) c.close(); conns.delete(id); },
    close() { peer.destroy(); },
  };
  peer.on('open', () => h.onReady(code, api));
  peer.on('error', e => {
    if (e.type === 'unavailable-id' && tries < 8) { peer.destroy(); hostRoom(h, tries + 1); return; }
    h.onError('Network error: ' + e.type);
  });
  peer.on('connection', c => {
    c.on('open', () => { conns.set(c.peer, c); h.onJoin(c.peer); });
    c.on('data', m => h.onMsg(c.peer, m));
    c.on('close', () => { if (conns.delete(c.peer)) h.onLeave(c.peer); });
    c.on('error', () => { if (conns.delete(c.peer)) h.onLeave(c.peer); });
  });
  return api;
}

export function joinRoom(code, h) {
  const peer = new Peer(OPTS);
  let conn = null, opened = false;
  const api = {
    send(m) { if (conn && conn.open) conn.send(m); },
    close() { peer.destroy(); },
  };
  const timeout = setTimeout(() => { if (!opened) { h.onError('Could not reach that room. Check the code, or try again.'); peer.destroy(); } }, 12000);
  peer.on('open', () => {
    conn = peer.connect(PREFIX + code.toUpperCase().trim(), { reliable: true });
    conn.on('open', () => { opened = true; clearTimeout(timeout); h.onOpen(api); });
    conn.on('data', m => h.onMsg(m));
    conn.on('close', () => h.onClose());
    conn.on('error', () => h.onClose());
  });
  peer.on('error', e => {
    clearTimeout(timeout);
    if (opened) h.onClose();
    else h.onError(e.type === 'peer-unavailable' ? 'Room not found.' : 'Network error: ' + e.type);
  });
  return api;
}
