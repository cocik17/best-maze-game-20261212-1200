// config.js — v3 shape: 72 campaign mazes, 12 biomes, four playable modes.
export const VIEW_W = 1280;
export const VIEW_H = 800;
export const TOTAL_LEVELS = 72;
export const LEVELS_PER_BIOME = 6;
export const TOTAL_BIOMES = 12;
export const TIME_TRIALS = 12;
export const DAILY_MAZES = 365;
export const TOTAL_RELICS = 18;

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
  { name: 'Ashen Library',    wall: '#3d3428', wallTop: '#8a7550', floor: '#17130e', floorAlt: '#1e1912',
    glow: '#ffe6b0', accent: '#d9a441', fog: 'rgba(10,8,4,0.64)',   mote: '#fff0c8' },
  { name: 'Coral Catacombs',  wall: '#4d2030', wallTop: '#b84a68', floor: '#1c0d14', floorAlt: '#241119',
    glow: '#ffb3c8', accent: '#ff6b9a', fog: 'rgba(12,4,8,0.63)',   mote: '#ffd6e2' },
  { name: 'Storm Foundry',    wall: '#26324d', wallTop: '#5f7fb8', floor: '#0d1320', floorAlt: '#121a2a',
    glow: '#b8d4ff', accent: '#6ba8ff', fog: 'rgba(5,8,16,0.64)',   mote: '#dceaff' },
  { name: 'Moon Conservatory',wall: '#24402e', wallTop: '#5f9a6b', floor: '#0e1a12', floorAlt: '#132218',
    glow: '#d8ffc8', accent: '#8fe388', fog: 'rgba(5,12,7,0.62)',   mote: '#eaffdc' },
  { name: 'Obsidian Court',   wall: '#2b2138', wallTop: '#6b548f', floor: '#120d1a', floorAlt: '#181222',
    glow: '#e0c8ff', accent: '#b388ff', fog: 'rgba(8,5,14,0.66)',   mote: '#f0e2ff' },
  { name: 'Aurora Crown',     wall: '#173d3d', wallTop: '#3fa8a0', floor: '#081a1c', floorAlt: '#0d2426',
    glow: '#b8fff2', accent: '#4dffd2', fog: 'rgba(3,12,13,0.62)',  mote: '#dcfff8' },
];

export const KEY_COLORS = [
  { id: 'ruby',    name: 'Ruby',    hex: '#ff4d6d' },
  { id: 'amber',   name: 'Amber',   hex: '#ffb020' },
  { id: 'sapphire',name: 'Sapphire',hex: '#3fa9ff' },
  { id: 'violet',  name: 'Violet',  hex: '#b06bff' },
  { id: 'emerald', name: 'Emerald', hex: '#2ee66b' },
];

// Level n (1..72): twelve biomes, three enemy families, a Gatekeeper boss
// sealing every sixth maze, portal pairs from level 13 and 18 hidden relics.
export function levelSpec(n) {
  const level = Math.max(1, Math.min(TOTAL_LEVELS, n));
  const biome = Math.floor((level - 1) / LEVELS_PER_BIOME);
  const step = (level - 1) % LEVELS_PER_BIOME;
  const cols = Math.min(29, 13 + biome + (step >= 3 ? 2 : 0) + Math.floor(biome / 3));
  const rows = Math.min(18, 9 + Math.floor(biome * 0.75) + (step >= 4 ? 2 : 0));
  const boss = level % 6 === 0;
  return {
    n: level, biome, step, cols, rows, boss,
    bossHp: boss ? 3 + Math.floor(biome / 3) : 0,       // 12 bosses, HP 3..6
    doors: Math.min(1 + Math.floor((level - 1) / 12), 5),
    wardens: Math.min(Math.floor(level / 5), 7),
    sentries: level < 7 ? 0 : Math.min(1 + Math.floor((level - 7) / 9), 5),
    // Pale wraiths join at level 19. They phase through walls, materialise
    // with a warning ring, and only hurt while solid.
    wraiths: level < 19 ? 0 : Math.min(1 + Math.floor((level - 19) / 12), 4),
    portals: level >= 13 ? 1 : 0,
    relic: level % 4 === 0 ? 1 : 0,                     // levels 4,8,...,72
    traps: Math.min(16, 2 + Math.floor(level / 4)),
    gems: Math.min(28, 6 + Math.floor(level / 3)),
    bombs: 1 + Math.floor(level / 18),
    flares: boss ? 5 : 3,
    loops: Math.min(18, 3 + Math.floor(level / 5)),
    cracked: Math.min(8, Math.floor(level / 7)),
    timeLimit: Math.round(60 + cols * rows * 0.58),
    parTime: Math.round(32 + cols * rows * 0.31),
  };
}

export const SCORE = {
  gem: 100, key: 250, door: 300, trapHit: -150, wardenHit: -300, sentryHit: -250,
  wraithHit: -350, bossHit: -500, flareBoss: 600, bossDown: 2500, relic: 750,
  portal: 150, hint: -150, bombWall: 200, levelClear: 1000,
  secondLeft: 15, heartLeft: 250,
};

export function starsFor(timeUsed, parTime, heartsLeft) {
  if (timeUsed <= parTime && heartsLeft >= 3) return 3;
  if (timeUsed <= parTime * 1.7) return 2;
  return 1;
}
