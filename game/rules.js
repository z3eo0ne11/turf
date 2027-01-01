// The rules of the turf war. Plain data in, plain data out: no screen, no saving, and the time is always passed in,
// so the same file can run on a server. Every change to the world goes through a function here.
//
// world = {
//   v, at,                          version, and the time the world is worked out up to
//   turf:      {player: MultiPolygon}   land claimed by loops; it never decays
//   landmarks: {id: {id, name, kind, p, half, owner, touchedAt, claim}}   owned ones only; the rest are neutral
//   links:     [{a, b, owner, at}]      supply lines between two landmark ids
//   supplies:  {player: number}         earned up to `at`
//   rate:      {player: number}         supplies per hour, worked out again after every change
//   log, seq                            what happened, oldest first
// }
// A landmark's claim is the 75 m circle it holds, minus anything taken since. It is kept apart from loop turf because it
// goes when the landmark goes. Times are milliseconds, points [longitude, latitude], clip is the polygon-clipping library.
import { flat, pointIn } from './geo.js';

export function createRules(C, clip) {
  const HOUR = 3600e3;
  const fresh = now => ({v:1, at:now, turf:{}, landmarks:{}, links:[], supplies:{}, rate:{}, log:[], seq:0});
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
    const g = flat(p), n = C.landmark.claimPoints, r = [];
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
    const from = w.landmarks[q.id]?.owner ?? null, claim = circle(q.p), links = from ? dropLinks(w, q.id) : 0;
    const m = w.landmarks[q.id] = {id:q.id, name:q.name, kind:q.kind, p:q.p, half:q.half, owner:player, touchedAt:w.at, claim};
    takeLand(w, player, claim);
    return [report(w, {code:'captured', player, landmark:brief(m), from}), ...(from ? [report(w, {code:'lost', player:from, by:player, landmark:brief(m), links})] : [])];
  }

  // ---------- Supply lines ----------
  const nameOf = (w, id) => w.landmarks[id]?.name ?? id;
  const linksOf = (w, id) => w.links.filter(l => l.a===id || l.b===id);
  function dropLinks(w, id) { const n = w.links.length; w.links = w.links.filter(l => l.a!==id && l.b!==id); return n-w.links.length; }

  // Do segments ab and cd touch? All in metres.
  function touch(a, b, c, d) {
    const eps = C.link.touch, r=[b[0]-a[0],b[1]-a[1]], s=[d[0]-c[0],d[1]-c[1]], k=r[0]*s[1]-r[1]*s[0];
    const gap = (p, u, v) => { const x=v[0]-u[0], y=v[1]-u[1], t=Math.max(0,Math.min(1,((p[0]-u[0])*x+(p[1]-u[1])*y)/(x*x+y*y || 1))); return Math.hypot(p[0]-u[0]-t*x, p[1]-u[1]-t*y); };
    if (Math.abs(k) > 1e-9) { const t=((c[0]-a[0])*s[1]-(c[1]-a[1])*s[0])/k, u=((c[0]-a[0])*r[1]-(c[1]-a[1])*r[0])/k; if (t>=0 && t<=1 && u>=0 && u<=1) return true; }
    return Math.min(gap(a,c,d), gap(b,c,d), gap(c,a,b), gap(d,a,b)) < eps;
  }
  function crosses(w, a, b) { // would a link a-b cross an existing one? Meeting at a shared landmark is fine, lying on top of each other is not.
    const g = flat(a.p), A=g.xy(a.p), B=g.xy(b.p);
    return w.links.some(l => {
      const c = w.landmarks[l.a], d = w.landmarks[l.b], P=g.xy(c.p), Q=g.xy(d.p);
      const shared = l.a===a.id || l.a===b.id ? P : l.b===a.id || l.b===b.id ? Q : null;
      if (!shared) return touch(A,B,P,Q);
      const mine = shared===P ? (l.a===a.id ? B : A) : (l.b===a.id ? B : A), other = shared===P ? Q : P;
      return touch(shared,mine,other,other) || touch(shared,other,mine,mine);
    });
  }
  const gapTo = (m, p) => { const [x,y] = flat(m.p).xy(p), [hx,hy] = m.half ?? [0,0]; return Math.hypot(Math.max(0,Math.abs(x)-hx), Math.max(0,Math.abs(y)-hy)); };
  // Why player, standing at p, cannot link a to b. null: they can.
  function whyNot(w, player, aId, bId, p) {
    const a = w.landmarks[aId], b = w.landmarks[bId];
    if (a?.owner!==player || b?.owner!==player || aId===bId) return 'notYours';
    if (!p || gapTo(a,p) > C.landmark.visitRadius) return 'notThere';
    if (w.links.some(l => (l.a===aId && l.b===bId) || (l.a===bId && l.b===aId))) return 'linked';
    if (linksOf(w,aId).length >= C.link.maxPerLandmark) return 'fullHere';
    if (linksOf(w,bId).length >= C.link.maxPerLandmark) return 'fullThere';
    if (flat(a.p).dist(a.p,b.p) > C.link.maxLength) return 'tooFar';
    if (crosses(w,a,b)) return 'crosses';
    return null;
  }
  // Every other landmark the player owns, nearest first, and why it can or cannot be linked from aId.
  function linkOptions(w, player, aId, p) {
    const a = w.landmarks[aId]; if (a?.owner!==player) return [];
    return owned(w,player).filter(m => m.id!==aId).map(m => ({id:m.id, name:m.name, metres:Math.round(flat(a.p).dist(a.p,m.p)), why:whyNot(w,player,aId,m.id,p)})).sort((x,y) => x.metres-y.metres);
  }

  // ---------- Triangles and supplies ----------
  function triangles(w, player) {
    const next = {}; for (const l of w.links) if (l.owner===player) { (next[l.a] ??= new Set()).add(l.b); (next[l.b] ??= new Set()).add(l.a); }
    const found = [];
    for (const a of Object.keys(next)) for (const b of next[a]) if (a < b) for (const c of next[b]) if (b < c && next[a].has(c)) found.push([a,b,c]);
    return found.map(ids => ({ids, names:ids.map(i => nameOf(w,i)), ring:[...ids,ids[0]].map(i => w.landmarks[i].p)}));
  }
  // The land that earns: the player's turf inside any of their triangles. Joining the triangles first means overlaps count once.
  function paying(w, player) {
    const t = triangles(w, player); if (!t.length) return [];
    const inside = shape('union', ...t.map(q => [[q.ring]])), land = turfOf(w, player);
    return inside && land.length ? shape('intersection', inside, land) ?? [] : [];
  }
  function reckon(w) { // after every change
    w.rate = {}; for (const p of players(w)) { const r = area(paying(w,p))/1000*C.supplies.per1000m2PerHour; if (r > 0) w.rate[p] = r; }
  }
  function earn(w, until) { // supplies between w.at and until, at the current rate
    for (const p in w.rate) w.supplies[p] = (w.supplies[p] ?? 0) + w.rate[p]*(until-w.at)/HOUR;
    w.at = until;
  }

  // ---------- Decay ----------
  const LIFE = C.landmark.decayHours*HOUR;
  const endsAt = m => m.touchedAt+LIFE;                                          // when it turns neutral
  const strength = (m, now) => Math.max(0, Math.min(1, (endsAt(m)-now)/LIFE));   // 1 to 0
  // Brings the world up to now: pays supplies and turns unvisited landmarks neutral, each at its own moment.
  // Call it before anything else happens, however long the game was closed.
  function settle(w, now) {
    const events = [];
    for (;;) {
      const due = Object.values(w.landmarks).filter(m => endsAt(m) <= now).sort((a,b) => endsAt(a)-endsAt(b))[0];
      const until = due ? endsAt(due) : now; if (until > w.at) earn(w, until);
      if (!due) return events;
      const before = w.rate[due.owner] ?? 0, links = dropLinks(w, due.id);
      delete w.landmarks[due.id]; reckon(w);                                      // its 75 m claim goes with it; loops stay
      events.push(report(w, {code:'neutral', player:due.owner, landmark:brief(due), links})); slower(w, due.owner, before, events);
    }
  }
  // The player is standing at p: recharge what they own there.
  function visit(w, player, p, now) {
    const events = settle(w, now);
    for (const m of owned(w, player)) if (gapTo(m,p) <= C.landmark.visitRadius) { const was = strength(m, w.at); m.touchedAt = w.at; if (was < 1-C.log.minRecharge) events.push({code:'recharged', t:w.at, player, landmark:brief(m), was}); }
    return events;
  }

  // ---------- Actions ----------
  function link(w, player, aId, bId, p, now) {
    const events = settle(w, now), why = whyNot(w, player, aId, bId, p); if (why) return {ok:false, why, events};
    const before = triangles(w, player).length;
    w.links.push({a:aId, b:bId, owner:player, at:w.at}); reckon(w);
    events.push(report(w, {code:'linked', player, from:nameOf(w,aId), to:nameOf(w,bId), triangles:triangles(w,player).length-before, rate:w.rate[player] ?? 0}));
    return {ok:true, events};
  }
  // A player closed a valid loop. ring: first point repeated at the end. places: the landmarks that exist here.
  function claimLoop(w, player, ring, places, now) {
    const events = settle(w, now), own = w.turf[player] ?? [], inside = [[ring]];
    let next;
    try { next = own.length ? clip.union(own, [ring]) : clip.union([ring]); }
    catch { return {ok:false, events}; }              // too tangled to work out: nothing changes
    const held = new Map(players(w).filter(o => o!==player).map(o => [o, {land:area(turfOf(w,o)), rate:w.rate[o] ?? 0}]));
    w.turf[player] = next; takeLand(w, player, inside);
    for (const q of landmarks(w, places)) if (q.owner!==player && pointIn(inside, q.p)) events.push(...capture(w, player, q));
    for (const l of w.links.filter(l => l.owner!==player && hits(ring, w.landmarks[l.a].p, w.landmarks[l.b].p))) { // a loop across a line cuts it
      w.links.splice(w.links.indexOf(l), 1); events.push(report(w, {code:'cut', player:l.owner, by:player, from:nameOf(w,l.a), to:nameOf(w,l.b)}));
    }
    reckon(w);
    for (const [other, had] of held) {
      const lost = had.land-area(turfOf(w,other)); if (lost > C.log.minTurf) events.push(report(w, {code:'turfLost', player:other, by:player, area:Math.round(lost)}));
      slower(w, other, had.rate, events);
    }
    return {ok:true, events};
  }

  function hits(ring, a, b) { const g = flat(a), A=g.xy(a), B=g.xy(b), m = ring.map(g.xy); return m.some((q,i) => i && touch(m[i-1],q,A,B)); }
  function slower(w, player, before, events) { const now = w.rate[player] ?? 0; if (before-now > C.log.minIncome) events.push(report(w, {code:'income', player, from:before, to:now})); }

  return {fresh, settle, reckon, turfOf, area, landmarks, claimLoop, link, whyNot, linkOptions, linksOf, triangles, paying, gapTo, visit, strength, endsAt};
}
