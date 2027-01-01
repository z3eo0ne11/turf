import test from 'node:test';
import assert from 'node:assert/strict';
import { C, G, at, near, place, setup, walker, ring, clip, T0, HOUR } from './helpers.js';
import { flat } from '../game/geo.js';

// Takes landmarks for 'me', then links pairs while standing at the first of each pair.
function build(points, pairs=[]) {
  const s = setup(Object.entries(points).map(([id,[x,y]]) => place(id,x,y)));
  for (const q of s.places) s.take('me', q.id);
  s.join = (a, b, t=T0) => s.rules.link(s.w, 'me', a, b, s.places.find(q => q.id===a).p, t);
  for (const [a,b] of pairs) { const r = s.join(a,b); assert.ok(r.ok, `${a}-${b}: ${r.why}`); }
  return s;
}
const TRI = {a:[0,0], b:[600,0], c:[300,500]};
const ABC = [['a','b'],['b','c'],['c','a']];

test('linking needs you within 40 m of a landmark you own', () => {
  const s = build({a:[0,0], b:[600,0]});
  assert.equal(s.rules.link(s.w,'me','a','b',at(41,0),T0).why, 'notThere');
  assert.equal(s.rules.link(s.w,'me','a','b',null,T0).why, 'notThere');
  assert.equal(s.rules.link(s.w,'rival','a','b',at(0,0),T0).why, 'notYours');
  assert.equal(s.rules.link(s.w,'me','a','nowhere',at(0,0),T0).why, 'notYours');
  assert.ok(s.rules.link(s.w,'me','a','b',at(39,0),T0).ok);
  assert.equal(s.join('b','a').why, 'linked');
});
test('40 m is measured to the edge of a big landmark', () => {
  const s = setup([{...place('mall',0,0), half:[150,80]}, place('b',600,0)]); s.take('me','mall'); s.take('me','b');
  assert.equal(s.rules.whyNot(s.w,'me','mall','b',at(191,0)), 'notThere'); assert.equal(s.rules.whyNot(s.w,'me','mall','b',at(189,0)), null);
});
test('a link is at most 1.5 km', () => {
  const s = build({a:[0,0], near:[1499,0], far:[0,1501]});
  assert.equal(s.join('a','far').why, 'tooFar'); assert.ok(s.join('a','near').ok);
});
test('a landmark holds at most 3 links, at either end', () => {
  const s = build({hub:[0,0], n:[0,400], e:[400,0], s:[0,-400], w:[-400,0]}, [['hub','n'],['hub','e'],['hub','s']]);
  assert.equal(s.join('hub','w').why, 'fullHere'); assert.equal(s.join('w','hub').why, 'fullThere'); assert.equal(s.w.links.length, 3);
});
test('links cannot cross, touch a landmark on the way, or lie on each other', () => {
  const s = build({a:[0,0], b:[600,600], c:[0,600], d:[600,0], mid:[300,0]}, [['a','b']]);
  assert.equal(s.join('c','d').why, 'crosses', 'an X');
  assert.ok(s.join('a','mid').ok); assert.equal(s.join('a','d').why, 'crosses', 'on top of a-mid'); assert.ok(s.join('mid','d').ok, 'end to end is fine');
  const t = build({a:[0,0], b:[600,0], m:[300,0], n:[300,400]}, [['m','n']]); assert.equal(t.join('a','b').why, 'crosses', 'straight through a linked landmark');
  const u = build(TRI, ABC); assert.equal(u.w.links.length, 3, 'sharing a corner is fine');
});
test('a rival’s link blocks yours too', () => {
  const s = setup([place('a',0,0),place('b',600,600),place('c',0,600),place('d',600,0)]); s.take('rival','a'); s.take('rival','b'); s.take('me','c'); s.take('me','d');
  assert.ok(s.rules.link(s.w,'rival','a','b',at(0,0),T0).ok); assert.equal(s.rules.link(s.w,'me','c','d',at(0,600),T0).why, 'crosses');
});
test('three links make a triangle; it pays for turf inside and claims nothing', () => {
  const s = build(TRI, ABC.slice(0,2)), before = s.rules.area(s.rules.turfOf(s.w,'me'));
  assert.equal(s.w.rate.me, undefined, 'two links earn nothing');
  const done = s.join('c','a'); assert.equal(done.events[0].triangles, 1);
  assert.equal(s.rules.area(s.rules.turfOf(s.w,'me')), before, 'no new turf');
  // only the three corner sectors are turf: angles add up to half a circle
  assert.ok(near(s.w.rate.me, Math.PI*75*75/2/1000, .1), s.w.rate.me+' per hour');
  s.rules.claimLoop(s.w,'me',ring(300,180,60),[],T0); assert.ok(near(s.w.rate.me, (Math.PI*75*75/2+120*120)/1000, .1), 'a 120 m block inside adds 14.4 an hour');
  s.rules.claimLoop(s.w,'me',ring(2000,2000,60),[],T0); assert.ok(near(s.w.rate.me, (Math.PI*75*75/2+120*120)/1000, .1), 'turf outside adds nothing');
});
test('supplies come from timestamps: 10 hours in one go equals 600 single minutes', () => {
  const one = build(TRI, ABC), many = build(TRI, ABC), rate = one.w.rate.me;
  one.rules.settle(one.w, T0+10*HOUR); for (let i=1;i<=600;i++) many.rules.settle(many.w, T0+i*60e3);
  assert.ok(near(one.w.supplies.me, rate*10, 1e-6)); assert.ok(near(many.w.supplies.me, rate*10, 1e-6));
  one.rules.settle(one.w, T0); assert.ok(near(one.w.supplies.me, rate*10, 1e-6), 'a clock set back earns nothing and loses nothing');
});
test('overlapping triangles never pay twice for the same turf', () => {
  const pts = {a:[0,0], b:[900,0], c:[450,800], d:[450,280]};
  const s = build(pts, ABC); s.rules.claimLoop(s.w,'me',ring(450,120,60),[],T0); const once = s.w.rate.me;
  for (const [x,y] of [['d','a'],['d','b'],['d','c']]) assert.ok(s.join(x,y).ok);
  assert.equal(s.rules.triangles(s.w,'me').length, 4, 'one big triangle and three inside it');
  assert.ok(near(s.w.rate.me, once, .001), `${s.w.rate.me} must equal ${once}`);
  const g = flat(at(0,0)), sum = s.rules.triangles(s.w,'me').reduce((t,q) => t+g.multiArea(clip.intersection([[q.ring]], s.rules.turfOf(s.w,'me'))), 0)/1000;
  assert.ok(near(sum, 2*once, .1), 'adding them up one by one would have paid double');
});
test('a rival loop across a link cuts it and the income stops at that moment', () => {
  const s = build(TRI, ABC), rate = s.w.rate.me;
  const {events} = s.rules.claimLoop(s.w,'rival',ring(300,0,20),[],T0+2*HOUR);
  const cut = events.find(e => e.code==='cut'); assert.deepEqual([cut.player,cut.by,cut.from,cut.to,cut.t], ['me','rival','a','b',T0+2*HOUR]);
  assert.equal(s.w.links.length, 2); assert.equal(s.w.rate.me, undefined);
  const inc = events.find(e => e.code==='income'); assert.ok(near(inc.from, rate, 1e-9) && inc.to===0);
  s.rules.settle(s.w, T0+50*HOUR); assert.ok(near(s.w.supplies.me, rate*2, 1e-6), 'paid up to the cut and not a minute more');
});
test('cutting one of two triangles leaves the other earning', () => {
  const s = build({a:[0,0], b:[600,0], c:[300,500], d:[300,-500]}, [...ABC,['a','d'],['d','b']]); const both = s.w.rate.me;
  s.rules.claimLoop(s.w,'rival',ring(150,-250,20),[],T0+HOUR); assert.equal(s.rules.triangles(s.w,'me').length, 1); assert.ok(near(s.w.rate.me, both/2, .1));
});
test('a loop beside a link, your own loop, and an unfinished rival trail cut nothing', () => {
  const s = build(TRI, ABC); s.rules.claimLoop(s.w,'rival',ring(300,-30,20),[],T0); s.rules.claimLoop(s.w,'me',ring(300,0,20),[],T0); assert.equal(s.w.links.length, 3);
});
test('losing a landmark drops its links', () => {
  const s = build(TRI, ABC), {events} = s.take('rival','a',T0+HOUR);
  assert.equal(events.find(e => e.code==='lost').links, 2); assert.equal(s.w.links.length, 1); assert.equal(s.w.rate.me, undefined);
});
test('a walker links only while really standing there', () => {
  const places = [place('a',0,0), place('b',400,0)], s = setup(places); s.take('me','a'); s.take('me','b');
  const w = walker(places, {world:s.w}); w.fix(0,0); assert.equal(w.s.linkOptions('a')[0].why, null);
  w.clock.t += 31e3; assert.equal(w.s.link('a','b').why, 'notThere', 'a 31 second old position is too old');
  w.fix(1,0); assert.ok(w.s.link('a','b').ok);
});
