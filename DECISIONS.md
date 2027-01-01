# Decisions

Choices made while building landmarks, supply lines and decay. The simplest option that kept the current game working won.

## Structure
- **The two pages share one script.** `index.html` and `pbr/index.html` had identical copies. Both now load `game/main.js`, so the live look and the PBR look get the same rules.
- **Existing saves stay where they are.** Turf and stats are still in `haboob-step1`, in the same format, so the old version can still read them. Everything new is in `haboob-rules-v1`.
- **Numbers.** All game numbers are in `game/config.js`. Purely visual settings (sun, textures, parallax) stay in `pbr/pbr.js`.
- **No new services that cost money, and no new library in the game.** The npm packages are for tests only.

## Landmarks
- **Source: Private.coffee's Overpass server, not overpass-api.de.** The main server's policy discourages apps and forbids commercial use. Private.coffee allows any project without a key. One request covers a 2 km square and is kept for 30 days.
- **Fallback: places already in the game's map tiles.** If the server is slow or down, parks, malls, museums and heritage sites are read from the tiles and replaced a day later. Tiles carry no `access` tag and no plazas, so this list is slightly weaker.
- **Refusal beats acceptance.** A place is refused if any tag or name marks it as a mosque, school, hospital, government, military, home or road, if it stands inside such grounds, or if it is within 40 m of a motorway or trunk road. Some good places will be lost; none of the forbidden kinds should get in.
- **Unnamed gardens are skipped** because most are private. Unnamed parks and plazas are kept.
- **Landmarks are at least 120 m apart.** Sights beat malls, markets, plazas and parks, in that order.
- **"Enclosing" means the landmark's centre is inside the loop.** Walking around the whole of a large park is not needed.
- **Distance to a landmark is measured to its bounding box**, not its centre. Otherwise nobody could get within 40 m of a mall without going deep inside it, where GPS fails.
- **The 75 m circle is stored apart from loop turf,** so it can be removed without touching loops. When captured, the circle also takes rival land under it.
- **Laps.** Inside your own turf the game draws no trail, so a neutral landmark in there could never be enclosed. Near one (200 m), your steps are tracked as a lap with the same loop rules. Laps only capture landmarks.
- **Looping a landmark you already own does not recharge it.** The brief says no remote recharge, and a loop can be far from the landmark.
- **The normal thumb stick claims turf as before but cannot capture, visit or link landmarks.** That would be remote play. Test mode can do everything.

## Supply lines
- **Rate: 1 supply per hour for every 1,000 m² of turf inside a triangle.** The brief gave no number. Change `supplies` in the config.
- **Income runs continuously,** not in hourly jumps. A triangle cut after 59 minutes still pays for 59 minutes, and nothing after that.
- **Distances between landmarks are centre to centre.** Only your own 40 m check uses the edge.
- **No link may cross any other link, a rival's included.** Running through a linked landmark, or on top of another link, also counts as crossing. Meeting at a shared landmark does not.
- **Rival links would block yours,** but the test rival never makes links.
- **Landmark claims count as your turf,** so a bare triangle earns a little from its three corners.
- **The whole loop outline can cut a line,** including the short closing piece between the last step and the trail.
- **Your own loops never cut your own lines.**

## Decay
- **Strength is never stored.** Only the time of the last visit is. Strength, time left and the exact moment of turning neutral are worked out from it.
- **A visit just before 72 hours saves it; at 72 hours it is too late** and the landmark must be captured again.
- **Recapturing starts at 100%** with a new 75 m claim.
- **Land the claim took from a rival does not return to them** when the landmark turns neutral. It becomes free land.
- **If the phone's clock is set back,** nothing is earned or lost until it catches up. A player can still cheat by changing the clock; only a server can fix that.

## Movement check
- **The limit is now exactly 15 km/h.** It was 4.2 m/s (15.12 km/h).
- **Two speed sources.** The phone's own speed reading is used as it is. Speed worked out from positions allows for half the GPS error, so from positions alone the pause starts around 16 to 17 km/h. This stops false alarms while walking. No error is forgiven while paused; otherwise claiming flickered on and off near the limit.
- **Jumps.** Anything over 200 km/h is thrown away and never counts as movement, a visit or a claim. If the GPS then stays at the new spot for 10 seconds, the old spot was the mistake: the game moves there, drops the open trail and does not count the distance.
- **While paused nothing counts:** no trail, no capture, no recharge, no linking.
- **Step data: not used, because browsers do not offer it.** Web pages have no step counter on iPhone or Android. Motion sensors could only guess steps and would need another permission prompt. A native app could pass steps into `session.fix()` later.

## Interface
- **Losses stay marked until you open the log.** If anything was lost while the game was closed, the log opens by itself as "While you were away".
- **Turf inside a working triangle is brighter** than the rest of the triangle, so you can see which land earns.
- **Lines show faintly through buildings,** like the trail does in the PBR look.
- **Landmark names come from OpenStreetMap and are only ever shown as text,** so a name cannot inject code.
- **The Report screen also lists landmarks, lines and supplies.** It still contains no location and no place names.

## Test mode
- **"Dev build" is a setting,** because the site has no build step: `build: 'dev'` in `game/config.js`. In a release build the button never appears and the file is never downloaded. It is on in this branch so it can be tried on a phone.
- **Test mode has its own save and its own clock.** It cannot touch real turf or stats. "Start the test over" erases only the test save.
- **Simulated walking sends real-looking GPS fixes** through the same filter as the phone's GPS. Time runs 10 times faster while walking, so 5 km/h crosses the screen quickly but still counts as 5 km/h.
- **The rival walks its loop on screen** and the loop must close under the same rules as yours. It can take turf, landmarks and lines. It never links landmarks.
- **Skipping the clock also ends an open trail,** because trails last 30 minutes.
- **The six test landmarks are made up.** They exist so everything can be tried anywhere, even where OpenStreetMap has nothing nearby.

## Meadow look (added on request, after the brief)
- **Inspired by a screenshot of another studio's game, not copied from it.** The open field, low camera, sky, pale tracks and light beams are common to the genre. The cliffs (Tuwaiq), palms, grass, clouds and markers are original and drawn in code. No characters, icons, text or images were reused.
- **It is a choice, not the new default,** because the brief said to keep current visuals. `?look=meadow` opens it, and the Report screen has a button that remembers your choice.
- **Buildings become darker patches of planting** so the horizon stays open. Streets stay where they are, so loops work the same.
- **The white ring around the walker is 40 m,** the real distance for recharging and linking.
