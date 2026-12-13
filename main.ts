// main.ts — packaging step for the v3 entry (72 mazes, bosses, four modes): mirror the
// playable game and its four screenshots into the output folder, then let the
// kit library describe them in dossier.json. MAKEFUN_OUTPUT_DIR lets the same
// script run locally where /output does not exist.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const here = new URL('.', import.meta.url).pathname;
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(outDir, { recursive: true });
// Clear the contents only — never remove the output directory itself.
for (const entry of readdirSync(outDir)) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log('Lantern Labyrinth v3 packaged: 72-maze game + 4 screenshots in place, ' +
  'dossier.json is ' + dossier.length + ' bytes');
