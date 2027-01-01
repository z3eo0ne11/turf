// The game on screen: map, panel, sound and input. The rules live in the other files of this folder.
// Both pages use this file. index.html keeps the flat look; pbr/index.html sets data-look="real".
import { CONFIG } from './config.js';
import { createRules } from './rules.js';
import { createSession, freshStats } from './session.js';
import { createPlaces, readTiles } from './places.js';
import { createHud } from './hud.js';
import { flat } from './geo.js';

const clip = self.polygonClipping;
const $ = id => document.getElementById(id);
const COL = {turf:'#00907c', trail:'#e0245e'};

// ---------- Saved on this phone only ----------
const KEY = 'haboob-step1', WORLD = 'haboob-rules-v1', PLACES = 'haboob-places-v1';   // KEY holds turf and stats as before; WORLD holds everything newer
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k,v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let test = null;                                   // the test mode, in dev builds only
const own = k => test ? k+'-test' : k;             // test mode has its own save, so it can never touch real turf
const now = () => Date.now() + (test?.shift ?? 0); // test mode can skip the clock

// Landmarks from OpenStreetMap. The fallback reads the places already in the map's own tiles.
const places = createPlaces({P:CONFIG.places, now:Date.now, store:{get:() => read(PLACES), set:v => write(PLACES,v)},
  async ask(query) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), (CONFIG.places.timeoutSeconds+5)*1000);
    try { const a = await fetch(CONFIG.places.endpoint, {method:'POST', body:new URLSearchParams({data:query}), signal:stop.signal}); if (!a.ok) throw new Error('places '+a.status); return await a.json(); }
    finally { clearTimeout(timer); }
  },
  tiles: () => mapReady ? readTiles(map.querySourceFeatures('omt',{sourceLayer:'poi'}), map.querySourceFeatures('omt',{sourceLayer:'landuse'}), CONFIG.places) : []});
const known = () => game?.pos ? [...places.near(game.pos).places, ...(test?.places ?? [])] : [];

let game = openGame();
function openGame() {
  const old = read(own(KEY)), world = {...createRules(CONFIG,clip).fresh(now()), ...read(own(WORLD))};
  world.turf = {...world.turf, me: old?.turf || []};
  const s = createSession({config:CONFIG, clip, now, places:known, world, stats:{...freshStats(), ...old?.stats}});
  s.rules.reckon(world); return s;
}
const persist = () => {
  write(own(KEY), {turf:game.world.turf.me, stats:game.stats});
  write(own(WORLD), {...game.world, turf:{...game.world.turf, me:undefined}});
};

const fmt = a => a >= 1e6 ? (a/1e6).toFixed(2)+' km²' : Math.round(a).toLocaleString('en-US')+' m²';

// ---------- Moving and claiming ----------
let draw=null, heading=0, demo=false, mode='gps', running=false, rateUntil=0, lastTick=0;

function moved(from) { // after every trusted position
  const p = game.pos; if (!p) return;
  if (from && game.flat.dist(from,p) > 1) { const a=game.flat.xy(from), b=game.flat.xy(p); heading = Math.atan2(b[0]-a[0], b[1]-a[1])*180/Math.PI; }
  if (!draw) draw = p;
  if (!map) openMap(draw);
  news();
}
function news() { // show what just happened
  const events = game.drain(); if (!events.length) return;
  for (const e of events) {
    if (e.code==='tangled') say('That loop was too tangled', 'Keep walking to try again.');
    if (e.code==='claimed') claimed(e);
  }
  if (events.some(e => e.player)) { persist(); paintTurf(); if (events.some(e => e.code==='captured' || e.code==='linked')) chime(); }
  hud.tell(events);
}
function claimed({gain, ring}) {
  persist(); paintTurf(); burst(ring); chime();
  navigator.vibrate?.([60,40,140]);
  $('pop').textContent = '+' + fmt(gain);
  $('pop').className=''; void $('pop').offsetWidth; $('pop').className='show';
  rateUntil = Date.now()+20000; $('rate').hidden = false;
}

function onFix(g) {
  const c = g.coords, from = game.pos;
  const f = game.fix({p:[c.longitude,c.latitude], accuracy:c.accuracy, speed:c.speed, t:g.timestamp || Date.now()});
  $('gps').textContent = 'GPS ±' + Math.round(c.accuracy) + ' m';
  if (f.kind==='weak' && !game.pos) say('GPS is weak here', 'Step into the open, away from tall walls.');
  moved(from);
}
function onGpsError(e) {
  const m = e.code===1 ? 'Location is blocked. Allow it for this site in your browser settings, then reload.' : 'No GPS signal yet. Step outside and wait a few seconds.';
  if (running) say(e.code===1 ? 'Location is blocked' : 'No GPS signal', m); else $('startErr').textContent = m;
}

// ---------- Map ----------
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';
const PBR_URL = new URL('../pbr/pbr.js', import.meta.url).href;
const LOOKS = {classic:'flat desert', real:'realistic desert', meadow:'spring meadow'};
const wanted = new URLSearchParams(location.search).get('look') ?? read('haboob-look');                       // the link wins, then the player's choice, then the page
const LOOK = LOOKS[wanted] ? wanted : document.documentElement.dataset.look ?? 'classic', REAL = LOOK==='real';
const MEADOW = LOOK==='meadow' ? await import('../meadow/meadow.js').catch(e => (console.warn('Flat look:',e), null)) : null;
const VIEW = {pitch:60, zoom:17.6, top:.22, walker:[0,5.2,7.4], ...MEADOW?.LOOK};
const line = (id,cls,color,w,extra={}) => ({id, type:'line', source:'omt', 'source-layer':'transportation', filter:['match',['get','class'],cls,true,false],
  layout:{'line-cap':'round','line-join':'round'}, paint:{'line-color':color,'line-width':['interpolate',['exponential',2],['zoom'],14,w/8,20,w*8], ...extra}});
const empty = {type:'FeatureCollection',features:[]};
const src = () => ({type:'geojson',data:empty});
const style = {
  version:8, glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  light:{anchor:'map', position:[1.3,220,35], color:'#ffe2b8', intensity:.45},
  sky:{'sky-color':'#7a3440','horizon-color':'#ffb469','fog-color':'#f3c078','sky-horizon-blend':.7,'horizon-fog-blend':.7,'fog-ground-blend':.55},
  sources:{ omt:{type:'vector',url:'https://tiles.openfreemap.org/planet'}, grid:src(), turf:src(), trail:src(), hint:src(), hintArea:src(), burst:src() },
  layers:[
    {id:'bg',type:'background',paint:{'background-color':'#e8bf87'}},
    {id:'grid',type:'line',source:'grid',paint:{'line-color':'#d3a263','line-width':2}},
    {id:'green',type:'fill',source:'omt','source-layer':'landcover',filter:['match',['get','class'],['grass','wood','farmland'],true,false],paint:{'fill-color':'#b9bf72'}},
    {id:'park',type:'fill',source:'omt','source-layer':'park',paint:{'fill-color':'#b9bf72'}},
    {id:'water',type:'fill',source:'omt','source-layer':'water',paint:{'fill-color':'#4fa3b5'}},
    line('path',['path','track'],'#f6dcb0',1.1),
    line('small',['service','minor'],'#fff0d2',2.2),
    line('mid',['tertiary','secondary'],'#fff0d2',3.6),
    line('large',['primary','trunk','motorway'],'#fbd48a',5),
    {id:'turf',type:'fill',source:'turf',paint:{'fill-color':COL.turf,'fill-opacity':.5}},
    {id:'turfEdge',type:'line',source:'turf',layout:{'line-join':'round'},paint:{'line-color':'#00584c','line-width':5}},
    {id:'hintArea',type:'fill',source:'hintArea',paint:{'fill-color':COL.trail,'fill-opacity':.16}},
    {id:'hint',type:'line',source:'hint',paint:{'line-color':COL.trail,'line-width':3,'line-dasharray':[1.5,1.5]}},
    {id:'trailGlow',type:'line',source:'trail',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#fff','line-width':13,'line-opacity':.85}},
    {id:'trail',type:'line',source:'trail',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':COL.trail,'line-width':8}},
    {id:'burst',type:'fill-extrusion',source:'burst',paint:{'fill-extrusion-color':'#13c9ad','fill-extrusion-height':0,'fill-extrusion-opacity':.7}},
    {id:'build',type:'fill-extrusion',source:'omt','source-layer':'building',minzoom:14,filter:['!=',['get','hide_3d'],true],paint:{
      'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get','render_height'],5],0,'#d58c58',15,'#c87549',60,'#9c5140'],
      'fill-extrusion-height':['coalesce',['get','render_height'],5],'fill-extrusion-base':['coalesce',['get','render_min_height'],0],'fill-extrusion-opacity':.82}},
    {id:'names',type:'symbol',source:'omt','source-layer':'transportation_name',minzoom:15,layout:{'symbol-placement':'line','text-field':['coalesce',['get','name'],''],'text-font':['Noto Sans Regular'],'text-size':14},
      paint:{'text-color':'#5b2430','text-halo-color':'#fff4e0','text-halo-width':2}}
  ]};
let map=null, mapReady=false, bearing=0;
function openMap(center) {
  try { maplibregl.setRTLTextPlugin('https://cdn.jsdelivr.net/npm/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js', true); } catch {}
  map = new maplibregl.Map({container:'map', style, center, zoom:VIEW.zoom, minZoom:15, maxZoom:19.5, pitch:VIEW.pitch, maxPitch:Math.max(65,VIEW.pitch), attributionControl:{compact:true}, dragPan:false, dragRotate:false, keyboard:false, doubleClickZoom:false});
  map.touchZoomRotate.enable({around:'center'}); map.touchZoomRotate.disableRotation(); map.touchPitch.disable(); map.scrollZoom.enable({around:'center'});
  map.on('style.load', () => { mapReady=true; hud.mapReady(); paintTurf(); });
  if (MEADOW) map.once('style.load', () => { try { MEADOW.attach(map, {where:() => draw, flat, reach:CONFIG.landmark.visitRadius}); } catch (e) { console.warn('Meadow look:',e); } });
  if (REAL) map.once('style.load', () => Promise.all([import(PBR_URL), import(THREE_URL)]).then(([p,THREE]) => p.attach(map,maplibregl,THREE)).catch(e => console.warn('Classic visuals:',e)));
  let tiles=false;
  map.on('data', e => { if (e.sourceId==='omt' && e.tile) tiles=true; });
  setTimeout(() => { if (!tiles && !map.areTilesLoaded()) noStreets(); }, 9000);
  map.on('error', e => { if (e.sourceId==='omt' && !tiles) noStreets(); });
  // one finger turns the camera around you
  const el=$('map'), ids=new Map();
  el.addEventListener('pointerdown', e => ids.set(e.pointerId,e.clientX));
  el.addEventListener('pointermove', e => { if (!ids.has(e.pointerId)) return; const d=e.clientX-ids.get(e.pointerId); ids.set(e.pointerId,e.clientX); if (ids.size===1) bearing -= d*.4; });
  for (const n of ['pointerup','pointercancel','pointerleave']) el.addEventListener(n, e => ids.delete(e.pointerId));
}
let gridOn=false;
function noStreets() { // still playable without street data
  if (gridOn || !mapReady || !game.pos) return; gridOn=true; const {ll} = game.flat;
  const f=[]; for (let i=-1500;i<=1500;i+=50) f.push([ll([i,-1500]),ll([i,1500])],[ll([-1500,i]),ll([1500,i])]);
  map.getSource('grid').setData({type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:f}});
  $('gps').textContent = 'Streets did not load';
}
const geo = (type,coordinates) => ({type:'Feature',properties:{},geometry:{type,coordinates}});
function paintTurf() {
  $('area').textContent = fmt(game.area());
  if (mapReady) { map.getSource('turf').setData(geo('MultiPolygon',game.turf)); hud.paint(); }
}
let burstAt=0;
function burst(ring) { if (mapReady) { map.getSource('burst').setData(geo('Polygon',[ring])); burstAt=performance.now(); } }

// ---------- Panel ----------
function say(a,b='') { $('msg').textContent=a; $('sub').textContent=b; }
function status() {
  if (!game.pos) return;
  if (Date.now() > rateUntil) $('rate').hidden = true;
  game.tick(); news(); places.load(game.pos);
  const {pos, trail, paused} = game, {dist, pathLen} = game.flat;
  const left = game.trailLeft(), a = game.worth();
  const len = pathLen(trail) + (trail.length ? dist(trail[trail.length-1],pos) : 0), active = trail.length>1 && !paused;
  $('timebar').style.visibility = active ? 'visible':'hidden';
  $('timebar').firstElementChild.style.transform = `scaleX(${Math.max(0,left)})`;
  if (mapReady) {
    map.getSource('hintArea').setData(a ? geo('Polygon',[[...trail,pos,trail[0]]]) : empty);
    map.getSource('hint').setData(a ? geo('LineString',[pos,trail[0]]) : empty);
  }
  if (!$('rate').hidden) return say('It’s yours. How did closing that feel?','Tap one, or just keep walking.');
  if (paused) return say('Too fast to claim', game.kmh > CONFIG.move.maxSpeedKmh ? `You’re moving at about ${Math.round(game.kmh)} km/h. Claiming pauses above ${CONFIG.move.maxSpeedKmh} km/h.` : 'Good. Keep to walking speed for a few seconds to start a new trail.');
  const inside = game.lapTarget(); if (inside && mode!=='stick') return say('Neutral landmark on your turf', `Walk a loop around ${inside.name} to capture it.`);
  if (!active) return say(game.home() ? 'You’re home' : 'Start walking', game.home() ? 'Leave your turf to start a new loop.' : 'Go around a block and come back to your trail.');
  if (a) return say('Worth '+fmt(a)+' if you close it now', Math.round(dist(pos,trail[0]))+' m back to your start. '+Math.max(1,Math.ceil(left*CONFIG.loop.trailMinutes))+' min left.');
  say(Math.round(len)+' m of trail', 'Turn a corner to start shaping a loop.');
}

// ---------- Landmarks, lines and the log ----------
const hud = createHud({game:() => game, map:() => map, mode:() => mode, now, walkTo:q => test?.walkTo(q), changed:() => { news(); persist(); paintTurf(); }});

// ---------- Sound ----------
let ac=null;
function chime() { if (!ac) return; [392,523,659,784].forEach((f,i) => { const o=ac.createOscillator(), g=ac.createGain(), t=ac.currentTime+i*.09; o.type='triangle'; o.frequency.value=f; g.gain.setValueAtTime(.18,t); g.gain.exponentialRampToValueAtTime(.001,t+.5); o.connect(g).connect(ac.destination); o.start(t); o.stop(t+.5); }); }

// ---------- 3D walker ----------
let hero=null, foot=126;
import(THREE_URL).then(THREE => {
  const cv=$('avatar'), r=new THREE.WebGLRenderer({canvas:cv,alpha:true,antialias:true});
  r.setPixelRatio(Math.min(2,devicePixelRatio)); r.setSize(150,170,false);
  const scene=new THREE.Scene(), cam=new THREE.PerspectiveCamera(28,150/170,.1,50);
  cam.position.set(...VIEW.walker); cam.lookAt(0,1.05,0); cam.updateMatrixWorld();
  if (MEADOW) foot = (1-new THREE.Vector3(0,0,0).project(cam).y)*85;   // where the walker's feet are in its picture
  scene.add(new THREE.HemisphereLight(0xfff1d8,0xb4532f,2.2)); const sun=new THREE.DirectionalLight(0xffffff,2); sun.position.set(-3,6,4); scene.add(sun);
  const M=c=>new THREE.MeshLambertMaterial({color:c}), g=new THREE.Group(), add=(geo,c,x,y,z,to=g)=>{const m=new THREE.Mesh(geo,M(c)); m.position.set(x,y,z); to.add(m); return m;};
  const ring=new THREE.Mesh(new THREE.RingGeometry(.78,.95,40),new THREE.MeshBasicMaterial({color:COL.turf})); ring.rotation.x=-Math.PI/2; ring.position.y=.01; scene.add(ring);
  const sh=new THREE.Mesh(new THREE.CircleGeometry(.6,32),new THREE.MeshBasicMaterial({color:0x3a1620,transparent:true,opacity:.35})); sh.rotation.x=-Math.PI/2; scene.add(sh);
  const arrow=new THREE.Mesh(new THREE.CircleGeometry(.3,3),new THREE.MeshBasicMaterial({color:COL.trail})); arrow.rotation.set(-Math.PI/2,0,Math.PI/2); arrow.position.set(0,.02,-1.12); g.add(arrow);
  const legs=[-.17,.17].map(x=>{const p=new THREE.Group(); p.position.set(x,.5,0); add(new THREE.BoxGeometry(.2,.45,.22),0xf4ead8,0,-.2,0,p); add(new THREE.BoxGeometry(.22,.12,.36),0x6b3b22,0,-.43,-.05,p); g.add(p); return p;});
  add(new THREE.CylinderGeometry(.3,.46,1.05,16),0xfffaf0,0,.92,0);
  const arms=[-.4,.4].map(x=>{const p=new THREE.Group(); p.position.set(x,1.35,0); add(new THREE.CapsuleGeometry(.1,.42,4,8),0xfffaf0,0,-.25,0,p); add(new THREE.SphereGeometry(.1,10,8),0xb9794f,0,-.55,0,p); g.add(p); return p;});
  add(new THREE.SphereGeometry(.33,20,16),0xb9794f,0,1.75,0);
  const tex=document.createElement('canvas'); tex.width=tex.height=64; const x2=tex.getContext('2d'); x2.fillStyle='#fff'; x2.fillRect(0,0,64,64); x2.fillStyle='#c8203a'; for(let i=0;i<8;i++)for(let j=0;j<8;j++)if((i+j)%2)x2.fillRect(i*8,j*8,8,8);
  const tx=new THREE.CanvasTexture(tex); tx.wrapS=tx.wrapT=THREE.RepeatWrapping; tx.repeat.set(4,2); tx.colorSpace=THREE.SRGBColorSpace; const cloth=new THREE.MeshLambertMaterial({map:tx,side:THREE.DoubleSide});
  const cap=new THREE.Mesh(new THREE.SphereGeometry(.38,20,12,0,6.283,0,1.45),cloth); cap.position.set(0,1.79,.03); g.add(cap);
  const cape=new THREE.Mesh(new THREE.CylinderGeometry(.37,.52,.62,20,1,true,-1.9,3.8),cloth); cape.position.set(0,1.5,.05); g.add(cape);
  const agal=new THREE.Mesh(new THREE.TorusGeometry(.345,.04,8,28),M(0x1c1210)); agal.rotation.x=Math.PI/2; agal.position.set(0,1.95,.03); g.add(agal);
  scene.add(g); let turn=0;
  if (REAL) import(PBR_URL).then(p => p.dressWalker(THREE,r,scene,[0xb9794f])).catch(e => console.warn('Classic walker:',e));
  hero=(t,moving,deg)=>{ const goal=-deg*Math.PI/180; turn+=Math.atan2(Math.sin(goal-turn),Math.cos(goal-turn))*.2; g.rotation.y=turn;
    const s=moving?Math.sin(t/95)*.65:0; legs[0].rotation.x=s; legs[1].rotation.x=-s; arms[0].rotation.x=-s; arms[1].rotation.x=s; g.position.y=moving?Math.abs(Math.sin(t/95))*.06:0; cape.rotation.x=moving?.16+Math.sin(t/140)*.06:0;
    r.render(scene,cam); };
}).catch(() => { const c=$('avatar'); c.width=150; c.height=170; const k=c.getContext('2d'); if(k){k.fillStyle=COL.turf;k.strokeStyle='#fff';k.lineWidth=6;k.beginPath();k.arc(75,128,18,0,7);k.fill();k.stroke();} });

// ---------- Thumb stick ----------
let stick=[0,0];
{ const s=$('stick'), k=s.firstElementChild; let id=null;
  const mv=e=>{ if(e.pointerId!==id) return; const b=s.getBoundingClientRect(); let x=(e.clientX-b.left-60)/45, y=(e.clientY-b.top-60)/45; const n=Math.hypot(x,y); if(n>1){x/=n;y/=n;} stick=[x,-y]; k.style.transform=`translate(${x*35}px,${y*35}px)`; };
  s.addEventListener('pointerdown',e=>{id=e.pointerId; s.setPointerCapture(id); mv(e);}); s.addEventListener('pointermove',mv);
  for(const n of ['pointerup','pointercancel']) s.addEventListener(n,()=>{id=null; stick=[0,0]; k.style.transform='';}); }

// ---------- Main loop ----------
let prev=0, idle=0, lastTrail=0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt=Math.min(.1,(t-prev)/1000); prev=t;
  test?.frame(dt, stick, bearing);
  const {pos} = game;
  if (!running || !pos || !map) return;
  const {xy, ll, dist} = game.flat;
  if (demo && (stick[0]||stick[1])) {
    const b=bearing*Math.PI/180, x=stick[0]*Math.cos(b)+stick[1]*Math.sin(b), y=-stick[0]*Math.sin(b)+stick[1]*Math.cos(b), m=xy(demoPos);
    demoPos=ll([m[0]+x*CONFIG.demo.speed*dt, m[1]+y*CONFIG.demo.speed*dt]);
    if (dist(demoPos,pos)>1.2) { game.step(demoPos, true); moved(pos); }
  }
  const at=game.pos, gap=dist(draw,at), moving=gap>.4, e=1-Math.exp(-dt*(mode==='gps'?2.2:9));
  draw = gap>150 ? at : [draw[0]+(at[0]-draw[0])*e, draw[1]+(at[1]-draw[1])*e];
  if (!moving && Math.abs(map.getBearing()-((bearing+180)%360+360)%360+180)<.1 && t-burstAt>1600 && ++idle%4) return; // rest the battery
  const h=map.getContainer().clientHeight;
  map.jumpTo({center:draw,bearing,padding:{top:h*VIEW.top,bottom:0,left:0,right:0}});
  const s=map.project(draw); $('avatar').style.transform=`translate(${s.x-75}px,${s.y-foot}px)`;
  hero?.(t,moving,heading-bearing);
  if (mapReady) {
    if (t-lastTrail>120) { lastTrail=t; map.getSource('trail').setData(game.trail.length>0&&!game.paused&&!game.home() ? geo('LineString',[...game.trail,draw]) : game.lap.length>1&&!game.paused ? geo('LineString',[...game.lap,draw]) : empty); }
    const b=(t-burstAt)/1500; if (burstAt && b<1.1) map.setPaintProperty('burst','fill-extrusion-height',b<1?Math.sin(b*Math.PI)*28:0); else if (burstAt) { burstAt=0; map.getSource('burst').setData(empty); }
  }
}
requestAnimationFrame(frame);
setInterval(() => { if (!running) return; const n=Date.now(); if (lastTick && game.pos && n-lastTick<5000) game.stats.seconds += (n-lastTick)/1000; lastTick=n; status(); hud.update(); }, 500);
setInterval(() => running && persist(), 10000);

// ---------- Start, report, reset ----------
let demoPos=null, lock=null;
const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (document.visibilityState==='visible') { if (running) wake(); } else persist(); });
function begin() {
  running=true; $('start').hidden=true; $('hud').hidden=false; $('panel').hidden=false; wake();
  game.settle(); game.drain(); persist(); paintTurf(); hud.update(); hud.away();   // work out what happened while the game was closed
  try { ac = new (window.AudioContext||window.webkitAudioContext)(); ac.resume(); } catch {}
}
$('goGps').onclick = () => {
  $('startErr').textContent='';
  if (!window.isSecureContext || !navigator.geolocation) return $('startErr').textContent='GPS needs this page opened from an https:// link. The thumb stick works anywhere.';
  begin(); say('Finding you…','Allow location when your phone asks.');
  navigator.geolocation.watchPosition(onFix, onGpsError, {enableHighAccuracy:true, maximumAge:0, timeout:20000});
};
$('goDemo').onclick = () => {
  demo=true; mode='stick'; begin(); $('stick').hidden=false; $('gps').textContent='Thumb stick';
  demoPos=CONFIG.demo.start; game.step(demoPos, true); moved(null); paintTurf(); status();
};
if (CONFIG.build==='dev') { // never offered in a release build, and the file is never downloaded there
  const b = document.createElement('button'); b.className='alt'; b.id='goTest'; b.textContent='Test mode (separate save)'; $('goDemo').after(b);
  b.onclick = async () => {
    const {createTest} = await import('./testmode.js');
    test = createTest({C:CONFIG, $, hud, read, write, game:() => game, map:() => map, mapReady:() => mapReady, fix:onFix, now, news,
      restart() { draw = null; game = openGame(); }, save() { persist(); paintTurf(); hud.update(); }});
    mode='test'; game = openGame(); begin(); $('stick').hidden=false; test.start();
  };
}
$('rate').onclick = e => { const r=e.target.dataset.r; if (!r) return; game.stats[r]++; persist(); rateUntil=0; status(); };
$('menuBtn').onclick = () => {
  const s=game.stats, n=Math.max(1,s.fixes);
  $('report').value = ['Haboob step 1 report', `Mode now: ${demo?'thumb stick':'GPS'}`, `Time: ${Math.round(s.seconds/60)} min`, `Distance: ${Math.round(s.metres)} m`, `Loops closed: ${s.loops} (${s.demoLoops} by thumb stick)`, `Best loop: ${fmt(s.best)}`, `Felt great / meh / no: ${s.yes} / ${s.meh} / ${s.no}`, `Trails lost: ${s.expired} timed out, ${s.tooFast} too fast`, `GPS accuracy: ${s.fixes?'±'+Math.round(s.accSum/n)+' m average':'not used'}`, `Ignored fixes: ${s.badFixes} of ${s.fixes}`,
    `Landmarks known here: ${known().length} (${({osm:'OpenStreetMap server',tiles:'map tiles'})[game.pos && places.near(game.pos).from] ?? 'not loaded yet'})`, `Mine: ${Object.values(game.world.landmarks).filter(m => m.owner==='me').length} landmarks, ${game.world.links.length} supply lines`, `Supplies: ${Math.floor(game.world.supplies.me ?? 0)}, ${(game.world.rate.me ?? 0).toFixed(1)} an hour`].join('\n');
  $('menu').hidden=false;
};
{ const b = document.createElement('button'), ids = Object.keys(LOOKS); b.className='alt'; b.id='look'; b.textContent=`Look: ${LOOKS[LOOK]}. Tap to change`; $('back').before(b);
  b.onclick = () => { persist(); write('haboob-look', ids[(ids.indexOf(LOOK)+1)%ids.length]); const u = new URL(location.href); u.searchParams.delete('look'); location.replace(u); }; }
$('back').onclick = () => $('menu').hidden=true;
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('report').value); $('copy').textContent='Copied'; } catch { $('report').focus(); $('report').select(); $('copy').textContent='Select the text and copy it'; } setTimeout(()=>$('copy').textContent='Copy report',2500); };
let sure=0;
$('reset').onclick = () => { if (Date.now()-sure>4000) { sure=Date.now(); $('reset').textContent='Tap again to erase'; setTimeout(()=>$('reset').textContent='Erase my turf, landmarks and stats',4000); return; }
  game.erase(); persist(); paintTurf(); rateUntil=0; status(); $('menu').hidden=true; };
