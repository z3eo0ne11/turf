// Turns raw GPS fixes into trusted positions and decides when claiming must pause.
import { flat } from './geo.js';

export function createMover(M) {
  const max = M.maxSpeedKmh/3.6;
  let g=null, raw=null, seen=[], variance=0, fast=0, paused=false, slowSince=0, kmh=0;
  return {
    get paused() { return paused; },
    get kmh() { return kmh; },
    // f: {p:[lng,lat], accuracy (m), speed (m/s or null), t (ms)}
    // kind: 'weak' and 'ignored' carry no position. 'first', 'ok' and 'fast' carry p.
    fix(f) {
      const {p, t, accuracy} = f;
      g ??= flat(p);
      if (accuracy > M.maxAccuracy) return {kind:'weak'};
      if (!raw) { raw={p,t}; seen=[{p,t}]; variance=accuracy**2; return {kind:'first', p}; }
      const dt = Math.max(.5,(t-raw.t)/1000);
      seen = seen.filter((s,i) => t-s.t <= M.windowSeconds*1000 || i === seen.length-1);
      const from = seen[0], v = Math.max((g.dist(from.p,p)-accuracy/2)/Math.max(.5,(t-from.t)/1000), f.speed || 0); // raw fixes, not smoothed ones
      kmh = Math.max(0, v*3.6);
      if (v > max) {
        if (++fast < M.oddFixes && !paused) return {kind:'ignored', kmh};  // one odd fix: ignore it
        const started = !paused; paused = true;                            // really moving fast: stop claiming
        raw={p,t}; seen=[{p,t}]; variance=accuracy**2; slowSince=0;
        return {kind:'fast', p, kmh, started};
      }
      fast = 0; seen.push({p,t});
      let resumed = false;
      if (paused) { slowSince = slowSince || t; if (t-slowSince >= M.slowSeconds*1000) { paused=false; resumed=true; } }
      variance += 3*dt;                                                    // simple Kalman smoothing
      const k = variance/(variance+accuracy**2);
      const q = [raw.p[0]+k*(p[0]-raw.p[0]), raw.p[1]+k*(p[1]-raw.p[1])];
      variance *= 1-k; raw={p:q,t};
      return {kind:'ok', p:q, kmh, resumed};
    }
  };
}
