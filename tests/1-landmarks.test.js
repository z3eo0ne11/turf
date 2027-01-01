import test from 'node:test';
import assert from 'node:assert/strict';
import { kindOf, readOverpass, readTiles, thin, query, createPlaces } from '../game/places.js';
import { pointIn } from '../game/geo.js';
import { C, G, at, near, place, setup, walker, T0, HOUR } from './helpers.js';

const CIRCLE = Math.PI*75*75;

// ---------- Which places count ----------
test('parks, malls, plazas and sights are landmarks', () => {
  const yes = [[{leisure:'park'},'park'], [{shop:'mall',name:'Riyadh Park'},'mall'], [{place:'square'},'plaza'], [{place:'square',highway:'pedestrian'},'plaza'], [{tourism:'museum',name:'National Museum'},'landmark'],
    [{historic:'fort',name:'Al Masmak'},'landmark'], [{amenity:'marketplace',name:'Souq Al Zal'},'market'], [{leisure:'garden',name:'Rose Garden'},'park'], [{leisure:'park',name:'حديقة الجامعة'},'park']];
  for (const [t, kind] of yes) assert.equal(kindOf(t), kind, JSON.stringify(t));
});
test('schools, hospitals, military, government, homes, highways and mosques are refused', () => {
  const no = [{amenity:'school',leisure:'park'}, {leisure:'park',name:'مدرسة النور'}, {amenity:'hospital'}, {tourism:'attraction',name:'King Fahad Hospital Garden'}, {landuse:'military',historic:'fort',name:'Old Base'}, {historic:'fort',military:'base',name:'X'},
    {office:'government',tourism:'attraction',name:'X'}, {government:'ministry',historic:'castle',name:'X'}, {tourism:'attraction',name:'Ministry of Interior'}, {leisure:'park',access:'private'}, {building:'house',historic:'monument',name:'X'}, {building:'villa',tourism:'attraction',name:'X'},
    {leisure:'garden'}, {highway:'motorway',name:'King Fahd Road'}, {highway:'rest_area',leisure:'park'}, {highway:'pedestrian',name:'Walk'}, {amenity:'place_of_worship',tourism:'attraction',name:'X'}, {building:'mosque',historic:'ruins',name:'X'},
    {historic:'ruins',name:'Imam Mohammad bin Saud Mosque'}, {tourism:'attraction',name:'جامع الإمام تركي'}, {tourism:'attraction',name:'مسجد الطريف'}, {shop:'mall'}, {shop:'bakery',name:'X'}, {}];
  for (const t of no) assert.equal(kindOf(t), null, JSON.stringify(t));
});
const way = (id, x, y, half, tags) => ({type:'way', id, tags, bounds:{minlon:at(x-half,y)[0],maxlon:at(x+half,y)[0],minlat:at(x,y-half)[1],maxlat:at(x,y+half)[1]}});
const outline = pts => pts.map(([x,y]) => { const p = at(x,y); return {lon:p[0],lat:p[1]}; });
test('an OpenStreetMap answer becomes a clean list', () => {
  const list = readOverpass({elements:[
    way(1, 0, 0, 50, {leisure:'park',name:'حديقة','name:en':'Good Park'}),
    {type:'node',id:2,lon:at(400,0)[0],lat:at(400,0)[1],tags:{tourism:'museum',name:'Museum'}},
    way(3, 60, 0, 10, {leisure:'park',name:'Too close to the museum? no, to Good Park'}),
    way(4, 1000, 1000, 20, {leisure:'park',name:'Inside the school'}),
    way(5, -500, 0, 20, {leisure:'park',name:'In the motorway junction'}),
    way(6, 3000, 0, 900, {leisure:'park',name:'Huge'}),
    way(7, 0, 600, 20, {amenity:'place_of_worship',name:'Mosque'}),
    {type:'way',id:8,tags:{amenity:'school'},geometry:outline([[900,900],[1100,900],[1100,1100],[900,1100],[900,900]])},
    {type:'way',id:9,tags:{highway:'motorway_link'},geometry:outline([[-520,-300],[-520,300]])},
    {type:'relation',id:10,tags:{landuse:'military'},members:[{role:'outer',geometry:outline([[-100,-900],[100,-900],[100,-700]])},{role:'outer',geometry:outline([[100,-700],[-100,-700],[-100,-900]])}]},
    way(11, 0, -800, 20, {leisure:'park',name:'Inside the base'})
  ]}, C.places);
  assert.deepEqual(list.map(q => q.name), ['Museum','Good Park']);
  assert.deepEqual(list[1].half, [50,50]); assert.equal(list[1].id, 'w1'); assert.ok(near(G.xy(list[1].p)[0], 0, .1));
});
test('the map-tile fallback refuses the same places', () => {
  const f = (id, x, y, cls, subclass, name) => ({id, properties:{class:cls,subclass,name}, geometry:{type:'Point',coordinates:at(x,y)}});
  const ground = {properties:{class:'hospital'}, geometry:{type:'Polygon',coordinates:[[at(700,700),at(900,700),at(900,900),at(700,900),at(700,700)]]}};
  const list = readTiles([f(112,0,0,'park','park','Park'), f(122,300,0,'place_of_worship','muslim','Masjid'), f(132,0,300,'school','school','School'), f(142,800,800,'park','park','Hospital garden'), f(152,0,-400,'attraction','attraction','Old Mosque'), f(161,-400,0,'shop','mall','Mall')], [ground], C.places);
  assert.deepEqual(list.map(q => [q.id,q.name]), [['n16','Mall'],['w11','Park']]);
});
test('places are asked for once per square, kept for 30 days, and survive a server failure', async () => {
  let t = T0, asked = 0, down = false, saved = null;
  const answer = {elements:[{type:'node',id:2,lon:at(0,0)[0],lat:at(0,0)[1],tags:{tourism:'museum',name:'Museum'}}]};
  const make = () => createPlaces({P:C.places, now:() => t, store:{get:() => JSON.parse(saved), set:v => saved = JSON.stringify(v)}, ask:async q => { asked++; assert.match(q, /leisure/); if (down) throw new Error('busy'); return answer; }, tiles:() => [place('tile',500,0)]});
  let p = make(); assert.equal(await p.load(at(0,0)), true); assert.equal(p.near(at(10,10)).places.length, 1);
  await p.load(at(20,0)); assert.equal(asked, 1, 'same square: no second request');
  p = make(); await p.load(at(0,0)); assert.equal(asked, 1, 'the cache survives a restart');
  const fine = answer.elements; answer.elements = []; answer.remark = 'runtime error: Query timed out in "query" at line 1 after 20 seconds.'; t += 31*24*HOUR; await p.load(at(0,0)); assert.equal(asked, 2); assert.equal(p.near(at(0,0)).places.length, 1, 'a timed-out answer is never kept as an empty city');
  answer.elements = fine; delete answer.remark; t += HOUR; down = true; await p.load(at(0,0)); assert.equal(asked, 3); assert.equal(p.near(at(0,0)).from, 'osm', 'old data stays when the server is down');
  saved = null; p = make(); t += HOUR; await p.load(at(0,0)); assert.equal(p.near(at(0,0)).from, 'tiles', 'with no cache, the map tiles fill in');
  t += 25*HOUR; down = false; await p.load(at(0,0)); assert.equal(p.near(at(0,0)).from, 'osm', 'and are replaced a day later');
});
test('the query covers the rules and every link target', () => {
  const q = query([24.7,46.5,24.8,46.6], 20); for (const s of ['leisure','mall','square','tourism','historic','military','motorway','place_of_worship','timeout:20','bbox:24.7000,46.5000,24.8000,46.6000']) assert.ok(q.includes(s), s);
});
test('two landmarks are never closer than the spacing', () => {
  const list = thin(Array.from({length:40}, (_,i) => place('p'+i, (i%8)*50, Math.floor(i/8)*50)), C.places);
  for (const a of list) for (const b of list) if (a!==b) assert.ok(G.dist(a.p,b.p) >= C.places.spacing);
});

// ---------- Capturing ----------
test('a loop around a landmark captures it and claims 75 m around it', () => {
  const {rules, w, take} = setup([place('a',0,0), place('b',300,0)]);
  const {events} = take('me','a');
  assert.equal(events[0].code, 'captured'); assert.equal(w.landmarks.a.owner, 'me'); assert.equal(w.landmarks.b, undefined, 'the one outside the loop stays neutral');
  assert.ok(near(rules.area(rules.turfOf(w,'me')), CIRCLE, 120), 'the circle holds the whole 90 m loop');
  assert.ok(pointIn(rules.turfOf(w,'me'), at(0,70))); assert.ok(!pointIn(rules.turfOf(w,'me'), at(0,80)));
});
test('walking the loop for real captures it; a loop beside it does not', () => {
  const beside = walker([place('a',0,0)]); beside.walk([[60,-20],[110,-20],[110,30],[60,30],[60,-24]]);
  assert.equal(beside.s.stats.loops, 1); assert.deepEqual(beside.w.landmarks, {});
  const around = walker([place('a',0,0)]); around.walk([[-45,-45],[45,-45],[45,45],[-45,45],[-45,-49]]);
  assert.equal(around.w.landmarks.a?.owner, 'me'); assert.ok(around.s.drain().some(e => e.code==='captured'));
});
test('the thumb stick claims turf but never touches landmarks', () => {
  const w = walker([place('a',0,0)]); for (const [a,b] of [[[-45,-45],[45,-45]],[[45,-45],[45,45]],[[45,45],[-45,45]],[[-45,45],[-45,-49]]]) for (let k=1;k<=40;k++) w.s.step(at(a[0]+(b[0]-a[0])*k/40, a[1]+(b[1]-a[1])*k/40), true);
  assert.equal(w.s.stats.loops, 1); assert.deepEqual(w.w.landmarks, {});
});
test('a neutral landmark inside your own turf can be captured with a lap', () => {
  const places = [place('a',0,0)], empty = walker([]); empty.walk([[-90,-90],[90,-90],[90,90],[-90,90],[-90,-94]]);
  const inside = walker(places, {world:empty.w}); inside.walk([[-45,-45],[45,-45],[45,45],[-45,45],[-45,-49]]);
  assert.equal(inside.w.landmarks.a?.owner, 'me');
});
test('a rival loop takes the landmark and the land, and says so', () => {
  const {rules, w, take, places} = setup([place('a',0,0)]); take('me','a');
  const {events} = take('rival','a', T0+HOUR);
  const lost = events.find(e => e.code==='lost'); assert.deepEqual([lost.player,lost.by,lost.landmark.name,lost.t], ['me','rival','a',T0+HOUR]);
  assert.equal(w.landmarks.a.owner, 'rival'); assert.ok(rules.area(rules.turfOf(w,'me')) < 5); assert.ok(events.find(e => e.code==='turfLost').area > 17000);
  assert.equal(rules.landmarks(w, places).length, 1, 'an owned landmark is not listed twice');
});
test('a rival loop that only clips the circle takes that part and leaves the landmark', () => {
  const {rules, w, take} = setup([place('a',0,0)]); take('me','a');
  rules.claimLoop(w, 'rival', [at(50,-40),at(130,-40),at(130,40),at(50,40),at(50,-40)], [], T0+1);
  assert.equal(w.landmarks.a.owner, 'me'); assert.ok(!pointIn(rules.turfOf(w,'me'), at(60,0))); assert.ok(pointIn(rules.turfOf(w,'me'), at(-60,0)));
});
