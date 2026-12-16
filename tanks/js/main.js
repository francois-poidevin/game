import { View, COLORS, THEMES } from './view.js';
import { Game, TYPES, ROUNDS_TO_WIN, G } from './sim.js';
import { SIZES } from './levels.js';
import * as audio from './audio.js';
import { hostRoom, joinRoom } from './net.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const STEP = 1 / 60;
const touch = matchMedia('(pointer:coarse)').matches;

const TIMERS = [[0, '5 rounds'], [30, 'Timed 30 sec'], [60, 'Timed 1 min'], [180, 'Timed 3 min']];
const view = new View($('c'));
const S = {
  screen: 'title', mode: 'local', slots: [], theme: 0, size: 1, timer: 0, room: null, joined: null, code: '', you: 0,
  game: null, cstate: null, netEvents: [], lastTheme: -1, name: localStorage.tanksName || '',
};
$('name').value = S.name;

// ---------- helpers ----------
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 3000); }
const myName = () => ($('name').value.trim() || '').slice(0, 12);
const slotName = i => esc((S.slots[i] && S.slots[i].name || 'Player ' + (i + 1)).toUpperCase());
const slotHtml = i => `<span style="color:${COLORS[i]}">${slotName(i)}</span>`;
const active = s => ['p1', 'p2', 'ai', 'remote'].includes(s.kind);

function defaultSlots(mode) {
  const mk = (kind, type = 0) => ({ kind, type, name: '', peer: null });
  if (mode === 'local') return [mk('p1'), touch ? mk('ai', 1) : mk('p2'), mk('off', 1), mk('off', 2)];
  return [mk('p1'), mk('open', 1), mk('off', 2), mk('off', 0)];
}
function show(name) {
  S.screen = name;
  $('title').classList.toggle('hidden', name !== 'title');
  $('setup').classList.toggle('hidden', name !== 'setup');
  $('hud').classList.toggle('hidden', name !== 'game');
  if (name !== 'game') $('podium').classList.add('hidden');
  $('touch').classList.toggle('hidden', !(touch && name === 'game'));
  view.mode = name === 'game' ? 'game' : 'showcase';
}

// ---------- title ----------
$('title').addEventListener('click', e => {
  const a = e.target.dataset.a; if (!a) return;
  audio.init(); audio.click();
  S.name = myName(); localStorage.tanksName = S.name;
  $('titleMsg').textContent = '';
  if (a === 'local') { S.mode = 'local'; S.slots = defaultSlots('local'); showSetup(); }
  else if (a === 'host') hostOnline();
  else if (a === 'join') joinOnline($('code').value);
});
$('code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
const roomParam = new URLSearchParams(location.search).get('room');
if (roomParam) $('code').value = roomParam.toUpperCase().slice(0, 4);

function titleError(t) { show('title'); $('titleMsg').textContent = t; }

function hostOnline() {
  if (typeof Peer === 'undefined') return titleError('Online play needs internet access (PeerJS failed to load).');
  $('titleMsg').textContent = 'Creating room…';
  hostRoom({
    onReady: (code, api) => {
      S.mode = 'host'; S.room = api; S.code = code; S.slots = defaultSlots('host'); S.slots[0].name = myName();
      showSetup();
    },
    onError: msg => { cleanupNet(); titleError(msg); },
    onJoin: () => {},
    onLeave: id => peerLeft(id),
    onMsg: (id, m) => hostMsg(id, m),
  });
}

function joinOnline(code) {
  code = (code || '').trim().toUpperCase();
  if (code.length !== 4) return titleError('Enter the 4-letter room code.');
  if (typeof Peer === 'undefined') return titleError('Online play needs internet access (PeerJS failed to load).');
  $('titleMsg').textContent = 'Connecting…';
  S.mode = 'client'; S.code = code;
  S.joined = joinRoom(code, {
    onOpen: api => { S.joined = api; api.send({ t: 'join', name: myName() }); },
    onMsg: m => clientMsg(m),
    onClose: () => { if (S.mode === 'client') { cleanupNet(); resetToTitle(); titleError('Disconnected from the host.'); } },
    onError: msg => { cleanupNet(); titleError(msg); },
  });
}

function cleanupNet() {
  S.mode = 'local';
  if (S.room) { try { S.room.close(); } catch (e) {} }
  if (S.joined) { try { S.joined.close(); } catch (e) {} }
  S.room = S.joined = null;
}
function resetToTitle() {
  S.game = null; S.cstate = null; audio.silenceEngines(); view.clearFx();
  S.mode = 'local'; show('title');
}

// ---------- host networking ----------
const slotOfPeer = id => S.slots.findIndex(s => s.peer === id);
function pubSlots() { return S.slots.map(s => ({ kind: s.kind, type: s.type, name: s.name || '' })); }
function broadcastLobby() {
  if (!S.room) return;
  S.slots.forEach((s, i) => { if (s.kind === 'remote') S.room.send(s.peer, { t: 'lobby', slots: pubSlots(), theme: S.theme, size: S.size, timer: S.timer, you: i, code: S.code }); });
}
function hostMsg(id, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'join') {
    const i = S.slots.findIndex(s => s.kind === 'open');
    if (S.screen === 'game' || i < 0) { S.room.send(id, { t: 'full', why: S.screen === 'game' ? 'A game is already in progress.' : 'The room is full.' }); setTimeout(() => S.room.kick(id), 300); return; }
    Object.assign(S.slots[i], { kind: 'remote', peer: id, name: String(m.name || '').slice(0, 12) });
    refreshSetup(); toast((S.slots[i].name || 'A player') + ' joined');
  } else if (m.t === 'type') {
    const i = slotOfPeer(id); if (i < 0) return;
    S.slots[i].type = clamp(m.v | 0, 0, TYPES.length - 1); refreshSetup();
  } else if (m.t === 'in') {
    const i = slotOfPeer(id); if (i < 0 || !S.game) return;
    const t = S.game.tankBySlot(i); if (!t || t.ai) return;
    t.input = { v: clamp(+m.v || 0, -1, 1), h: clamp(+m.h || 0, -1, 1), f: m.f ? 1 : 0, s: m.s ? 1 : 0, m: m.m ? 1 : 0 };
  }
}
function peerLeft(id) {
  const i = slotOfPeer(id); if (i < 0) return;
  toast((S.slots[i].name || 'A player') + ' left');
  if (S.game) { const t = S.game.tankBySlot(i); if (t) t.ai = true; S.slots[i].kind = 'ai'; S.slots[i].peer = null; }
  else { Object.assign(S.slots[i], { kind: 'open', peer: null, name: '' }); refreshSetup(); }
}

// ---------- client networking ----------
function clientMsg(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'lobby') {
    S.slots = m.slots; S.theme = m.theme; S.size = m.size; S.timer = m.timer; S.you = m.you; S.code = m.code;
    if (S.screen !== 'setup') showSetup(); else refreshSetup();
  } else if (m.t === 'start') {
    S.slots = m.slots; S.theme = m.theme; S.size = m.size; S.timer = m.timer; S.you = m.you; S.cstate = null; S.cat = 0;
    startView();
  } else if (m.t === 'snap') {
    S.cstate = { ...m.st, at: performance.now() };
    for (const e of m.ev) gameEvent(e);
  } else if (m.t === 'over') {
    S.cstate = null; audio.silenceEngines(); showSetup();
  } else if (m.t === 'full') {
    cleanupNet(); resetToTitle(); titleError(m.why || 'Cannot join.');
  }
}

// ---------- setup screen ----------
function schemeLabel(kind) { return kind === 'p1' ? (S.mode === 'local' ? 'Player 1 (WASD + Space)' : 'Me') : 'Player 2 (Arrows + Enter)'; }
function statBar(label, v) { return `<div class="stat"><span>${label}</span><i><u style="width:${Math.round(v * 100)}%"></u></i></div>`; }

function slotCard(s, i) {
  const host = S.mode !== 'client', mine = S.mode === 'client' && i === S.you;
  let who;
  if (s.kind === 'remote') who = `<b>${esc(s.name || 'Friend')}${mine ? ' (you)' : ''}</b>${host ? `<button data-a="kick" data-i="${i}">Kick</button>` : ''}`;
  else if (host) {
    const opts = S.mode === 'local'
      ? [['off', 'Off'], ['p1', 'Player 1 (WASD + Space)'], ['p2', 'Player 2 (Arrows + Enter)'], ['ai', 'Computer']]
      : [['off', 'Off'], ['p1', 'Me'], ['ai', 'Computer'], ['open', 'Open for a friend']];
    const taken = k => (k === 'p1' || k === 'p2') && S.slots.some((o, j) => j !== i && o.kind === k);
    const noTouch = k => touch && k === 'p2';
    who = `<select data-a="kind" data-i="${i}">${opts.map(([k, l]) => `<option value="${k}" ${k === s.kind ? 'selected' : ''} ${taken(k) || noTouch(k) ? 'disabled' : ''}>${l}</option>`).join('')}</select>`;
  } else who = `<b>${{ off: 'Off', ai: 'Computer', open: 'Open', p1: esc(s.name || 'Host'), p2: 'Player 2' }[s.kind]}</b>`;
  const on = active(s) || (host && s.kind === 'open');
  const canPick = active(s) && (host || mine) && s.kind !== 'off';
  const ty = TYPES[s.type] || TYPES[0];
  const pick = active(s) ? `<div class="tankpick">
      <div class="nm">${canPick ? `<button data-a="type" data-i="${i}" data-d="-1">&#9664;</button>` : ''}<span>${ty.name}</span>${canPick ? `<button data-a="type" data-i="${i}" data-d="1">&#9654;</button>` : ''}</div>
      <small>${ty.desc}</small>
      ${statBar('Speed', ty.speed / 17)}${statBar('Armour', ty.hp / 170)}${statBar('Firepower', ty.dmg / 130)}${statBar('Range', ty.maxF / 32)}${statBar('Reload', Math.min(1, 0.7 / ty.reload))}
    </div>` : '';
  return `<div class="slot ${on ? '' : 'off'}" style="--c:${COLORS[i]}"><h3>PLAYER ${i + 1}</h3><div class="who">${who}</div>${pick}</div>`;
}

function renderSetup() {
  const host = S.mode !== 'client', canStart = S.slots.filter(active).length >= 2;
  $('setup').innerHTML = `<div class="panel">
    <h2>${S.mode === 'local' ? 'PLAYER SELECTION' : 'LOBBY'}</h2>
    ${S.mode !== 'local' ? `<div class="room">Room code<b>${S.code}</b>${host ? '<button data-a="copy">Copy invite link</button>' : ''}</div>` : ''}
    <div class="opts"><div class="themes">Level: ${host ? THEMES.map((t, i) => `<button data-a="theme" data-i="${i}" class="${i === S.theme ? 'on' : ''}">${t.name}</button>`).join('') : `<b>${THEMES[S.theme].name}</b>`}</div>
    <div class="themes">Size: ${host ? SIZES.map((t, i) => `<button data-a="size" data-i="${i}" class="${i === S.size ? 'on' : ''}">${t.name} ${t.half * 2}x${t.half * 2}</button>`).join('') : `<b>${SIZES[S.size].name} ${SIZES[S.size].half * 2}x${SIZES[S.size].half * 2}</b>`}</div>
    <div class="themes">Mode: ${host ? TIMERS.map(([v, l]) => `<button data-a="timer" data-i="${v}" class="${v === S.timer ? 'on' : ''}">${l}</button>`).join('') : `<b>${TIMERS.find(([v]) => v === S.timer)[1]}</b>`}</div></div>
    <div class="slots">${S.slots.map(slotCard).join('')}</div>
    <div class="actions">
      <button data-a="back">${S.mode === 'local' ? 'Back' : 'Leave'}</button>
      ${host ? `<button class="primary" data-a="start" ${canStart ? '' : 'disabled'}>${canStart ? 'Start game' : 'Need at least 2 tanks'}</button>` : '<span>Waiting for the host to start…</span>'}
    </div>
  </div>`;
}
function updatePreview() {
  const lk = S.theme + ':' + S.size;
  if (lk !== S.lastTheme) { view.setTheme(S.theme, S.size); S.lastTheme = lk; }
  view.setTanks(S.slots.map((s, i) => ({ i, type: s.type, on: active(s) })).filter(t => t.on));
  view.camInit = false;
}
function showSetup() {
  show('setup'); S.game = null; S.cstate = null; $('titleMsg').textContent = '';
  refreshSetup();
}
function refreshSetup() {
  if (S.screen !== 'setup') return;
  renderSetup(); updatePreview();
  if (S.mode !== 'client') broadcastLobby();
}

$('setup').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const a = b.dataset.a, i = +b.dataset.i;
  audio.click();
  if (a === 'back') { cleanupNet(); resetToTitle(); }
  else if (a === 'theme') { S.theme = i; refreshSetup(); }
  else if (a === 'size') { S.size = i; refreshSetup(); }
  else if (a === 'timer') { S.timer = i; refreshSetup(); }
  else if (a === 'podiumBack') endGame();
  else if (a === 'kick') { const id = S.slots[i].peer; Object.assign(S.slots[i], { kind: 'open', peer: null, name: '' }); S.room.send(id, { t: 'full', why: 'You were removed from the room.' }); setTimeout(() => S.room.kick(id), 300); refreshSetup(); }
  else if (a === 'type') {
    const t = (S.slots[i].type + (+b.dataset.d) + TYPES.length) % TYPES.length;
    if (S.mode === 'client') S.joined.send({ t: 'type', v: t }); else { S.slots[i].type = t; refreshSetup(); }
  }
  else if (a === 'copy') { const url = location.href.split('?')[0] + '?room=' + S.code; (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('Invite link copied'), () => toast(url)); }
  else if (a === 'start') startGame();
});
$('setup').addEventListener('change', e => {
  const sel = e.target; if (sel.dataset.a !== 'kind') return;
  const s = S.slots[+sel.dataset.i]; s.kind = sel.value; s.name = S.mode === 'host' && s.kind === 'p1' ? myName() : '';
  refreshSetup();
});

// ---------- game start / end ----------
function startGame() {
  if (S.slots.filter(active).length < 2) return;
  S.game = new Game(S.slots.map(s => ({ kind: s.kind, type: s.type })), { theme: S.theme, size: S.size, timer: S.timer });
  S.acc = 0; S.snapAcc = 0; S.netEvents = [];
  if (S.room) S.slots.forEach((s, i) => { if (s.kind === 'remote') S.room.send(s.peer, { t: 'start', slots: pubSlots(), theme: S.theme, size: S.size, timer: S.timer, you: i }); });
  startView();
}
function startView() {
  const lk = S.theme + ':' + S.size;
  if (lk !== S.lastTheme) { view.setTheme(S.theme, S.size); S.lastTheme = lk; }
  view.clearFx();
  view.setTanks(S.slots.map((s, i) => ({ i, type: s.type, on: active(s) })).filter(t => t.on));
  view.camInit = false; view.lastRound = -1;
  view.mine = new Set(S.mode === 'client' ? [S.you] : []);
  $('quit').title = S.mode === 'host' ? 'End game' : S.mode === 'client' ? 'Leave game' : 'Back to menu';
  hud.key = ''; hud.inv = ''; hud.pod = ''; hud.clock = ''; $('clock').textContent = ''; $('podium').classList.add('hidden'); $('msg').innerHTML = ''; $('score').innerHTML = ''; $('inv').innerHTML = '';
  show('game');
}
function endGame() {
  if (S.room) S.room.broadcast({ t: 'over' });
  S.game = null; audio.silenceEngines(); showSetup();
}
$('quit').addEventListener('click', () => {
  audio.click();
  if (S.mode === 'client') { cleanupNet(); resetToTitle(); } else endGame();
});
$('mute').addEventListener('click', toggleMute);
function toggleMute() { $('mute').innerHTML = audio.toggleMute() ? '&#128263;' : '&#128266;'; }

// ---------- input ----------
const keys = {};
const mouse = { left: false, right: false };
const GAME_KEYS = new Set(['KeyQ', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'NumpadEnter']);
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'KeyM') toggleMute();
  if (S.screen === 'game' && GAME_KEYS.has(e.code)) e.preventDefault();
  keys[e.code] = true;
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.left = mouse.right = false; });
addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || S.screen !== 'game' || e.target.closest('button')) return;
  audio.init();
  if (e.button === 0) mouse.left = true; else if (e.button === 2) mouse.right = true;
});
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; if (e.button === 0) mouse.left = false; else if (e.button === 2) mouse.right = false; });
addEventListener('contextmenu', e => { if (S.screen === 'game') e.preventDefault(); });

const stick = { x: 0, y: 0, id: null }, fireBtn = { down: false }, smokeBtn = { down: false }, mineBtn = { down: false };
if (touch) {
  const base = $('stick'), knob = $('knob');
  const move = e => {
    const r = base.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    stick.x = dx; stick.y = -dy;
    knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`;
  };
  base.addEventListener('pointerdown', e => { stick.id = e.pointerId; base.setPointerCapture(e.pointerId); move(e); });
  base.addEventListener('pointermove', e => { if (e.pointerId === stick.id) move(e); });
  const end = e => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; } };
  base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
  const f = $('fire');
  f.addEventListener('pointerdown', e => { fireBtn.down = true; f.classList.add('down'); f.setPointerCapture(e.pointerId); });
  const fe = () => { fireBtn.down = false; f.classList.remove('down'); };
  f.addEventListener('pointerup', fe); f.addEventListener('pointercancel', fe);
  const sb = $('smokeBtn');
  sb.addEventListener('pointerdown', e => { smokeBtn.down = true; sb.classList.add('down'); sb.setPointerCapture(e.pointerId); });
  const se = () => { smokeBtn.down = false; sb.classList.remove('down'); };
  sb.addEventListener('pointerup', se); sb.addEventListener('pointercancel', se);
  const mb = $('mineBtn');
  mb.addEventListener('pointerdown', e => { mineBtn.down = true; mb.classList.add('down'); mb.setPointerCapture(e.pointerId); });
  const me = () => { mineBtn.down = false; mb.classList.remove('down'); };
  mb.addEventListener('pointerup', me); mb.addEventListener('pointercancel', me);
}

function readKeys(scheme) {
  const p1 = scheme !== 'p2', p2 = scheme !== 'p1';
  const k = c => !!keys[c];
  const up = (p1 && k('KeyW')) || (p2 && k('ArrowUp')), down = (p1 && k('KeyS')) || (p2 && k('ArrowDown'));
  const left = (p1 && k('KeyA')) || (p2 && k('ArrowLeft')), right = (p1 && k('KeyD')) || (p2 && k('ArrowRight'));
  const fire = (p1 && (k('Space') || mouse.left)) || (p2 && (k('Enter') || k('NumpadEnter')));
  const smoke = (p1 && (k('KeyE') || mouse.right)) || (p2 && (k('ShiftRight') || k('Slash')));
  const mine = (p1 && k('KeyQ')) || (p2 && (k('ControlRight') || k('Period')));
  return { v: (up ? 1 : 0) - (down ? 1 : 0), h: (right ? 1 : 0) - (left ? 1 : 0), f: fire ? 1 : 0, s: smoke ? 1 : 0, m: mine ? 1 : 0 };
}
function readInput(scheme, angle) {
  const r = readKeys(scheme);
  if (touch && scheme !== 'p2') {
    const mag = Math.hypot(stick.x, stick.y);
    if (mag > 0.2 && angle != null) {
      const d = view.screenDirToWorld(stick.x, stick.y), diff = wrap(Math.atan2(d.x, d.z) - angle);
      r.h = -clamp(diff * 2, -1, 1);
      r.v = Math.abs(diff) > 1.4 ? 0 : Math.min(1, mag) * Math.cos(diff);
    }
    if (fireBtn.down) r.f = 1;
    if (smokeBtn.down) r.s = 1;
    if (mineBtn.down) r.m = 1;
  }
  return r;
}
function applyLocalInputs() {
  const locals = S.slots.map((s, i) => [s, i]).filter(([s]) => s.kind === 'p1' || s.kind === 'p2');
  for (const [s, i] of locals) {
    const t = S.game.tankBySlot(i); if (!t) continue;
    const scheme = S.mode !== 'local' || locals.length === 1 ? 'both' : s.kind;
    t.input = readInput(scheme, t.a);
  }
}

// ---------- events / hud ----------
function gameEvent(e) {
  view.fx(e);
  if (e[0] === 'f') { audio.shot(); if (e[5]) audio.beep(110, 0.5); }
  else if (e[0] === 'e') audio.boom(false);
  else if (e[0] === 'n') { audio.nukeBoom(); nukeFlash(); }
  else if (e[0] === 'p') audio.pickup();
  else if (e[0] === 'g') audio.hiss();
  else if (e[0] === 'w') audio.beep(e[4] === 1 ? 880 : 330, 0.1);
  else if (e[0] === 'z') audio.zap();
  else if (e[0] === 'd') audio.boom(true);
  else if (e[0] === 'r') audio.beep(520, 0.2);
}
function nukeFlash() {
  const f = $('flash'); f.style.transition = 'none'; f.style.opacity = '1';
  requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = 'opacity 1.6s ease-out'; f.style.opacity = '0'; }));
}
const hud = { key: '' };
function updateClock(st) {
  const txt = st.tl >= 0 ? fmtClock(st.tl) : '';
  if (txt !== hud.clock) { hud.clock = txt; $('clock').textContent = txt; }
}
function fmtClock(s) { const n = Math.ceil(s); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); }
function updatePodium(st) {
  const el = $('podium');
  if (!st.mo) { if (hud.pod) { hud.pod = ''; el.classList.add('hidden'); } return; }
  const rows = st.t.map(t => ({ i: t[0], k: t[16], d: t[17], r: t[16] / Math.max(1, t[17]) }));
  rows.sort((a, b) => b.k - a.k || b.r - a.r || a.d - b.d);
  const key = rows.map(r => r.i + ':' + r.k + ':' + r.d).join();
  if (key === hud.pod) return;
  hud.pod = key;
  const step = (r, n) => r ? `<div class="step s${n}" style="--c:${COLORS[r.i]}"><b>${slotHtml(r.i)}</b><span>${r.k} kills</span><u>${n}</u></div>` : '<div class="step empty"></div>';
  const host = S.mode !== 'client';
  el.innerHTML = `<div class="panel"><h2>TIME'S UP!</h2>
    <div class="pod">${step(rows[1], 2)}${step(rows[0], 1)}${step(rows[2], 3)}</div>
    <table><tr><th></th><th>Player</th><th>Kills</th><th>Deaths</th><th>K/D</th></tr>${rows.map((r, n) => `<tr><td>${n + 1}</td><td>${slotHtml(r.i)}</td><td>${r.k}</td><td>${r.d}</td><td>${r.r.toFixed(2)}</td></tr>`).join('')}</table>
    <div class="actions">${host ? '<button class="primary" data-a="podiumBack">Back to lobby</button>' : '<span>Waiting for the host…</span>'}</div></div>`;
  el.classList.remove('hidden');
}
$('podium').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.a === 'podiumBack') { audio.click(); endGame(); } });
function updateInv(st) {
  const mine = S.mode === 'client' ? [S.you] : S.slots.map((s, i) => (s.kind === 'p1' || s.kind === 'p2') ? i : -1).filter(i => i >= 0);
  const items = [];
  for (const t of st.t) {
    if (!mine.includes(t[0]) || !t[5]) continue;
    const bits = [];
    if (t[11]) bits.push('NUKE READY - next shot');
    if (t[12]) bits.push('SMOKE - ' + (touch ? 'tap SMOKE' : S.mode === 'local' && mine.length > 1 ? (S.slots[t[0]].kind === 'p1' ? 'E / right click' : 'Right Shift') : 'E / right click'));
    if (t[13]) bits.push((t[13] === 1 ? 'FREEZE MINE' : 'BOMB MINE') + ' - ' + (touch ? 'tap MINE' : S.mode === 'local' && mine.length > 1 ? (S.slots[t[0]].kind === 'p1' ? 'Q' : 'Right Ctrl / .') : 'Q'));
    if (t[14] > 0) bits.push('SPEED BOOST ' + Math.ceil(t[14]) + 's');
    if (t[15] > 0) bits.push('FROZEN!');
    if (bits.length) items.push(`<div style="--c:${COLORS[t[0]]}">${bits.join(' | ')}</div>`);
  }
  const html = items.join('');
  if (html !== hud.inv) { hud.inv = html; $('inv').innerHTML = html; }
}
function updateHud(st) {
  const tanks = st.t;
  const timed = st.tl >= 0;
  const key = st.ph + st.r + st.rw + st.gw + st.mo + tanks.map(t => timed ? t[16] + '/' + t[17] : t[8]).join();
  if (key === hud.key) return;
  hud.key = key;
  $('score').innerHTML = tanks.map(t => timed ? `<div style="--c:${COLORS[t[0]]}">${slotName(t[0])} K ${t[16]} / D ${t[17]}</div>` : `<div style="--c:${COLORS[t[0]]}">${slotName(t[0])} &#9733; ${t[8]}/${ROUNDS_TO_WIN}</div>`).join('');
  let m = '';
  if (st.ph === 'starting') m = timed ? `DEATHMATCH<small>${fmtClock(st.tl)} - most kills wins</small>` : `ROUND ${st.r}`;
  else if (st.ph === 'ending' && !timed) {
    m = st.gw >= 0 ? `${slotHtml(st.gw)} WINS THE GAME!` : st.rw >= 0 ? `${slotHtml(st.rw)} WINS THE ROUND!` : 'DRAW!';
    m += '<small>' + tanks.map(t => `${slotHtml(t[0])}: ${t[8]} WINS`).join('<br>') + '</small>';
  }
  $('msg').innerHTML = m;
}

// ---------- main loop ----------
let last = performance.now(), frameN = 0, lastSent = '', lastSendAt = 0;
function loop(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; frameN++;
  if (S.screen === 'game' && S.mode !== 'client' && S.game) hostFrame(dt, Math.min(0.25, raw));
  else if (S.screen === 'game' && S.mode === 'client') clientFrame(dt, now);
  else view.frame(dt, null);
  requestAnimationFrame(loop);
}

function hostFrame(dt, simDt) {
  const g = S.game;
  applyLocalInputs();
  S.acc += simDt;
  while (S.acc >= STEP) { g.update(STEP); S.acc -= STEP; }
  for (const e of g.takeEvents()) { gameEvent(e); if (S.room) S.netEvents.push(e); }
  const st = g.viewState();
  view.update(st, dt, false); updateHud(st); updateInv(st); updateClock(st); updatePodium(st);
  if (frameN % 4 === 0) audio.setEngines(st.t.map(t => ({ i: t[0], alive: t[5], moving: t[7] })));
  if (S.room) {
    S.snapAcc += dt;
    if (S.snapAcc >= 0.05) { S.room.broadcast({ t: 'snap', st, ev: S.netEvents }); S.netEvents = []; S.snapAcc = 0; }
  }
  view.frame(dt, st);
  if (g.finished) endGame();
}

function clientFrame(dt, now) {
  const c = S.cstate;
  if (!c) { view.frame(dt, null); return; }
  const tt = clamp((now - c.at) / 1000, 0, 0.25);
  const st = { ...c, s: c.s.map(s => [s[0], s[1] + s[4] * tt, Math.max(0, s[2] + s[5] * tt - 0.5 * G * tt * tt), s[3] + s[6] * tt, s[4], s[5] - G * tt, s[6], s[7]]) };
  view.update(st, dt, true); updateHud(st); updateInv(st); updateClock(st); updatePodium(st);
  if (frameN % 4 === 0) audio.setEngines(st.t.map(t => ({ i: t[0], alive: t[5], moving: t[7] })));
  const me = view.tankViews.get(S.you);
  const inp = readInput('both', me ? me.a : null);
  const k = inp.v.toFixed(2) + inp.h.toFixed(2) + inp.f + inp.s + inp.m;
  if (k !== lastSent || now - lastSendAt > 100) { S.joined.send({ t: 'in', v: +inp.v.toFixed(2), h: +inp.h.toFixed(2), f: inp.f, s: inp.s, m: inp.m }); lastSent = k; lastSendAt = now; }
  view.frame(dt, st);
}

show('title'); view.setTheme(0);
view.setTanks([{ i: 0, type: 0 }, { i: 1, type: 1 }, { i: 2, type: 2 }, { i: 3, type: 0 }]);
requestAnimationFrame(loop);
if (roomParam && roomParam.length === 4) $('code').focus();
