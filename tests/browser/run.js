// node tests/browser/run.js [name]: plays the real pages in a phone-size browser.
import assert from 'node:assert/strict';
import { start } from './city.js';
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

const city = await start(); let failed = 0;
for (const t of tests.filter(t => !only || t.name.includes(only))) {
  const began = Date.now();
  try { await t.run(city); console.log(`ok    ${t.name} (${((Date.now()-began)/1000).toFixed(0)} s)`); }
  catch (e) { failed++; console.log(`FAIL  ${t.name}\n      ${String(e.stack).split('\n').slice(0,6).join('\n      ')}`); }
}
await city.stop(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
