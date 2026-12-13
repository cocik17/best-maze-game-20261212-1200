// render.js — canvas drawing: maze, lantern glow, HUD panel, minimap, screens.
import { BIOMES, TOTAL_BIOMES, TOTAL_LEVELS, TOTAL_RELICS, VIEW_H, VIEW_W, levelSpec } from './config.js';
import { exploredPercent, isExplored } from './world.js';

export const MAZE_BOX = { x: 22, y: 22, w: 884, h: 756 };
const PANEL = { x: 922, y: 22, w: 336, h: 756 };

export function cellSize(run) {
  return Math.min(MAZE_BOX.w / run.maze.cols, MAZE_BOX.h / run.maze.rows);
}
export function mazeOrigin(run) {
  const cs = cellSize(run);
  return {
    x: MAZE_BOX.x + (MAZE_BOX.w - cs * run.maze.cols) / 2,
    y: MAZE_BOX.y + (MAZE_BOX.h - cs * run.maze.rows) / 2,
    cs,
  };
}
export function pixelToCell(run, px, py) {
  const o = mazeOrigin(run);
  const cx = Math.floor((px - o.x) / o.cs);
  const cy = Math.floor((py - o.y) / o.cs);
  if (cx < 0 || cy < 0 || cx >= run.maze.cols || cy >= run.maze.rows) return null;
  return { x: cx, y: cy };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || 'bold') + ' ' + size + 'px Verdana, Geneva, sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function drawGame(ctx, run, campaign, now) {
  const b = run.biome;
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#0b1020');
  grad.addColorStop(1, '#05070f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  if (run.shake > 0) {
    const s = run.shake * 26;   // hits and blasts thump; dash only trembles
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawMaze(ctx, run, now);
  ctx.restore();
  drawPanel(ctx, run, campaign, now);
  if (run.banner && run.bannerTimer > 0) drawBanner(ctx, run);
  if (run.flashTimer > 0 && run.flash) {
    ctx.fillStyle = run.flash + '55';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  if (run.state === 'clear' || run.state === 'over') drawResult(ctx, run, campaign);
}

function drawMaze(ctx, run, now) {
  const b = run.biome;
  const { x: ox, y: oy, cs } = mazeOrigin(run);
  const W = cs * run.maze.cols, H = cs * run.maze.rows;
  ctx.fillStyle = '#00000088';
  roundRect(ctx, ox - 10, oy - 6, W + 20, H + 20, 16); ctx.fill();
  // Floors: explored corridors burn bright, the rest waits in fog.
  for (let y = 0; y < run.maze.rows; y++) for (let x = 0; x < run.maze.cols; x++) {
    ctx.fillStyle = (x + y) % 2 ? b.floor : b.floorAlt;
    ctx.fillRect(ox + x * cs, oy + y * cs, cs + 1, cs + 1);
    if (!isExplored(run, x, y)) {
      ctx.fillStyle = b.fog;
      ctx.fillRect(ox + x * cs, oy + y * cs, cs + 1, cs + 1);
    }
  }
  drawExit(ctx, run, ox, oy, cs, now);
  if (run.hintPath) {
    ctx.fillStyle = '#ffe28a';
    run.hintPath.forEach((c, i) => {
      const r = 3 + 2.4 * Math.sin(now * 6 - i * 0.55);
      ctx.beginPath();
      ctx.arc(ox + (c.x + 0.5) * cs, oy + (c.y + 0.5) * cs, Math.max(2, r), 0, 6.29);
      ctx.fill();
    });
  }
  for (const gem of run.gems) if (!gem.taken) drawGem(ctx, ox, oy, cs, gem, now);
  for (const trap of run.traps) drawTrap(ctx, ox, oy, cs, trap, now);
  for (const c of run.cracked) if (!c.broken) drawCracked(ctx, ox, oy, cs, c);
  for (const key of run.keys) if (!key.taken) drawKey(ctx, ox, oy, cs, key, now);
  for (const door of run.doors) if (!door.open) drawDoor(ctx, ox, oy, cs, door, now);
  for (const s of run.sentries) drawSentryGaze(ctx, ox, oy, cs, s, now);
  drawWalls(ctx, run, ox, oy, cs);
  for (const portal of run.portals) drawPortal(ctx, ox, oy, cs, portal, now);
  for (const relic of run.relics) if (!relic.taken) drawRelic(ctx, ox, oy, cs, relic, now);
  for (const w of run.wardens) drawWarden(ctx, ox, oy, cs, w, now);
  for (const s of run.sentries) drawSentry(ctx, ox, oy, cs, s, now);
  for (const w of run.wraiths) drawWraith(ctx, ox, oy, cs, w, now);
  if (run.boss && run.boss.hp > 0) drawBoss(ctx, ox, oy, cs, run.boss, now);
  for (const bolt of run.bolts) drawBolt(ctx, ox, oy, cs, bolt, now);
  drawPlayer(ctx, run, ox, oy, cs, now);
  for (const pt of run.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life * 1.6));
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(ox + pt.x * cs, oy + pt.y * cs, pt.size, 0, 6.29);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of run.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    text(ctx, f.text, ox + (f.x + 0.5) * cs, oy + f.y * cs, Math.max(15, cs * 0.42), f.color, 'center');
  }
  ctx.globalAlpha = 1;
  // Drifting motes in the lantern light.
  ctx.fillStyle = b.mote;
  for (let i = 0; i < 26; i++) {
    const mx = ox + ((i * 173 + now * 14 * (1 + (i % 3))) % W);
    const my = oy + ((i * 97 + Math.sin(now + i) * 12 + H) % H);
    ctx.globalAlpha = 0.16 + 0.12 * Math.sin(now * 2 + i * 1.7);
    ctx.beginPath(); ctx.arc(mx, my, 1.8, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawWalls(ctx, run, ox, oy, cs) {
  const b = run.biome;
  const thick = Math.max(5, cs * 0.20);
  ctx.lineCap = 'round';
  const segments = [];
  for (let y = 0; y < run.maze.rows; y++) for (let x = 0; x < run.maze.cols; x++) {
    const cell = run.maze.cells[y][x];
    if (cell.walls.north) segments.push([x, y, x + 1, y]);
    if (cell.walls.west) segments.push([x, y, x, y + 1]);
    if (y === run.maze.rows - 1 && cell.walls.south) segments.push([x, y + 1, x + 1, y + 1]);
    if (x === run.maze.cols - 1 && cell.walls.east) segments.push([x + 1, y, x + 1, y + 1]);
  }
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass === 0 ? b.wall : b.wallTop;
    ctx.lineWidth = pass === 0 ? thick : thick * 0.45;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of segments) {
      ctx.moveTo(ox + x1 * cs, oy + y1 * cs - (pass ? thick * 0.22 : 0));
      ctx.lineTo(ox + x2 * cs, oy + y2 * cs - (pass ? thick * 0.22 : 0));
    }
    ctx.stroke();
  }
}

function drawExit(ctx, run, ox, oy, cs, now) {
  const { x, y } = run.exit;
  const cx = ox + (x + 0.5) * cs, cy = oy + (y + 0.5) * cs;
  const pulse = 0.5 + 0.5 * Math.sin(now * 4);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cs * 1.5);
  glow.addColorStop(0, 'rgba(255,226,138,' + (0.55 + pulse * 0.3) + ')');
  glow.addColorStop(1, 'rgba(255,226,138,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - cs * 1.5, cy - cs * 1.5, cs * 3, cs * 3);
  ctx.strokeStyle = '#ffe28a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, cs * 0.30, cs * 0.42, 0, 0, 6.29);
  ctx.stroke();
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath();
  ctx.ellipse(cx, cy, cs * 0.17, cs * 0.30, 0, 0, 6.29);
  ctx.fill();
  text(ctx, 'EXIT', cx, cy - cs * 0.62, Math.max(15, cs * 0.44), '#ffe28a', 'center');
}

function drawGem(ctx, ox, oy, cs, gem, now) {
  const cx = ox + (gem.x + 0.5) * cs;
  const cy = oy + (gem.y + 0.5) * cs + Math.sin(now * 3 + gem.phase) * cs * 0.06;
  const r = cs * 0.20;
  ctx.fillStyle = '#7df9ff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.75, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r * 0.75, cy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8feff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.4, cy - r * 0.1); ctx.lineTo(cx - r * 0.4, cy - r * 0.1);
  ctx.closePath(); ctx.fill();
}

function drawTrap(ctx, ox, oy, cs, trap, now) {
  const x0 = ox + trap.x * cs, y0 = oy + trap.y * cs;
  ctx.fillStyle = trap.armed ? '#3a0f18' : '#241118';
  ctx.fillRect(x0 + cs * 0.12, y0 + cs * 0.55, cs * 0.76, cs * 0.34);
  ctx.fillStyle = trap.armed ? '#ff5577' : '#8a5a66';
  for (let i = 0; i < 4; i++) {
    const sx = x0 + cs * (0.2 + i * 0.2);
    const h = cs * (trap.armed ? 0.34 + 0.05 * Math.sin(now * 5 + trap.phase + i) : 0.14);
    ctx.beginPath();
    ctx.moveTo(sx - cs * 0.07, y0 + cs * 0.88);
    ctx.lineTo(sx, y0 + cs * 0.88 - h);
    ctx.lineTo(sx + cs * 0.07, y0 + cs * 0.88);
    ctx.closePath(); ctx.fill();
  }
}

function drawCracked(ctx, ox, oy, cs, c) {
  const x0 = ox + c.x * cs, y0 = oy + c.y * cs;
  ctx.fillStyle = '#5a5148';
  roundRect(ctx, x0 + cs * 0.08, y0 + cs * 0.08, cs * 0.84, cs * 0.84, 5); ctx.fill();
  ctx.strokeStyle = '#2c2620';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x0 + cs * 0.3, y0 + cs * 0.12);
  ctx.lineTo(x0 + cs * 0.48, y0 + cs * 0.42);
  ctx.lineTo(x0 + cs * 0.34, y0 + cs * 0.66);
  ctx.lineTo(x0 + cs * 0.55, y0 + cs * 0.9);
  ctx.moveTo(x0 + cs * 0.48, y0 + cs * 0.42);
  ctx.lineTo(x0 + cs * 0.76, y0 + cs * 0.3);
  ctx.stroke();
  text(ctx, 'B', x0 + cs * 0.5, y0 + cs * 0.5, Math.max(13, cs * 0.36), '#ffd9a0', 'center');
}

function drawKey(ctx, ox, oy, cs, key, now) {
  const cx = ox + (key.x + 0.5) * cs;
  const cy = oy + (key.y + 0.5) * cs + Math.sin(now * 3.4) * cs * 0.07;
  const r = cs * 0.21;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, cs * 0.8);
  glow.addColorStop(0, key.color.hex + 'aa');
  glow.addColorStop(1, key.color.hex + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - cs * 0.8, cy - cs * 0.8, cs * 1.6, cs * 1.6);
  ctx.strokeStyle = key.color.hex;
  ctx.lineWidth = Math.max(3.5, cs * 0.11);
  ctx.beginPath(); ctx.arc(cx - r * 0.5, cy, r * 0.72, 0, 6.29); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy); ctx.lineTo(cx + r * 1.5, cy);
  ctx.moveTo(cx + r * 1.05, cy); ctx.lineTo(cx + r * 1.05, cy + r * 0.62);
  ctx.moveTo(cx + r * 1.5, cy); ctx.lineTo(cx + r * 1.5, cy + r * 0.8);
  ctx.stroke();
}

function drawDoor(ctx, ox, oy, cs, door, now) {
  const x0 = ox + door.x * cs, y0 = oy + door.y * cs;
  ctx.fillStyle = door.color.hex + '33';
  ctx.fillRect(x0 + 2, y0 + 2, cs - 4, cs - 4);
  ctx.strokeStyle = door.color.hex;
  ctx.lineWidth = Math.max(3.5, cs * 0.1);
  for (let i = 0; i < 4; i++) {
    const bx = x0 + cs * (0.18 + i * 0.21);
    ctx.beginPath(); ctx.moveTo(bx, y0 + cs * 0.08); ctx.lineTo(bx, y0 + cs * 0.92); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(x0 + cs * 0.06, y0 + cs * 0.3); ctx.lineTo(x0 + cs * 0.94, y0 + cs * 0.3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0 + cs * 0.06, y0 + cs * 0.7); ctx.lineTo(x0 + cs * 0.94, y0 + cs * 0.7); ctx.stroke();
  const cx = x0 + cs / 2, cy = y0 + cs / 2;
  ctx.fillStyle = '#0b1020';
  ctx.beginPath(); ctx.arc(cx, cy, cs * 0.17, 0, 6.29); ctx.fill();
  ctx.strokeStyle = door.color.hex;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, cs * 0.17, 0, 6.29); ctx.stroke();
  ctx.fillStyle = door.color.hex;
  ctx.beginPath(); ctx.arc(cx, cy - cs * 0.03, cs * 0.055, 0, 6.29); ctx.fill();
  ctx.fillRect(cx - cs * 0.03, cy, cs * 0.06, cs * 0.1);
}

function drawWarden(ctx, ox, oy, cs, w, now) {
  const cx = ox + (w.px + 0.5) * cs;
  const cy = oy + (w.py + 0.5) * cs + Math.sin(now * 4 + w.phase) * cs * 0.04;
  const r = cs * 0.34;
  ctx.fillStyle = w.alert ? '#5c1030' : '#2a1438';
  ctx.beginPath();
  ctx.moveTo(cx - r, cy + r * 1.05);
  ctx.quadraticCurveTo(cx - r * 1.05, cy - r * 0.9, cx, cy - r * 1.15);
  ctx.quadraticCurveTo(cx + r * 1.05, cy - r * 0.9, cx + r, cy + r * 1.05);
  ctx.quadraticCurveTo(cx, cy + r * 0.72, cx - r, cy + r * 1.05);
  ctx.fill();
  ctx.strokeStyle = w.alert ? '#ff4d6d' : '#8a5cff';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.fillStyle = w.alert ? '#ffd166' : '#c9b8ff';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + s * r * 0.36, cy - r * 0.28, r * 0.13, r * 0.2, 0, 0, 6.29);
    ctx.fill();
  }
  if (w.alert) text(ctx, '!', cx, cy - r * 1.55, Math.max(17, cs * 0.5), '#ffd166', 'center');
}

// The sentry's watched corridor: a red wash four cells deep, brighter and
// pulsing the moment it locks onto the lantern-bearer.
function drawSentryGaze(ctx, ox, oy, cs, s, now) {
  const cx = ox + (s.px + 0.5) * cs, cy = oy + (s.py + 0.5) * cs;
  const reach = cs * 4.4, spread = cs * 0.52;
  const px = -s.dy, py = s.dx;
  const grad = ctx.createLinearGradient(cx, cy, cx + s.dx * reach, cy + s.dy * reach);
  const heat = s.alert ? 0.34 + 0.14 * Math.sin(now * 9) : 0.15;
  grad.addColorStop(0, 'rgba(255,60,80,' + heat + ')');
  grad.addColorStop(1, 'rgba(255,60,80,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + s.dx * reach + px * spread, cy + s.dy * reach + py * spread);
  ctx.lineTo(cx + s.dx * reach - px * spread, cy + s.dy * reach - py * spread);
  ctx.closePath(); ctx.fill();
}

// Crimson and angular where the warden is purple and hooded: a plated diamond
// with one white eye that stares down its corridor. Readable at thumbnail size.
function drawSentry(ctx, ox, oy, cs, s, now) {
  const cx = ox + (s.px + 0.5) * cs;
  const cy = oy + (s.py + 0.5) * cs + Math.sin(now * 3 + s.phase) * cs * 0.03;
  const r = cs * 0.38;
  ctx.fillStyle = s.alert ? '#7a1020' : '#4d0f1c';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.12);
  ctx.lineTo(cx + r, cy - r * 0.25);
  ctx.lineTo(cx + r * 0.72, cy + r * 1.05);
  ctx.lineTo(cx - r * 0.72, cy + r * 1.05);
  ctx.lineTo(cx - r, cy - r * 0.25);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = s.alert ? '#ffd166' : '#ff4d6d';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Shoulder plates + crest, so the silhouette never reads as a warden.
  ctx.fillStyle = '#ff7847';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * r * 0.95, cy - r * 0.3);
    ctx.lineTo(cx + side * r * 1.28, cy + r * 0.28);
    ctx.lineTo(cx + side * r * 0.68, cy + r * 0.34);
    ctx.closePath(); ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.5); ctx.lineTo(cx + r * 0.2, cy - r * 1.02);
  ctx.lineTo(cx - r * 0.2, cy - r * 1.02); ctx.closePath(); ctx.fill();
  // The eye tracks its facing; it flares gold on lock-on.
  const ex = cx + s.dx * r * 0.3, ey = cy - r * 0.18 + s.dy * r * 0.3;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(ex, ey, r * 0.34, 0, 6.29); ctx.fill();
  ctx.fillStyle = s.alert ? '#ffb020' : '#c9184a';
  ctx.beginPath(); ctx.arc(ex + s.dx * r * 0.1, ey + s.dy * r * 0.1, r * 0.18, 0, 6.29); ctx.fill();
  if (s.alert) text(ctx, '!', cx, cy - r * 1.95, Math.max(18, cs * 0.54), '#ffd166', 'center');
}

function drawBolt(ctx, ox, oy, cs, bolt, now) {
  const cx = ox + bolt.x * cs, cy = oy + bolt.y * cs;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, cs * 0.55);
  glow.addColorStop(0, 'rgba(255,209,102,0.95)');
  glow.addColorStop(1, 'rgba(255,120,71,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - cs * 0.55, cy - cs * 0.55, cs * 1.1, cs * 1.1);
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(3.5, cs * 0.13), 0, 6.29); ctx.fill();
}

function drawPortal(ctx, ox, oy, cs, portal, now) {
  const cx = ox + (portal.x + 0.5) * cs;
  const cy = oy + (portal.y + 0.5) * cs;
  const colors = portal.id ? ['#4dffd2', '#b388ff'] : ['#b388ff', '#4dffd2'];
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = colors[i % 2];
    ctx.lineWidth = Math.max(3, cs * 0.09);
    ctx.beginPath();
    ctx.ellipse(cx, cy, cs * (0.38 - i * 0.09), cs * (0.46 - i * 0.1),
      Math.sin(now * 2.4 + portal.phase + i) * 0.35, 0, 6.29);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(3, cs * 0.1), 0, 6.29); ctx.fill();
  text(ctx, 'PORTAL', cx, cy - cs * 0.68, Math.max(13, cs * 0.34), '#d8c8ff', 'center');
}

function drawRelic(ctx, ox, oy, cs, relic, now) {
  const cx = ox + (relic.x + 0.5) * cs;
  const cy = oy + (relic.y + 0.5) * cs + Math.sin(now * 3 + relic.phase) * cs * 0.06;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, cs);
  glow.addColorStop(0, 'rgba(255,209,102,0.75)');
  glow.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - cs, cy - cs, cs * 2, cs * 2);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(cx, cy - cs * 0.42); ctx.lineTo(cx + cs * 0.3, cy - cs * 0.05);
  ctx.lineTo(cx + cs * 0.18, cy + cs * 0.42); ctx.lineTo(cx - cs * 0.18, cy + cs * 0.42);
  ctx.lineTo(cx - cs * 0.3, cy - cs * 0.05); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff6d8'; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, 'RELIC', cx, cy - cs * 0.68, Math.max(13, cs * 0.34), '#ffd166', 'center');
}

// Pale, tall and translucent while phased; a red ring means it is solid.
function drawWraith(ctx, ox, oy, cs, w, now) {
  const cx = ox + (w.px + 0.5) * cs;
  const cy = oy + (w.py + 0.5) * cs + Math.sin(now * 3.2 + w.phase) * cs * 0.06;
  const r = cs * 0.4;
  ctx.globalAlpha = w.solid ? 0.96 : 0.48;
  ctx.fillStyle = w.solid ? '#dff8ff' : '#8fd8ff';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.82, cy + r * 1.25);
  ctx.quadraticCurveTo(cx - r, cy - r * 0.8, cx, cy - r * 1.35);
  ctx.quadraticCurveTo(cx + r, cy - r * 0.8, cx + r * 0.82, cy + r * 1.25);
  ctx.lineTo(cx + r * 0.45, cy + r * 0.92);
  ctx.lineTo(cx, cy + r * 1.28);
  ctx.lineTo(cx - r * 0.45, cy + r * 0.92);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = w.solid ? '#ff4d6d' : '#b8ecff';
  ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#10203a';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(cx + s * r * 0.34, cy - r * 0.42, r * 0.13, r * 0.24, 0, 0, 6.29); ctx.fill();
  }
  ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.12, r * 0.16, r * 0.3, 0, 0, 6.29); ctx.fill();
  ctx.globalAlpha = 1;
  if (w.solid) {
    ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.45, 0, 6.29); ctx.stroke();
    text(ctx, 'SOLID!', cx, cy - r * 1.85, Math.max(15, cs * 0.42), '#ff8fa8', 'center');
  }
}

// The Gatekeeper is deliberately oversized: crowned, armoured, HP pips above.
function drawBoss(ctx, ox, oy, cs, boss, now) {
  const cx = ox + (boss.px + 0.5) * cs;
  const cy = oy + (boss.py + 0.5) * cs + Math.sin(now * 2.6 + boss.phase) * cs * 0.035;
  const r = cs * 0.58;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cs * 1.7);
  glow.addColorStop(0, boss.stun > 0 ? 'rgba(255,209,102,0.65)' : 'rgba(255,77,109,0.45)');
  glow.addColorStop(1, 'rgba(255,77,109,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - cs * 1.7, cy - cs * 1.7, cs * 3.4, cs * 3.4);
  ctx.fillStyle = boss.stun > 0 ? '#5c4a18' : '#38101f';
  ctx.beginPath();
  ctx.moveTo(cx - r, cy + r * 1.15);
  ctx.lineTo(cx - r * 0.82, cy - r * 0.55);
  ctx.lineTo(cx - r * 0.35, cy - r * 0.95);
  ctx.lineTo(cx + r * 0.35, cy - r * 0.95);
  ctx.lineTo(cx + r * 0.82, cy - r * 0.55);
  ctx.lineTo(cx + r, cy + r * 1.15);
  ctx.quadraticCurveTo(cx, cy + r * 0.82, cx - r, cy + r * 1.15);
  ctx.fill();
  ctx.strokeStyle = boss.stun > 0 ? '#ffd166' : '#ff4d6d';
  ctx.lineWidth = 4; ctx.stroke();
  // Crown spikes.
  ctx.fillStyle = '#ffd166';
  for (let i = -2; i <= 2; i++) {
    const x = cx + i * r * 0.32;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.14, cy - r * 0.92);
    ctx.lineTo(x, cy - r * (1.38 - Math.abs(i) * 0.12));
    ctx.lineTo(x + r * 0.14, cy - r * 0.92);
    ctx.closePath(); ctx.fill();
  }
  // Burning eyes and barred mouth.
  ctx.fillStyle = boss.stun > 0 ? '#ffffff' : '#ffd166';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.arc(cx + s * r * 0.36, cy - r * 0.34, r * 0.13, 0, 6.29); ctx.fill();
  }
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * r * 0.22, cy + r * 0.18);
    ctx.lineTo(cx + i * r * 0.22, cy + r * 0.62);
    ctx.stroke();
  }
  text(ctx, boss.stun > 0 ? 'STUNNED!' : 'GATEKEEPER', cx, cy - r * 1.72,
    Math.max(17, cs * 0.5), boss.stun > 0 ? '#ffd166' : '#ff8fa8', 'center');
  for (let i = 0; i < boss.maxHp; i++) {
    ctx.fillStyle = i < boss.hp ? '#ff4d6d' : '#3a2430';
    roundRect(ctx, cx - boss.maxHp * 11 + i * 22, cy - r * 1.48, 18, 9, 4); ctx.fill();
  }
}

function drawPlayer(ctx, run, ox, oy, cs, now) {
  const p = run.player;
  const cx = ox + (p.px + 0.5) * cs;
  const bob = p.moving ? Math.abs(Math.sin(p.stepPhase)) * cs * 0.07 : Math.sin(now * 2.4) * cs * 0.025;
  const cy = oy + (p.py + 0.5) * cs - bob;
  const r = cs * 0.33;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cs * 2.3);
  glow.addColorStop(0, 'rgba(255,214,120,0.5)');
  glow.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - cs * 2.3, cy - cs * 2.3, cs * 4.6, cs * 4.6);
  if (run.invuln > 0 && Math.floor(now * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  // Cloak
  ctx.fillStyle = '#14635d';
  ctx.beginPath();
  ctx.moveTo(cx - r, cy + r * 1.1);
  ctx.quadraticCurveTo(cx - r * 1.02, cy - r * 0.85, cx, cy - r * 1.12);
  ctx.quadraticCurveTo(cx + r * 1.02, cy - r * 0.85, cx + r, cy + r * 1.1);
  ctx.quadraticCurveTo(cx, cy + r * 0.78, cx - r, cy + r * 1.1);
  ctx.fill();
  ctx.strokeStyle = '#2ee6c8';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // Hood + face
  ctx.fillStyle = '#0d4a45';
  ctx.beginPath(); ctx.arc(cx, cy - r * 0.42, r * 0.66, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath(); ctx.arc(cx + p.face * r * 0.08, cy - r * 0.36, r * 0.44, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#20303a';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + p.face * r * 0.1 + s * r * 0.18, cy - r * 0.4, r * 0.07, 0, 6.29);
    ctx.fill();
  }
  // Lantern in hand
  const lx = cx + p.face * r * 1.18, ly = cy + r * 0.42 + Math.sin(now * 5) * 2;
  ctx.strokeStyle = '#8a6a2c';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(cx + p.face * r * 0.6, cy + r * 0.25); ctx.lineTo(lx, ly - r * 0.42); ctx.stroke();
  ctx.fillStyle = '#3a2c10';
  roundRect(ctx, lx - r * 0.3, ly - r * 0.42, r * 0.6, r * 0.84, 3); ctx.fill();
  ctx.fillStyle = '#ffd166';
  roundRect(ctx, lx - r * 0.2, ly - r * 0.3, r * 0.4, r * 0.6, 3); ctx.fill();
  ctx.globalAlpha = 1;
}

function drawBanner(ctx, run) {
  const alpha = Math.min(1, run.bannerTimer / 0.5);
  ctx.globalAlpha = alpha;
  const w = 648, x = MAZE_BOX.x + 18, y = 30;
  ctx.fillStyle = 'rgba(7,10,22,0.9)';
  roundRect(ctx, x, y, w, 98, 14); ctx.fill();
  ctx.strokeStyle = run.biome.accent;
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, 98, 14); ctx.stroke();
  const titleSize = Math.min(34, Math.floor(610 / Math.max(10, run.banner.title.length * 0.62)));
  const subSize = Math.min(21, Math.floor(610 / Math.max(18, run.banner.sub.length * 0.52)));
  text(ctx, run.banner.title, x + w / 2, y + 34, titleSize, '#ffffff', 'center');
  text(ctx, run.banner.sub, x + w / 2, y + 72, subSize, '#c9d6ff', 'center', 'normal');
  ctx.globalAlpha = 1;
}

function drawPanel(ctx, run, campaign, now) {
  const b = run.biome;
  ctx.fillStyle = 'rgba(10,14,28,0.94)';
  roundRect(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16); ctx.fill();
  ctx.strokeStyle = b.accent;
  ctx.lineWidth = 2.5;
  roundRect(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16); ctx.stroke();
  const x = PANEL.x + 22, w = PANEL.w - 44;
  text(ctx, 'LANTERN LABYRINTH', x, PANEL.y + 32, 24, '#ffe28a', 'left');
  const levelTitle = run.mode === 'campaign'
    ? 'LEVEL ' + run.spec.n + ' / ' + TOTAL_LEVELS
    : run.modeLabel + ' ' + run.displayLevel;
  text(ctx, levelTitle, x, PANEL.y + 76, run.mode === 'campaign' ? 40 : 34, '#ffffff', 'left');
  text(ctx, b.name + '  ·  ' + run.maze.cols + '×' + run.maze.rows + ' maze', x, PANEL.y + 110, 19, b.glow, 'left', 'normal');
  text(ctx, run.spec.boss && !run.bossDefeated
    ? 'BOSS GATE · HP ' + run.boss.hp + '/' + run.boss.maxHp + ' · F flare'
    : '72 mazes · 12 biomes · 4 modes',
  x, PANEL.y + 134, 17, run.spec.boss && !run.bossDefeated ? '#ff8fa8' : '#8fa3cc', 'left');
  // Hearts
  for (let i = 0; i < run.maxHearts; i++) {
    drawHeart(ctx, x + 14 + i * 32, PANEL.y + 162, 13, i < run.hearts ? '#ff4d6d' : '#3a2a38');
  }
  text(ctx, 'SCORE ' + run.score.toLocaleString('en-US'), x + w, PANEL.y + 162, 24, '#ffffff', 'right');
  text(ctx, 'BEST ' + Math.max(campaign.high, run.score).toLocaleString('en-US'),
    x + w, PANEL.y + 186, 15, '#8fa3cc', 'right', 'normal');
  // Timer bar
  const frac = Math.max(0, run.timeLeft / run.timeLimit);
  ctx.fillStyle = '#1b2440';
  roundRect(ctx, x, PANEL.y + 200, w, 26, 8); ctx.fill();
  ctx.fillStyle = frac < 0.22 ? '#ff4d6d' : frac < 0.45 ? '#ffb020' : '#2ee6c8';
  if (frac > 0.01) { roundRect(ctx, x, PANEL.y + 200, w * frac, 26, 8); ctx.fill(); }
  text(ctx, '⏱ ' + Math.ceil(run.timeLeft) + 's', x + w / 2 + 1, PANEL.y + 215, 20, '#07101c', 'center');
  text(ctx, '⏱ ' + Math.ceil(run.timeLeft) + 's', x + w / 2, PANEL.y + 214, 20, '#ffffff', 'center');
  // Counters grid
  const rows = [
    ['🔑 Keys · 🚪 doors', run.keysGot + '/' + run.keys.length + ' · ' +
      run.doors.filter((d) => d.open).length + '/' + run.doors.length],
    ['💎 Gems', run.gemsGot + ' / ' + run.gems.length],
    ['💣 Bombs · ✨ flares', run.bombs + ' · ' + run.flares],
    ['👁 Wardens · 🔺 sentries', run.wardens.length + ' · ' + run.sentries.length],
    ['👻 Wraiths · 🌀 portals', run.wraiths.length + ' · ' + run.portals.length],
    ['🏺 Relics', run.relicsGot + ' / ' + TOTAL_RELICS],
    ['👣 Steps · wrong turns', run.steps + ' · ' + run.wrongTurns],
  ];
  rows.forEach(([label, value], i) => {
    const y = PANEL.y + 248 + i * 31;
    text(ctx, label, x, y, 19, '#c9d6ff', 'left', 'normal');
    text(ctx, value, x + w, y, 22, '#ffffff', 'right');
  });
  if (run.keysHeld.length) {
    text(ctx, 'Holding: ' + run.keysHeld.join(', ') + ' key', x, PANEL.y + 248 + rows.length * 31, 17, '#ffe28a', 'left');
  }
  drawMinimap(ctx, run, x, PANEL.y + 492, w, 112);
  text(ctx, 'MAP ' + exploredPercent(run) + '% explored — fills as you walk',
    x, PANEL.y + 622, 16, '#8fa3cc', 'left', 'normal');
  drawCampaignDots(ctx, run, campaign, x, PANEL.y + 646, w);
  text(ctx, 'WASD/click · Shift dash · F flare', x, PANEL.y + 706, 16, '#c9d6ff', 'left', 'normal');
  text(ctx, 'H compass · B bomb · L modes · P pause', x, PANEL.y + 732, 16, '#c9d6ff', 'left', 'normal');
}

function drawHeart(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.9);
  ctx.bezierCurveTo(cx - r * 1.5, cy - r * 0.1, cx - r * 0.7, cy - r * 1.2, cx, cy - r * 0.35);
  ctx.bezierCurveTo(cx + r * 0.7, cy - r * 1.2, cx + r * 1.5, cy - r * 0.1, cx, cy + r * 0.9);
  ctx.fill();
}

function drawMinimap(ctx, run, x, y, w, h) {
  ctx.fillStyle = '#070b18';
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = '#26314f';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 10); ctx.stroke();
  const cs = Math.min((w - 16) / run.maze.cols, (h - 16) / run.maze.rows);
  const ox = x + (w - cs * run.maze.cols) / 2;
  const oy = y + (h - cs * run.maze.rows) / 2;
  for (let cy = 0; cy < run.maze.rows; cy++) for (let cx = 0; cx < run.maze.cols; cx++) {
    if (!isExplored(run, cx, cy)) continue;
    ctx.fillStyle = run.biome.wallTop;
    ctx.fillRect(ox + cx * cs, oy + cy * cs, cs - 0.5, cs - 0.5);
  }
  const dot = (cell, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cell.x + 0.5) * cs, oy + (cell.y + 0.5) * cs, r || Math.max(3, cs * 0.42), 0, 6.29);
    ctx.fill();
  };
  if (isExplored(run, run.exit.x, run.exit.y)) dot(run.exit, '#ffe28a', Math.max(4, cs * 0.55));
  for (const k of run.keys) if (!k.taken && isExplored(run, k.x, k.y)) dot(k, k.color.hex);
  for (const d of run.doors) if (!d.open && isExplored(run, d.x, d.y)) dot(d, d.color.hex);
  dot(run.player, '#ffffff', Math.max(4, cs * 0.55));
  text(ctx, 'MINIMAP', x + 12, y + 16, 14, '#8fa3cc', 'left');
}

function drawCampaignDots(ctx, run, campaign, x, y, w) {
  const perRow = 24, gap = w / perRow;
  for (let i = 0; i < TOTAL_LEVELS; i++) {
    const cx = x + gap * (i % perRow) + gap / 2;
    const cy = y + Math.floor(i / perRow) * 17;
    const done = campaign.stars[i] > 0;
    const current = run.mode === 'campaign' && i + 1 === run.spec.n;
    ctx.fillStyle = current ? '#ffe28a' : done ? BIOMES[Math.floor(i / 6)].accent : '#2a3554';
    ctx.beginPath();
    ctx.arc(cx, cy, current ? 5.5 : 3.8, 0, 6.29);
    ctx.fill();
  }
}

function drawResult(ctx, run, campaign) {
  const r = run.result;
  ctx.fillStyle = 'rgba(4,6,14,0.52)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 660, h = 548, x = (VIEW_W - w) / 2, y = (VIEW_H - h) / 2;
  ctx.fillStyle = 'rgba(10,14,28,0.97)';
  roundRect(ctx, x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = r.won ? '#ffe28a' : '#ff4d6d';
  ctx.lineWidth = 3.5;
  roundRect(ctx, x, y, w, h, 20); ctx.stroke();
  text(ctx, r.won
    ? (run.mode === 'campaign' ? 'LEVEL ' + run.spec.n + ' / 72 CLEAR!' : run.modeLabel + ' ' + run.displayLevel + ' CLEAR!')
    : 'RUN OVER', VIEW_W / 2, y + 58, 42,
    r.won ? '#ffe28a' : '#ff7a95', 'center');
  text(ctx, r.reason + ' · ' + run.biome.name, VIEW_W / 2, y + 102, 20, '#c9d6ff', 'center', 'normal');
  if (r.won) {
    for (let i = 0; i < 3; i++) {
      drawStar(ctx, VIEW_W / 2 + (i - 1) * 86, y + 162, 34, i < r.stars ? '#ffd166' : '#33405f');
    }
  }
  const lines = [
    ['Time', r.timeUsed + 's  (par ' + run.spec.parTime + 's)'],
    ['Steps · wrong turns', run.steps + ' · ' + run.wrongTurns],
    ['Gems · keys', run.gemsGot + '/' + run.gems.length + ' · ' + run.keysGot + '/' + run.keys.length],
    ['Enemies dodged W·S·Wr', run.wardens.length + ' · ' + run.sentries.length + ' · ' + run.wraiths.length],
    ['Boss · relics', (run.spec.boss ? (r.bossDown ? 'Gatekeeper DOWN' : 'Gatekeeper alive') : 'no boss') +
      ' · ' + run.relicsGot + '/' + TOTAL_RELICS],
    ['Clear bonus', '+' + r.clearBonus],
    ['Time bonus', '+' + r.timeBonus],
    ['Hearts bonus', '+' + r.heartBonus],
    ['Level score', run.levelScore.toLocaleString('en-US')],
    ['Campaign score', run.score.toLocaleString('en-US') + '  ·  best ' + Math.max(campaign.high, run.score).toLocaleString('en-US')],
  ];
  lines.forEach(([label, value], i) => {
    const ly = y + 208 + i * 28;
    text(ctx, label, x + 56, ly, 19, '#8fa3cc', 'left', 'normal');
    text(ctx, value, x + w - 56, ly, 20, '#ffffff', 'right');
  });
  text(ctx, r.won
    ? (run.mode === 'campaign' && run.spec.n >= TOTAL_LEVELS
      ? 'ENTER — 72-maze campaign complete!'
      : run.mode === 'endless' ? 'ENTER — descend to floor ' + (run.floor + 1)
      : run.mode === 'time' ? 'ENTER — next time trial'
      : 'ENTER — next maze  ·  R — replay for 3 stars')
    : 'ENTER / R — try this maze again',
    VIEW_W / 2, y + h - 30, 19, '#2ee6c8', 'center');
}

function drawStar(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}

export function drawAtlas(ctx, campaign, selected, now) {
  ctx.fillStyle = '#070a14';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, 'LANTERN LABYRINTH', VIEW_W / 2, 40, 44, '#ffe28a', 'center');
  text(ctx, '72 MAZES · 12 BIOMES · 12 BOSS GATES · 18 RELICS · 3 ENEMY FAMILIES',
    VIEW_W / 2, 76, 22, '#c9d6ff', 'center');
  const totalStars = campaign.stars.reduce((a, s) => a + s, 0);
  text(ctx, 'Campaign score ' + campaign.score.toLocaleString('en-US') +
    '   ·   ★ ' + totalStars + ' / 216   ·   unlocked to level ' + campaign.unlocked + ' / 72',
    VIEW_W / 2, 106, 20, '#ffffff', 'center');
  // Four real modes, each with its own seed/score rules in main.js.
  const modes = [
    ['CAMPAIGN', '72 mazes', 'ENTER', '#ffe28a'],
    ['ENDLESS', '∞ floors', 'E', '#4dffd2'],
    ['DAILY', '365 mazes', 'Y', '#b388ff'],
    ['TIME ATTACK', '12 trials', 'T', '#ff8fa8'],
  ];
  modes.forEach(([name, count, key, color], i) => {
    const x = 68 + i * 292, y = 124, w = 268, h = 62;
    ctx.fillStyle = '#101830';
    roundRect(ctx, x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 3;
    roundRect(ctx, x, y, w, h, 14); ctx.stroke();
    text(ctx, name, x + 16, y + 24, name.length > 8 ? 19 : 22, color, 'left');
    text(ctx, count, x + w - 16, y + 24, 22, '#ffffff', 'right');
    text(ctx, 'press ' + key + ' / click', x + 18, y + 48, 15, '#8fa3cc', 'left', 'normal');
    if (name === 'ENDLESS') text(ctx, 'best floor ' + (campaign.endlessBest || 0), x + w - 18, y + 48, 15, '#8fa3cc', 'right', 'normal');
    if (name === 'TIME ATTACK') text(ctx, 'best ' + (campaign.timeBest || 0) + '/12', x + w - 18, y + 48, 15, '#8fa3cc', 'right', 'normal');
  });
  // All 72 campaign mazes on one screen: colour = biome, crown = boss gate.
  for (let n = 1; n <= TOTAL_LEVELS; n++) {
    const col = (n - 1) % 12, row = Math.floor((n - 1) / 12);
    const x = 68 + col * 96, y = 204 + row * 82, w = 88, h = 72;
    const spec = levelSpec(n);
    const biome = BIOMES[spec.biome];
    const locked = n > campaign.unlocked;
    ctx.fillStyle = locked ? '#12182a' : '#101830';
    roundRect(ctx, x, y, w, h, 11); ctx.fill();
    ctx.strokeStyle = n === selected ? '#ffe28a' : locked ? '#26314f' : biome.accent;
    ctx.lineWidth = n === selected ? 4 : 2.2;
    roundRect(ctx, x, y, w, h, 11); ctx.stroke();
    text(ctx, locked ? '🔒 ' + n : String(n), x + w / 2, y + 19, 23,
      locked ? '#5a6a8f' : '#ffffff', 'center');
    const stars = campaign.stars[n - 1] || 0;
    text(ctx, locked ? 'locked' : '★'.repeat(stars) + '☆'.repeat(3 - stars),
      x + w / 2, y + 43, 16, stars ? '#ffd166' : '#5a6a8f', 'center');
    if (!locked) {
      const marks = (spec.boss ? '👑' : '') + '🔑' + spec.doors +
        '👁' + spec.wardens + '🔺' + spec.sentries +
        (spec.wraiths ? '👻' + spec.wraiths : '') + (spec.relic ? '🏺' : '');
      text(ctx, marks, x + w / 2, y + 62, 11, '#9fb4dd', 'center', 'normal');
    }
  }
  text(ctx, 'Click a maze/mode · ← → + ENTER campaign · E endless · Y daily · T time attack',
    VIEW_W / 2, VIEW_H - 34, 19, '#8fa3cc', 'center', 'normal');
  text(ctx, 'In game: WASD/click move · Shift dash · F flare · B bomb · H compass · L modes',
    VIEW_W / 2, VIEW_H - 10, 16, '#66779e', 'center', 'normal');
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(4,6,14,0.7)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 30, 52, '#ffffff', 'center');
  text(ctx, 'P / ESC — resume · R — restart level · M — mute', VIEW_W / 2, VIEW_H / 2 + 24, 21, '#c9d6ff', 'center', 'normal');
}
