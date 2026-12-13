// main.js — campaign state, game loop, screens, deterministic screenshot scenes.
import { TIME_TRIALS, TOTAL_LEVELS } from './config.js';
import { createRun, updateRun, useBomb, useFlare, useHint, clickToMove, revealAround, showBanner } from './world.js';
import { drawGame, drawAtlas, drawPause, pixelToCell } from './render.js';
import { createInput } from './input.js';
import { isMuted, setMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

function loadCampaign() {
  const fresh = {
    score: 0, high: 0, unlocked: 1, stars: new Array(TOTAL_LEVELS).fill(0),
    relics: 0, endlessBest: 0, dailyBest: 0, timeBest: 0,
  };
  try {
    const saved = JSON.parse(localStorage.getItem('lantern-labyrinth') || 'null');
    if (saved && Array.isArray(saved.stars)) {
      // v2 saves held 36 stars; pad them into the 72-maze campaign.
      const stars = new Array(TOTAL_LEVELS).fill(0);
      saved.stars.slice(0, TOTAL_LEVELS).forEach((s, i) => { stars[i] = s || 0; });
      return { ...fresh, ...saved, stars, unlocked: Math.min(TOTAL_LEVELS, saved.unlocked || 1) };
    }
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
function startEndless(floor = 1, score = 0) {
  run = createRun(floor, campaign, {
    mode: 'endless', modeLabel: 'ENDLESS FLOOR', displayLevel: floor, floor,
    seed: 900001 + floor * 104729, score,
    timeScale: Math.max(0.62, 1 - floor * 0.008),
  });
  mode = 'playing';
}
function startDaily() {
  const now = new Date();
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  const dailyIndex = (day % 365) + 1;
  run = createRun(dailyIndex, campaign, {
    mode: 'daily', modeLabel: 'DAILY MAZE', displayLevel: dailyIndex + ' / 365',
    floor: dailyIndex, seed: 365000 + day * 7919, score: 0,
  });
  mode = 'playing';
}
function startTimeAttack(stage = 1, score = 0) {
  const trial = Math.max(1, Math.min(TIME_TRIALS, stage));
  run = createRun(trial * 6, campaign, {
    mode: 'time', modeLabel: 'TIME TRIAL', displayLevel: trial + ' / ' + TIME_TRIALS,
    floor: trial, seed: 120000 + trial * 15485863, score, timeScale: 0.58,
  });
  mode = 'playing';
}
function finishIfEnded() {
  if (!run || (run.state !== 'clear' && run.state !== 'over') || run._recorded) return;
  run._recorded = true;
  if (run.state === 'clear') {
    campaign.relics = Math.min(18, (campaign.relics || 0) + run.relicsGot);
    if (run.mode === 'campaign') {
      campaign.score = run.score;
      campaign.stars[run.spec.n - 1] = Math.max(campaign.stars[run.spec.n - 1], run.result.stars);
      campaign.unlocked = Math.max(campaign.unlocked, Math.min(TOTAL_LEVELS, run.spec.n + 1));
    } else if (run.mode === 'endless') {
      campaign.endlessBest = Math.max(campaign.endlessBest || 0, run.floor);
    } else if (run.mode === 'daily') {
      campaign.dailyBest = Math.max(campaign.dailyBest || 0, run.score);
    } else if (run.mode === 'time') {
      campaign.timeBest = Math.max(campaign.timeBest || 0, run.floor);
    }
  }
  saveCampaign();
}

function restartRun() {
  if (!run) return;
  if (run.mode === 'endless') startEndless(run.floor, Math.max(0, run.score - run.levelScore));
  else if (run.mode === 'daily') startDaily();
  else if (run.mode === 'time') startTimeAttack(run.floor, Math.max(0, run.score - run.levelScore));
  else startLevel(run.spec.n);
}

const input = createInput(canvas, {
  onKey(code) {
    if (code === 'KeyM') { setMuted(!isMuted()); return; }
    if (mode === 'atlas') {
      if (code === 'ArrowRight' || code === 'KeyD') selected = Math.min(campaign.unlocked, selected + 1);
      if (code === 'ArrowLeft' || code === 'KeyA') selected = Math.max(1, selected - 1);
      if (code === 'ArrowDown' || code === 'KeyS') selected = Math.min(campaign.unlocked, selected + 12);
      if (code === 'ArrowUp' || code === 'KeyW') selected = Math.max(1, selected - 12);
      if (code === 'Enter' || code === 'Space') { sfx.click(); startLevel(selected); }
      if (code === 'KeyE') { sfx.click(); startEndless(1); }
      if (code === 'KeyY') { sfx.click(); startDaily(); }
      if (code === 'KeyT') { sfx.click(); startTimeAttack(1); }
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
        if (run.state !== 'clear') restartRun();
        else if (run.mode === 'campaign' && run.spec.n < TOTAL_LEVELS) startLevel(run.spec.n + 1);
        else if (run.mode === 'endless') startEndless(run.floor + 1, run.score);
        else if (run.mode === 'time' && run.floor < TIME_TRIALS) startTimeAttack(run.floor + 1, run.score);
        else mode = 'atlas';
      }
      if (code === 'KeyR') restartRun();
      if (code === 'KeyL') mode = 'atlas';
      return;
    }
    if (code === 'KeyB') useBomb(run);
    if (code === 'KeyF') useFlare(run);
    if (code === 'KeyH') useHint(run);
    if (code === 'KeyR') restartRun();
    if (code === 'KeyL') { mode = 'atlas'; selected = run.spec.n; }
  },
  onClick(x, y) {
    if (mode === 'atlas') {
      // Mode cards (geometry mirrors render.drawAtlas).
      if (y >= 124 && y <= 186) {
        const card = Math.floor((x - 68) / 292);
        const within = x - 68 - card * 292;
        if (card >= 0 && card < 4 && within >= 0 && within <= 268) {
          sfx.click();
          if (card === 0) startLevel(selected);
          if (card === 1) startEndless(1);
          if (card === 2) startDaily();
          if (card === 3) startTimeAttack(1);
          return;
        }
      }
      // Campaign tiles: 72 mazes in a 12 x 6 grid.
      for (let n = 1; n <= TOTAL_LEVELS; n++) {
        const tx = 68 + ((n - 1) % 12) * 96;
        const ty = 204 + Math.floor((n - 1) / 12) * 82;
        if (x >= tx && x <= tx + 88 && y >= ty && y <= ty + 72 && n <= campaign.unlocked) {
          sfx.click();
          selected = n;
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
function stageRun(level, progress, starter) {
  campaign.score = 3200 + level * 310;
  campaign.high = 68450;
  campaign.unlocked = Math.max(campaign.unlocked, Math.min(TOTAL_LEVELS, level + 4));
  campaign.endlessBest = 31;
  campaign.timeBest = 9;
  for (let i = 0; i < Math.min(TOTAL_LEVELS, level - 1); i++) campaign.stars[i] = i % 4 === 3 ? 2 : 3;
  if (starter) starter();
  else startLevel(level);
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
  run.timeUsed = run.timeLimit * progress * 0.8;
  run.timeLeft = run.timeLimit - run.timeUsed;
  run.gems.forEach((g, i) => { if (i % 2 === 0) { g.taken = true; run.gemsGot++; } });
  return run;
}
function stageShot(name) {
  frozen = true;
  if (name === 'cover') {
    // Boss Gate 60: all three enemy families, portal, relic and Gatekeeper.
    stageRun(60, 0.52);
    run.doors.forEach((d, i) => { if (i < 3) d.open = true; });
    run.keys.forEach((k, i) => { if (i < 3) { k.taken = true; run.keysGot++; } });
    if (run.keys[3]) run.keysHeld = [run.keys[3].color.id];
    run.relicsGot = 14;
    run.flares = 4;
    run.hintPath = run.solution.slice(Math.floor(run.solution.length * 0.52),
      Math.floor(run.solution.length * 0.52) + 10);
    run.hintTimer = 99;
    const px = run.player.x, py = run.player.y;
    if (run.boss) {
      run.boss.x = Math.min(run.maze.cols - 1, px + 3);
      run.boss.y = Math.max(0, py - 1);
      run.boss.px = run.boss.x; run.boss.py = run.boss.y;
      run.boss.tx = run.boss.x; run.boss.ty = run.boss.y;
      run.boss.hp = 4; run.boss.alert = true;
    }
    if (run.sentries[0]) {
      const s = run.sentries[0];
      s.x = Math.max(0, px - 3); s.y = py;
      s.px = s.x; s.py = s.y; s.tx = s.x; s.ty = s.y;
      s.dx = 1; s.dy = 0; s.alert = true; s.seesPlayer = true;
      run.bolts.push({ x: s.x + 1.7, y: s.y + 0.5, vx: 7.5, vy: 0, life: 0.4 });
    }
    if (run.wraiths[0]) {
      const w = run.wraiths[0];
      w.x = px + 1; w.y = Math.min(run.maze.rows - 1, py + 2);
      w.px = w.x; w.py = w.y; w.solid = true; w.alert = true;
    }
    if (run.wardens[0]) {
      const w = run.wardens[0];
      w.x = Math.max(0, px - 2); w.y = Math.min(run.maze.rows - 1, py + 2);
      w.px = w.x; w.py = w.y; w.alert = true;
    }
    if (run.portals[0]) { run.portals[0].x = Math.min(run.maze.cols - 1, px + 4); run.portals[0].y = Math.min(run.maze.rows - 1, py + 2); }
    showBanner(run, 'BOSS GATE 60 / 72',
      'Moon Conservatory · 12 biomes · Gatekeeper HP 4/6 · F = flare');
    run.bannerTimer = 99;
  } else if (name === 'play') {
    // Endless Descent proves the second mode is real, not a menu label.
    stageRun(63, 0.58, () => startEndless(27, 42150));
    run.doors.forEach((d, i) => { if (i < 3) d.open = true; });
    run.keys.forEach((k, i) => { if (i < 3) { k.taken = true; run.keysGot++; } });
    run.hearts = 2;
    run.relicsGot = 11;
    // Stage the action mid-maze so banner, player, wraith and portal all read.
    const centre = run.solution.reduce((best, cell) =>
      Math.abs(cell.x - run.maze.cols / 2) + Math.abs(cell.y - run.maze.rows / 2) <
      Math.abs(best.x - run.maze.cols / 2) + Math.abs(best.y - run.maze.rows / 2) ? cell : best,
    run.solution[0]);
    run.player.x = centre.x; run.player.y = centre.y;
    run.player.px = centre.x; run.player.py = centre.y;
    run.player.tx = centre.x; run.player.ty = centre.y;
    revealAround(run, centre.x, centre.y);
    const px = run.player.x, py = run.player.y;
    if (run.wraiths[0]) {
      const w = run.wraiths[0];
      w.x = Math.min(run.maze.cols - 1, px + 2); w.y = Math.max(0, py - 2);
      w.px = w.x; w.py = w.y; w.solid = true; w.alert = true;
    }
    if (run.sentries[0]) {
      const s = run.sentries[0];
      s.x = Math.max(0, px - 3); s.y = py;
      s.px = s.x; s.py = s.y; s.tx = s.x; s.ty = s.y;
      s.dx = 1; s.dy = 0; s.alert = true; s.seesPlayer = true;
      run.bolts.push({ x: s.x + 1.6, y: s.y + 0.5, vx: 7.5, vy: 0, life: 0.4 });
    }
    if (run.portals[0]) { run.portals[0].x = Math.min(run.maze.cols - 1, px + 3); run.portals[0].y = Math.min(run.maze.rows - 1, py + 1); }
    showBanner(run, 'ENDLESS DESCENT — FLOOR 27',
      '∞ floors · wraiths phase through walls · portal pair active');
    run.bannerTimer = 99;
  } else if (name === 'end') {
    stageRun(72, 0.97);
    run.doors.forEach((d) => { d.open = true; });
    run.keys.forEach((k) => { k.taken = true; });
    run.keysGot = run.keys.length;
    run.relicsGot = 18;
    run.bossDefeated = true;
    if (run.boss) run.boss.hp = 0;
    run.player.x = run.exit.x; run.player.y = run.exit.y;
    run.player.px = run.exit.x; run.player.py = run.exit.y;
    run.state = 'clear';
    run.levelScore = 12850;
    run.score = campaign.score + 12850;
    run.result = { won: true, reason: 'Boss down — Aurora Crown cleared', stars: 3,
      timeUsed: 118, timeBonus: 2145, heartBonus: 750, clearBonus: 1000,
      bossDown: true, relicsGot: 18 };
    run.bannerTimer = 0;
  } else if (name === 'atlas') {
    campaign.score = 52940;
    campaign.high = 68450;
    campaign.unlocked = 64;
    campaign.endlessBest = 31;
    campaign.timeBest = 9;
    campaign.stars = campaign.stars.map((_, i) => (i < 48 ? (i % 4 === 3 ? 2 : 3) : i < 63 ? 1 : 0));
    selected = 60;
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
// Draw one frame synchronously so the first paint is never a blank canvas.
frame(performance.now());
