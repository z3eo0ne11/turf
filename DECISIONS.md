# Decisions

Choices made while building landmarks, supply lines and decay. The simplest option that kept the current game working won.

## Structure
- **The two pages share one script.** `index.html` and `pbr/index.html` had identical copies. Both now load `game/main.js`, so the live look and the PBR look get the same rules.
- **Existing saves stay where they are.** Turf and stats are still in `haboob-step1`, in the same format, so the old version can still read them. Everything new is in `haboob-rules-v1`.
- **Numbers.** All game numbers are in `game/config.js`. Purely visual settings (sun, textures, parallax) stay in `pbr/pbr.js`.
- **No new services that cost money, and no new library in the game.** The npm packages are for tests only.
