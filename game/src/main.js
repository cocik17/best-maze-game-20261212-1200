// main.js — campaign state, game loop, screens, deterministic screenshot scenes.
import { TOTAL_LEVELS } from './config.js';
import { createRun, updateRun, useBomb, useHint, clickToMove, revealAround, showBanner } from './world.js';
import { drawGame, drawAtlas, drawPause, pixelToCell } from './render.js';
import { createInput } from './input.js';
import { isMuted, setMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

function loadCampaign() {
  const fresh = { score: 0, high: 0, unlocked: 1, stars: new Array(TOTAL_LEVELS).fill(0) };
  try {
    const saved = JSON.parse(localStorage.getItem('lantern-labyrinth') || 'null');
    if (saved && Array.isArray(saved.stars) && saved.stars.length === TOTAL_LEVELS) return saved;
  } catch (err) { /* storage unavailable: play session-only */ }
  return fresh;
}
function saveCampaign() {
  campaign.high = Math.max(campaign.high, campaign.score);
  try { localStorage.setItem('lantern-labyrinth', JSON.stringify(campaign)); } catch (err) { /* ignore */ }
}

const campaign = loadCampaign();
let mode = 'atlas';           // atlas | playing | paused
let selected = Math.min(campaign.unlocked, TOTAL_LEVELS);
let run = null;
let frozen = false;           // screenshot scenes hold still

function startLevel(n) {
  run = createRun(n, campaign);
  mode = 'playing';
  selected = n;
}
function finishIfEnded() {
  if (!run || (run.state !== 'clear' && run.state !== 'over') || run._recorded) return;
  run._recorded = true;
  if (run.state === 'clear') {
    campaign.score = run.score;
    campaign.stars[run.spec.n - 1] = Math.max(campaign.stars[run.spec.n - 1], run.result.stars);
    campaign.unlocked = Math.max(campaign.unlocked, Math.min(TOTAL_LEVELS, run.spec.n + 1));
  }
  saveCampaign();
}

const input = createInput(canvas, {
  onKey(code) {
    if (code === 'KeyM') { setMuted(!isMuted()); return; }
    if (mode === 'atlas') {
      if (code === 'ArrowRight' || code === 'KeyD') selected = Math.min(campaign.unlocked, selected + 1);
      if (code === 'ArrowLeft' || code === 'KeyA') selected = Math.max(1, selected - 1);
      if (code === 'Enter' || code === 'Space') { sfx.click(); startLevel(selected); }
      return;
    }
    if (!run) return;
    if (code === 'KeyP' || code === 'Escape') {
      mode = mode === 'paused' ? 'playing' : 'paused';
      return;
    }
    if (mode === 'paused') return;
    if (run.state === 'clear' || run.state === 'over') {
      if (code === 'Enter' || code === 'Space') {
        if (run.state === 'clear' && run.spec.n < TOTAL_LEVELS) startLevel(run.spec.n + 1);
        else if (run.state === 'clear') { mode = 'atlas'; }
        else startLevel(run.spec.n);
      }
      if (code === 'KeyR') startLevel(run.spec.n);
      return;
    }
    if (code === 'KeyB') useBomb(run);
    if (code === 'KeyH') useHint(run);
    if (code === 'KeyR') startLevel(run.spec.n);
    if (code === 'KeyL') { mode = 'atlas'; selected = run.spec.n; }
  },
  onClick(x, y) {
    if (mode === 'atlas') {
      // Level tiles: 6 biomes x 6 levels (geometry mirrors render.drawAtlas).
      for (let bi = 0; bi < 6; bi++) for (let s = 0; s < 6; s++) {
        const n = bi * 6 + s + 1;
        const tx = 330 + s * 142, ty = 158 + bi * 96;
        if (x >= tx && x <= tx + 126 && y >= ty && y <= ty + 72 && n <= campaign.unlocked) {
          sfx.click();
          startLevel(n);
          return;
        }
      }
      return;
    }
    if (mode !== 'playing' || !run || run.state !== 'playing') return;
    const cell = pixelToCell(run, x, y);
    if (cell) clickToMove(run, cell.x, cell.y);
  },
});

// --- Screenshot scenes: real gameplay states, staged deterministically. ---
function stageRun(level, progress) {
  campaign.score = 3200 + level * 140;
  campaign.high = 18450;
  campaign.unlocked = Math.max(campaign.unlocked, Math.min(TOTAL_LEVELS, level + 4));
  for (let i = 0; i < level - 1; i++) campaign.stars[i] = i % 4 === 3 ? 2 : 3;
  startLevel(level);
  const upto = Math.floor(run.solution.length * progress);
  for (let i = 0; i <= upto && i < run.solution.length; i++) {
    revealAround(run, run.solution[i].x, run.solution[i].y);
  }
  const spot = run.solution[Math.min(upto, run.solution.length - 1)];
  run.player.x = spot.x; run.player.y = spot.y;
  run.player.px = spot.x; run.player.py = spot.y;
  run.player.tx = spot.x; run.player.ty = spot.y;
  run.steps = upto + 14;
  run.wrongTurns = 3;
  run.timeUsed = run.spec.timeLimit * progress * 0.8;
  run.timeLeft = run.spec.timeLimit - run.timeUsed;
  run.gems.forEach((g, i) => { if (i % 2 === 0) { g.taken = true; run.gemsGot++; } });
  return run;
}
function stageShot(name) {
  frozen = true;
  if (name === 'cover') {
    stageRun(14, 0.46);
    if (run.doors[0]) run.doors[0].open = true;
    if (run.keys[0]) { run.keys[0].taken = true; run.keysGot = 1; }
    if (run.keys[1]) run.keysHeld = [run.keys[1].color.id];
    run.hintPath = run.solution.slice(Math.floor(run.solution.length * 0.46),
      Math.floor(run.solution.length * 0.46) + 9);
    run.hintTimer = 99;
    // Park a sentry in plain sight below the player, gaze sweeping its lane,
    // so the cover shows both enemy families at once.
    if (run.sentries[0]) {
      const s = run.sentries[0];
      s.x = run.player.x; s.y = Math.min(run.maze.rows - 1, run.player.y + 2);
      s.px = s.x; s.py = s.y; s.tx = s.x; s.ty = s.y;
      s.dx = 1; s.dy = 0; s.alert = true; s.seesPlayer = true;
    }
    showBanner(run, 'LEVEL 14 — FROST VAULT', '3 keys · 3 wardens · 2 sentries · reach the EXIT');
    run.bannerTimer = 99;
  } else if (name === 'play') {
    stageRun(23, 0.58);
    run.doors.forEach((d, i) => { if (i < 2) d.open = true; });
    run.keys.forEach((k, i) => { if (i < 2) { k.taken = true; run.keysGot++; } });
    run.hearts = 2;
    if (run.wardens[0]) {
      run.wardens[0].x = run.player.x + 2; run.wardens[0].y = run.player.y;
      run.wardens[0].px = run.wardens[0].x; run.wardens[0].py = run.wardens[0].y;
      run.wardens[0].alert = true;
    }
    if (run.sentries[0]) {
      const s = run.sentries[0];
      s.x = Math.max(0, run.player.x - 3); s.y = run.player.y;
      s.px = s.x; s.py = s.y; s.tx = s.x; s.ty = s.y;
      s.dx = 1; s.dy = 0; s.alert = true; s.seesPlayer = true;
      run.bolts.push({ x: s.x + 1.6, y: s.y + 0.5, vx: 7.5, vy: 0, life: 0.4 });
    }
    showBanner(run, 'SENTRY BOLT INCOMING!', 'Wardens chase · sentries shoot straight — dash!');
    run.bannerTimer = 99;
  } else if (name === 'end') {
    stageRun(8, 0.97);
    run.doors.forEach((d) => { d.open = true; });
    run.keys.forEach((k) => { k.taken = true; });
    run.keysGot = run.keys.length;
    run.player.x = run.exit.x; run.player.y = run.exit.y;
    run.player.px = run.exit.x; run.player.py = run.exit.y;
    run.state = 'clear';
    run.levelScore = 3150;
    run.score = campaign.score + 3150;
    run.result = { won: true, reason: 'You found the way out', stars: 3,
      timeUsed: 64, timeBonus: 705, heartBonus: 750, clearBonus: 1000 };
    run.bannerTimer = 0;
  } else if (name === 'atlas') {
    campaign.score = 12940;
    campaign.high = 18450;
    campaign.unlocked = 24;
    campaign.stars = campaign.stars.map((_, i) => (i < 17 ? (i % 4 === 3 ? 2 : 3) : i < 23 ? 1 : 0));
    selected = 14;
    mode = 'atlas';
    run = null;
  }
}

const shot = params.get('shot');
if (shot) stageShot(shot);

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  const now = nowMs / 1000;
  if (mode === 'atlas' || !run) {
    drawAtlas(ctx, campaign, selected, now);
  } else {
    if (mode === 'playing' && !frozen) {
      updateRun(run, dt, input);
      finishIfEnded();
    }
    drawGame(ctx, run, campaign, now);
    if (mode === 'paused') drawPause(ctx);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
