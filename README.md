# ACCRETION

**A search with no end.** You are a Surveyor in an endless megastructure, searching for the sky.
This is like 110% vibecoded btw. im a piece of shit.

## ▶ [PLAY IN YOUR BROWSER](https://tombcat66.github.io/Accretion-Blame-inspired-procedural-megastructure-game/))

No install or download. It needs a browser with WebGL2: current Chrome, Edge, Firefox or Safari. A dedicated graphics card helps a lot.

---

The city is not stored anywhere. An Architect grows it around you as you move. Builder agents extend a single persistent structure outward to about 5 km in every direction. Halls, cathedrals, wells, kilometre-deep abysses and titan-scale expanses are carved out of solid mass and joined by galleries and shafts. Once a space stops growing, it fills in with pillars, megablocks, buttresses, spans, ledges, stairs, walkways, settlements and pipes. Each piece is anchored to the structure around it.

## Controls

| Input | Action |
|---|---|
| WASD / Mouse | Move / look |
| Shift | Sprint |
| Space | Jump, double jump in the air, kick off walls |
| C / Ctrl | Slide when running (keeps your speed), crouch |
| Q / Middle mouse | Grappling hook, 420 m (press again or Space to release) |
| Run along a wall in the air | Wall-run |
| W into a wall in the air | Climb (E to grab or let go anywhere) |
| Run or climb into a ledge | Vault |
| Hold left mouse | Charge the cutter; release to bore a 600 m tunnel |
| Right mouse / F | Strike |
| Tab · G · [ ] · \ · M · H | Style · quality · resolution · auto-resolution · mute · help |

Breaking the city raises disturbance, and the city answers.

## Source

`index.html` is the complete game in one file. The readable sources are in `src/`:

| File | Contents |
|---|---|
| `growth_worker.js` | The Architect: growth-front world generator, runs in a Web Worker |
| `city.js` | Main-thread world queries and collision |
| `world_common.js` | Shared shape maths |
| `shaders.js` | WebGL2 raymarcher and post-processing |
| `game.js` | Movement, weapons, creatures, HUD |
| `shell.html` | Page layout |

After editing, run `python3 src/build.py` to rebuild `index.html`.

## License

MIT. Free to use, modify and share, as long as the copyright notice in [LICENSE](LICENSE) is kept.
