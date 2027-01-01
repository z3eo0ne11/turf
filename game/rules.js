// The rules of the turf war. Plain data in, plain data out: no screen, no saving, and the time is always passed in,
// so the same file can run on a server. Every change to the world goes through a function here.
//
// world = {
//   v, at,                          version, and the time the world is worked out up to
//   turf:      {player: MultiPolygon}   land claimed by loops; it never decays
//   landmarks: {id: {id, name, kind, p, half, owner, touchedAt, claim}}   owned ones only; the rest are neutral
//   log, seq                        what happened, oldest first
// }
// A landmark's claim is the 75 m circle it holds, minus anything taken since. It is kept apart from loop turf because it
// goes when the landmark goes. Times are milliseconds, points [longitude, latitude], clip is the polygon-clipping library.
import { flat, pointIn } from './geo.js';

export function createRules(C, clip) {
  const fresh = now => ({v:1, at:now, turf:{}, landmarks:{}, log:[], seq:0});
  const owned = (w, player) => Object.values(w.landmarks).filter(m => m.owner===player);
  const players = w => [...new Set([...Object.keys(w.turf), ...Object.values(w.landmarks).map(m => m.owner)])];

  // ---------- Shapes ----------
  const tidy = mp => mp.map(poly => poly.map(r => r.map(([x,y]) => [Math.round(x*1e7)/1e7, Math.round(y*1e7)/1e7])));
  function shape(op, a, ...rest) { // the library can fail on near-identical edges: try again on a 1 cm grid, else null
    try { return clip[op](a, ...rest); } catch { try { return clip[op](tidy(a), ...rest.map(tidy)); } catch { return null; } }
  }
  const minus = (a, b) => a.length ? shape('difference', a, b) ?? a : a;
  const area = mp => mp.length ? flat(mp[0][0][0]).multiArea(mp) : 0;
  function circle(p) {
    const g = flat(p), n = 48, r = [];
    for (let i=0;i<=n;i++) { const a = (i%n)*2*Math.PI/n; r.push(g.ll([Math.cos(a)*C.landmark.claimRadius, Math.sin(a)*C.landmark.claimRadius])); }
    return [[r]];
  }
  // All land a player holds: loops plus landmark claims.
  function turfOf(w, player) {
    const loops = w.turf[player] ?? [], claims = owned(w, player).map(m => m.claim).filter(c => c.length);
    return claims.length ? shape('union', loops.length ? loops : claims[0], ...claims) ?? loops : loops;
  }

  // ---------- Log ----------
  const brief = m => ({id:m.id, name:m.name});
  function report(w, e) {
    const entry = {n:++w.seq, t:w.at, ...e}; w.log.push(entry); if (w.log.length > C.log.max) w.log.splice(0, w.log.length-C.log.max);
    return entry;
  }

  // ---------- Landmarks ----------
  // Every landmark on the map: the owned ones, then the neutral ones from the places list.
  function landmarks(w, places) {
    const mine = Object.values(w.landmarks);
    return [...mine, ...places.filter(q => !w.landmarks[q.id] && !mine.some(m => flat(m.p).dist(m.p,q.p) < C.landmark.sameSpot)).map(q => ({...q, owner:null}))];
  }
  function takeLand(w, player, land) { // land now belongs to player; everyone else loses it
    for (const other of players(w)) if (other!==player) {
      if (w.turf[other]) w.turf[other] = minus(w.turf[other], land);
      for (const m of owned(w, other)) m.claim = minus(m.claim, land);
    }
  }
  function capture(w, player, q) {
    const from = w.landmarks[q.id]?.owner ?? null, claim = circle(q.p);
    const m = w.landmarks[q.id] = {id:q.id, name:q.name, kind:q.kind, p:q.p, half:q.half, owner:player, touchedAt:w.at, claim};
    takeLand(w, player, claim);
    return [report(w, {code:'captured', player, landmark:brief(m), from}), ...(from ? [report(w, {code:'lost', player:from, by:player, landmark:brief(m)})] : [])];
  }

  // ---------- Actions ----------
  // A player closed a valid loop. ring: first point repeated at the end. places: the landmarks that exist here.
  function claimLoop(w, player, ring, places, now) {
    w.at = Math.max(w.at, now);
    const own = w.turf[player] ?? [], inside = [[ring]];
    let next;
    try { next = own.length ? clip.union(own, [ring]) : clip.union([ring]); }
    catch { return {ok:false, events:[]}; }              // too tangled to work out: nothing changes
    const events = [], held = new Map(players(w).filter(o => o!==player).map(o => [o, area(turfOf(w,o))]));
    w.turf[player] = next; takeLand(w, player, inside);
    for (const q of landmarks(w, places)) if (q.owner!==player && pointIn(inside, q.p)) events.push(...capture(w, player, q));
    for (const [other, had] of held) { const lost = had-area(turfOf(w,other)); if (lost > 1) events.push(report(w, {code:'turfLost', player:other, by:player, area:Math.round(lost)})); }
    return {ok:true, events};
  }

  return {fresh, turfOf, area, landmarks, claimLoop};
}
