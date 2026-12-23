# snapsnap

A small browser game built with plain HTML, CSS, and JavaScript.

## Run it

Open [index.html](/Users/andrewegelhof/Documents/New project/index.html) in a browser, or serve the folder with any static file server.

## Goal

Catch 5 squirrels before the 60 second round ends while a second corgi loops in front of you and knocks you off your line.

## Controls

- `WASD` or arrow keys move the player corgi
- Drag on the canvas to steer on touch screens
- `Space` or `Enter` starts or restarts the round

## First-dog edition (3D, in progress)

The same chase from Murphy's eye level, in [fp/](fp/). It uses ES modules, so it needs a static file server and will not open from `file://`:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/fp/>. WASD runs, the mouse looks, `Space` jumps, click snaps, `Esc` pauses. A catch needs both: jump, then snap in the air, within 1 m of the squirrel. Einstein spins on the spot between you and the squirrel, shifting only when you leave him behind; bump into him and you stumble, or jump over him.

Tuning values are in `CONFIG` at the top of [fp/sim.js](fp/sim.js). There is nothing to install or build. With Node 22 or later, from `fp/`:

- `npm test` runs the rules and input tests
- `npm run bot` plays simulated rounds and prints win rates, for comparing tuning changes

Three.js 0.188.0 is vendored in `fp/vendor/` under its own MIT license.
