// The game's original claiming and GPS code, copied unchanged from index.html at commit 4453dea.
// Only the screen and sound calls are stubbed. The tests replay walks through this and through game/ and compare.
export function original(polygonClipping) {
const T = {
  minStep: 4,          // metres between trail points
  snap: 12,            // metres: this close to your old trail counts as closed
  minWalk: 80,         // metres walked before a loop may close
  minArea: 500,        // m²: smaller loops are GPS noise
  minWidth: 12,        // metres: average width, stops walking there-and-back from counting
  trailMinutes: 30,    // open trail lifetime
  maxSpeed: 4.2,       // m/s, about 15 km/h
  maxAccuracy: 35,     // metres: worse fixes are ignored
  demoSpeed: 14,       // m/s for the thumb stick
  demoStart: [46.5752, 24.7357] // near At-Turaif, Diriyah
};

const fresh = () => ({turf:[], stats:{seconds:0, metres:0, loops:0, best:0, yes:0, meh:0, no:0, expired:0, tooFast:0, fixes:0, badFixes:0, accSum:0, demoLoops:0}});
let save = fresh();
const box = {classList:{}, offsetWidth:0}, $ = () => box, navigator = {};
const say = () => {}, persist = () => {}, paintTurf = () => {}, burst = () => {}, chime = () => {}, jump = p => { draw = p; };
// ---------- Geometry in local metres ----------
const R = 111320;
let ref = null;
const xy = p => [(p[0]-ref[0]) * R * Math.cos(ref[1]*Math.PI/180), (p[1]-ref[1]) * R];
const ll = p => [ref[0] + p[0] / (R*Math.cos(ref[1]*Math.PI/180)), ref[1] + p[1]/R];
const dist = (a,b) => { const p=xy(a), q=xy(b); return Math.hypot(p[0]-q[0], p[1]-q[1]); };
const pathLen = t => { let s=0; for (let i=1;i<t.length;i++) s += dist(t[i-1],t[i]); return s; };
const ringArea = r => { let s=0; const m=r.map(xy); for (let i=0;i<m.length;i++){ const a=m[i], b=m[(i+1)%m.length]; s += a[0]*b[1]-b[0]*a[1]; } return Math.abs(s/2); };
const multiArea = mp => mp.reduce((s,poly) => s + poly.reduce((q,r,i) => q + (i ? -1 : 1)*ringArea(r), 0), 0);
const inTurf = p => {
  let c = false;
  for (const poly of save.turf) for (const r of poly) for (let i=0,j=r.length-1;i<r.length;j=i++) {
    const a=r[i], b=r[j];
    if ((a[1]>p[1]) !== (b[1]>p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) c = !c;
  }
  return c;
};
const cross = (a,b,c,d) => { // where segment ab meets cd
  const [A,B,C,D] = [a,b,c,d].map(xy);
  const r=[B[0]-A[0],B[1]-A[1]], s=[D[0]-C[0],D[1]-C[1]], k=r[0]*s[1]-r[1]*s[0];
  if (Math.abs(k) < 1e-9) return null;
  const t=((C[0]-A[0])*s[1]-(C[1]-A[1])*s[0])/k, u=((C[0]-A[0])*r[1]-(C[1]-A[1])*r[0])/k;
  return t>=0 && t<=1 && u>=0 && u<=1 ? ll([A[0]+t*r[0], A[1]+t*r[1]]) : null;
};
const loopArea = pts => { // 0 when the loop is too small, short or thin
  if (pts.length < 4) return 0;
  const closed = [...pts, pts[0]], len = pathLen(closed), a = ringArea(pts);
  return len >= T.minWalk && a >= T.minArea && 2*a/len >= T.minWidth ? a : 0;
};
const fmt = a => a >= 1e6 ? (a/1e6).toFixed(2)+' km²' : Math.round(a).toLocaleString('en-US')+' m²';

// ---------- Game state ----------
let pos=null, draw=null, heading=0, trail=[], trailStart=0, demo=false, running=false, paused=false, slowSince=0, rateUntil=0, lastTick=0;

function record(p) { // p is a trusted position
  if (pos && dist(pos,p) > 1) { const a=xy(pos), b=xy(p); heading = Math.atan2(b[0]-a[0], b[1]-a[1])*180/Math.PI; }
  if (pos) save.stats.metres += dist(pos,p);
  pos = p; if (!draw) draw = p;
  if (paused) return;
  const here = inTurf(p);
  if (here) {
    if (trail.length > 2) { const loop=[...trail,p]; if (loopArea(loop)) return claim(loop); }
    trail = [p]; trailStart = Date.now(); return;
  }
  if (!trail.length) { trail=[p]; trailStart=Date.now(); return; }
  const last = trail[trail.length-1];
  if (dist(last,p) < T.minStep) return;
  let best=null, bestA=0;
  for (let i=0;i<trail.length-2;i++) {           // crossed the old trail
    const x = cross(trail[i],trail[i+1],last,p);
    if (x) { const loop=[x,...trail.slice(i+1)], a=loopArea(loop); if (a>bestA) { best=loop; bestA=a; } }
  }
  trail.push(p);
  if (!best) for (let i=0;i<trail.length-3;i++)  // or came close enough to it
    if (dist(trail[i],p) <= T.snap) { const loop=trail.slice(i), a=loopArea(loop); if (a>bestA) { best=loop; bestA=a; } }
  if (best) claim(best);
}

function claim(loop) {
  const before = multiArea(save.turf), ring=[...loop, loop[0]];
  try { save.turf = save.turf.length ? polygonClipping.union(save.turf, [ring]) : polygonClipping.union([ring]); }
  catch { return say('That loop was too tangled', 'Keep walking to try again.'); }
  const gain = Math.max(0, multiArea(save.turf)-before), s = save.stats;
  s.loops++; if (demo) s.demoLoops++; s.best = Math.max(s.best, Math.round(gain));
  trail = [pos]; trailStart = Date.now();
  persist(); paintTurf(); burst(ring); chime();
  navigator.vibrate?.([60,40,140]);
  $('pop').textContent = '+' + fmt(gain);
  $('pop').className=''; void $('pop').offsetWidth; $('pop').className='show';
  rateUntil = Date.now()+20000; $('rate').hidden = false;
}

function dropTrail(why) { if (trail.length > 1) save.stats[why]++; trail = pos ? [pos] : []; trailStart = Date.now(); }

// ---------- GPS: filter, smooth, speed gate ----------
let raw=null, seen=[], variance=0, fast=0;
function onFix(g) {
  const s = save.stats, c = g.coords, p=[c.longitude,c.latitude], t=g.timestamp || Date.now();
  if (!ref) { ref = p; }
  s.fixes++; s.accSum += c.accuracy;
  $('gps').textContent = 'GPS ±' + Math.round(c.accuracy) + ' m';
  if (c.accuracy > T.maxAccuracy) { s.badFixes++; if (!pos) say('GPS is weak here', 'Step into the open, away from tall walls.'); return; }
  if (!raw) { raw={p,t}; seen=[{p,t}]; variance=c.accuracy**2; if (!pos) jump(p); return record(p); }
  const dt = Math.max(.5,(t-raw.t)/1000);
  seen = seen.filter((f,i) => t-f.t <= 6000 || i === seen.length-1);
  const from = seen[0], v = Math.max((dist(from.p,p)-c.accuracy/2)/Math.max(.5,(t-from.t)/1000), c.speed || 0); // raw fixes, not smoothed ones
  if (v > T.maxSpeed) {
    if (++fast < 3 && !paused) return s.badFixes++;       // one odd jump: ignore it
    if (!paused) { dropTrail('tooFast'); paused = true; }  // really moving fast: stop claiming
    raw={p,t}; seen=[{p,t}]; variance=c.accuracy**2; slowSince=0; return record(p);
  }
  fast = 0; seen.push({p,t});
  if (paused) {
    slowSince = slowSince || t;
    if (t-slowSince >= 5000) { paused=false; trail=[]; }
  }
  variance += 3*dt;                                        // simple Kalman smoothing
  const k = variance/(variance+c.accuracy**2);
  const q = [raw.p[0]+k*(p[0]-raw.p[0]), raw.p[1]+k*(p[1]-raw.p[1])];
  variance *= 1-k; raw={p:q,t};
  record(q);
}

return {
  fix: f => onFix({coords:{longitude:f.p[0], latitude:f.p[1], accuracy:f.accuracy, speed:f.speed}, timestamp:f.t}),
  stick: p => { ref ??= p; record(p); },
  state: () => ({pos, trail, turf:save.turf, paused, stats:save.stats})
};
}
