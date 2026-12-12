// world.js — run state: placement of keys/doors/traps/wardens, movement, rules.
import { BIOMES, KEY_COLORS, SCORE, levelSpec, starsFor } from './config.js';
import { generateMaze, findPath, distanceMap, farthestCell, openNeighbours } from './maze.js';
import { sfx } from './audio.js';

export function createRun(levelNumber, campaign) {
  const spec = levelSpec(levelNumber);
  const seed = 1000 + levelNumber * 7919;
  const maze = generateMaze(spec.cols, spec.rows, seed, spec.loops);
  const rand = maze.rand;
  const start = { x: 0, y: spec.rows - 1 };
  const exitInfo = farthestCell(maze, start.x, start.y);
  const exit = exitInfo.cell;
  const solution = findPath(maze, start.x, start.y, exit.x, exit.y, null) || [];

  const run = {
    spec, maze, biome: BIOMES[spec.biome], start, exit, solution,
    player: { x: start.x, y: start.y, px: start.x, py: start.y, tx: start.x, ty: start.y,
              moving: false, face: 1, stepPhase: 0 },
    hearts: 3, score: campaign.score, levelScore: 0,
    timeLeft: spec.timeLimit, timeUsed: 0, steps: 0, wrongTurns: 0,
    keysHeld: [], keys: [], doors: [], traps: [], gems: [], wardens: [], sentries: [],
    bolts: [], cracked: [], sentryWarned: false,
    bombs: spec.bombs, gemsGot: 0, keysGot: 0,
    explored: new Set(), particles: [], floaters: [], hintPath: null, hintTimer: 0,
    banner: null, bannerTimer: 0, shake: 0, flash: null, flashTimer: 0,
    state: 'playing', result: null, invuln: 0, dashing: false, clickPath: [],
    deadEndsVisited: new Set(),
  };
  placeDoorsAndKeys(run, rand);
  placeScatter(run, rand);
  revealAround(run, start.x, start.y);
  showBanner(run, 'LEVEL ' + spec.n + ' — ' + run.biome.name.toUpperCase(),
    spec.doors + ' keys · ' + spec.wardens + ' wardens' +
    (spec.sentries ? ' · ' + spec.sentries + ' sentries' : '') + ' · reach the EXIT');
  return run;
}

function cellKey(x, y) { return y * 1000 + x; }

function blockedSet(run, openDoorIds) {
  const blocked = new Set();
  for (const d of run.doors) if (!d.open && !(openDoorIds && openDoorIds.has(d.id))) blocked.add(cellKey(d.x, d.y));
  for (const c of run.cracked) if (!c.broken) blocked.add(cellKey(c.x, c.y));
  return blocked;
}
export function isBlocked(run, x, y) {
  return blockedSet(run).has(cellKey(x, y));
}

function placeDoorsAndKeys(run, rand) {
  const { solution, spec } = run;
  const used = new Set([cellKey(run.start.x, run.start.y), cellKey(run.exit.x, run.exit.y)]);
  for (let i = 0; i < spec.doors; i++) {
    const frac = (i + 1) / (spec.doors + 1);
    let idx = Math.min(solution.length - 2, Math.max(2, Math.floor(solution.length * frac)));
    while (idx < solution.length - 1 && used.has(cellKey(solution[idx].x, solution[idx].y))) idx++;
    const cell = solution[idx];
    if (!cell) break;
    const color = KEY_COLORS[i % KEY_COLORS.length];
    run.doors.push({ id: i, x: cell.x, y: cell.y, color, open: false });
    used.add(cellKey(cell.x, cell.y));
  }
  // Each key sits in the region reachable before its door, off the direct line.
  const openSoFar = new Set();
  for (const door of run.doors) {
    const blocked = blockedSet(run, openSoFar);
    const dist = distanceMap(run.maze, run.start.x, run.start.y,
      (x, y) => blocked.has(cellKey(x, y)));
    const onSolution = new Set(run.solution.map((c) => cellKey(c.x, c.y)));
    let candidates = [];
    for (const [k, d] of dist) {
      const x = k % run.maze.cols, y = Math.floor(k / run.maze.cols);
      if (d < 4 || used.has(cellKey(x, y))) continue;
      candidates.push({ x, y, d, off: onSolution.has(cellKey(x, y)) ? 0 : 1 });
    }
    candidates.sort((a, b) => (b.off - a.off) || (b.d - a.d));
    const pool = candidates.slice(0, Math.max(3, Math.floor(candidates.length / 3)));
    const pick = pool[Math.floor(rand() * pool.length)] || { x: run.start.x + 1, y: run.start.y };
    run.keys.push({ x: pick.x, y: pick.y, color: door.color, taken: false });
    used.add(cellKey(pick.x, pick.y));
    openSoFar.add(door.id);
  }
  run._usedCells = used;
}

function placeScatter(run, rand) {
  const used = run._usedCells;
  const dist = distanceMap(run.maze, run.start.x, run.start.y, null);
  const free = [];
  for (let y = 0; y < run.maze.rows; y++) for (let x = 0; x < run.maze.cols; x++) {
    const d = dist.get(y * run.maze.cols + x) || 0;
    if (d >= 3 && !used.has(cellKey(x, y))) free.push({ x, y, d });
  }
  const take = (count, minDist) => {
    const out = [];
    const pool = free.filter((c) => c.d >= (minDist || 3) && !used.has(cellKey(c.x, c.y)));
    while (out.length < count && pool.length) {
      const i = Math.floor(rand() * pool.length);
      const cell = pool.splice(i, 1)[0];
      used.add(cellKey(cell.x, cell.y));
      out.push(cell);
    }
    return out;
  };
  run.gems = take(run.spec.gems).map((c) => ({ ...c, taken: false, phase: rand() * 6.28 }));
  run.traps = take(run.spec.traps, 5).map((c) => ({ ...c, armed: true, phase: rand() * 6.28 }));
  // Cracked walls block a corridor, so each one must keep every key and the
  // exit reachable in order — a shortcut you may blast, never a sealed maze.
  run.cracked = [];
  for (const cell of take(run.spec.cracked * 3, 6)) {
    if (run.cracked.length >= run.spec.cracked) break;
    const trial = [...run.cracked, { ...cell, broken: false }];
    if (routeStillSolvable(run, trial)) run.cracked = trial;
  }
  run.wardens = take(run.spec.wardens, 10).map((c, i) => ({
    x: c.x, y: c.y, px: c.x, py: c.y, tx: c.x, ty: c.y, moving: false,
    timer: 0.3 + i * 0.17, phase: rand() * 6.28, alert: false,
  }));
  // Sentries are the second enemy family: crimson, armoured, and tied to one
  // straight corridor. Each picks the longest open axis from its post, walks
  // it end to end, and watches straight ahead — cross the gaze, eat a bolt.
  run.sentries = take(run.spec.sentries, 8).map((c, i) => {
    const axes = [
      { dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 },
    ].map((d) => ({ ...d, len: corridorLength(run, c.x, c.y, d.dx, d.dy) }))
      .sort((a, b) => b.len - a.len);
    const axis = axes[0] && axes[0].len > 0 ? axes[0] : { dx: 1, dy: 0, len: 0 };
    return {
      x: c.x, y: c.y, px: c.x, py: c.y, tx: c.x, ty: c.y, moving: false,
      homeX: c.x, homeY: c.y, dx: axis.dx, dy: axis.dy, range: Math.min(3, axis.len),
      travelled: 0, timer: 0.5 + i * 0.31, cooldown: 0, phase: rand() * 6.28,
      alert: false, seesPlayer: false,
    };
  });
}

// How many open cells run in one direction before a wall, door or rubble.
function corridorLength(run, x, y, dx, dy) {
  const dirName = dx === 1 ? 'east' : dx === -1 ? 'west' : dy === 1 ? 'south' : 'north';
  let len = 0, cx = x, cy = y;
  while (len < 6 && !run.maze.cells[cy][cx].walls[dirName]) {
    cx += dx; cy += dy;
    if (cx < 0 || cy < 0 || cx >= run.maze.cols || cy >= run.maze.rows) break;
    if (isBlocked(run, cx, cy)) break;
    len++;
  }
  return len;
}

function routeStillSolvable(run, cracked) {
  const rubble = new Set(cracked.map((c) => cellKey(c.x, c.y)));
  let pos = run.start;
  for (let i = 0; i < run.keys.length; i++) {
    const closed = new Set(run.doors.slice(i).map((d) => cellKey(d.x, d.y)));
    const path = findPath(run.maze, pos.x, pos.y, run.keys[i].x, run.keys[i].y,
      (x, y) => closed.has(cellKey(x, y)) || rubble.has(cellKey(x, y)));
    if (!path) return false;
    pos = run.keys[i];
  }
  return !!findPath(run.maze, pos.x, pos.y, run.exit.x, run.exit.y,
    (x, y) => rubble.has(cellKey(x, y)));
}

export function revealAround(run, cx, cy) {
  for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) {
    if (x < 0 || y < 0 || x >= run.maze.cols || y >= run.maze.rows) continue;
    if (Math.abs(x - cx) + Math.abs(y - cy) <= 3) run.explored.add(cellKey(x, y));
  }
}
export function isExplored(run, x, y) { return run.explored.has(cellKey(x, y)); }
export function exploredPercent(run) {
  return Math.round((run.explored.size / (run.maze.cols * run.maze.rows)) * 100);
}

export function showBanner(run, title, sub) {
  run.banner = { title, sub };
  run.bannerTimer = 2.6;
}
function addScore(run, points, x, y, label) {
  run.score += points;
  run.levelScore += points;
  if (label) run.floaters.push({ x, y, text: label, life: 1.1, color: points >= 0 ? '#ffe28a' : '#ff7a7a' });
}
export function burst(run, x, y, color, count) {
  for (let i = 0; i < (count || 14); i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.2;
    run.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6,
      life: 0.5 + Math.random() * 0.5, color, size: 2 + Math.random() * 3 });
  }
}

// Try to step the player one cell; returns true when the step began.
export function tryStep(run, dx, dy) {
  const p = run.player;
  if (run.state !== 'playing' || p.moving) return false;
  const nx = p.x + dx, ny = p.y + dy;
  if (nx < 0 || ny < 0 || nx >= run.maze.cols || ny >= run.maze.rows) { sfx.bump(); return false; }
  const dirName = dx === 1 ? 'east' : dx === -1 ? 'west' : dy === 1 ? 'south' : 'north';
  if (run.maze.cells[p.y][p.x].walls[dirName]) {
    sfx.bump();
    run.shake = Math.max(run.shake, 0.08);
    return false;
  }
  const door = run.doors.find((d) => !d.open && d.x === nx && d.y === ny);
  if (door) {
    if (run.keysHeld.includes(door.color.id)) {
      door.open = true;
      run.keysHeld = run.keysHeld.filter((k) => k !== door.color.id);
      sfx.door();
      burst(run, nx + 0.5, ny + 0.5, door.color.hex, 22);
      addScore(run, SCORE.door, nx, ny, door.color.name + ' door +' + SCORE.door);
      showBanner(run, door.color.name.toUpperCase() + ' DOOR OPEN', 'The way deeper is clear');
    } else {
      sfx.bump();
      showBanner(run, 'LOCKED — ' + door.color.name.toUpperCase() + ' KEY NEEDED',
        'Search the side passages for the ' + door.color.name + ' key');
      return false;
    }
  }
  const cracked = run.cracked.find((c) => !c.broken && c.x === nx && c.y === ny);
  if (cracked) {
    sfx.bump();
    showBanner(run, 'CRACKED WALL', run.bombs > 0 ? 'Press B to blast it open (' + run.bombs + ' bombs)' : 'No bombs left — go around');
    return false;
  }
  p.tx = nx; p.ty = ny; p.moving = true;
  if (dx !== 0) p.face = dx;
  run.steps++;
  // A step into a dead end that is not the exit counts as a wrong turn.
  const exits = openNeighbours(run.maze, nx, ny, null).length;
  if (exits <= 1 && !(nx === run.exit.x && ny === run.exit.y) && !run.deadEndsVisited.has(cellKey(nx, ny))) {
    run.deadEndsVisited.add(cellKey(nx, ny));
    run.wrongTurns++;
  }
  sfx.step();
  return true;
}

export function useBomb(run) {
  const p = run.player;
  if (run.state !== 'playing' || run.bombs <= 0) return;
  const near = run.cracked.find((c) => !c.broken && Math.abs(c.x - p.x) + Math.abs(c.y - p.y) === 1);
  if (!near) { showBanner(run, 'NO CRACKED WALL BESIDE YOU', 'Stand next to cracked stone, then press B'); return; }
  near.broken = true;
  run.bombs--;
  sfx.bomb();
  run.shake = 0.35;
  burst(run, near.x + 0.5, near.y + 0.5, '#ffb347', 30);
  addScore(run, SCORE.bombWall, near.x, near.y, 'Shortcut +' + SCORE.bombWall);
  showBanner(run, 'WALL BLASTED OPEN', 'A shortcut! Bombs left: ' + run.bombs);
}

export function useHint(run) {
  if (run.state !== 'playing') return;
  const p = run.player;
  const blocked = blockedSet(run);
  // Aim at the next locked door's key first, else the exit.
  let target = run.exit;
  const nextKey = run.keys.find((k) => !k.taken);
  if (nextKey && run.doors.some((d) => !d.open && d.color.id === nextKey.color.id)) target = nextKey;
  const path = findPath(run.maze, p.x, p.y, target.x, target.y,
    (x, y) => blocked.has(cellKey(x, y)) && !(x === target.x && y === target.y));
  if (!path) { showBanner(run, 'NO ROUTE SHOWN', 'A locked door blocks the compass'); return; }
  run.hintPath = path;
  run.hintTimer = 3.5;
  sfx.hint();
  addScore(run, SCORE.hint, p.x, p.y, 'Compass ' + SCORE.hint);
}

function hurt(run, cause) {
  if (run.invuln > 0 || run.state !== 'playing') return;
  run.hearts--;
  run.invuln = 1.6;
  run.shake = 0.4;
  run.flash = '#ff3355';
  run.flashTimer = 0.25;
  if (cause === 'trap') { sfx.trap(); addScore(run, SCORE.trapHit, run.player.x, run.player.y, 'Spikes ' + SCORE.trapHit); }
  if (cause === 'warden') { sfx.warden(); addScore(run, SCORE.wardenHit, run.player.x, run.player.y, 'Caught ' + SCORE.wardenHit); }
  if (cause === 'sentry') { sfx.sentry(); addScore(run, SCORE.sentryHit, run.player.x, run.player.y, 'Bolt hit ' + SCORE.sentryHit); }
  burst(run, run.player.px + 0.5, run.player.py + 0.5, '#ff5577', 26);
  burst(run, run.player.px + 0.5, run.player.py + 0.5, '#ffd166', 12);
  if (run.hearts <= 0) endRun(run, false,
    cause === 'warden' ? 'The wardens caught you'
      : cause === 'sentry' ? 'A sentry bolt put your lantern out' : 'The spikes finished you');
  else showBanner(run,
    cause === 'warden' ? 'CAUGHT BY A WARDEN!'
      : cause === 'sentry' ? 'SENTRY BOLT HIT!' : 'SPIKE TRAP!',
    run.hearts + (run.hearts === 1 ? ' heart' : ' hearts') + ' left — wrong turns cost dearly');
}

function endRun(run, won, reason) {
  run.state = won ? 'clear' : 'over';
  const timeBonus = won ? Math.round(run.timeLeft) * SCORE.secondLeft : 0;
  const heartBonus = won ? run.hearts * SCORE.heartLeft : 0;
  if (won) {
    addScore(run, SCORE.levelClear + timeBonus + heartBonus, run.exit.x, run.exit.y, null);
    burst(run, run.exit.x + 0.5, run.exit.y + 0.5, '#ffe28a', 46);
    burst(run, run.exit.x + 0.5, run.exit.y + 0.5, run.biome.accent, 34);
    sfx.clear();
  } else sfx.lose();
  run.result = {
    won, reason,
    stars: won ? starsFor(run.timeUsed, run.spec.parTime, run.hearts) : 0,
    timeUsed: Math.round(run.timeUsed), timeBonus, heartBonus,
    clearBonus: won ? SCORE.levelClear : 0,
  };
}

function onArrive(run) {
  const p = run.player;
  revealAround(run, p.x, p.y);
  for (const gem of run.gems) {
    if (!gem.taken && gem.x === p.x && gem.y === p.y) {
      gem.taken = true; run.gemsGot++;
      sfx.gem(); burst(run, p.x + 0.5, p.y + 0.5, '#7df9ff', 12);
      addScore(run, SCORE.gem, p.x, p.y, '+' + SCORE.gem);
    }
  }
  for (const key of run.keys) {
    if (!key.taken && key.x === p.x && key.y === p.y) {
      key.taken = true; run.keysGot++;
      run.keysHeld.push(key.color.id);
      sfx.key(); burst(run, p.x + 0.5, p.y + 0.5, key.color.hex, 20);
      addScore(run, SCORE.key, p.x, p.y, key.color.name + ' key +' + SCORE.key);
      showBanner(run, key.color.name.toUpperCase() + ' KEY FOUND', 'Take it to the ' + key.color.name + ' door');
    }
  }
  for (const trap of run.traps) {
    if (trap.armed && trap.x === p.x && trap.y === p.y) {
      trap.armed = false;
      run.timeLeft = Math.max(0, run.timeLeft - 5);
      hurt(run, 'trap');
    }
  }
  if (p.x === run.exit.x && p.y === run.exit.y && run.state === 'playing') {
    endRun(run, true, 'You found the way out');
  }
}

function moveActor(actor, dt, speed) {
  if (!actor.moving) return false;
  const dx = actor.tx - actor.px, dy = actor.ty - actor.py;
  const dist = Math.hypot(dx, dy);
  const step = speed * dt;
  if (dist <= step) {
    actor.px = actor.tx; actor.py = actor.ty;
    actor.x = actor.tx; actor.y = actor.ty;
    actor.moving = false;
    return true;
  }
  actor.px += (dx / dist) * step;
  actor.py += (dy / dist) * step;
  return false;
}

function updateWardens(run, dt) {
  const p = run.player;
  for (const w of run.wardens) {
    if (moveActor(w, dt, 3.4)) { /* arrived */ }
    if (!w.moving) {
      w.timer -= dt;
      if (w.timer <= 0) {
        w.timer = 0.42;
        const blocked = blockedSet(run);
        const dist = distanceMap(run.maze, p.x, p.y, (x, y) => blocked.has(cellKey(x, y)));
        const myDist = dist.get(w.y * run.maze.cols + w.x);
        w.alert = myDist !== undefined && myDist <= 6;
        const options = openNeighbours(run.maze, w.x, w.y,
          (x, y) => blocked.has(cellKey(x, y)));
        if (options.length) {
          let pick;
          if (w.alert) {
            options.sort((a, b) =>
              (dist.get(a.y * run.maze.cols + a.x) ?? 99) - (dist.get(b.y * run.maze.cols + b.x) ?? 99));
            pick = options[0];
          } else pick = options[Math.floor(Math.random() * options.length)];
          w.tx = pick.x; w.ty = pick.y; w.moving = true;
        }
      }
    }
    if (Math.abs(w.px - p.px) < 0.45 && Math.abs(w.py - p.py) < 0.45) {
      hurt(run, 'warden');
      if (run.state === 'playing') { // knocked back to the level entrance
        p.x = run.start.x; p.y = run.start.y; p.px = p.x; p.py = p.y;
        p.tx = p.x; p.ty = p.y; p.moving = false; run.clickPath = [];
        revealAround(run, p.x, p.y);
      }
    }
  }
}

// A sentry sees the player only down its facing corridor, four cells deep,
// with no wall, locked door or rubble in between.
function sentrySees(run, s) {
  const p = run.player;
  const along = (p.x - s.x) * s.dx + (p.y - s.y) * s.dy;
  const across = (p.x - s.x) * s.dy + (p.y - s.y) * s.dx;
  if (across !== 0 || along < 1 || along > 4) return false;
  return corridorLength(run, s.x, s.y, s.dx, s.dy) >= along;
}

function updateSentries(run, dt) {
  const p = run.player;
  for (const s of run.sentries) {
    s.cooldown = Math.max(0, s.cooldown - dt);
    s.seesPlayer = sentrySees(run, s);
    s.alert = s.seesPlayer;
    if (s.seesPlayer && s.cooldown <= 0) {
      s.cooldown = 2.1;   // fair warning between bolts; dashing through works
      sfx.bolt();
      run.bolts.push({
        x: s.px + 0.5 + s.dx * 0.45, y: s.py + 0.5 + s.dy * 0.45,
        vx: s.dx * 7.5, vy: s.dy * 7.5,
        life: (corridorLength(run, s.x, s.y, s.dx, s.dy) + 0.4) / 7.5,
      });
      burst(run, s.px + 0.5, s.py + 0.5, '#ff7847', 10);
      if (!run.sentryWarned) {
        run.sentryWarned = true;
        showBanner(run, 'SENTRY HAS YOU IN ITS GAZE!', 'Break the line — its bolt flies straight');
      }
    }
    if (s.seesPlayer) continue;              // rooted while it tracks you
    if (moveActor(s, dt, 2.3)) s.travelled++;
    if (!s.moving) {
      s.timer -= dt;
      if (s.timer <= 0) {
        s.timer = 0.34;
        const nx = s.x + s.dx, ny = s.y + s.dy;
        const blockedAhead = nx < 0 || ny < 0 || nx >= run.maze.cols || ny >= run.maze.rows ||
          corridorLength(run, s.x, s.y, s.dx, s.dy) === 0 || isBlocked(run, nx, ny);
        if (blockedAhead || s.travelled >= s.range) {
          s.dx = -s.dx; s.dy = -s.dy; s.travelled = 0;   // turn at the post's end
        } else {
          s.tx = nx; s.ty = ny; s.moving = true;
        }
      }
    }
    if (Math.abs(s.px - p.px) < 0.45 && Math.abs(s.py - p.py) < 0.45) hurt(run, 'sentry');
  }
  // Bolts fly straight, spark on walls, and sting on contact.
  for (const bolt of run.bolts) {
    bolt.x += bolt.vx * dt; bolt.y += bolt.vy * dt; bolt.life -= dt;
    if (Math.random() < 0.85) {
      run.particles.push({ x: bolt.x, y: bolt.y, vx: 0, vy: -0.3,
        life: 0.32, color: '#ffb347', size: 2.6 });
    }
    const cellX = Math.floor(bolt.x), cellY = Math.floor(bolt.y);
    if (cellX < 0 || cellY < 0 || cellX >= run.maze.cols || cellY >= run.maze.rows ||
        isBlocked(run, cellX, cellY)) bolt.life = 0;
    if (Math.abs(bolt.x - (p.px + 0.5)) < 0.42 && Math.abs(bolt.y - (p.py + 0.5)) < 0.42) {
      bolt.life = 0;
      hurt(run, 'sentry');
    }
  }
  run.bolts = run.bolts.filter((bolt) => bolt.life > 0);
}

export function updateRun(run, dt, input) {
  run.shake = Math.max(0, run.shake - dt);
  run.flashTimer = Math.max(0, run.flashTimer - dt);
  run.bannerTimer = Math.max(0, run.bannerTimer - dt);
  run.hintTimer = Math.max(0, run.hintTimer - dt);
  if (run.hintTimer === 0) run.hintPath = null;
  run.invuln = Math.max(0, run.invuln - dt);
  for (const pt of run.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 2.4 * dt; pt.life -= dt;
  }
  run.particles = run.particles.filter((pt) => pt.life > 0);
  for (const f of run.floaters) { f.y -= dt * 0.7; f.life -= dt; }
  run.floaters = run.floaters.filter((f) => f.life > 0);
  if (run.state !== 'playing') return;

  run.timeUsed += dt;
  run.timeLeft -= dt;
  if (run.timeLeft <= 0) {
    run.timeLeft = 0;
    endRun(run, false, 'Time ran out in the ' + run.biome.name);
    return;
  }
  const p = run.player;
  run.dashing = !!input.dash;
  if (!p.moving) {
    if (input.dir) { run.clickPath = []; tryStep(run, input.dir.x, input.dir.y); }
    else if (run.clickPath.length) {
      const next = run.clickPath[0];
      if (tryStep(run, next.x - p.x, next.y - p.y)) run.clickPath.shift();
      else run.clickPath = [];
    }
  }
  p.stepPhase += dt * (p.moving ? 11 : 2);
  if (p.moving && run.dashing) {
    // Dash leaves a lantern-smoke trail so speed reads on screen.
    run.particles.push({ x: p.px + 0.5, y: p.py + 0.72, vx: -p.face * 0.7, vy: 0.35,
      life: 0.4, color: '#2ee6c8', size: 3.4 });
    run.shake = Math.max(run.shake, 0.05);
  }
  if (moveActor(p, dt, run.dashing ? 9.5 : 5.6)) onArrive(run);
  updateWardens(run, dt);
  updateSentries(run, dt);
}

// Mouse: click a corridor cell and the lantern-bearer pathfinds there.
export function clickToMove(run, cx, cy) {
  if (run.state !== 'playing') return;
  const p = run.player;
  const blocked = blockedSet(run);
  const path = findPath(run.maze, p.x, p.y, cx, cy, (x, y) => blocked.has(cellKey(x, y)));
  if (path && path.length) { run.clickPath = path; sfx.click(); }
}
