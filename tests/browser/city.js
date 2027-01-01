// A phone-size browser with a made-up city, so the whole game can be tested without a network.
// Map tiles, libraries and OpenStreetMap places are all answered from here.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import geojsonvt from 'geojson-vt';
import vtpbf from 'vt-pbf';
import { flat } from '../../game/geo.js';
import { CONFIG } from '../../game/config.js';

const ROOT = path.resolve(import.meta.dirname, '../..'), MODULES = path.join(ROOT, 'node_modules');
export const SHOTS = path.join(import.meta.dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
export const G = flat(CONFIG.demo.start), at = (x,y) => G.ll([x,y]);
const TYPES = {html:'text/html', js:'text/javascript', css:'text/css', jpg:'image/jpeg', json:'application/json'};
const F = (geometry, properties, id) => ({type:'Feature', id, properties, geometry});
const square = (x,y,w,h) => ({type:'Polygon', coordinates:[[at(x,y),at(x+w,y),at(x+w,y+h),at(x,y+h),at(x,y)]]});

const layers = {building:[], transportation:[], poi:[], landuse:[]};
for (let i=-14;i<=14;i++) {
  layers.transportation.push(F({type:'LineString',coordinates:[at(i*100,-1400),at(i*100,1400)]},{class:i%4?'minor':'secondary'}), F({type:'LineString',coordinates:[at(-1400,i*100),at(1400,i*100)]},{class:'minor'}));
  for (let j=-14;j<14;j++) for (const [u,v] of [[15,15],[55,15],[15,55],[55,55]]) if ((i*5+j*3+u)%4) layers.building.push(F(square(i*100+u,j*100+v,30,30),{render_height:5+((i*7+j*13+u)&11)},layers.building.length+1));
}
// what the real tiles carry: points with class, subclass and name; ids are OSM id * 10 + 1 node, 2 way, 3 relation
const poi = (n,x,y,cls,subclass,name) => layers.poi.push(F({type:'Point',coordinates:at(x,y)},{class:cls,subclass,name,name_en:name},n));
poi(5012, 250, 250, 'park', 'park', 'Tile Park'); poi(5021, -250, 250, 'attraction', 'museum', 'Tile Museum');
poi(5031, 150, -250, 'place_of_worship', 'muslim', 'Tile Mosque'); poi(5041, 350, 50, 'school', 'school', 'Tile School');
const index = Object.fromEntries(Object.entries(layers).map(([k,features]) => [k, geojsonvt({type:'FeatureCollection',features},{maxZoom:14,extent:4096,buffer:64})]));

export async function start() {
  const server = http.createServer((q,r) => {
    let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html';
    const f = path.join(ROOT, u); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.statusCode=404; return r.end(); }
    r.setHeader('content-type', TYPES[f.split('.').pop()] ?? 'application/octet-stream'); r.setHeader('cache-control','no-store'); r.end(fs.readFileSync(f));
  });
  await new Promise(ok => server.listen(0, ok));
  const base = `http://localhost:${server.address().port}`;
  const executablePath = process.env.CHROME ?? ['/usr/bin/google-chrome','/usr/bin/chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(fs.existsSync);
  const browser = await chromium.launch({executablePath, args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});

  // osm: the Overpass answer, or null to make that server fail. gps: feed fixes with page.gps(x, y, seconds, speed).
  async function phone({osm=null, width=390, height=760, scale=1, context}={}) {
    const cx = context ?? await browser.newContext({viewport:{width,height}, deviceScaleFactor:scale, hasTouch:true, isMobile:true});
    const page = await cx.newPage(); page.errors = []; page.asked = [];
    page.on('pageerror', e => page.errors.push(e.message));
    page.on('console', m => { if (m.type()==='error' && !/Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
    await cx.unroute(/^https:/).catch(() => {});
    await cx.route(/^https:/, async route => {
      const u = route.request().url(), headers = {'access-control-allow-origin':'*'}; let m;
      if (m = u.match(/jsdelivr\.net\/npm\/(@?[^@]+)@[^/]+\/(.*)/)) { const f = path.join(MODULES, m[1], m[2]); return route.fulfill({body:fs.readFileSync(f), contentType:TYPES[f.split('.').pop()], headers}); }
      if (u.endsWith('/planet')) return route.fulfill({json:{tilejson:'3.0.0', tiles:['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], minzoom:0, maxzoom:14, attribution:'test city'}, headers});
      if (m = u.match(/\/t\/(\d+)\/(\d+)\/(\d+)/)) { const o = {}; for (const k in index) { const t = index[k].getTile(+m[1],+m[2],+m[3]); if (t) o[k] = t; } return route.fulfill({body:Buffer.from(vtpbf.fromGeojsonVt(o,{version:2})), headers}); }
      if (u.startsWith(CONFIG.places.endpoint)) { page.asked.push(new URLSearchParams(route.request().postData()).get('data')); return osm ? route.fulfill({json:osm, headers}) : route.fulfill({status:504, body:'busy', headers}); }
      return route.abort();
    });
    await page.addInitScript(() => { // a GPS the tests control
      Object.defineProperty(navigator, 'geolocation', {value:{watchPosition(ok) { self.__fix = ok; return 1; }, getCurrentPosition(ok) { ok({coords:{longitude:46.5752,latitude:24.7357,accuracy:5,speed:0},timestamp:Date.now()}); }}});
      Object.defineProperty(navigator, 'vibrate', {value:() => true});
    });
    let clock = Date.now();
    page.gps = async (x, y, seconds=1, {speed=null, accuracy=5}={}) => { const p = at(x,y); clock += seconds*1000; await page.evaluate(([longitude,latitude,accuracy,speed,timestamp]) => self.__fix({coords:{longitude,latitude,accuracy,speed},timestamp}), [p[0],p[1],accuracy,speed,clock]); };
    page.walk = async (points, pace=1.4) => { // walk straight lines between points, one fix a second
      for (let i=1;i<points.length;i++) { const [a,b]=[points[i-1],points[i]], n=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/pace)); for (let k=1;k<=n;k++) await page.gps(a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n); }
    };
    page.says = id => page.textContent('#'+id);
    page.shot = name => page.screenshot({path:path.join(SHOTS, name+'.png')});
    page.stick = async (moves) => { // [[x, y, ms], ...]
      const b = await page.locator('#stick').boundingBox(), X=b.x+60, Y=b.y+60; await page.mouse.move(X,Y); await page.mouse.down();
      for (const [x,y,ms] of moves) { await page.mouse.move(X+x*50, Y-y*50); await page.waitForTimeout(ms); } await page.mouse.up();
    };
    return {page, cx};
  }
  return {base, phone, stop: async () => { await browser.close(); server.close(); }};
}
