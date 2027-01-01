# Plan: landmarks, supply lines, decay

## What is here now
- `index.html` (live, flat look) and `pbr/index.html` (PBR look) hold the same inline script twice.
- Loop claiming, the GPS filter and the drawing code are mixed together. Turf is saved in `localStorage` under `haboob-step1`.
- There is no build step and no test suite. GitHub Pages serves the files as they are.

## Shape of the change
| File | Job | Touches the screen? |
|---|---|---|
| `game/config.js` | Every game number | no |
| `game/geo.js` | Flat-earth geometry | no |
| `game/loops.js` | When a trail becomes a loop | no |
| `game/movement.js` | GPS filter, speed limit, jump check | no |
| `game/places.js` | OpenStreetMap places: query, filter, cache | no |
| `game/rules.js` | Capture, claims, links, triangles, income, decay | no |
| `game/session.js` | One player's walk: joins the files above | no |
| `game/main.js` | Map, panel, sound, input (moved from the two pages) | yes |
| `game/hud.js`, `game/hud.css` | New markers, links, cards, log | yes |
| `game/testmode.js` | Simulated walking, rival, clock | yes |

Everything above `main.js` is plain data in, plain data out, with the time passed in. A server can import it unchanged.

## Steps, each tested and committed
0. Move the current logic into modules. Prove it behaves the same by replaying walks through the old and new code.
1. Landmarks
2. Supply lines
3. Decay
4. Movement check
5. Interface
6. Test mode
7. Whole-game check in a phone-size browser, then the report

## Not in this change
Multiplayer, traps, seasons, Haboob (the storm), alliances.
