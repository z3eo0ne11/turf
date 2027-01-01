// Landmarks from OpenStreetMap: what to ask for, what to refuse, and a cache. No screen.
import { flat, pointIn } from './geo.js';

const set = s => new Set(s.split(' '));
const SIGHT = set('attraction museum gallery viewpoint zoo theme_park aquarium');
const HERITAGE = set('monument memorial castle fort ruins archaeological_site city_gate tower');
const NO_AMENITY = set('place_of_worship school kindergarten college university hospital clinic doctors police prison courthouse townhall fire_station embassy public_building grave_yard');
const NO_BUILDING = set('mosque church temple school kindergarten college university hospital government military house detached residential apartments villa terrace semidetached_house dormitory');
const NO_LANDUSE = set('military education religious cemetery');
const NO_ACCESS = set('private no military permit residents');
const NO_HISTORIC = set('mosque church tomb cemetery wayside_shrine');
// Names catch what tags miss: mosques, schools, hospitals, government, military and gated compounds.
const NO_NAME = /mosque|masjid|musall?a|مسجد|مصل[ىي]|جامع(?![ةه])|school|مدرس[ةه]|hospital|مستشفى|ministry|وزارة|embassy|سفارة|military|عسكري|police|شرطة|governorate|إمارة|royal court|الديوان الملكي|قصر الحكم|compound|كمباوند|مجمع سكني|cemetery|مقبرة/i;
const LABEL = {park:'Park', plaza:'Plaza', mall:'Mall', market:'Market', landmark:'Landmark'};
const RANK = {landmark:0, mall:1, market:2, plaza:3, park:4};

const names = t => [t.name, t['name:en'], t['name:ar'], t.alt_name, t.official_name].filter(Boolean);

// Places that may never be captured, whatever else they are tagged as.
export function refused(t) {
  return NO_ACCESS.has(t.access) || 'military' in t || NO_LANDUSE.has(t.landuse) || NO_AMENITY.has(t.amenity) || NO_BUILDING.has(t.building)
    || NO_HISTORIC.has(t.historic) || 'office' in t || 'government' in t || 'diplomatic' in t || 'healthcare' in t || 'religion' in t
    || ('highway' in t && !(t.highway==='pedestrian' && t.place==='square')) || names(t).some(n => NO_NAME.test(n));
}
// The kind of landmark a place is, or null when it is not one.
export function kindOf(t) {
  if (!t || refused(t)) return null;
  const named = names(t).length > 0;
  if (t.shop==='mall') return named ? 'mall' : null;
  if (t.place==='square') return 'plaza';
  if (SIGHT.has(t.tourism) || HERITAGE.has(t.historic) || t.amenity==='fountain') return named ? 'landmark' : null;
  if (t.amenity==='marketplace') return named ? 'market' : null;
  if (t.leisure==='park') return 'park';
  if (t.leisure==='garden') return named ? 'park' : null;   // unnamed gardens are mostly private
  return null;
}
// Grounds no landmark may stand in.
const forbiddenGround = t => NO_LANDUSE.has(t.landuse) || 'military' in t || NO_AMENITY.has(t.amenity) || t.office==='government' || 'government' in t || t.healthcare==='hospital';

export function query([south, west, north, east], seconds) {
  const any = s => `"^(${s})$"`, b = [south,west,north,east].map(n => n.toFixed(4)).join(',');
  return `[out:json][timeout:${seconds}][bbox:${b}];
(nwr[leisure~${any('park|garden')}];nwr[shop=mall];nwr[place=square];nwr[tourism~${any([...SIGHT].join('|'))}];nwr[historic~${any([...HERITAGE].join('|'))}];nwr[amenity~${any('marketplace|fountain')}];);
out bb;
(wr[landuse~${any([...NO_LANDUSE].join('|'))}];wr[military];wr[amenity~${any([...NO_AMENITY].join('|'))}];wr[office=government];wr[government];wr[healthcare=hospital];);
out geom;
way[highway~"^(motorway|trunk)(_link)?$"];
out geom;`;
}

// Overpass answer in, landmarks out.
export function readOverpass(json, P) {
  // The server can answer 200 with a remark like "runtime error: Query timed out" and a short list. That is a failure, not an empty city.
  if (!Array.isArray(json?.elements) || /error|timed out/i.test(json.remark ?? '')) throw new Error(json?.remark ?? 'no places');
  const found = [], grounds = [], roads = [];
  for (const e of json.elements) {
    const t = e.tags ?? {}, line = e.geometry?.filter(Boolean).map(q => [q.lon,q.lat]);
    if (/^(motorway|trunk)(_link)?$/.test(t.highway)) { if (line) roads.push(line); continue; }
    if (forbiddenGround(t)) { // even-odd over the outline pieces works without joining them up
      const parts = line ? [line] : (e.members ?? []).filter(m => m.geometry && m.role!=='inner').map(m => m.geometry.filter(Boolean).map(q => [q.lon,q.lat]));
      if (parts.length) grounds.push(parts);
      continue;
    }
    const kind = kindOf(t); if (!kind) continue;
    const b = e.bounds, p = e.type==='node' ? [e.lon,e.lat] : b && [(b.minlon+b.maxlon)/2, (b.minlat+b.maxlat)/2]; if (!p || p.some(n => !Number.isFinite(n))) continue;
    const half = b && e.type!=='node' ? flat(p).xy([b.maxlon,b.maxlat]).map(n => Math.round(n)) : [0,0];
    found.push({id:e.type[0]+e.id, name:t['name:en'] || t.name || t['name:ar'] || LABEL[kind], kind, p, half});
  }
  return thin(found.filter(q => !grounds.some(parts => insidePieces(parts, q.p)) && !roads.some(r => lineGap(r, q.p) < P.roadGap)), P);
}
function insidePieces(parts, p) {
  let c = false;
  for (const r of parts) for (let i=1;i<r.length;i++) { const a=r[i-1], b=r[i]; if ((a[1]>p[1]) !== (b[1]>p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) c = !c; }
  return c;
}
function lineGap(r, p) {
  const m = r.map(flat(p).xy); let best = Infinity;
  for (let i=1;i<m.length;i++) { const [a,b]=[m[i-1],m[i]], dx=b[0]-a[0], dy=b[1]-a[1], k=Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/(dx*dx+dy*dy || 1))); best = Math.min(best, Math.hypot(a[0]+k*dx, a[1]+k*dy)); }
  return best;
}

// Places already inside the game's own map tiles. Fewer tags, no plazas, but always there.
const TILE_KIND = {park:'park', garden:'park', mall:'mall', marketplace:'market', museum:'landmark', attraction:'landmark', gallery:'landmark', viewpoint:'landmark', zoo:'landmark', theme_park:'landmark', aquarium:'landmark', monument:'landmark', castle:'landmark', ruins:'landmark'};
const TILE_GROUND = set('military school university kindergarten college hospital cemetery');
export function readTiles(pois, landuse, P) {
  const grounds = landuse.filter(f => TILE_GROUND.has(f.properties.class)).flatMap(f => f.geometry.type==='Polygon' ? [[f.geometry.coordinates]] : f.geometry.type==='MultiPolygon' ? [f.geometry.coordinates] : []);
  const found = new Map();
  for (const f of pois) {
    const t = f.properties, kind = TILE_KIND[t.subclass], name = t.name_en || t['name:latin'] || t.name;
    if (!kind || f.geometry.type!=='Point' || !name || [name, t.name].some(n => n && NO_NAME.test(n)) || f.id == null) continue;
    const p = f.geometry.coordinates.slice(), id = (' nwr'[f.id%10] || 't') + Math.floor(f.id/10);
    if (!grounds.some(g => pointIn(g, p))) found.set(id, {id, name, kind, p, half:[0,0]});
  }
  return thin([...found.values()], P);
}

// Best first, then drop anything too close to a better one.
export function thin(list, P) {
  const size = q => q.half[0]*q.half[1], kept = [];
  for (const q of list.filter(q => Math.max(...q.half)*2 <= P.maxSize).sort((a,b) => RANK[a.kind]-RANK[b.kind] || size(b)-size(a) || (a.id<b.id?-1:1)))
    if (kept.length < P.perCell && !kept.some(k => flat(k.p).dist(k.p,q.p) < P.spacing)) kept.push(q);
  return kept;
}

// One request per square of about 2 km, kept for a month.
// store: {get(), set(value)}. ask: query text -> Overpass json (or throws). tiles: () => places read from the map.
export function createPlaces({P, store, ask, tiles, now}) {
  const cells = store.get()?.cells ?? {}, DAY = 864e5; let busy = null, failedAt = -Infinity;
  const cellOf = p => [Math.floor(p[0]/P.cellDegrees), Math.floor(p[1]/P.cellDegrees)];
  const good = c => c && now()-c.t < (c.from==='tiles' ? P.fallbackCacheDays : P.cacheDays)*DAY;
  function keep(key, from, places) {
    cells[key] = {t:now(), from, places};
    for (const k of Object.keys(cells).sort((a,b) => cells[b].t-cells[a].t).slice(P.maxCells)) delete cells[k];
    store.set({cells});
  }
  return {
    // Landmarks known around p right now, and where they came from. Never waits.
    near(p) {
      const [x,y] = cellOf(p), c = cells[x+'_'+y]; if (c) return {places:c.places, from:c.from, loading:!!busy};
      const around = new Map(); // not loaded yet: use what the neighbours know
      for (let i=-1;i<2;i++) for (let j=-1;j<2;j++) for (const q of cells[(x+i)+'_'+(y+j)]?.places ?? []) around.set(q.id, q);
      return {places:[...around.values()], from:null, loading:!!busy};
    },
    // Loads the square around p if it is missing or old. Resolves to true when something changed.
    async load(p) {
      const [x,y] = cellOf(p), key = x+'_'+y;
      if (busy || good(cells[key]) || now()-failedAt < P.retrySeconds*1000) return false;
      busy = key;
      try {
        const d = P.cellDegrees, my = P.marginMetres/111320, mx = my/Math.cos(p[1]*Math.PI/180);
        keep(key, 'osm', readOverpass(await ask(query([y*d-my, x*d-mx, (y+1)*d+my, (x+1)*d+mx], P.timeoutSeconds)), P)); return true;
      } catch {
        if (cells[key]?.from==='osm') { failedAt = now(); return false; }   // old real data beats the fallback
        const found = tiles(); if (found.length) keep(key, 'tiles', found); else failedAt = now();
        return found.length > 0;
      } finally { busy = null; }
    }
  };
}
