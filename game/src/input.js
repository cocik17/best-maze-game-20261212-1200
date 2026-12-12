// input.js — keyboard (WASD/arrows, Shift dash, B bomb, H hint) and mouse.
export function createInput(canvas, hooks) {
  const held = new Set();
  const input = { dir: null, dash: false };
  const KEY_DIRS = {
    ArrowUp: { x: 0, y: -1 }, KeyW: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 }, KeyS: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 }, KeyA: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 }, KeyD: { x: 1, y: 0 },
  };
  function refresh() {
    input.dir = null;
    for (const code of held) if (KEY_DIRS[code]) input.dir = KEY_DIRS[code];
    input.dash = held.has('ShiftLeft') || held.has('ShiftRight');
  }
  window.addEventListener('keydown', (event) => {
    if (KEY_DIRS[event.code] || event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    refresh();
    hooks.onKey(event.code);
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    refresh();
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    hooks.onClick(x, y);
  });
  return input;
}
