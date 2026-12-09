# NEON PINBALL

An 8-bit 3D neon pinball game that runs in the browser. Built with plain
HTML/JS and [Three.js](https://threejs.org/) (no bundler) — the table is
rendered at low internal resolution with a bloom pass and upscaled with
`image-rendering: pixelated` for a chunky retro-3D look.

## Run it

```bash
npm install
npm start
```

Then open <http://localhost:3000> (set `PORT` in `.env` to change the port —
see `.env.example`).

## Controls

| Key     | Action                                                 |
| ------- | ------------------------------------------------------ |
| `SPACE` | Hold to charge the plunger, release to launch the ball |
| `←`     | Left flipper                                           |
| `→`     | Right flipper                                          |
| `M`     | Mute / unmute                                          |

## Scoring

- Pop bumpers: **100**
- Slingshots: **25**
- Drop targets: **500** each — light all five for a **2000** bonus
- 3 balls per game; hi-score is saved in `localStorage`

## Project layout

```
index.html        page + import map (three / three addons)
styles.css        neon HUD, overlay screens, pixelated canvas
server.js         dependency-free static server
src/physics.js    2D pinball physics (walls, bumpers, flippers, targets)
src/renderer.js   Three.js scene: neon table, bloom, low-res 8-bit render
src/audio.js      Web Audio square-wave sound effects
src/main.js       game state machine, input, scoring, main loop
```

## Dev tools

```bash
npm run lint      # eslint
npm run format    # prettier
```
