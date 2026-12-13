// world.js — run state: placement of keys/doors/traps/wardens, movement, rules.
import { BIOMES, KEY_COLORS, SCORE, levelSpec, starsFor } from './config.js';
import { generateMaze, findPath, distanceMap, farthestCell, openNeighbours } from './maze.js';
import { sfx } from './audio.js';

export function createRun(levelNumber, campaign, options = {}) {
  const mode = options.mode || 'campaign';
  const effectiveLevel = mode === 'campaign'
    ? levelNumber
    : ((Math.max(1, levelNumber) - 1) % 72) + 1;
  const spec = levelSpec(effectiveLevel);
  const seed = (options.seed ?? (1000 + effectiveLevel * 7919)) >>> 0;
  const maze = generateMaze(spec.cols, spec.rows, seed, spec.loops);
  const rand = maze.rand;
  const start = { x: 0, y: spec.rows - 1 };
  const exitInfo = farthestCell(maze, start.x, start.y);
  const exit = exitInfo.cell;
  const solution = findPath(maze, start.x, start.y, exit.x, exit.y, null) || [];

  const timeScale = options.timeScale || 1;
  const run = {
    spec, maze, biome: BIOMES[spec.biome], start, exit, solution,
    mode,
    modeLabel: options.modeLabel || 'CAMPAIGN',
    displayLevel: options.displayLevel || spec.n,
    floor: options.floor || spec.n,
    seed,
    player: { x: start.x, y: start.y, px: start.x, py: start.y, tx: start.x, ty: start.y,
              moving: false, face: 1, stepPhase: 0 },
    hearts: 3, maxHearts: 3, score: options.score ?? campaign.score, levelScore: 0,
    timeLimit: Math.max(35, Math.round(spec.timeLimit * timeScale)),
    timeLeft: Math.max(35, Math.round(spec.timeLimit * timeScale)),
    timeUsed: 0, steps: 0, wrongTurns: 0,
    keysHeld: [], keys: [], doors: [], traps: [], gems: [], wardens: [], sentries: [],
    wraiths: [], portals: [], relics: [], boss: null, bossDefeated: !spec.boss,
    bolts: [], cracked: [], sentryWarned: false, wraithWarned: false,
    bombs: spec.bombs, flares: spec.flares, gemsGot: 0, keysGot: 0, relicsGot: 0,
    portalCooldown: 0, flareCooldown: 0,
    explored: new Set(), particles: [], floaters: [], hintPath: null, hintTimer: 0,
    banner: null, bannerTimer: 0, shake: 0, flash: null, flashTimer: 0,
    state: 'playing', result: null, invuln: 0, dashing: false, clickPath: [],
    deadEndsVisited: new Set(),
  };
  placeDoorsAndKeys(run, rand);
  placeScatter(run, rand);
  revealAround(run, start.x, start.y);
  const enemyText = spec.wardens + ' wardens' +
    (spec.sentries ? ' · ' + spec.sentries + ' sentries' : '') +
    (spec.wraiths ? ' · ' + spec.wraiths + ' wraiths' : '');
  if (spec.boss) {
    showBanner(run, 'BOSS GATE ' + run.displayLevel + ' — ' + run.biome.name.toUpperCase(),
      enemyText + ' · Gatekeeper HP ' + spec.bossHp + ' · F = lantern flare');
  } else if (mode !== 'campaign') {
    showBanner(run, run.modeLabel + ' ' + run.displayLevel + ' — ' + run.biome.name.toUpperCase(),
      enemyText + (spec.portals ? ' · portal pair active' : '') + ' · reach the EXIT');
  } else {
    showBanner(run, 'LEVEL ' + spec.n + ' / 72 — ' + run.biome.name.toUpperCase(),
      spec.doors + ' keys · ' + enemyText + ' · reach the EXIT');
  }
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
  // Portal pair: two linked rings placed far apart. Stepping into one throws
  // the lantern-bearer out of the other, with a short cooldown either way.
  if (run.spec.portals) {
    const pair = take(2, 8);
    if (pair.length === 2) {
      run.portals = pair.map((c, i) => ({ ...c, id: i, phase: rand() * 6.28 }));
    }
  }
  // One named relic hides in every fourth campaign maze: 18 in total.
  const RELIC_NAMES = ['Heart Charm', 'Bomb Satchel', 'Flare Crown', 'Hourglass',
    'Gilded Compass', 'Warden Bell'];
  run.relics = take(run.spec.relic, 7).map((c) => ({
    ...c, taken: false, phase: rand() * 6.28,
    name: RELIC_NAMES[(run.spec.n / 4 - 1) % RELIC_NAMES.length],
    kind: (run.spec.n / 4 - 1) % RELIC_NAMES.length,
  }));
  // Wraiths ignore walls while phased, then solidify near the player.
  run.wraiths = take(run.spec.wraiths, 11).map((c, i) => ({
    x: c.x, y: c.y, px: c.x, py: c.y, phase: rand() * 6.28,
    cycle: 1.2 + i * 0.7, solid: false, alert: false,
  }));
  // The Gatekeeper seals the exit on every sixth maze. It guards the last
  // corridors and must be driven off with lantern flares before EXIT opens.
  if (run.spec.boss) {
    const nearExit = free
      .filter((c) => !used.has(cellKey(c.x, c.y)))
      .map((c) => ({ ...c, exitDist: Math.abs(c.x - run.exit.x) + Math.abs(c.y - run.exit.y) }))
      .filter((c) => c.exitDist >= 2 && c.exitDist <= 5)
      .sort((a, b) => a.exitDist - b.exitDist);
    const post = nearExit[0] || take(1, 12)[0] || { x: run.exit.x, y: run.exit.y };
    run.boss = {
      x: post.x, y: post.y, px: post.x, py: post.y, tx: post.x, ty: post.y,
      moving: false, hp: run.spec.bossHp, maxHp: run.spec.bossHp,
      timer: 0.8, stun: 0, phase: rand() * 6.28, alert: false,
    };
    used.add(cellKey(post.x, post.y));
  }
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

// Lantern flare (F): the boss weapon. Near a Gatekeeper it burns one HP and
// stuns it; elsewhere it freezes every enemy family around the player.
export function useFlare(run) {
  const p = run.player;
  if (run.state !== 'playing' || run.flareCooldown > 0) return;
  if (run.flares <= 0) {
    showBanner(run, 'NO FLARES LEFT', 'Find a relic or clear the maze another way');
    return;
  }
  run.flares--;
  run.flareCooldown = 0.8;
  run.flash = '#ffd166';
  run.flashTimer = 0.22;
  run.shake = Math.max(run.shake, 0.18);
  sfx.flare();
  burst(run, p.px + 0.5, p.py + 0.5, '#ffd166', 42);
  burst(run, p.px + 0.5, p.py + 0.5, '#fff6d8', 24);
  const boss = run.boss;
  if (boss && boss.hp > 0 && Math.hypot(boss.px - p.px, boss.py - p.py) <= 3.6) {
    boss.hp--;
    boss.stun = 2.4;
    boss.alert = true;
    addScore(run, SCORE.flareBoss, boss.x, boss.y, 'Gatekeeper burned +' + SCORE.flareBoss);
    if (boss.hp <= 0) {
      run.bossDefeated = true;
      run.flares += 2;
      addScore(run, SCORE.bossDown, boss.x, boss.y, 'BOSS DOWN +' + SCORE.bossDown);
      burst(run, boss.px + 0.5, boss.py + 0.5, '#ffd166', 70);
      burst(run, boss.px + 0.5, boss.py + 0.5, run.biome.accent, 50);
      sfx.boss();
      showBanner(run, 'GATEKEEPER DOWN!', 'The EXIT seal is broken — run for the light');
    } else {
      showBanner(run, 'GATEKEEPER BURNED — HP ' + boss.hp + ' / ' + boss.maxHp,
        'It is stunned. Reposition, then flare again with F');
    }
    return;
  }
  let frozen = 0;
  for (const w of run.wardens) if (Math.hypot(w.px - p.px, w.py - p.py) <= 3.2) { w.timer = Math.max(w.timer, 2.2); frozen++; }
  for (const s of run.sentries) if (Math.hypot(s.px - p.px, s.py - p.py) <= 3.2) { s.cooldown = Math.max(s.cooldown, 2.4); frozen++; }
  for (const w of run.wraiths) if (Math.hypot(w.px - p.px, w.py - p.py) <= 3.2) { w.cycle = Math.max(w.cycle, 2.6); w.solid = false; frozen++; }
  showBanner(run, frozen ? 'FLARE — ' + frozen + ' ENEMIES FROZEN' : 'FLARE LIT',
    run.flares + ' flares left · boss gates need F at close range');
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
  if (cause === 'wraith') { sfx.wraith(); addScore(run, SCORE.wraithHit, run.player.x, run.player.y, 'Wraith touch ' + SCORE.wraithHit); }
  if (cause === 'boss') { sfx.boss(); addScore(run, SCORE.bossHit, run.player.x, run.player.y, 'Gatekeeper ' + SCORE.bossHit); }
  burst(run, run.player.px + 0.5, run.player.py + 0.5, '#ff5577', 26);
  burst(run, run.player.px + 0.5, run.player.py + 0.5, '#ffd166', 12);
  if (run.hearts <= 0) endRun(run, false,
    cause === 'warden' ? 'The wardens caught you'
      : cause === 'sentry' ? 'A sentry bolt put your lantern out'
      : cause === 'wraith' ? 'A wraith stole the lantern light'
      : cause === 'boss' ? 'The Gatekeeper sealed the maze'
      : 'The spikes finished you');
  else showBanner(run,
    cause === 'warden' ? 'CAUGHT BY A WARDEN!'
      : cause === 'sentry' ? 'SENTRY BOLT HIT!'
      : cause === 'wraith' ? 'WRAITH TOUCH!'
      : cause === 'boss' ? 'GATEKEEPER STRIKE!'
      : 'SPIKE TRAP!',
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
    bossDown: !!run.spec.boss && run.bossDefeated,
    relicsGot: run.relicsGot,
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
  for (const relic of run.relics) {
    if (!relic.taken && relic.x === p.x && relic.y === p.y) {
      relic.taken = true;
      run.relicsGot++;
      sfx.relic();
      burst(run, p.x + 0.5, p.y + 0.5, '#ffd166', 34);
      addScore(run, SCORE.relic, p.x, p.y, relic.name + ' +' + SCORE.relic);
      if (relic.kind === 0) { run.maxHearts = Math.min(5, run.maxHearts + 1); run.hearts = run.maxHearts; }
      if (relic.kind === 1) run.bombs += 2;
      if (relic.kind === 2) run.flares += 3;
      if (relic.kind === 3) run.timeLeft += 25;
      if (relic.kind === 4) { run.hintPath = run.solution; run.hintTimer = 5; }
      if (relic.kind === 5) { run.invuln = Math.max(run.invuln, 5); run.flares += 1; }
      showBanner(run, 'RELIC FOUND — ' + relic.name.toUpperCase(),
        run.relicsGot + ' relic this maze · 18 hidden across the campaign');
    }
  }
  if (run.portalCooldown <= 0) {
    const portal = run.portals.find((q) => q.x === p.x && q.y === p.y);
    if (portal) {
      const other = run.portals.find((q) => q.id !== portal.id);
      if (other) {
        burst(run, p.x + 0.5, p.y + 0.5, '#b388ff', 30);
        p.x = other.x; p.y = other.y; p.px = other.x; p.py = other.y;
        p.tx = other.x; p.ty = other.y; p.moving = false; run.clickPath = [];
        run.portalCooldown = 2.5;
        revealAround(run, p.x, p.y);
        sfx.portal();
        burst(run, p.x + 0.5, p.y + 0.5, '#4dffd2', 34);
        addScore(run, SCORE.portal, p.x, p.y, 'Portal +' + SCORE.portal);
        showBanner(run, 'PORTAL!', 'The maze folds — check the minimap');
        return;
      }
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
    if (run.spec.boss && !run.bossDefeated) {
      sfx.boss();
      showBanner(run, 'EXIT SEALED BY THE GATEKEEPER',
        'Burn it down with F flares — HP ' + (run.boss ? run.boss.hp : 0) + ' remaining');
    } else {
      endRun(run, true, run.spec.boss ? 'Boss down — you found the way out' : 'You found the way out');
    }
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

// Wraiths drift through walls while translucent, then solidify. The ring and
// colour change telegraph the dangerous phase; dashing past a ghost is safe.
function updateWraiths(run, dt) {
  const p = run.player;
  for (const w of run.wraiths) {
    w.cycle -= dt;
    if (w.cycle <= 0) w.cycle = 5.2;
    w.solid = w.cycle < 2.4;
    const dx = p.px - w.px, dy = p.py - w.py;
    const rawDist = Math.hypot(dx, dy);
    const dist = rawDist || 1;
    w.alert = rawDist < 5;
    const speed = w.solid ? 1.05 : 1.65;
    if (rawDist > 0.35) {
      w.px += (dx / dist) * speed * dt;
      w.py += (dy / dist) * speed * dt;
      w.x = Math.round(w.px); w.y = Math.round(w.py);
    }
    if (w.solid && rawDist < 0.48) {
      if (!run.wraithWarned) run.wraithWarned = true;
      hurt(run, 'wraith');
      w.cycle = 4.6;
      w.solid = false;
    }
  }
}

// The Gatekeeper hunts through real corridors, slower than the player but
// relentless near the exit. Flares stun it; contact is the costliest hit.
function updateBoss(run, dt) {
  const boss = run.boss;
  if (!boss || boss.hp <= 0) return;
  const p = run.player;
  boss.stun = Math.max(0, boss.stun - dt);
  boss.alert = Math.hypot(boss.px - p.px, boss.py - p.py) < 7;
  if (boss.stun <= 0) {
    moveActor(boss, dt, 2.35);
    if (!boss.moving) {
      boss.timer -= dt;
      if (boss.timer <= 0) {
        boss.timer = 0.5;
        const blocked = blockedSet(run);
        const path = findPath(run.maze, boss.x, boss.y, p.x, p.y,
          (x, y) => blocked.has(cellKey(x, y)));
        if (path && path.length) {
          boss.tx = path[0].x; boss.ty = path[0].y; boss.moving = true;
        }
      }
    }
  }
  if (Math.hypot(boss.px - p.px, boss.py - p.py) < 0.52) {
    hurt(run, 'boss');
    if (run.state === 'playing') {
      p.x = run.start.x; p.y = run.start.y; p.px = p.x; p.py = p.y;
      p.tx = p.x; p.ty = p.y; p.moving = false; run.clickPath = [];
      revealAround(run, p.x, p.y);
    }
  }
}

export function updateRun(run, dt, input) {
  run.shake = Math.max(0, run.shake - dt);
  run.flashTimer = Math.max(0, run.flashTimer - dt);
  run.bannerTimer = Math.max(0, run.bannerTimer - dt);
  run.hintTimer = Math.max(0, run.hintTimer - dt);
  if (run.hintTimer === 0) run.hintPath = null;
  run.invuln = Math.max(0, run.invuln - dt);
  run.portalCooldown = Math.max(0, run.portalCooldown - dt);
  run.flareCooldown = Math.max(0, run.flareCooldown - dt);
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
  updateWraiths(run, dt);
  updateBoss(run, dt);
}

// Mouse: click a corridor cell and the lantern-bearer pathfinds there.
export function clickToMove(run, cx, cy) {
  if (run.state !== 'playing') return;
  const p = run.player;
  const blocked = blockedSet(run);
  const path = findPath(run.maze, p.x, p.y, cx, cy, (x, y) => blocked.has(cellKey(x, y)));
  if (path && path.length) { run.clickPath = path; sfx.click(); }
}
