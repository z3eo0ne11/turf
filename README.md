# Turf

A GPS turf war set in Saudi Arabia. Walk a loop on a real map and everything inside is yours. Capture landmarks, link them into triangles to earn supplies, and visit them every 72 hours or lose them.

- `index.html`: the game, flat look
- `pbr/`: the same game with realistic materials
- `meadow/`: a bright spring look, drawn in code. Open `index.html?look=meadow`, or change the look on the Report screen
- `game/`: the rules and the screen code both pages share. `config.js` holds every number.

The site has no build step: GitHub Pages serves these files as they are.

## Tests

    npm install
    npm test                 # the rules
    npm run test:browser     # the real pages in a phone-size Chrome, with a made-up city

## Before merging to main

Set `build` to `'release'` in `game/config.js`. That hides Test mode.

Map data: OpenStreetMap contributors, through OpenFreeMap and Private.coffee's Overpass server. Textures: see `pbr/TEXTURES.md`.
