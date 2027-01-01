// The rules of the turf war. Plain data in, plain data out: no screen, no saving, and the time is always passed in,
// so the same file can run on a server. Every change to the world goes through a function here.
//
// world = { v, at, turf:{player: MultiPolygon} }
// Times are milliseconds. Points are [longitude, latitude]. clip is the polygon-clipping library.

export function createRules(C, clip) {
  const fresh = now => ({v:1, at:now, turf:{}});
  const turfOf = (w, player) => w.turf[player] ?? [];

  // A player closed a valid loop. ring: first point repeated at the end.
  function claimLoop(w, player, ring, now) {
    const own = w.turf[player] ?? [];
    let next;
    try { next = own.length ? clip.union(own, [ring]) : clip.union([ring]); }
    catch { return {ok:false, events:[]}; }              // too tangled to work out: nothing changes
    w.turf[player] = next;
    return {ok:true, events:[]};
  }

  return {fresh, turfOf, claimLoop};
}
