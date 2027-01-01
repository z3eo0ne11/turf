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

const city = await start(); let failed = 0;
for (const t of tests.filter(t => !only || t.name.includes(only))) {
  const began = Date.now();
  try { await t.run(city); console.log(`ok    ${t.name} (${((Date.now()-began)/1000).toFixed(0)} s)`); }
  catch (e) { failed++; console.log(`FAIL  ${t.name}\n      ${String(e.stack).split('\n').slice(0,6).join('\n      ')}`); }
}
await city.stop(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
