# Lantern Labyrinth

[![Best Maze Game](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![Rank](https://make.fun/badge/best-maze-game-20261212-1200/cocik17/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![Reward](https://make.fun/badge/best-maze-game-20261212-1200/cocik17/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

Referral: [ydyxtegc](https://make.fun/r/ydyxtegc)

A lantern-lit maze campaign for the [best-maze-game-20261212-1200](https://make.fun/bounty/best-maze-game-20261212-1200)
bounty on make.fun. **36 mazes across 6 biomes** — Ember Caves, Verdant Hollow,
Frost Vault, Sunken Temple, Void Observatory and Crystal Deep. Every maze is
timed and counted: steps, wrong turns, gems, keys, doors, hearts and score all
sit on the HUD, and the minimap fills in as you walk. Two enemy families hunt
you: purple hooded **wardens** that patrol and chase, and crimson armoured
**sentries** (from level 7) that walk one straight corridor, watch it with a
red gaze, and fire a bolt down the lane when you cross it.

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
| H | Compass hint (shows the route, −150 score) |
| P / Esc | Pause |
| L | Back to the level atlas |
| R | Restart level |
| M | Mute |

## The rules that make wrong turns cost

- Colored keys open matching barred doors — up to 4 key/door pairs per maze,
  each key hidden off the direct line in a side passage.
- Spike traps cost a heart and 5 seconds. Hooded wardens patrol, then chase
  when they catch your scent; being caught knocks you back to the entrance.
- Sentries never leave their corridor, but their red gaze reaches four cells
  and their bolt flies straight and fast — break the line or dash through.
  The level atlas shows keys, wardens and sentries waiting in every maze,
  with stars and locks per level.
- The clock always runs. Clear fast with hearts intact for 3 stars; time and
  hearts left convert to bonus score.
- Mazes grow from 13×9 to 25×16, with more wardens (up to 6), traps, doors
  and cracked walls as the campaign deepens.

## Sound

All sound is synthesised live with WebAudio — footsteps, gems, keys, doors,
traps, wardens, bombs and the clear/lose stings. No audio files, no network.

## Structure

- `game/index.html` — the page and canvas
- `game/src/config.js` — 36-level campaign shape, 6 biome palettes, scoring
- `game/src/maze.js` — seeded maze generation and BFS pathfinding
- `game/src/world.js` — keys/doors/traps/wardens placement, movement, rules
- `game/src/render.js` — maze, lantern glow, HUD panel, minimap, screens
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — procedural WebAudio sound
- `game/src/main.js` — campaign state, game loop, screenshot scenes
- `main.ts` — copies `game/` + `screenshots/` to `/output`, writes the dossier
