# Champion Biker

A Supercross and motocross racing game that runs in the browser. Race five AI riders on three stadium tracks and one outdoor course, on four bike classes, in single races, a four-round championship or a one-lap time trial against the clock for bronze, silver and gold.

Play it at **https://championbiker.palasharma.com** (keyboard, gamepad or touch). Pushes to `main` deploy automatically.

Anonymous play analytics (visits, races started / finished / left, tracks, bikes) go to `api/track.js`. The dashboard in `dashboard/` is a separate, login-protected Vercel project at stats.palasharma.com.

Built with [three.js](https://threejs.org) and [Rapier](https://rapier.rs) physics, loaded from a CDN, so there is no build step.

## Run it

```bash
python3 tools/serve.py 8765 .
```

Then open http://localhost:8765.

## Controls

| Key | Action |
|---|---|
| W | Throttle |
| S / Space | Brake |
| A / D | Steer |
| ↑ / ↓ | Lean forward / back |
| R | Reset the bike |
| C | Camera |
| M | Mute |
| Esc | Pause |
| Q | Back to the menu |

A gamepad works too: RT/LT for throttle and brake, left stick to steer, right stick to lean.

## Layout

- `src/` game code: physics, AI, tracks, venues, menu, music
- `assets/` models, audio, the sky photo (`sky/`) and scanned ground textures (`tex/`) used by the game
- `tripo/` source models the game assets were made from
- `tools/` dev server, model processing and AI training scripts
- `PLAN.md` design plan and progress log

## Credits

Sky and ground scans are CC0 from [Poly Haven](https://polyhaven.com): Kloofendal 48d Partly Cloudy (Pure Sky), Dirt Aerial 02, Sand 01 and Sparse Grass. The textures were converted to WebP.
