[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/xnightgarap-95jp/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/xnightgarap-95jp/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# Beamworks Yard — a physics sandbox

Build with timber beams, blocks, balls, wheels, ropes, pins, carts and a wrecking ball,
then press **Test** and watch the yard's own physics decide whether the build holds.
Four modes, each with its own goal:

- **Free Play** — build anything. No limits, no timer.
- **Span the Gap** — bridge the chasm so the cart rolls across.
- **Reach the Flag** — build a tower that holds the flag line for 3 s.
- **Guard the Lantern** — roof the lantern: debris falls from 2 s on, and it must stay
  on its pedestal for 10 s.

## Play

```sh
node serve.ts
# open http://localhost:8080
```

Mouse only: drag to place beams and ropes (they snap to joints and to a 20 px grid),
click to place blocks, balls, wheels, pins, carts and wreckers. Keys: `1–9` tools,
`F/S/L/U` modes, `Space` test / pause / build again, `P` pause, `C` clear, `G` snap,
`M` sound. Sounds are synthesized with WebAudio; nothing is downloaded.

## How it works

- `game/src/physics.js` — a verlet point-and-link solver: distance links, tension-only
  ropes, breakable beams, ground and beam collision, rolling friction.
- `game/src/world.js` — build tools, the four modes, their ground shapes and goals.
- `game/src/render.js` — canvas drawing: yard, toolbar, goal banner, win/lose panels.
- `game/src/input.js` — keyboard and pointer input, toolbar hit boxes.
- `game/src/shots.js` — the four staged screenshot scenes, built with the real tools
  at fixed coordinates and stepped a fixed number of steps.
- `game/src/audio.js` — synthesized clicks, thuds and chimes (no audio files).
- `game/src/config.js` — every tuning number, colour and layout constant.
- `game/src/random.js` — seeded RNG for the staged scenes; the live simulation uses
  no randomness, so the same build always behaves the same way.

## Screenshots

Staged with `?shot=…&seed=7`, real renders of the game's own code:

1. `1-bridge.jpg` — a truss bridge with the cart mid-span over the chasm.
2. `2-tower.jpg` — a truss tower holding the flag line.
3. `3-collapse.jpg` — a block tower struck by the wrecking ball, mid-collapse.
4. `4-freeplay.jpg` — an A-frame with a swinging ball, a cart and a block stack.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to
`/output` and writes `/output/dossier.json` with the vendored `vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see `LICENSE`.
