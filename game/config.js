// Every game number lives here. Change it here only.
export const CONFIG = {
  build: 'dev',                 // 'dev' shows Test mode on the start screen. Set to 'release' before merging to main.

  loop: {                       // claiming turf by walking a loop
    minStep: 4,                 // metres between trail points
    snap: 12,                   // metres: this close to your old trail counts as closed
    minWalk: 80,                // metres walked before a loop may close
    minArea: 500,               // m²: smaller loops are GPS noise
    minWidth: 12,               // metres: average width, stops walking there-and-back from counting
    trailMinutes: 30            // open trail lifetime
  },

  move: {                       // GPS and speed
    maxSpeedKmh: 15,            // above this, claiming pauses
    errorShare: 0.5,            // part of the GPS error forgiven when measuring speed from positions
    errorSharePaused: 0,        // none is forgiven while paused, so claiming does not flicker near the limit
    oddFixes: 3,                // fast fixes in a row before it counts as really moving fast
    windowSeconds: 6,           // speed is measured over this long
    slowSeconds: 5,             // walking speed for this long ends the pause
    maxAccuracy: 35,            // metres: worse fixes are ignored
    impossibleKmh: 200,         // faster than this is a GPS jump and is thrown away
    drift: 3,                   // m² a second: how quickly the smoothing trusts new fixes
    settleFixes: 5,             // but this many fixes in a row that agree with each other...
    settleSeconds: 10,          // ...for this long mean the old spot was the wrong one
    freshSeconds: 30            // a position older than this cannot be used to link
  },

  demo: {
    speed: 14,                  // m/s for the thumb stick
    start: [46.5752, 24.7357]   // near At-Turaif, Diriyah
  },

  landmark: {
    claimRadius: 75,            // metres claimed around a captured landmark
    claimPoints: 48,            // corners of the polygon that stands in for the circle
    visitRadius: 40,            // metres: close enough to recharge it or to link from it
    decayHours: 72,             // 100% to 0%
    lapRange: 200,              // metres: inside your own turf, laps are tracked this close to a neutral landmark
    sameSpot: 40                // metres: two entries this close are the same place
  },

  link: {
    maxLength: 1500,            // metres between two linked landmarks
    maxPerLandmark: 3,
    touch: 0.5                  // metres: lines this close count as touching
  },

  supplies: { per1000m2PerHour: 1 }, // your turf inside an active triangle

  places: {                     // landmarks from OpenStreetMap
    endpoint: 'https://overpass.private.coffee/api/interpreter',
    timeoutSeconds: 20,         // for the server; the phone waits 5 seconds longer
    cellDegrees: 0.02,          // about 2 km squares, one request each
    marginMetres: 1500,         // also load this far past the square, so every possible link target is known
    cacheDays: 30,
    fallbackCacheDays: 1,       // places read from the map tiles are replaced sooner
    maxCells: 12,               // squares kept on the phone
    retrySeconds: 60,
    spacing: 120,               // metres between landmarks
    perCell: 60,
    maxSize: 1500,              // metres: skip places bigger than this
    roadGap: 40                 // metres kept clear of motorways and trunk roads
  },

  log: {
    max: 100,                   // entries kept
    minTurf: 1,                 // m²: smaller turf losses are not reported
    minIncome: 0.05,            // an hour: smaller income drops are not reported
    minRecharge: 0.01           // smaller recharges are not announced
  },

  hud: {
    markers: 40,                // nearest landmarks drawn
    nameWithin: 450,            // metres: farther ones show no name
    hintWithin: 120,            // metres: the panel mentions a landmark you could capture
    toastSeconds: 8
  },

  test: {                       // dev builds only
    walk: { kmh: 5, warp: 10 }, // warp: simulated seconds per real second
    drive: { kmh: 40, warp: 2 },
    fixEveryMs: 100,
    accuracy: 5,
    jumpMetres: 3000,
    rivalSpeed: 14,             // m/s on screen
    sample: [                   // made-up landmarks: name, kind, metres east and north of you
      ['Test Park', 'park', 0, 320], ['Test Mall', 'mall', -280, -160], ['Test Museum', 'landmark', 280, -160],  // a triangle
      ['Test Plaza', 'plaza', 0, 0],                                    // in its middle, for overlapping triangles
      ['Test Market', 'market', 620, 100],                              // to the side, for crossing lines
      ['Test Fort (too far to link)', 'landmark', 0, -1800]
    ],
    lineRing: 18,               // metres: size of the rival's loop across a line
    turfRing: 25,               // and over the edge of your turf
    captureRing: 45,            // metres: size of the automatic lap around a landmark
    skipHours: [1, 24, 72]
  }
};
