// config.js — campaign shape: 36 levels across 6 biomes, palettes, tuning.
export const VIEW_W = 1280;
export const VIEW_H = 800;
export const TOTAL_LEVELS = 36;
export const LEVELS_PER_BIOME = 6;

export const BIOMES = [
  { name: 'Ember Caves',      wall: '#4a2418', wallTop: '#8a4a26', floor: '#1c110b', floorAlt: '#241610',
    glow: '#ffb347', accent: '#ff7847', fog: 'rgba(12,5,2,0.62)',  mote: '#ffcf8a' },
  { name: 'Verdant Hollow',   wall: '#173d24', wallTop: '#2e7d46', floor: '#0a1a10', floorAlt: '#0e2214',
    glow: '#b8ff9e', accent: '#57d977', fog: 'rgba(3,14,6,0.62)',   mote: '#d6ffb8' },
  { name: 'Frost Vault',      wall: '#1d3557', wallTop: '#4a7fb8', floor: '#0b1626', floorAlt: '#0f1e33',
    glow: '#aee6ff', accent: '#5cc8ff', fog: 'rgba(4,10,22,0.62)',  mote: '#e3f6ff' },
  { name: 'Sunken Temple',    wall: '#4d3a12', wallTop: '#a37c2c', floor: '#1a1408', floorAlt: '#221a0c',
    glow: '#ffe28a', accent: '#ffc94d', fog: 'rgba(14,10,2,0.62)',  mote: '#fff0b8' },
  { name: 'Void Observatory', wall: '#2c1a4d', wallTop: '#5f3fa8', floor: '#120a24', floorAlt: '#180f30',
    glow: '#d9b8ff', accent: '#a86bff', fog: 'rgba(8,3,18,0.64)',   mote: '#ecd9ff' },
  { name: 'Crystal Deep',     wall: '#0f3d3a', wallTop: '#1f8a80', floor: '#071c1a', floorAlt: '#0a2622',
    glow: '#9effe8', accent: '#2ee6c8', fog: 'rgba(2,14,12,0.62)',  mote: '#c8fff2' },
];

export const KEY_COLORS = [
  { id: 'ruby',    name: 'Ruby',    hex: '#ff4d6d' },
  { id: 'amber',   name: 'Amber',   hex: '#ffb020' },
  { id: 'sapphire',name: 'Sapphire',hex: '#3fa9ff' },
  { id: 'violet',  name: 'Violet',  hex: '#b06bff' },
];

// Level n (1..36): maze grows, then wardens/traps/doors stack up inside each biome.
export function levelSpec(n) {
  const biome = Math.floor((n - 1) / LEVELS_PER_BIOME);
  const step = (n - 1) % LEVELS_PER_BIOME;              // 0..5 inside the biome
  const cols = 13 + biome * 2 + (step >= 3 ? 2 : 0);    // 13 .. 25
  const rows = 9 + biome + (step >= 4 ? 2 : 0);         // 9 .. 16
  return {
    n, biome, step, cols, rows,
    doors: Math.min(1 + Math.floor((n - 1) / 6), 4),    // 1 colored key+door, up to 4
    wardens: Math.min(Math.floor(n / 4), 5),            // hooded chasers, purple
    // Crimson sentries join from level 7: straight-line patrols that watch a
    // corridor and fire a bolt down it when the lantern crosses their gaze.
    sentries: n < 7 ? 0 : Math.min(1 + Math.floor((n - 7) / 6), 4),
    traps: 2 + Math.floor(n / 3),                       // spike traps
    gems: 6 + Math.floor(n / 2),
    bombs: 1 + Math.floor(n / 12),
    loops: 3 + Math.floor(n / 4),                       // extra openings: route choices
    cracked: Math.floor(n / 5),                         // bombable cracked walls
    timeLimit: Math.round(55 + cols * rows * 0.55),     // seconds on the clock
    parTime: Math.round(30 + cols * rows * 0.30),       // 3-star pace
  };
}

export const SCORE = {
  gem: 100, key: 250, door: 300, trapHit: -150, wardenHit: -300, sentryHit: -250,
  hint: -150, bombWall: 200, levelClear: 1000, secondLeft: 15, heartLeft: 250,
};

export function starsFor(timeUsed, parTime, heartsLeft) {
  if (timeUsed <= parTime && heartsLeft >= 3) return 3;
  if (timeUsed <= parTime * 1.7) return 2;
  return 1;
}
