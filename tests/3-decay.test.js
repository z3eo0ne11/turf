import test from 'node:test';
import assert from 'node:assert/strict';
import { C, G, at, near, place, setup, walker, ring, T0, HOUR } from './helpers.js';
import { pointIn } from '../game/geo.js';

const three = () => { const s = setup([place('a',0,0), place('b',600,0), place('c',300,500)]); for (const id of 'abc') s.take('me', id); for (const [x,y] of ['ab','bc','ca']) assert.ok(s.rules.link(s.w,'me',x,y,s.places.find(q => q.id===x).p,T0).ok); return s; };

test('strength falls in a straight line from 100% to 0% over 72 hours', () => {
  const {rules, w, take} = setup([place('a',0,0)]); take('me','a');
  for (const [h,want] of [[0,1],[18,.75],[36,.5],[71,1/72],[72,0],[100,0]]) assert.ok(near(rules.strength(w.landmarks.a, T0+h*HOUR), want, 1e-9), h+' h');
  assert.equal(rules.endsAt(w.landmarks.a), T0+72*HOUR);
});
test('one second before 72 hours it is yours; at 72 hours it is neutral', () => {
  const {rules, w, take} = setup([place('a',0,0)]); take('me','a');
  assert.deepEqual(rules.settle(w, T0+72*HOUR-1000), []); assert.equal(w.landmarks.a.owner, 'me');
  const [e] = rules.settle(w, T0+72*HOUR); assert.deepEqual([e.code,e.player,e.landmark.name,e.t], ['neutral','me','a',T0+72*HOUR]); assert.equal(w.landmarks.a, undefined);
});
test('at 0% the links and the 75 m claim go, and loop turf stays', () => {
  const s = three(); s.rules.settle(s.w, T0+73*HOUR);
  assert.deepEqual(s.w.links, []); const turf = s.rules.turfOf(s.w,'me');
  assert.ok(pointIn(turf, at(44,0)), 'inside the 90 m loop: still yours'); assert.ok(!pointIn(turf, at(60,0)), 'only the circle covered this: gone');
  assert.ok(near(s.rules.area(turf), 3*90*90, 5));
});
test('visiting within 40 m restores 100%; 41 m does not', () => {
  const {rules, w, take} = setup([place('a',0,0)]); take('me','a');
  rules.visit(w,'me',at(41,0),T0+50*HOUR); assert.ok(rules.strength(w.landmarks.a,T0+50*HOUR) < .31);
  const e = rules.visit(w,'me',at(39,0),T0+50*HOUR); assert.equal(e[0].code,'recharged'); assert.equal(rules.strength(w.landmarks.a,T0+50*HOUR), 1);
  assert.deepEqual(rules.settle(w, T0+121*HOUR), []); assert.equal(rules.settle(w, T0+122*HOUR)[0].code, 'neutral');
});
test('a rival visiting does not recharge yours, and a visit after 72 hours is too late', () => {
  const {rules, w, take} = setup([place('a',0,0)]); take('me','a');
  rules.visit(w,'rival',at(0,0),T0+50*HOUR); assert.ok(rules.strength(w.landmarks.a,T0+50*HOUR) < .31);
  const e = rules.visit(w,'me',at(0,0),T0+72*HOUR); assert.equal(e[0].code,'neutral'); assert.equal(w.landmarks.a, undefined);
});
test('looping your own landmark from far away is not a recharge', () => {
  const {rules, w, take} = setup([place('a',0,0)]); take('me','a'); take('me','a',T0+36*HOUR,200);
  assert.ok(near(rules.strength(w.landmarks.a,T0+36*HOUR), .5, 1e-9));
});
test('closed for 5 days: income stops exactly when the first landmark died, not when the game opened', () => {
  const s = three(), rate = s.w.rate.me; s.rules.visit(s.w,'me',at(0,0),T0+10*HOUR); s.rules.visit(s.w,'me',at(600,0),T0+20*HOUR);  // c dies first, at 72 h
  const asleep = JSON.parse(JSON.stringify(s.w)), events = s.rules.settle(asleep, T0+120*HOUR);
  assert.ok(near(asleep.supplies.me, rate*72, 1e-6)); assert.deepEqual(events.filter(e => e.code==='neutral').map(e => [e.landmark.name,(e.t-T0)/HOUR]), [['c',72],['a',82],['b',92]]);
  const awake = JSON.parse(JSON.stringify(s.w)); for (let h=20;h<=120;h+=.25) s.rules.settle(awake, T0+h*HOUR);
  assert.ok(near(awake.supplies.me, asleep.supplies.me, 1e-6), 'open or closed gives the same supplies'); assert.deepEqual(awake.landmarks, asleep.landmarks);
});
test('the saved world is plain JSON and carries on after a restart', () => {
  const s = three(), copy = JSON.parse(JSON.stringify(s.w)); s.rules.settle(s.w,T0+5*HOUR); s.rules.settle(copy,T0+5*HOUR); assert.deepEqual(copy, JSON.parse(JSON.stringify(s.w)));
});
test('walking up to a landmark recharges it; the thumb stick does not', () => {
  const places = [place('a',0,0)], s = setup(places); s.take('me','a');
  const w = walker(places, {world:s.w, start:T0+40*HOUR}); w.walk([[90,0],[45,0]]); assert.ok(s.rules.strength(s.w.landmarks.a, w.clock.t) < .5);
  w.s.step(at(5,0), true); assert.ok(s.rules.strength(s.w.landmarks.a, w.clock.t) < .5);
  w.walk([[45,0],[30,0]]); assert.equal(s.rules.strength(s.w.landmarks.a, w.clock.t), 1);
});
test('a landmark that went neutral can be captured again from inside the turf that stayed', () => {
  const places = [place('a',0,0)], s = setup(places); s.take('me','a',T0,90); s.rules.settle(s.w,T0+72*HOUR);
  const w = walker(places, {world:s.w, start:T0+73*HOUR}); w.fix(-30,-30); assert.equal(w.s.lapTarget().id, 'a');
  w.walk([[-30,-30],[30,-30],[30,30],[-30,30],[-30,-34]]); assert.equal(s.w.landmarks.a?.owner, 'me');
});
