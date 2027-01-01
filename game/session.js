// One player's walk: GPS in, trail, claims and events out. No screen and no saving.
import { flat, pointIn } from './geo.js';
import { stepTrail, loopArea } from './loops.js';
import { createMover } from './movement.js';
import { createRules } from './rules.js';

export const freshStats = () => ({seconds:0, metres:0, loops:0, best:0, yes:0, meh:0, no:0, expired:0, tooFast:0, fixes:0, badFixes:0, accSum:0, demoLoops:0});

// now: () => milliseconds. places: () => landmarks near here. world and stats are changed in place.
export function createSession({config:C, clip, now, world, stats, places=() => [], me='me'}) {
  const rules = createRules(C, clip), mover = createMover(C.move);
  let g=null, pos=null, posAt=0, trail=[], trailStart=0, lap=[], mine=rules.turfOf(world, me), queue=[];

  const note = (...events) => { queue.push(...events); mine = rules.turfOf(world, me); };
  const area = () => g ? g.multiArea(mine) : 0;

  // remote: the position is not a real visit (the thumb stick), so landmarks are left alone.
  const standing = () => pos && !mover.paused && now()-posAt <= C.move.freshSeconds*1000 ? pos : null;
  function claim(loop, remote) {
    const before = area(), ring = [...loop, loop[0]];
    const done = rules.claimLoop(world, me, ring, remote ? [] : places(), now());
    if (!done.ok) return note({code:'tangled'}, ...done.events);
    note();
    const gain = Math.max(0, area()-before);
    stats.loops++; if (remote) stats.demoLoops++; stats.best = Math.max(stats.best, Math.round(gain));
    trail = [pos]; trailStart = now(); lap = [pos];
    note({code:'claimed', gain, ring}, ...done.events);
  }
  // Inside your own turf no trail is drawn, so a neutral landmark in there could never be enclosed.
  // Near one, your steps are tracked as a lap with the same loop rules. A lap only captures; your turf is already yours.
  const lapTargets = () => pointIn(mine,pos) ? rules.landmarks(world, places()).filter(q => q.owner!==me && g.dist(q.p,pos) <= C.landmark.lapRange && pointIn(mine,q.p)) : [];
  function walkLap() {
    const targets = lapTargets(); if (!targets.length) { lap = []; return; }
    const s = stepTrail(lap, pos, false, g, C.loop); lap = s.trail;
    if (s.loop) { if (targets.some(q => pointIn([[s.loop]], q.p))) claim(s.loop, false); else lap = [pos]; }
  }
  function step(p, remote=false) { // p is a trusted position
    g ??= flat(p);
    if (pos) stats.metres += g.dist(pos,p);
    pos = p; posAt = remote ? -Infinity : now();
    if (mover.paused) { lap = []; return; }
    const s = stepTrail(trail, p, pointIn(mine,p), g, C.loop);
    trail = s.trail; if (s.restart) trailStart = now();
    if (s.loop) claim(s.loop, remote); else if (!remote) walkLap();
    if (!remote) { const e = rules.visit(world, me, pos, now()); if (e.length) note(...e); }
  }
  function dropTrail(why) { if (trail.length > 1) stats[why]++; trail = pos ? [pos] : []; trailStart = now(); }

  return {
    rules, world, stats,
    get pos() { return pos; }, get trail() { return trail; }, get lap() { return lap; }, get turf() { return mine; },
    get paused() { return mover.paused; }, get kmh() { return mover.kmh; }, get flat() { return g; },
    area, step, dropTrail,
    landmarks: () => rules.landmarks(world, places()),
    lapTarget: () => pos ? lapTargets().sort((a,b) => g.dist(a.p,pos)-g.dist(b.p,pos))[0] ?? null : null,
    home: () => !!pos && pointIn(mine,pos),
    fix(f) { // one raw GPS fix
      g ??= flat(f.p);
      stats.fixes++; stats.accSum += f.accuracy;
      const m = mover.fix(f);
      if (m.kind==='weak' || m.kind==='ignored') { stats.badFixes++; return m; }
      if (m.kind==='jump') { stats.badFixes++; note({code:'jump', metres:m.metres}); return m; }
      if (m.kind==='moved') { trail = []; lap = []; pos = null; }
      if (m.kind==='fast' && m.started) dropTrail('tooFast');
      if (m.resumed) trail = [];
      step(m.p);
      return m;
    },
    // Where the player really is right now, or null: too fast, too old, or only the thumb stick.
    standing,
    claimAs(player, loop) { const done = rules.claimLoop(world, player, [...loop,loop[0]], places(), now()); note(...done.events); return done; }, // someone else closed a loop
    linkOptions: id => rules.linkOptions(world, me, id, standing()),
    link(a, b) { const done = rules.link(world, me, a, b, standing(), now()); note(...done.events); return done; },
    trailLeft: () => 1-(now()-trailStart)/(C.loop.trailMinutes*6e4),   // 1 to 0
    settle() { const e = rules.settle(world, now()); if (e.length) note(...e); },
    tick() { if (pos && 1-(now()-trailStart)/(C.loop.trailMinutes*6e4) <= 0) dropTrail('expired'); this.settle(); },
    worth() { // what closing the trail right now would claim
      const loop=[...trail,pos]; return trail.length>1 && !mover.paused ? loopArea(loop, g, C.loop) : 0;
    },
    erase() { // start again: turf and stats
      Object.assign(world, rules.fresh(now())); Object.assign(stats, freshStats()); world.seen = 0;
      note(); lap = []; trail = pos ? [pos] : []; trailStart = now();
    },
    drain() { const q=queue; queue=[]; return q; }
  };
}
