// One player's walk: GPS in, trail, claims and events out. No screen and no saving.
import { flat, pointIn } from './geo.js';
import { stepTrail, loopArea } from './loops.js';
import { createMover } from './movement.js';
import { createRules } from './rules.js';

export const freshStats = () => ({seconds:0, metres:0, loops:0, best:0, yes:0, meh:0, no:0, expired:0, tooFast:0, fixes:0, badFixes:0, accSum:0, demoLoops:0});

// now: () => milliseconds. world and stats are changed in place.
export function createSession({config:C, clip, now, world, stats, me='me'}) {
  const rules = createRules(C, clip), mover = createMover(C.move);
  let g=null, pos=null, trail=[], trailStart=0, mine=rules.turfOf(world, me), queue=[];

  const note = (...events) => { queue.push(...events); mine = rules.turfOf(world, me); };
  const area = () => g ? g.multiArea(mine) : 0;

  function claim(loop, byStick) {
    const before = area(), ring = [...loop, loop[0]];
    const done = rules.claimLoop(world, me, ring, now());
    if (!done.ok) return note({code:'tangled'});
    note();
    const gain = Math.max(0, area()-before);
    stats.loops++; if (byStick) stats.demoLoops++; stats.best = Math.max(stats.best, Math.round(gain));
    trail = [pos]; trailStart = now();
    note({code:'claimed', gain, ring}, ...done.events);
  }
  function step(p, byStick=false) { // p is a trusted position
    g ??= flat(p);
    if (pos) stats.metres += g.dist(pos,p);
    pos = p;
    if (mover.paused) return;
    const s = stepTrail(trail, p, pointIn(mine,p), g, C.loop);
    trail = s.trail; if (s.restart) trailStart = now();
    if (s.loop) claim(s.loop, byStick);
  }
  function dropTrail(why) { if (trail.length > 1) stats[why]++; trail = pos ? [pos] : []; trailStart = now(); }

  return {
    rules, world, stats,
    get pos() { return pos; }, get trail() { return trail; }, get turf() { return mine; },
    get paused() { return mover.paused; }, get kmh() { return mover.kmh; }, get flat() { return g; },
    area, step, dropTrail,
    home: () => !!pos && pointIn(mine,pos),
    fix(f) { // one raw GPS fix
      g ??= flat(f.p);
      stats.fixes++; stats.accSum += f.accuracy;
      const m = mover.fix(f);
      if (m.kind==='weak' || m.kind==='ignored') { stats.badFixes++; return m; }
      if (m.kind==='fast' && m.started) dropTrail('tooFast');
      if (m.resumed) trail = [];
      step(m.p);
      return m;
    },
    trailLeft: () => 1-(now()-trailStart)/(C.loop.trailMinutes*6e4),   // 1 to 0
    tick() { if (pos && 1-(now()-trailStart)/(C.loop.trailMinutes*6e4) <= 0) dropTrail('expired'); },
    worth() { // what closing the trail right now would claim
      const loop=[...trail,pos]; return trail.length>1 && !mover.paused ? loopArea(loop, g, C.loop) : 0;
    },
    erase() { // start again: turf and stats
      Object.assign(world, rules.fresh(now())); Object.assign(stats, freshStats());
      note(); trail = pos ? [pos] : []; trailStart = now();
    },
    drain() { const q=queue; queue=[]; return q; }
  };
}
