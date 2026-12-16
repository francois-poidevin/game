let ctx, master, sfx, music, duck, noise, muted = false, engines = new Map(), step = 0, timer = null;

export function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
  sfx = ctx.createGain(); sfx.gain.value = 1; sfx.connect(master);
  duck = ctx.createGain(); duck.connect(master);
  music = ctx.createGain(); music.gain.value = 0.35; music.connect(duck);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  timer = setInterval(tick, 220);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.8;
  return muted;
}
export const isMuted = () => muted;

const BASS = [55, 55, 65.4, 49, 55, 55, 73.4, 65.4];
const LEAD = [220, 0, 261.6, 0, 329.6, 0, 261.6, 0, 196, 0, 246.9, 0, 293.7, 0, 246.9, 0];
function note(freq, t, dur, type, vol, dest) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}
function tick() {
  if (!ctx || ctx.state !== 'running' || muted) return;
  const t = ctx.currentTime + 0.05;
  if (step % 2 === 0) note(BASS[(step / 2) % BASS.length], t, 0.5, 'triangle', 0.5, music);
  const l = LEAD[step % LEAD.length];
  if (l) note(l, t, 0.35, 'square', 0.07, music);
  step++;
}

function noiseBurst(dur, freq, vol, q = 0.7) {
  const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(80, t + dur); f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(sfx); src.start(t); src.stop(t + dur);
}
function thump(f0, f1, dur, vol) {
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur);
}

export function shot() { if (!ctx) return; noiseBurst(0.3, 3000, 0.7); thump(160, 50, 0.25, 0.8); }
export function boom(big) {
  if (!ctx) return;
  noiseBurst(big ? 1.2 : 0.8, 1800, big ? 1.2 : 0.9, 1); thump(90, 28, big ? 0.9 : 0.6, 1.2);
  const t = ctx.currentTime;
  duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(0.25, t); duck.gain.linearRampToValueAtTime(1, t + 1.4);
}
export function beep(freq = 660, dur = 0.12) { if (!ctx) return; note(freq, ctx.currentTime, dur, 'square', 0.15, sfx); }
export function click() { beep(880, 0.06); }

export function setEngines(list) {
  if (!ctx) return;
  const live = new Set();
  for (const e of list) {
    if (!e.alive) continue;
    live.add(e.i);
    let en = engines.get(e.i);
    if (!en) {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 260; g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(sfx); o.start(); o2.start();
      en = { o, o2, g }; engines.set(e.i, en);
    }
    const base = 42 + e.i * 7, f = base * (e.moving ? 1.6 : 1);
    en.o.frequency.setTargetAtTime(f, ctx.currentTime, 0.15);
    en.o2.frequency.setTargetAtTime(f * 0.5, ctx.currentTime, 0.15);
    en.g.gain.setTargetAtTime(e.moving ? 0.07 : 0.03, ctx.currentTime, 0.15);
  }
  for (const [i, en] of engines) {
    if (live.has(i)) continue;
    en.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    const o = en.o, o2 = en.o2; setTimeout(() => { o.stop(); o2.stop(); }, 400);
    engines.delete(i);
  }
}
export function silenceEngines() { setEngines([]); }

export function pickup() { if (!ctx) return; const t = ctx.currentTime; note(660, t, 0.15, 'triangle', 0.3, sfx); note(990, t + 0.08, 0.25, 'triangle', 0.3, sfx); }
export function hiss() {
  if (!ctx) return;
  const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise; src.loop = true; f.type = 'highpass'; f.frequency.value = 2500;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
  src.connect(f); f.connect(g); g.connect(sfx); src.start(t); src.stop(t + 1.9);
}
export function nukeBoom() {
  if (!ctx) return;
  noiseBurst(3.2, 1400, 1.6, 1); thump(70, 18, 2.4, 1.8); thump(140, 30, 1.2, 1.2);
  const t = ctx.currentTime;
  duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(0.1, t); duck.gain.linearRampToValueAtTime(1, t + 3.5);
}
export function zap() {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(1800, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.6);
  g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + 0.7);
  noiseBurst(0.5, 6000, 0.5);
}
