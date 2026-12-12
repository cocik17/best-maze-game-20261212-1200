// maze.js — seeded maze generation, doors on the true path, BFS pathfinding.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DIRS = [
  { x: 1, y: 0, name: 'east' }, { x: -1, y: 0, name: 'west' },
  { x: 0, y: 1, name: 'south' }, { x: 0, y: -1, name: 'north' },
];

// Grid cells: walls are edges. cell.walls = {east,west,south,north} booleans.
export function generateMaze(cols, rows, seed, loops) {
  const rand = mulberry32(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      row.push({ x, y, seen: false, walls: { east: true, west: true, south: true, north: true } });
    }
    cells.push(row);
  }
  const stack = [cells[0][0]];
  cells[0][0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, nx: cur.x + d.x, ny: cur.y + d.y }))
      .filter(({ nx, ny }) => nx >= 0 && ny >= 0 && nx < cols && ny < rows && !cells[ny][nx].seen);
    if (!options.length) { stack.pop(); continue; }
    const pick = options[Math.floor(rand() * options.length)];
    carve(cells, cur.x, cur.y, pick.d);
    cells[pick.ny][pick.nx].seen = true;
    stack.push(cells[pick.ny][pick.nx]);
  }
  // Knock extra walls so routes fork and a wrong turn is a real choice.
  let knocked = 0, guard = 0;
  while (knocked < loops && guard++ < 400) {
    const x = Math.floor(rand() * cols), y = Math.floor(rand() * rows);
    const d = DIRS[Math.floor(rand() * 4)];
    const nx = x + d.x, ny = y + d.y;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    if (!cells[y][x].walls[d.name]) continue;
    carve(cells, x, y, d);
    knocked++;
  }
  return { cols, rows, cells, rand };
}

function carve(cells, x, y, d) {
  const opposite = { east: 'west', west: 'east', south: 'north', north: 'south' }[d.name];
  cells[y][x].walls[d.name] = false;
  cells[y + d.y][x + d.x].walls[opposite] = false;
}

export function openNeighbours(maze, x, y, blocked) {
  const out = [];
  for (const d of DIRS) {
    if (maze.cells[y][x].walls[d.name]) continue;
    const nx = x + d.x, ny = y + d.y;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    if (blocked && blocked(nx, ny)) continue;
    out.push({ x: nx, y: ny, dir: d });
  }
  return out;
}

// Shortest path (list of cells, start excluded) or null when sealed off.
export function findPath(maze, sx, sy, tx, ty, blocked) {
  if (sx === tx && sy === ty) return [];
  const key = (x, y) => y * maze.cols + x;
  const prev = new Map([[key(sx, sy), null]]);
  const queue = [{ x: sx, y: sy }];
  while (queue.length) {
    const cur = queue.shift();
    for (const nb of openNeighbours(maze, cur.x, cur.y, blocked)) {
      const k = key(nb.x, nb.y);
      if (prev.has(k)) continue;
      prev.set(k, cur);
      if (nb.x === tx && nb.y === ty) {
        const path = [];
        let node = { x: tx, y: ty };
        while (node && !(node.x === sx && node.y === sy)) {
          path.unshift(node);
          node = prev.get(key(node.x, node.y));
        }
        return path;
      }
      queue.push(nb);
    }
  }
  return null;
}

export function distanceMap(maze, sx, sy, blocked) {
  const dist = new Map([[sy * maze.cols + sx, 0]]);
  const queue = [{ x: sx, y: sy }];
  while (queue.length) {
    const cur = queue.shift();
    const d0 = dist.get(cur.y * maze.cols + cur.x);
    for (const nb of openNeighbours(maze, cur.x, cur.y, blocked)) {
      const k = nb.y * maze.cols + nb.x;
      if (dist.has(k)) continue;
      dist.set(k, d0 + 1);
      queue.push(nb);
    }
  }
  return dist;
}

export function farthestCell(maze, sx, sy) {
  const dist = distanceMap(maze, sx, sy, null);
  let best = { x: sx, y: sy }, bestD = -1;
  for (const [k, d] of dist) {
    if (d > bestD) { bestD = d; best = { x: k % maze.cols, y: Math.floor(k / maze.cols) }; }
  }
  return { cell: best, distance: bestD };
}
