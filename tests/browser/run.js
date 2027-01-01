// node tests/browser/run.js [name]: plays the real pages in a phone-size browser.
import assert from 'node:assert/strict';
import { start, G } from './city.js';
const only = process.argv[2], tests = [], test = (name, run) => tests.push({name, run});

for (const url of ['/', '/pbr/?look=classic']) test('existing loop claiming still works on '+url, async ({base, phone}) => {
  const {page, cx} = await phone();
  await page.goto(base+url); await page.click('#goGps'); await page.gps(0,0);
  await page.walk([[0,0],[40,0],[40,40],[0,40],[0,-4]]);
  assert.match(await page.says('area'), /^1,[3-7]\d\d m²$/); assert.match(await page.says('pop'), /^\+1,\d\d\d m²$/);
  await page.waitForTimeout(700); assert.match(await page.says('msg'), /It’s yours/); await page.click('[data-r=yes]');
  for (let i=1;i<=8;i++) await page.gps(40*i, 0); await page.waitForTimeout(700); assert.match(await page.says('msg'), /Too fast/);
  const before = await page.says('area'); await page.reload(); await page.click('#goGps'); await page.gps(0,0); assert.equal(await page.says('area'), before, 'turf is still there after a reload');
  assert.deepEqual(page.errors, []); await cx.close();
});

test('the meadow look plays exactly the same, and the look can be changed in the game', async ({base, phone}) => {
  const areas = []; let page, cx;
  for (const look of ['classic','meadow']) { await cx?.close(); ({page, cx} = await phone({osm:{elements:[]}})); await page.goto(base+'/?look='+look); await page.click('#goGps'); await page.gps(0,0); await page.walk([[0,0],[40,0],[40,40],[0,40],[0,-4]]); areas.push(await page.says('area')); }
  assert.notEqual(areas[0], '0 m²'); assert.equal(areas[1], areas[0]); assert.equal(await page.locator('#sky').count(), 1); await page.waitForTimeout(1500); await page.shot('meadow');
  await page.goto(base+'/'); assert.equal(await page.locator('body.look-meadow').count(), 0, 'the normal page keeps its look'); await page.click('#goGps'); await page.gps(0,0);
  for (const want of ['realistic desert','spring meadow']) { await page.click('#menuBtn'); await page.click('#look'); await page.waitForTimeout(1500); await page.click('#goGps'); await page.gps(0,0); assert.match(await page.says('look'), new RegExp(want)); }
  assert.equal(await page.says('area'), areas[0], 'turf survives a change of look'); assert.deepEqual(page.errors, []); await cx.close();
});

test('thumb stick still works', async ({base, phone}) => {
  const {page, cx} = await phone();
  await page.goto(base+'/'); await page.click('#goDemo'); await page.waitForTimeout(1500);
  await page.stick([[0,1,5000],[1,0,5000],[0,-1,5000],[-1,0,7000]]); await page.waitForTimeout(600);
  assert.notEqual(await page.says('area'), '0 m²'); assert.deepEqual(page.errors, []); await cx.close();
});

// Three landmarks around the start and one far away, as OpenStreetMap would answer.
const node = (id, x, y, tags) => { const p = G.ll([x,y]); return {type:'node', id, lon:p[0], lat:p[1], tags}; };
const OSM = {elements:[node(1,0,160,{leisure:'park',name:'حديقة السلام','name:en':'Al Salam Park'}), node(2,420,160,{shop:'mall',name:'Palm Mall'}), node(3,210,520,{tourism:'museum',name:'Old Fort Museum'}), node(4,210,300,{place:'square',name:'Clock Plaza'}),
  node(5,1900,160,{leisure:'park',name:'Far Park'}), node(6,-300,160,{amenity:'place_of_worship',religion:'muslim',name:'Mosque'}), node(7,-300,400,{tourism:'attraction',name:'King Saud Mosque'}), node(8,300,-300,{amenity:'school',name:'School'})]};
const lap = (x, y, h=46) => [[x-h,y-h],[x+h,y-h],[x+h,y+h],[x-h,y+h],[x-h,y-h-5]];
const pin = (page, name) => page.locator('.lm', {hasText:name});

test('landmarks: load, refuse, capture, card, link, triangle, income', async ({base, phone}) => {
  const {page, cx} = await phone({osm:OSM});
  await page.goto(base+'/'); await page.click('#goGps'); await page.gps(0,0); await pin(page,'Al Salam Park').waitFor({state:'attached'});
  assert.equal(page.asked.length, 1); assert.equal(await page.locator('.lm').count(), 5, 'no mosque and no school'); assert.equal(await page.locator('.lm.free').count(), 5);
  await page.walk([[0,0],...lap(0,160)]); await page.waitForTimeout(700);
  assert.match(await page.says('toast'), /Captured Al Salam Park/); assert.equal(await pin(page,'Al Salam Park').getAttribute('aria-label').then(s => /Yours, 100%, 3 d 0 h left/.test(s)), true);
  await page.click('[data-r=yes]'); await page.shot('capture');
  await page.walk([[-46,109],[420-46,114],...lap(420,160)]); await page.walk([[374,109],[420,160]]); await page.waitForTimeout(700); if (await page.locator('#rate').isVisible()) await page.click('[data-r=yes]'); await page.waitForTimeout(600);
  assert.match(await page.says('here'), /You’re at Palm Mall/); await page.click('#here'); assert.match(await page.says('sheet'), /Supply lines: 0 of 3/); await page.shot('card');
  await page.locator('#sheet li', {hasText:'Al Salam Park'}).getByRole('button').click(); await page.waitForTimeout(300); assert.match(await page.says('sheet'), /Supply lines: 1 of 3/); await page.click('#sheet .x');
  await page.walk([[420,160],[210-46,520-46],...lap(210,520)]); await page.walk([[164,469],[210,520]]); await page.waitForTimeout(700); if (await page.locator('#rate').isVisible()) await page.click('[data-r=yes]'); await page.waitForTimeout(600);
  await page.click('#here'); for (const n of ['Palm Mall','Al Salam Park']) { await page.locator('#sheet li', {hasText:n}).getByRole('button').click(); await page.waitForTimeout(300); }
  assert.match(await page.says('toast'), /Triangle closed/); await page.click('#sheet .x'); await page.waitForTimeout(600); await page.shot('triangle');
  const rate = +(await page.says('supplies')).match(/\+([\d.]+)\/h/)[1]; assert.ok(rate > 8 && rate < 40, rate+' an hour');
  await page.click('#logBtn'); assert.match(await page.says('sheet'), /Linked Old Fort Museum to Al Salam Park/); await page.shot('log');
  assert.deepEqual(page.errors, []); await cx.close();
});

const until = async (page, id, pattern, seconds=60) => { for (let i=0;i<seconds*4;i++) { const s = await page.says(id).catch(() => ''); if (pattern.test(s) && await page.locator('#'+id).isVisible()) return s; await page.waitForTimeout(250); } assert.fail(`#${id} never said ${pattern}: "${await page.says(id)}"`); };
const tool = async (page, name) => { if (await page.locator('#test').isHidden()) await page.click('#testBtn'); await page.locator('#test').getByRole('button', {name, exact:true}).click(); };
const quiet = async page => { if (await page.locator('#rate').isVisible()) await page.click('[data-r=yes]'); await page.waitForTimeout(600); };
const supplies = async page => { const m = (await page.says('supplies')).match(/^([\d,]+) supplies · \+([\d.]+)\/h/); return {have:+m[1].replace(',',''), rate:+m[2]}; };
const linkTo = async (page, name) => { await page.locator('#sheet li', {hasText:name}).getByRole('button', {name:'Link', exact:true}).click(); await page.waitForTimeout(400); };

test('test mode: the whole game on one phone', async ({base, phone}) => {
  const {page, cx} = await phone({osm:{elements:[]}});
  await page.goto(base+'/'); await page.click('#goTest'); await until(page,'toast',/Test mode/); await tool(page,'Add 6 test landmarks'); await until(page,'toast',/6 test landmarks/); await page.shot('test-panel');
  const order = ['Test Plaza','Test Museum','Test Park','Test Mall'];
  await tool(page,'Capture nearest'); await until(page,'toast',/Captured Test Plaza/); await quiet(page); await until(page,'here',/You’re at Test Plaza/);
  const got = ['Test Plaza'];
  for (let i=0;i<3;i++) { await tool(page,'Capture nearest'); const name = (await until(page,'toast',/Walking a loop around/)).match(/around (.*?)Watch/)[1]; await until(page,'toast',new RegExp('Captured '+name),90); await quiet(page); await until(page,'here',new RegExp('You’re at '+name)); got.push(name); }
  assert.deepEqual([...got].sort(), [...order].sort());
  const last = got[3]; await page.click('#here'); for (const n of got.slice(0,3)) await linkTo(page,n); await page.click('#sheet .x');   // three lines from here
  const go = async name => { await page.locator('.lm',{hasText:name}).evaluate(b => b.click()); await page.locator('#sheet').getByRole('button',{name:'Walk me there'}).click(); await until(page,'here',new RegExp('You’re at '+name),90); await page.click('#here'); };
  await go(got[2]); await linkTo(page,got[1]); await linkTo(page,got[0]); await page.click('#sheet .x');
  await go(got[1]); await linkTo(page,got[0]); await until(page,'toast',/Triangle closed/); await page.click('#sheet .x');       // now all six lines: one triangle and three inside it
  let s = await supplies(page); assert.ok(s.rate > 20 && s.rate < 30, 'overlaps paid once: '+s.rate); await page.waitForTimeout(500); await page.shot('test-triangles');
  await tool(page,'+1 h'); await page.waitForTimeout(700); let n = await supplies(page); assert.ok(Math.abs(n.have-s.have-s.rate) <= 2, `one hour paid ${n.have-s.have}, rate ${s.rate}`);
  await tool(page,'+24 h'); await page.waitForTimeout(700); await page.locator('.lm',{hasText:got[0]}).evaluate(b => b.click()); await until(page,'sheet',/6[5-7]% strength. Neutral in 1 d 2[2-3] h/); await page.shot('test-decay'); await page.click('#sheet .x');
  await tool(page,'Cuts my line'); await until(page,'toast',/A rival is walking a loop across/); await until(page,'toast',/Supply line cut: .*A rival’s loop crossed it/); await page.shot('test-cut'); n = await supplies(page); assert.ok(n.rate <= s.rate); // an inner line: the big triangle still covers the same turf
  await tool(page,'Takes nearest landmark of mine'); await until(page,'toast',/Lost Test .*took the 75 m claim/); await page.waitForTimeout(600); await page.shot('test-lost'); n = await supplies(page); assert.ok(n.rate < s.rate, 'income fell with the landmark');
  await tool(page,'Takes my turf'); await until(page,'toast',/Lost [\d,]+ m² of turf/);
  await tool(page,'GPS jump'); await until(page,'toast',/GPS jump ignored.*3.0 km away/);
  await tool(page,'Walking 5 km/h'); if (await page.locator('#test').isVisible()) await page.click('#testBtn'); await page.stick([[0,1,3500]]); await until(page,'msg',/Too fast to claim/); assert.match(await page.says('sub'), /about 4\d km\/h. Claiming pauses above 15 km\/h/); await page.shot('test-fast');
  await tool(page,'+72 h'); await until(page,'toast',/turned neutral.*Nobody visited it for 72 hours/); n = await supplies(page); assert.equal(n.rate, 0); assert.equal(await page.locator('.lm.me').count(), 0);
  await page.reload(); await page.click('#goTest'); const log = await until(page,'sheet',/While you were away/); for (const w of [/turned neutral/,/Supply line cut/,/A rival closed a loop/,/2027|\d\d:\d\d/]) assert.match(log, w); await page.shot('test-away');
  await page.click('#sheet .x'); await page.waitForTimeout(700); assert.equal(await page.locator('#logBtn i').isVisible(), false, 'all losses read');
  assert.equal(await page.evaluate(() => [localStorage['haboob-step1'], localStorage['haboob-rules-v1']].map(v => v ?? null).join()), ',', 'the real save was never touched');
  await tool(page,'Start the test over'); await page.waitForTimeout(1500); await page.click('#goTest'); await page.waitForTimeout(1000); assert.equal(await page.says('area'), '0 m²');
  assert.deepEqual(page.errors, []); await cx.close();
});

test('closed for three days: the real game works it out from timestamps', async ({base, phone}) => {
  const {page, cx} = await phone({osm:OSM}); await page.goto(base+'/'); await page.click('#goGps'); await page.gps(0,0); await pin(page,'Al Salam Park').waitFor({state:'attached'});
  await page.walk([[0,0],...lap(0,160)]); await until(page,'toast',/Captured Al Salam Park/); await page.waitForTimeout(600);
  await page.addInitScript(() => { const real = Date.now; Date.now = () => real()+73*3600e3; }); await page.reload(); await page.click('#goGps');
  assert.match(await until(page,'sheet',/While you were away/), /Al Salam Park turned neutral/); await page.click('#sheet .x'); await page.gps(0,0); await page.waitForTimeout(700); const kept = +(await page.says('area')).replace(/\D+2?$|,/g,''); assert.ok(kept > 7800 && kept < 8800, `the 92 m loop stays and the circle is gone: ${kept} m²`); assert.deepEqual(page.errors, []); await cx.close();
});

test('map tiles fill in when the landmark server is down', async ({base, phone}) => {
  const {page, cx} = await phone({osm:null}); await page.goto(base+'/'); await page.click('#goGps'); await page.gps(0,0);
  let names = []; for (let i=0;i<300 && !names.length;i++) { await page.waitForTimeout(250); await page.gps(0,0,.25); names = await page.locator('.lm .nm').allTextContents(); }
  assert.deepEqual(names.sort(), ['Tile Museum','Tile Park']); await page.click('#menuBtn'); assert.match(await page.inputValue('#report'), /Landmarks known here: 2 \(map tiles\)/); assert.deepEqual(page.errors, []); await cx.close();
});

test('the thumb stick cannot touch landmarks, and a release build has no test mode', async ({base, phone}) => {
  const {page, cx} = await phone({osm:OSM}); await cx.route('**/game/config.js', async r => { const a = await r.fetch(); r.fulfill({response:a, body:(await a.text()).replace("build: 'dev'","build: 'release'")}); });
  const asked = []; page.on('request', r => asked.push(r.url())); await page.goto(base+'/'); await page.waitForTimeout(800); assert.equal(await page.locator('#goTest').count(), 0);
  await page.click('#goDemo'); await pin(page,'Al Salam Park').waitFor({state:'attached'}); await page.locator('.lm',{hasText:'Al Salam Park'}).evaluate(b => b.click()); assert.match(await page.says('sheet'), /thumb stick cannot capture/); assert.ok(!asked.some(u => u.includes('testmode'))); assert.deepEqual(page.errors, []); await cx.close();
});

const city = await start(); let failed = 0;
for (const t of tests.filter(t => !only || t.name.includes(only))) {
  const began = Date.now();
  try { await t.run(city); console.log(`ok    ${t.name} (${((Date.now()-began)/1000).toFixed(0)} s)`); }
  catch (e) { failed++; console.log(`FAIL  ${t.name}\n      ${String(e.stack).split('\n').slice(0,6).join('\n      ')}`); }
}
await city.stop(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
