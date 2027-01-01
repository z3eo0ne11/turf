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
