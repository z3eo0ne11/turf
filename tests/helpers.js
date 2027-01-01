import clipModule from 'polygon-clipping';
import { CONFIG } from '../game/config.js';
import { flat } from '../game/geo.js';
export const clip = clipModule.default ?? clipModule;
export const C = structuredClone(CONFIG);
export const HOUR = 3600e3, T0 = Date.UTC(2027, 0, 1, 12);
export const ORIGIN = [46.5752, 24.7357];
export const G = flat(ORIGIN);
export const at = (x, y) => G.ll([x, y]);             // metres east and north of the origin
export const box = (x, y, half) => [at(x-half,y-half), at(x+half,y-half), at(x+half,y+half), at(x-half,y+half), at(x-half,y-half)];
export const near = (a, b, tolerance) => Math.abs(a-b) <= tolerance;
export function random(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

import { createRules } from '../game/rules.js';
import { createSession, freshStats } from '../game/session.js';
export const place = (id, x, y, name=id) => ({id, name, kind:'park', p:at(x,y), half:[0,0]});
export const ring = (x, y, half=45) => box(x, y, half);
// A world with a clock the test sets by hand.
export function setup(places=[], config=C) {
  const rules = createRules(config, clip), w = rules.fresh(T0);
  return {rules, w, places, take:(player, id, t=T0, half=45) => { const q = places.find(q => q.id===id), [x,y] = G.xy(q.p); return rules.claimLoop(w, player, ring(x,y,half), places, t); }};
}
// A session walked with fixes one second apart.
export function walker(places=[], {world, config=C, start=T0}={}) {
  const clock = {t:start}, rules = createRules(config, clip), w = world ?? rules.fresh(start);
  const s = createSession({config, clip, now:() => clock.t, world:w, stats:freshStats(), places:() => places});
  const fix = (x, y, {dt=1, accuracy=5, speed=null}={}) => { clock.t += dt*1000; return s.fix({p:at(x,y), accuracy, speed, t:clock.t}); };
  const walk = (points, pace=1.4) => { const kinds = []; for (let i=1;i<points.length;i++) { const [a,b]=[points[i-1],points[i]], n=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/pace)); for (let k=1;k<=n;k++) kinds.push(fix(a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n).kind); } return kinds; };
  return {s, w, clock, fix, walk};
}
