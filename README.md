# Lantern Labyrinth

[![Best Maze Game](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![Rank](https://make.fun/badge/best-maze-game-20261212-1200/cocik17/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![Reward](https://make.fun/badge/best-maze-game-20261212-1200/cocik17/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

Referral: [ydyxtegc](https://make.fun/r/ydyxtegc)

A lantern-lit maze campaign for the [best-maze-game-20261212-1200](https://make.fun/bounty/best-maze-game-20261212-1200)
bounty on make.fun. **72 mazes across 12 biomes, 12 boss gates, 18 relics and
four modes** — Campaign, Endless Descent (∞ floors), Daily Maze (365 dated
mazes) and Time Attack (12 trials). Every maze is timed and counted: steps,
wrong turns, gems, keys, doors, hearts, bombs, flares, relics and score all
sit on the HUD, and the minimap fills in as you walk. Three enemy families
hunt you: purple hooded **wardens** that patrol and chase, crimson armoured
**sentries** that fire bolts down watched corridors, and pale **wraiths** that
phase through walls before solidifying. Every sixth maze is sealed by a
crowned **Gatekeeper boss** that must be burned down with lantern flares.

## How to play

```sh
node serve.ts
# open http://localhost:8080
```

| Control | Action |
| --- | --- |
| WASD / arrows | Move |
| Mouse click | Pathfind to a corridor |
| Shift | Dash |
| B | Bomb a cracked wall into a shortcut |
| F | Lantern flare — burn/stun a Gatekeeper, freeze nearby enemies |
| H | Compass hint (shows the route, −150 score) |
| E / Y / T | From atlas: Endless / Daily / Time Attack |
| P / Esc | Pause |
| L | Back to the mode atlas |
| R | Restart level |
| M | Mute |

## The rules that make wrong turns cost

- Colored keys open matching barred doors — up to 5 key/door pairs per maze,
  each key hidden off the direct line in a side passage.
- Spike traps cost a heart and 5 seconds. Hooded wardens patrol, then chase
  when they catch your scent; being caught knocks you back to the entrance.
- Sentries never leave their corridor, but their red gaze reaches four cells
  and their bolt flies straight and fast — break the line or dash through.
- Wraiths drift through walls while translucent, then turn solid inside a
  red warning ring. Portal pairs fold distant corridors together from
  level 13, and 18 named relics hide in every fourth maze.
- Every sixth maze ends at a Gatekeeper boss (HP 3–6). The EXIT stays sealed
  until close-range lantern flares drive it off.
- The clock always runs. Clear fast with hearts intact for 3 stars; time and
  hearts left convert to bonus score.
- Mazes grow from 13×9 to 29×18 across 12 biomes. The atlas shows all 72
  mazes, stars, locks, boss crowns, relics and enemy counts at once.

## Sound

All sound is synthesised live with WebAudio — footsteps, gems, keys, doors,
traps, wardens, sentry bolts, wraiths, portals, relics, flares, Gatekeeper
roars, bombs and the clear/lose stings. No audio files, no network.

## Structure

- `game/index.html` — the page and canvas
- `game/src/config.js` — 72-level campaign, 12 biome palettes, modes, scoring
- `game/src/maze.js` — seeded maze generation and BFS pathfinding
- `game/src/world.js` — keys/doors/portals/relics, three enemy families, boss rules
- `game/src/render.js` — maze, lantern glow, HUD panel, minimap, mode atlas
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — procedural WebAudio sound
- `game/src/main.js` — campaign/mode state, game loop, screenshot scenes
- `main.ts` — copies `game/` + `screenshots/` to `/output`, writes the dossier
