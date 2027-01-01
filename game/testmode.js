// Test mode: simulated walking, a simulated rival and a clock that can skip. Dev builds only (see CONFIG.build).
// It feeds the game the same kind of GPS fixes a phone does, so every rule and filter is really exercised.
import { flat } from './geo.js';
import { stepTrail } from './loops.js';

const CLOCK='haboob-test-clock', SPOTS='haboob-test-places', AT='haboob-test-at';

export function createTest({C, $, hud, read, write, game, map, mapReady, fix, now, news, restart, save}) {
  const K = C.test, el = (tag, props={}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  let shift = read(CLOCK) ?? 0, spots = read(SPOTS) ?? [], at = read(AT) ?? C.demo.start, t = Date.now(), pace = 'walk', route = [], since = 0, still = 0, rival = null;

  // ---------- Panel ----------
  const style = el('style', {textContent:`#testBtn{pointer-events:auto;background:var(--sun)}#test{position:fixed;z-index:9;left:12px;width:244px;box-shadow:0 4px 18px #3a162055;padding:10px;border-radius:16px;background:var(--paper);display:grid;grid-template-columns:repeat(6,1fr);gap:6px;overflow:auto}#test[hidden]{display:none}
#test p{grid-column:span 6;margin:4px 2px 0;font-size:14px;font-weight:700}#test button{grid-column:span 3;min-height:44px;padding:4px 6px;border-radius:11px;background:#f0d6ae;font-size:14px;line-height:1.15}#test .third{grid-column:span 2}#test .full{grid-column:span 6}#test .r{background:#6a3fa0;color:#fff}`});
  const clock = el('p'), speed = el('button', {onclick:() => { pace = pace==='walk' ? 'drive' : 'walk'; label(); }});
  const btn = (textContent, run, className='', hide=true) => el('button', {textContent, className, onclick:() => { if (hide) panel.hidden = true; run(); }});
  const panel = el('div', {id:'test', hidden:true}, clock, ...K.skipHours.map(h => btn(`+${h} h`, () => skip(h), 'third', false)),
    el('p',{textContent:'Walking'}), btn('Capture nearest', captureNearest), speed, btn('GPS jump', jump), btn('Stop walking', () => { route = []; }),
    el('p',{textContent:'Rival'}), btn('Takes my turf', () => rivalTo('turf'), 'r'), btn('Cuts my line', () => rivalTo('line'), 'r'), btn('Takes nearest landmark of mine', () => rivalTo('landmark'), 'r full'),
    el('p',{textContent:'Place'}), btn('Add 6 test landmarks', addSpots), btn('Move to my real location', here), btn('Start the test over', startOver, 'full'));
  const toggle = el('button', {id:'testBtn', textContent:'Test', onclick:() => { panel.hidden = !panel.hidden; const y = toggle.getBoundingClientRect().bottom+8; panel.style.top = y+'px'; panel.style.maxHeight = `calc(100dvh - ${y+12}px)`; label(); }});
  function label() {
    clock.textContent = 'Game clock: ' + new Date(now()).toLocaleString('en-GB',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    speed.textContent = pace==='walk' ? `Walking ${K.walk.kmh} km/h` : `Driving ${K.drive.kmh} km/h`;
  }

  // ---------- Clock ----------
  function skip(hours) { shift += hours*3600e3; write(CLOCK, shift); game().tick(); news(); save(); label(); }

  // ---------- Simulated walking ----------
  const g = () => flat(at), send = p => fix({coords:{longitude:p[0], latitude:p[1], accuracy:K.accuracy, speed:still ? 0 : K[pace].kmh/3.6}, timestamp:t});
  function ringAround(p, half) { const {ll} = flat(p); return [[-half,-half],[half,-half],[half,half],[-half,half],[-half,-half-15]].map(ll); }
  const nearest = (list, from) => list.map(q => ({q, d:flat(from).dist(from,q.p)})).sort((a,b) => a.d-b.d)[0]?.q;
  function captureNearest() {
    const q = nearest(game().landmarks().filter(q => q.owner!=='me'), at); if (!q) return hud.show('No landmark to capture here', 'Tap Test, then Add 6 test landmarks.');
    pace = 'walk'; route = [...ringAround(q.p, K.captureRing), q.p]; hud.show(`Walking a loop around ${q.name}`, 'Watch the trail close, then you stop at the landmark.');
  }
  function jump() { t += 1000; still = 0; send(g().ll([K.jumpMetres,0])); }
  function addSpots() {
    const {ll} = g(); let added = 0;
    for (const [name,kind,x,y] of K.sample) { const id = 'test-'+name; if (spots.some(s => s.id===id)) continue; added++; spots.push({id, name, kind, p:ll([x,y]), half:[0,0]}); }
    write(SPOTS, spots); hud.update(); hud.show(added ? `${added} test landmarks added around you` : 'The test landmarks are already here', added ? 'They are made up and only exist in Test mode.' : 'Use Start the test over to place them again.');
  }
  function here() {
    navigator.geolocation?.getCurrentPosition(f => { save(); at = [f.coords.longitude, f.coords.latitude]; route = []; rival = null; write(AT, at); restart(); t += 60e3; still = 1; send(at); hud.show('Moved to your real location', 'Test landmarks stay where you placed them.'); },
      () => hud.show('No location', 'Allow location for this site, then try again.'), {enableHighAccuracy:true, timeout:20000});
  }
  let over = false;
  function startOver() { shift = 0; spots = []; game().erase(); save(); for (const k of [CLOCK,SPOTS,AT]) try { localStorage.removeItem(k); } catch {} over = true; location.reload(); }

  function frame(dt, stick, bearing) {
    const s = K[pace], far = s.kmh/3.6*s.warp*dt; t += dt*1000*s.warp; since += dt*1000;
    let moving = false;
    if (stick[0] || stick[1]) {
      route = []; const b = bearing*Math.PI/180, x = stick[0]*Math.cos(b)+stick[1]*Math.sin(b), y = -stick[0]*Math.sin(b)+stick[1]*Math.cos(b); at = g().ll([x*far, y*far]); moving = true;
    } else if (route.length) {
      let go = far; moving = true;
      while (route.length && go > 0) { const [x,y] = g().xy(route[0]), d = Math.hypot(x,y); if (d <= go) { at = route.shift(); go -= d; } else { at = g().ll([x/d*go, y/d*go]); go = 0; } }
    }
    still = moving ? 0 : 1;
    if (since >= (moving ? K.fixEveryMs : 1000)) { since = 0; send(at); }
    if (rival) moveRival(dt);
  }

  // ---------- Simulated rival ----------
  function rivalTo(what) {
    const w = game().world, mine = Object.values(w.landmarks).filter(m => m.owner==='me'); let p, half, text;
    if (what==='landmark') { const q = nearest(mine, at); if (!q) return hud.show('You own no landmark', 'Capture one first.'); [p,half,text] = [q.p, K.captureRing, `A rival is walking a loop around ${q.name}`]; }
    if (what==='line') {
      const l = w.links.filter(l => l.owner==='me').map(l => { const a = w.landmarks[l.a], b = w.landmarks[l.b]; return {p:[(a.p[0]+b.p[0])/2,(a.p[1]+b.p[1])/2], name:`${a.name} to ${b.name}`}; }); const q = nearest(l, at);
      if (!q) return hud.show('You have no supply line', 'Link two landmarks first.'); [p,half,text] = [q.p, K.lineRing, `A rival is walking a loop across ${q.name}`];
    }
    if (what==='turf') { // the point of my land farthest from my landmarks, so only turf is at stake
      const points = game().turf.flatMap(poly => poly[0]), gap = q => Math.min(1e6, ...mine.map(m => flat(m.p).dist(m.p,q))); if (!points.length) return hud.show('You have no turf', 'Close a loop first.');
      p = points.reduce((a,b) => gap(b) > gap(a)+1 ? b : a); half = K.turfRing; text = 'A rival is walking a loop over the edge of your turf';
    }
    rival?.pin.remove(); const path = ringAround(p, half), dot = el('div', {textContent:'R'}); dot.style.cssText = 'width:34px;height:34px;border-radius:50%;background:#6a3fa0;border:4px solid #fff4e0;color:#fff;font:700 18px/26px system-ui;text-align:center';
    rival = {at:path[0], path:path.slice(1), trail:[path[0]], g:flat(path[0]), pin:new self.maplibregl.Marker({element:dot}).setLngLat(path[0]).addTo(map())}; hud.show(text, 'Nothing happens until the loop closes.');
  }
  function moveRival(dt) {
    let go = K.rivalSpeed*dt; const {xy, ll} = rival.g;
    while (rival && rival.path.length && go > 0) {
      const [ax,ay] = xy(rival.at), [bx,by] = xy(rival.path[0]), d = Math.hypot(bx-ax,by-ay), s = Math.min(go, d, 2); go -= s || go;
      if (d <= s+.01) rival.at = rival.path.shift(); else rival.at = ll([ax+(bx-ax)/d*s, ay+(by-ay)/d*s]);
      const step = stepTrail(rival.trail, rival.at, false, rival.g, C.loop); rival.trail = step.trail;
      if (step.loop) { game().claimAs('rival', step.loop); draw([]); const {pin} = rival; rival = null; setTimeout(() => pin.remove(), 2500); news(); save(); return; }
    }
    rival.pin.setLngLat(rival.at); draw([...rival.trail, rival.at]);
  }
  function draw(line) {
    if (!mapReady()) return; const m = map();
    if (!m.getSource('rivalTrail')) { m.addSource('rivalTrail',{type:'geojson',data:{type:'FeatureCollection',features:[]}}); m.addLayer({id:'rivalTrail',type:'line',source:'rivalTrail',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#6a3fa0','line-width':8}},'names'); }
    m.getSource('rivalTrail').setData(line.length > 1 ? {type:'Feature',properties:{},geometry:{type:'LineString',coordinates:line}} : {type:'FeatureCollection',features:[]});
  }

  return {
    get shift() { return shift; }, get places() { return spots; }, frame,
    walkTo(q) { pace = 'walk'; route = [q.p]; },
    start() {
      document.head.append(style); hud.left.append(toggle); document.body.append(panel); label(); $('gps').textContent = 'Test mode'; still = 1; send(at);
      addEventListener('pagehide', () => { if (!over) write(AT, at); });
      hud.show('Test mode', 'Its own save and its own clock. Tap Test for the controls.');
    }
  };
}
