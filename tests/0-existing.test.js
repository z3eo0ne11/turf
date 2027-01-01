// The loop claiming players already have must not change. These tests replay the same walks through the game's
// original code (a verbatim copy) and through game/, and compare every single step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { original } from './fixtures/original-loop.js';
import { createSession, freshStats } from '../game/session.js';
import { createRules } from '../game/rules.js';
import { C, clip, at, random, T0 } from './helpers.js';

const config = structuredClone(C);
config.move.maxSpeedKmh = 4.2*3.6;       // the original limit was 4.2 m/s (15.12 km/h); the new rule is exactly 15 km/h
config.move.errorSharePaused = .5;       // the original forgave GPS error while paused too, and flickered near the limit

function pair() {
  const old = original(clip), world = createRules(config, clip).fresh(T0), stats = freshStats();
  return {old, now: createSession({config, clip, now:() => Date.now(), world, stats})};
}
function same(old, now, where) {
  const o = old.state();
  assert.deepEqual(now.pos, o.pos, where+': position');
  assert.deepEqual(now.trail, o.trail, where+': trail');
  assert.equal(now.paused, o.paused, where+': paused');
  assert.deepEqual(now.turf, o.turf, where+': turf');
  for (const k of ['loops','best','metres','tooFast','badFixes','fixes','demoLoops']) if (k!=='demoLoops') assert.equal(now.stats[k], o.stats[k], where+': '+k);
}

test('same result as the original on 60 random GPS walks', () => {
  let loops = 0, pauses = 0, ignored = 0, steps = 0;
  for (let seed=1; seed<=60; seed++) {
    const r = random(seed), {old, now} = pair();
    let x=0, y=0, dir=0, t=T0, driving=0, leg=0;
    for (let i=0;i<700;i++) {
      if (leg-- <= 0) { dir += r()<.8 ? Math.PI/2 : (r()-.5)*3; leg = 20+r()*25; }   // mostly square blocks
      if (!driving && r()<.002) driving = 15;
      const v = driving ? (driving--, 12) : 1.4; t += 1000; x += Math.cos(dir)*v; y += Math.sin(dir)*v;
      const spike = r()<.004 ? 40 : 0, noise = () => (r()-.5)*4;
      const f = {p:at(x+noise()+spike, y+noise()), accuracy:r()<.01 ? 60 : 4+r()*8, speed:r()<.5 ? v : null, t};
      old.fix(f); now.fix(f); now.drain(); steps++;
      same(old, now, `walk ${seed}, fix ${i}`);
    }
    loops += now.stats.loops; pauses += now.stats.tooFast; ignored += now.stats.badFixes;
  }
  assert.ok(loops > 60 && pauses > 5 && ignored > 50, `the walks must exercise everything: ${loops} loops, ${pauses} speed pauses, ${ignored} ignored fixes, ${steps} steps`);
  console.log(`    compared ${steps} fixes: ${loops} loops claimed, ${pauses} speed pauses, ${ignored} ignored fixes`);
});

test('same result as the original with the thumb stick', () => {
  let loops = 0;
  for (let seed=1; seed<=40; seed++) {
    const r = random(seed*77), {old, now} = pair(); let x=0, y=0, dir=0, leg=0;
    for (let i=0;i<900;i++) {
      if (leg-- <= 0) { dir += (r()<.7 ? 1 : -1)*Math.PI/2; leg = 15+r()*30; }
      x += Math.cos(dir)*1.4; y += Math.sin(dir)*1.4; const p = at(x,y);
      old.stick(p); now.step(p, true); now.drain(); same(old, now, `stick ${seed}, step ${i}`);
    }
    loops += now.stats.loops;
  }
  assert.ok(loops > 40, loops+' loops');
});

test('walking there and back on one street claims nothing', () => {
  const {now} = pair();
  for (let i=0;i<=150;i++) now.step(at(0, i*1.4)); for (let i=150;i>=0;i--) now.step(at(3, i*1.4));
  assert.equal(now.area(), 0);
});
