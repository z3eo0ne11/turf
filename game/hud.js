// Draws landmarks, supply lines, supplies and the log. It reads the game and asks it to link; it decides nothing itself.
// Names come from OpenStreetMap, so they only ever go in as text, never as HTML.
import { CONFIG as C } from './config.js';

const ICON = { // drawn for this game, 24 x 24
  park:'<path d="M12 2c4 0 7 3 7 6.5S16 15 13.3 15V21h-2.6v-6C8 15 5 12 5 8.500S8 2 12 2z"/>',
  mall:'<path d="M5 8h14l1 13H4L5 8zm3 0a4 4 0 0 1 8 0h-2a2 2 0 0 0-4 0H8z"/>',
  plaza:'<path d="M12 3l3 5 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1 3-5z"/>',
  market:'<path d="M3 4h18l1 6H2l1-6zm1 8h16v9h-5v-6H9v6H4v-9z"/>',
  landmark:'<path d="M7 21V9L6 8V3h3v2h2V3h2v2h2V3h3v5l-1 1v12h-3v-5a2 2 0 0 0-4 0v5H7z"/>'
};
const KIND = {park:'Park', mall:'Mall', plaza:'Plaza', market:'Market', landmark:'Landmark'};
const WHY = {linked:'Already linked', fullHere:`This landmark already has ${C.link.maxPerLandmark} lines`, fullThere:`It already has ${C.link.maxPerLandmark} lines`, tooFar:`More than ${C.link.maxLength/1000} km away`, crosses:'Would cross another line', notThere:'You have to be standing here', notYours:'Not yours'};
const LOSS = new Set(['lost','neutral','cut','turfLost','income']);
const ORDER = ['lost','neutral','cut','turfLost','income','captured','linked','recharged','jump'];

const el = (tag, props={}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const count = (n, one, many=one+'s') => `${n} ${n===1 ? one : many}`;
export const meters = m => m < 1000 ? `${Math.round(m)} m` : `${(m/1000).toFixed(1)} km`;
const land = a => a >= 1e6 ? (a/1e6).toFixed(2)+' km²' : Math.round(a).toLocaleString('en-US')+' m²';
const rate = r => r < 10 ? r.toFixed(1) : Math.round(r).toLocaleString('en-US');
export const left = ms => { const m = Math.max(0, Math.ceil(ms/6e4)), d = Math.floor(m/1440), h = Math.floor(m%1440/60); return d ? `${d} d ${h} h` : h ? `${h} h ${m%60} min` : `${m} min`; };
const when = t => new Date(t).toLocaleString('en-GB', {weekday:'short', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});

// One event in words: what happened and how.
export function words(e) {
  const also = n => n ? ` ${count(n,'supply line')} went with it.` : '';
  switch (e.code) {
    case 'captured': return [`Captured ${e.landmark.name}`, `${e.from ? 'Taken from the rival. ' : ''}You hold ${C.landmark.claimRadius} m around it. Visit within ${C.landmark.decayHours} hours to keep it.`];
    case 'lost': return [`Lost ${e.landmark.name}`, `A rival closed a loop around it and took the ${C.landmark.claimRadius} m claim.${also(e.links)}`];
    case 'neutral': return [`${e.landmark.name} turned neutral`, `Nobody visited it for ${C.landmark.decayHours} hours. Its ${C.landmark.claimRadius} m claim is gone.${also(e.links)} Turf from your loops stays.`];
    case 'cut': return [`Supply line cut: ${e.from} to ${e.to}`, 'A rival’s loop crossed it.'];
    case 'turfLost': return [`Lost ${land(e.area)} of turf`, 'A rival’s loop took it.'];
    case 'income': return [`Income fell from ${rate(e.from)} to ${rate(e.to)} an hour`, 'Less of your turf is inside a working triangle.'];
    case 'linked': return [`Linked ${e.from} to ${e.to}`, e.triangles > 0 ? `Triangle closed. It earns ${rate(e.rate)} supplies an hour in total.` : 'Link three landmarks in a ring to start earning.'];
    case 'recharged': return [`${e.landmark.name} is back to 100%`, `It was at ${Math.round(e.was*100)}%.`];
    case 'jump': return ['GPS jump ignored', `Your phone reported a spot ${meters(e.metres)} away. You have not been moved.`];
  }
  return null;
}

// host: {game(), map(), mode(), now(), changed(), walkTo(landmark)}
export function createHud(host) {
  const $ = id => document.getElementById(id), me = 'me';
  const link = el('link', {rel:'stylesheet', href:new URL('./hud.css', import.meta.url).href}); document.head.append(link);

  // ---------- Fixed parts ----------
  const turf = $('area').closest('.plate'), column = el('div', {id:'left'}), stock = el('b', {textContent:'0'}), flow = el('span');
  turf.before(column); column.append(turf, el('div', {id:'supplies', className:'plate'}, stock, ' supplies', flow));
  const badge = el('i', {hidden:true}), logBtn = el('button', {id:'logBtn', onclick:() => openLog()}, 'Log', badge); $('menuBtn').after(logBtn);
  const hereText = el('span', {dir:'auto'}), hereMore = el('b'), here = el('button', {id:'here', hidden:true}, hereText, hereMore); $('panel').prepend(here);
  const toast = el('div', {id:'toast', hidden:true}); toast.setAttribute('role','status');
  const sheet = el('div', {id:'sheet', hidden:true}); sheet.setAttribute('role','dialog'); document.body.append(toast, sheet);

  // ---------- Map: rival turf, triangles, lines ----------
  const none = {type:'FeatureCollection', features:[]}, shape = (type, coordinates, properties={}) => ({type:'Feature', properties, geometry:{type, coordinates}});
  let ready = false;
  function mapReady() {
    const map = host.map(); ready = true;
    for (const id of ['rivalTurf','triangles','paying','links']) map.addSource(id, {type:'geojson', data:none});
    const mine = ['==',['get','owner'],me], round = {'line-cap':'round','line-join':'round'}, below = l => map.addLayer(l, 'hintArea');
    below({id:'rivalTurf', type:'fill', source:'rivalTurf', paint:{'fill-color':'#6a3fa0','fill-opacity':.5}});
    below({id:'rivalEdge', type:'line', source:'rivalTurf', layout:round, paint:{'line-color':'#3f2266','line-width':5}});
    below({id:'triangles', type:'fill', source:'triangles', paint:{'fill-color':'#ffb52e','fill-opacity':.28}});
    below({id:'paying', type:'fill', source:'paying', paint:{'fill-color':'#ffd25e','fill-opacity':.55}});
    below({id:'linkEdge', type:'line', source:'links', layout:round, paint:{'line-color':'#3a1620','line-width':11}});
    below({id:'links', type:'line', source:'links', layout:round, paint:{'line-color':['case',mine,'#ffcf4a','#b48ae6'],'line-width':6}});
    map.addLayer({id:'linkGhost', type:'line', source:'links', layout:round, paint:{'line-color':['case',mine,'#ffcf4a','#b48ae6'],'line-width':5,'line-opacity':.4}}, 'names'); // shows lines faintly behind buildings
    paint();
  }
  function paint() { // after the world changed
    const g = host.game(), w = g.world, map = host.map(); if (!ready || !map) return;
    const set = (id, features) => map.getSource(id).setData({type:'FeatureCollection', features});
    set('rivalTurf', Object.keys(w.turf).concat(Object.values(w.landmarks).map(m => m.owner)).filter((o,i,all) => o!==me && all.indexOf(o)===i).map(o => shape('MultiPolygon', g.rules.turfOf(w,o))));
    set('links', w.links.map(l => shape('LineString', [w.landmarks[l.a].p, w.landmarks[l.b].p], {owner:l.owner})));
    set('triangles', g.rules.triangles(w,me).map(t => shape('Polygon',[t.ring]))); set('paying', [shape('MultiPolygon', g.rules.paying(w,me))]);
  }

  // ---------- Landmark markers ----------
  const pins = new Map();
  const ownerClass = q => q.owner===me ? 'me' : q.owner ? 'rival' : 'free';
  const owner = q => q.owner===me ? 'Yours' : q.owner ? 'Rival’s' : 'Neutral';
  function drawPins() {
    const g = host.game(), map = host.map(); if (!ready || !map || !g.pos) return;
    const all = g.landmarks().map(q => ({q, d:g.rules.gapTo(q,g.pos)})).sort((a,b) => a.d-b.d).slice(0, C.hud.markers), keep = new Set();
    for (const {q,d} of all) {
      keep.add(q.id); let pin = pins.get(q.id);
      if (!pin) {
        const icon = el('span'); icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[q.kind] ?? ICON.landmark}</svg>`;
        const b = el('button', {type:'button', onclick:() => openCard(q.id)}, el('span',{className:'ring'},icon), el('span',{className:'stem'}), el('span',{className:'nm',dir:'auto',textContent:q.name}));
        pin = {b, key:'', marker:new self.maplibregl.Marker({element:b, anchor:'bottom'}).setLngLat(q.p).addTo(map)}; pins.set(q.id, pin);
      }
      const s = q.owner ? Math.ceil(g.rules.strength(q,host.now())*100) : 0, far = d > C.hud.nameWithin, key = [q.owner,s,far].join();
      if (key!==pin.key) {
        pin.key = key; for (const c of ['me','rival','free']) pin.b.classList.toggle(c, c===ownerClass(q)); pin.b.classList.add('lm'); pin.b.classList.toggle('far', far); pin.b.style.setProperty('--s', s);
        pin.b.setAttribute('aria-label', `${q.name}. ${owner(q)}${q.owner ? `, ${s}%, ${left(g.rules.endsAt(q)-host.now())} left` : ''}`);
      }
    }
    for (const [id,pin] of pins) if (!keep.has(id)) { pin.marker.remove(); pins.delete(id); }
  }

  // ---------- Bottom sheet ----------
  let open = null, drawn = '';   // {card:id} or {log:true}
  const close = () => { open = null; drawn = ''; sheet.hidden = true; };
  function fill(title, ...kids) {
    const top = sheet.scrollTop, h = el('h2', {dir:'auto', textContent:title}), x = el('button', {className:'x', textContent:'✕', onclick:close}); x.setAttribute('aria-label','Close');
    sheet.replaceChildren(x, h, ...kids.filter(Boolean)); sheet.setAttribute('aria-label', title); sheet.hidden = false; sheet.scrollTop = top;
  }
  const openCard = id => { open = {card:id}; drawn = ''; toast.hidden = true; sheet.scrollTop = 0; card(); };
  function card() {
    const g = host.game(), w = g.world, q = g.landmarks().find(q => q.id===open.card); if (!q) return close();
    const now = host.now(), d = g.pos ? g.rules.gapTo(q,g.pos) : Infinity, there = d <= C.landmark.visitRadius, mine = q.owner===me, s = q.owner ? g.rules.strength(q,now) : 0;
    const links = mine ? g.rules.linksOf(w,q.id) : [], options = mine && there ? g.linkOptions(q.id) : [], stick = host.mode()==='stick';
    const key = JSON.stringify([q.owner, Math.ceil(s*100), left(q.owner ? g.rules.endsAt(q)-now : 0), Math.round(d/5), links.length, options.map(o => o.id+o.why), stick, g.paused]); if (key===drawn) return; drawn = key;
    const row = (name, small, button) => el('li', {}, el('div', {}, el('b',{dir:'auto',textContent:name}), small && el('small',{textContent:small})), button);
    const bar = el('i'); bar.style.width = s*100+'%';
    fill(q.name,
      el('p', {textContent:`${KIND[q.kind] ?? 'Landmark'} · ${d < 1 ? 'you are here' : meters(d)+' away'}`}),
      el('span', {className:'owner '+ownerClass(q), textContent:owner(q)}),
      q.owner && el('div', {className:'bar'}, bar),
      q.owner && el('p', {}, el('b',{textContent:`${Math.ceil(s*100)}% strength. Neutral in ${left(g.rules.endsAt(q)-now)}.`})),
      el('p', {textContent: stick ? 'The thumb stick cannot capture, visit or link landmarks. Use GPS or Test mode.'
        : mine ? (there ? 'You are close enough: it is recharged.' : `Come within ${C.landmark.visitRadius} m to bring it back to 100%.`)
        : `Close a loop around it to capture it, plus ${C.landmark.claimRadius} m around it.`}),
      host.mode()==='test' && !there && el('button', {className:'wide go', textContent:'Walk me there', onclick:() => { close(); host.walkTo(q); }}),
      mine && el('h3', {textContent:`Supply lines: ${links.length} of ${C.link.maxPerLandmark}`}),
      mine && links.length > 0 && el('ul', {}, ...links.map(l => w.landmarks[l.a===q.id ? l.b : l.a]).map(m => row(m.name, 'Linked'))),
      mine && !stick && !there && el('p', {textContent:`Stand within ${C.landmark.visitRadius} m of it to link it to another landmark you own.`}),
      mine && there && options.every(o => o.why==='linked') && el('p', {textContent:`Capture another landmark within ${C.link.maxLength/1000} km to link it.`}),
      mine && there && el('ul', {}, ...options.filter(o => o.why!=='linked').map(o => row(o.name, o.why ? `${meters(o.metres)} · ${o.why==='notThere' && g.paused ? 'Slow down first' : WHY[o.why]}` : meters(o.metres),
        o.why ? null : el('button', {textContent:'Link', onclick:() => { const done = g.link(q.id,o.id); drawn = ''; host.changed(); if (!done.ok) show(WHY[done.why], ''); if (open) card(); }})))));
  }
  const losses = w => w.log.filter(e => e.player===me && LOSS.has(e.code) && e.n > (w.seen ?? 0));
  function openLog(title='What happened') {
    const w = host.game().world, fresh = new Set(losses(w).map(e => e.n)); open = {log:true}; toast.hidden = true; sheet.scrollTop = 0;
    const list = w.log.filter(e => e.player===me && words(e)).reverse();
    fill(title, list.length ? el('ul', {}, ...list.map(e => { const [what,how] = words(e); return el('li', {className:LOSS.has(e.code) ? 'loss' : ''}, el('div', {}, el('b',{dir:'auto',textContent:(fresh.has(e.n) ? 'New: ' : '')+what}), el('small',{textContent:how}), el('small',{textContent:when(e.t)}))); }))
      : el('p', {textContent:'Nothing yet. Captures, links and losses will be listed here.'}));
    w.seen = w.seq; host.changed(); update();
  }

  // ---------- Messages ----------
  let hideAt = 0;
  function show(title, text, loss=false) {
    toast.replaceChildren(el('b',{dir:'auto',textContent:title}), el('p',{dir:'auto',textContent:text})); toast.className = loss ? 'loss' : ''; toast.hidden = false; hideAt = Date.now()+C.hud.toastSeconds*1000;
  }
  function tell(events) { // the most important one in full, the rest in short
    const list = events.filter(e => (e.player ?? me)===me && words(e)).sort((a,b) => ORDER.indexOf(a.code)-ORDER.indexOf(b.code)); if (!list.length) return;
    const [what,how] = words(list[0]), rest = [...new Set(list.slice(1).map(e => words(e)[0]))], loss = LOSS.has(list[0].code);
    show(what, `${how}${rest.length ? ' Also: '+rest.slice(0,3).join('. ')+(rest.length > 3 ? `, and ${rest.length-3} more` : '')+'.' : ''}${loss ? ' '+when(list[0].t)+'.' : ''}`, loss);
  }
  const away = () => { if (losses(host.game().world).length) openLog('While you were away'); };

  // ---------- Twice a second ----------
  function update() {
    const g = host.game(), w = g.world, income = w.rate[me] ?? 0, fresh = losses(w).length;
    stock.textContent = Math.floor(w.supplies[me] ?? 0).toLocaleString('en-US'); flow.textContent = ` · +${rate(income)}/h`;
    badge.hidden = !fresh; badge.textContent = fresh; if (!toast.hidden && Date.now() > hideAt) toast.hidden = true;
    drawPins(); if (open?.card) card(); if (!g.pos) return;
    const near = g.landmarks().map(q => ({q, d:g.rules.gapTo(q,g.pos)})).filter(({q,d}) => d <= (q.owner===me ? C.landmark.visitRadius : C.hud.hintWithin)).sort((a,b) => a.d-b.d)[0];
    here.hidden = !near || !$('rate').hidden; if (!near) return;
    const mine = near.q.owner===me; here.className = ownerClass(near.q); here.onclick = () => openCard(near.q.id);
    hereText.textContent = mine ? `You’re at ${near.q.name}` : near.q.name; hereMore.textContent = mine ? 'Link' : `${near.d < 1 ? 'here' : meters(near.d)} · loop it`;
  }
  return {left:column, mapReady, paint, update, tell, show, away, openCard, openLog, close, get sheet() { return open; }};
}
