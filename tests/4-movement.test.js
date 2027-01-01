import test from 'node:test';
import assert from 'node:assert/strict';
import { C, at, near, G, place, setup, walker, random, T0, HOUR } from './helpers.js';

const straight = (w, kmh, seconds, from=0) => { const kinds = []; for (let i=1;i<=seconds;i++) kinds.push(w.fix(from+i*kmh/3.6, 0).kind); return kinds; };

test('from positions alone: 14 km/h keeps claiming, 17 km/h pauses it (half the GPS error is allowed for)', () => {
  const slow = walker(); slow.fix(0,0); straight(slow,14,120); assert.equal(slow.s.paused, false); assert.ok(slow.s.trail.length > 50);
  const fast = walker(); fast.fix(0,0); straight(fast,17,120); assert.equal(fast.s.paused, true); assert.ok(near(fast.s.kmh, 17, 2)); assert.equal(fast.s.stats.tooFast, 1, 'one pause, no flicker');
});
test('a noisy walk after driving still resumes within 15 seconds', () => {
  for (let seed=1;seed<=20;seed++) { const r = random(seed), w = walker(); w.fix(0,0); straight(w,40,10); let i=0; const x=10*40/3.6; while (w.s.paused && i<60) { i++; w.fix(x+i*1.4+(r()-.5)*4,(r()-.5)*4); } assert.ok(i <= 15, `seed ${seed}: ${i} s`); }
});
test('with the phone’s own speed reading the limit is exact: 14 passes, 16 pauses', () => {
  const w = walker(); w.fix(0,0); for (let i=1;i<=5;i++) w.fix(i, 0, {speed:16/3.6}); assert.equal(w.s.paused, true);
  const ok = walker(); ok.fix(0,0); for (let i=1;i<=5;i++) ok.fix(i, 0, {speed:14/3.6}); assert.equal(ok.s.paused, false);
});
test('a loop driven by car claims nothing, and a landmark driven past is not captured or recharged', () => {
  const places = [place('a',0,0)], w = walker(places); w.walk([[-100,-100],[100,-100],[100,100],[-100,100],[-100,-104]], 11); assert.equal(w.s.area(), 0); assert.deepEqual(w.w.landmarks, {});
  const s = setup(places); s.take('me','a'); const d = walker(places,{world:s.w,start:T0+40*HOUR}); d.walk([[-400,0],[400,0]], 11); assert.ok(s.rules.strength(s.w.landmarks.a, d.clock.t) < .5); assert.equal(d.s.link('a','a').ok, false);
});
test('claiming comes back 5 seconds after slowing down', () => {
  const w = walker(); w.fix(0,0); straight(w,40,10); assert.equal(w.s.paused, true); const x = 10*40/3.6;
  for (let i=1;i<=4;i++) w.fix(x+i,0); assert.equal(w.s.paused, true); for (let i=5;i<=14;i++) w.fix(x+i,0); assert.equal(w.s.paused, false);
});
test('a single impossible jump is thrown away and the loop still closes', () => {
  const w = walker(); w.walk([[0,0],[40,0]]); const before = w.s.stats.metres, at0 = w.s.pos;
  assert.equal(w.fix(3000,0).kind, 'jump'); assert.deepEqual(w.s.pos, at0); assert.equal(w.s.stats.metres, before); assert.equal(w.s.paused, false);
  assert.equal(w.s.drain().find(e => e.code==='jump').metres > 2900, true);
  w.walk([[40,0],[40,40],[0,40],[0,-4]]); assert.equal(w.s.stats.loops, 1);
});
test('jumping back and forth never moves you, whatever it lands on', () => {
  const places = [place('far',3000,0)], s = setup(places); s.take('me','far'); const w = walker(places,{world:s.w,start:T0+40*HOUR}); w.fix(0,0);
  for (let i=0;i<30;i++) { w.fix(3000+(i%2)*900,0); w.fix(i%3,0); }
  assert.ok(Math.abs(G.xy(w.s.pos)[0]) < 5); assert.ok(s.rules.strength(s.w.landmarks.far, w.clock.t) < .5, 'no recharge by GPS glitch');
});
test('if the GPS settles somewhere else for 10 seconds, the game follows it without counting the distance', () => {
  const w = walker(); w.walk([[0,0],[30,0]]); const metres = w.s.stats.metres, kinds = []; for (let i=0;i<14;i++) kinds.push(w.fix(3000+i,0).kind);
  assert.equal(kinds.filter(k => k==='jump').length, 10); assert.equal(kinds[10], 'moved'); assert.ok(w.s.stats.metres-metres < 10); assert.ok(near(G.xy(w.s.pos)[0], 3013, 5)); assert.ok(w.s.trail.length < 4, 'the old trail is gone');
});
