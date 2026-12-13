// audio.js — every sound synthesised live with WebAudio; no audio files.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (!ctx) {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type, gain, slideTo, delay) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(gain || 0.08, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  step() { tone(180 + Math.random() * 40, 0.05, 'triangle', 0.015); },
  bump() { tone(90, 0.09, 'square', 0.03, 60); },
  gem() { tone(880, 0.12, 'sine', 0.06); tone(1320, 0.16, 'sine', 0.05, null, 0.06); },
  key() { tone(660, 0.12, 'triangle', 0.07); tone(990, 0.2, 'triangle', 0.07, null, 0.09); },
  door() { tone(220, 0.35, 'sawtooth', 0.04, 440); tone(880, 0.25, 'sine', 0.05, null, 0.18); },
  trap() { tone(300, 0.22, 'sawtooth', 0.09, 70); },
  warden() { tone(140, 0.4, 'sawtooth', 0.1, 55); tone(98, 0.5, 'square', 0.06, 49, 0.08); },
  // Sentry alarm is a bright two-note klaxon; its bolt zips downward.
  sentry() { tone(1180, 0.12, 'square', 0.05); tone(880, 0.16, 'square', 0.05, null, 0.1); },
  bolt() { tone(1560, 0.2, 'sawtooth', 0.045, 420); },
  wraith() { tone(1320, 0.42, 'sine', 0.07, 330); tone(1760, 0.3, 'triangle', 0.04, 440, 0.08); },
  portal() { tone(392, 0.24, 'sine', 0.06, 1568); tone(1568, 0.22, 'sine', 0.045, 784, 0.16); },
  relic() { [784, 1046, 1318, 1568].forEach((f, i) => tone(f, 0.24, 'triangle', 0.07, null, i * 0.08)); },
  flare() { tone(220, 0.34, 'sawtooth', 0.08, 1760); tone(1046, 0.28, 'sine', 0.06, 2093, 0.05); },
  boss() { tone(82, 0.7, 'sawtooth', 0.12, 41); tone(123, 0.55, 'square', 0.07, 61, 0.1); },
  bomb() { tone(70, 0.5, 'sine', 0.16, 32); tone(400, 0.18, 'square', 0.05, 60); },
  hint() { tone(1046, 0.18, 'sine', 0.05); tone(1568, 0.24, 'sine', 0.04, null, 0.1); },
  dash() { tone(500, 0.14, 'triangle', 0.04, 900); },
  clear() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.07, null, i * 0.11)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.07, null, i * 0.14)); },
  click() { tone(740, 0.06, 'sine', 0.04); },
};
