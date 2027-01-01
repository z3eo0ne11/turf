// The "meadow" look: a Najd rawdah after the spring rain, with the Tuwaiq escarpment on the horizon.
// Everything is drawn here in code: original artwork, no image files. It only changes how the map looks.

export const LOOK = {
  pitch: 74, zoom: 17.1,      // a low camera, so the sky shows
  top: .42,                   // share of the screen kept free above the walker
  walker: [0, 3.1, 8.5],      // where the walker's own camera stands, to match
  grass: '#62bd48', track: '#ecdcae', trackEdge: '#b9b06a'
};
const FOV = .6435;            // the map's fixed field of view, radians

const random = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width:w, height:h});

// ---------- Ground: soft grass with patches and spring flowers, repeating without a seam ----------
function grass() {
  const S = 512, c = canvas(S,S), k = c.getContext('2d'), r = random(7); k.fillStyle = LOOK.grass; k.fillRect(0,0,S,S);
  const wrap = (x, y, reach, draw) => { for (const dx of [-S,0,S]) for (const dy of [-S,0,S]) if (x+dx > -reach && x+dx < S+reach && y+dy > -reach && y+dy < S+reach) { k.save(); k.translate(x+dx,y+dy); draw(); k.restore(); } };
  for (let i=0;i<46;i++) { const R = 40+r()*80, tone = ['#7fd35a','#4ba83d','#8bd964','#3f9c3b'][i%4], squash = .5+r()*.5, turn = r()*3; wrap(r()*S, r()*S, R, () => { k.rotate(turn); k.scale(1,squash); const g = k.createRadialGradient(0,0,0,0,0,R); g.addColorStop(0,tone+'70'); g.addColorStop(1,tone+'00'); k.fillStyle = g; k.fillRect(-R,-R,2*R,2*R); }); }
  for (let i=0;i<110;i++) { const n = 3+r()*5; wrap(r()*S, r()*S, 14, () => { k.strokeStyle = r()<.5 ? '#3c953855' : '#a4e67a66'; k.lineWidth = 2.5; k.lineCap = 'round'; k.beginPath(); for (const a of [-.5,0,.5]) { k.moveTo(a*6,0); k.lineTo(a*n*2.2,-n*1.6); } k.stroke(); }); }
  for (let i=0;i<34;i++) { const tone = ['#fff6a8','#f3b7ef','#ffffff'][i%3]; wrap(r()*S, r()*S, 6, () => { k.fillStyle = tone; for (const [x,y] of [[0,0],[5,2],[2,5]]) { k.beginPath(); k.arc(x,y,1.7,0,7); k.fill(); } }); }
  return k.getImageData(0,0,S,S);
}
function palm() {
  const c = canvas(128,160), k = c.getContext('2d'); k.fillStyle = '#1f5f2c55'; k.beginPath(); k.ellipse(64,152,30,7,0,0,7); k.fill();
  k.strokeStyle = '#8a6238'; k.lineWidth = 9; k.lineCap = 'round'; k.beginPath(); k.moveTo(64,150); k.quadraticCurveTo(58,104,66,58); k.stroke(); k.strokeStyle = '#6d4a28'; k.lineWidth = 2; for (let y=140;y>66;y-=11) { k.beginPath(); k.moveTo(58,y); k.lineTo(69,y-3); k.stroke(); }
  for (const [x,y,tone] of [[8,66,'#2f8a3a'],[120,66,'#2f8a3a'],[18,38,'#3ba246'],[110,38,'#3ba246'],[40,16,'#52bb54'],[90,16,'#52bb54'],[30,90,'#277a34'],[100,90,'#277a34']]) { const mx = (66+x)/2, my = Math.min(56,y)-14; k.fillStyle = tone; k.beginPath(); k.moveTo(66,58); k.quadraticCurveTo(mx,my-8,x,y); k.quadraticCurveTo(mx,my+12,66,58); k.fill(); }
  k.fillStyle = '#c9772b'; for (const [x,y] of [[58,66],[66,70],[74,66]]) { k.beginPath(); k.ellipse(x,y,4.5,7,0,0,7); k.fill(); } return k.getImageData(0,0,128,160);
}

// ---------- Horizon: one third of a full turn, repeated ----------
function horizon() {
  const W = 2664, H = 250, r = random(23); let s = '';
  // a cloud: a flat underside, a row of big puffs and a smaller row on top
  const puff = (x, y, n) => { let under = '', over = '', top = ''; const m = 4+Math.floor(r()*3);
    for (let i=0;i<m;i++) { const u = m>1 ? i/(m-1)*2-1 : 0, a = u*n*(m*.42), R = n*(.78-.42*u*u)*(.85+r()*.3); under += `<circle cx="${x+a}" cy="${y-R*.55+5}" r="${R}"/>`; over += `<circle cx="${x+a-2}" cy="${y-R*.62}" r="${R}"/>`; }
    for (let i=0;i<3;i++) top += `<circle cx="${x+(i-1)*n*.7+r()*n*.3}" cy="${y-n*(1+r()*.35)}" r="${n*(.42+r()*.22)}"/>`;
    const id = 'c'+Math.round(x)+'_'+Math.round(y); return `<clipPath id="${id}"><rect x="${x-n*4}" y="${y-n*4}" width="${n*8}" height="${n*4}"/></clipPath><g clip-path="url(#${id})"><g fill="#b9dcf3">${under}</g><g fill="#fff">${over}${top}</g></g>`; };
  for (let i=0;i<17;i++) { const x = (i+.15+r()*.7)*W/17, low = r(); for (const dx of x < 200 ? [0,W] : x > W-200 ? [0,-W] : [0]) { const keep = [x+dx, 52+low*112, 30-low*17]; s += puff(...keep); } }
  // Tuwaiq: flat tops, a sheer face lit from the left, then a slope of fallen rock
  const cliffs = (base, tall, face, light, slopeTone, seed) => { const q = random(seed); let out = '', x = 30;
    while (x < W-330) { const w = 90+q()*210, top = base-tall*(.45+q()*.55), foot = 30+q()*34, shelf = base-(base-top)*(.34+q()*.12), notch = top+(q()<.5 ? 0 : tall*.16);
      out += `<path fill="${slopeTone}" d="M${x-foot} ${base+2} L${x+6} ${shelf} H${x+w-6} L${x+w+foot} ${base+2}Z"/><path fill="${face}" d="M${x+2} ${shelf+2} L${x+10} ${top} H${x+w*.55} L${x+w*.58} ${notch} H${x+w-10} L${x+w-2} ${shelf+2}Z"/><path fill="${light}" d="M${x+10} ${top} H${x+w*.55} L${x+w*.58} ${notch} H${x+w-10} v3.500 H${x+w*.57} L${x+w*.54} ${top+3.5} H${x+9}Z"/>`;
      for (let k=x+22;k<x+w-16;k+=12+q()*20) out += `<path stroke="${slopeTone}" stroke-width="1.6" opacity=".55" d="M${k} ${Math.max(top,notch)+6} L${k-2+q()*4} ${shelf}"/>`; x += w+foot*(q()<.35 ? 2.6 : .9); }
    return out; };
  s += cliffs(232, 78, '#9dbfe0', '#c3daee', '#aecbe5', 5) + cliffs(243, 46, '#7fa6cd', '#a9c8e4', '#93b9d3', 12) + `<rect y="240" width="${W}" height="10" fill="#8fc49a"/>`;
  for (let i=0;i<70;i++) { const x = r()*W, h = 6+r()*7; s += `<g stroke="#3f8f57" stroke-width="1.3" fill="none"><path d="M${x} ${H} v${-h}"/><path stroke-width="1.8" d="M${x-4} ${H-h+2} q4 -6 8 0 M${x-4} ${H-h-2} q4 4 8 0"/></g>`; }
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${s}</svg>`)}")`;
}

const CSS = `
#sky{position:absolute;inset:0;pointer-events:none;overflow:hidden}
#sky .air{position:absolute;left:0;right:0;top:0;background:linear-gradient(#2f8fe6,#6fc0f4 55%,#cfeefb)}
#sky .land{position:absolute;left:0;right:0;top:0;background-repeat:repeat-x;background-position-y:bottom}
#sky .haze{position:absolute;left:0;right:0;background:linear-gradient(#e6fbf500,#e6fbf5cc 22%,#d3f5dccc 34%,#b5e9a866 60%,#a9e59a00)}
.look-meadow .lm::before{content:"";position:absolute;z-index:-1;left:50%;bottom:0;width:64px;height:300px;margin-left:-32px;pointer-events:none;background:linear-gradient(to top,#ffffffe6,var(--beam,#fff3b0) 12%,transparent);opacity:.8;-webkit-mask:linear-gradient(90deg,transparent,#000 28%,#000 72%,transparent);mask:linear-gradient(90deg,transparent,#000 28%,#000 72%,transparent)}
.look-meadow .lm.me{--beam:#3fe0ff}.look-meadow .lm.rival{--beam:#b27bff}
.look-meadow .lm.far::before{width:26px;height:150px;margin-left:-13px}
@media(prefers-reduced-motion:no-preference){.look-meadow .lm::before{animation:beam 3.6s ease-in-out infinite}@keyframes beam{50%{opacity:.55}}}`;

// where: () => the walker's position. flat: geometry helper for a position. reach: metres, the ring drawn around the walker.
export function attach(map, {where, flat, reach}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style); document.body.classList.add('look-meadow');
  // ground, tracks, palms
  map.addImage('grass', grass(), {pixelRatio:1.6}); map.addImage('palm', palm(), {pixelRatio:2});
  map.setPaintProperty('bg','background-pattern','grass');
  map.setSky({'sky-color':'#cfeefb','horizon-color':'#d9f4e2','fog-color':'#d9f4e2','sky-horizon-blend':.5,'horizon-fog-blend':.5,'fog-ground-blend':.5});
  for (const id of ['green','park']) map.setPaintProperty(id,'fill-color','#3f9f42'), map.setPaintProperty(id,'fill-opacity',.45);
  map.setPaintProperty('water','fill-color','#58c3e8');
  map.setLayoutProperty('build','visibility','none');                       // buildings become darker patches of planting
  map.addLayer({id:'plots',type:'fill',source:'omt','source-layer':'building',minzoom:14,paint:{'fill-color':'#2f8b3c','fill-opacity':.38}}, 'path');
  const width = m => ['interpolate',['exponential',2],['zoom'],14,m/4.34,20,m/4.34*64];   // metres on the ground
  for (const [id,m] of [['path',3],['small',6],['mid',9],['large',13]]) {
    const filter = map.getFilter(id); map.addLayer({id:id+'Edge',type:'line',source:'omt','source-layer':'transportation',filter,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':LOOK.trackEdge,'line-width':width(m+1.8),'line-opacity':.75}}, 'path');
    map.setPaintProperty(id,'line-color',LOOK.track); map.setPaintProperty(id,'line-width',width(m));
  }
  map.addLayer({id:'palms',type:'symbol',source:'omt','source-layer':'building',minzoom:15,filter:['==',['%',['to-number',['id'],1],19],0],layout:{'icon-image':'palm','icon-anchor':'bottom','icon-size':['interpolate',['exponential',2],['zoom'],15,.1,17,.4,19,1.3],'icon-allow-overlap':true,'icon-ignore-placement':true}}, 'names');
  // turf has to stand out on green
  map.setPaintProperty('turf','fill-color','#00a7c4'); map.setPaintProperty('turf','fill-opacity',.5); map.setPaintProperty('turfEdge','line-color','#f4ffff'); map.setPaintProperty('turfEdge','line-width',4);
  map.setPaintProperty('names','text-color','#fffdf0'); map.setPaintProperty('names','text-halo-color','#2c5d2e');
  // a ring as wide as your reach: inside it you recharge and link landmarks
  map.addSource('reach',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  map.addLayer({id:'reach',type:'line',source:'reach',paint:{'line-color':'#ffffff','line-width':3,'line-opacity':.85}}, 'trailGlow');
  // sky and horizon, behind the landmark markers and in front of the map
  const sky = document.createElement('div'); sky.id = 'sky'; sky.innerHTML = '<div class="air"></div><div class="land"></div><div class="haze"></div>'; map.getCanvas().after(sky);
  const [air, land, haze] = sky.children; land.style.backgroundImage = horizon();
  let size = '', at = '', turn = null;
  function frame() {
    const h = map.getContainer().clientHeight, focal = h/2/Math.tan(FOV/2), y = h*(1+LOOK.top)/2 - focal*Math.tan((90-map.getPitch())*Math.PI/180), third = focal*2*Math.PI/3;
    const now = h+'|'+map.getPitch(); if (now!==size) { size = now; air.style.height = land.style.height = y+1+'px'; land.style.backgroundSize = `${third}px ${third*250/2664}px`; haze.style.top = y-h*.035+'px'; haze.style.height = h*.15+'px'; }
    const b = map.getBearing(); if (b!==turn) { turn = b; land.style.backgroundPositionX = -b*focal*Math.PI/180+'px'; }
    const p = where(), key = p?.join(); if (p && key!==at) { at = key; const {ll} = flat(p), ring = Array.from({length:65}, (_,i) => ll([Math.cos(i*Math.PI/32)*reach, Math.sin(i*Math.PI/32)*reach])); map.getSource('reach').setData({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:ring}}); }
  }
  map.on('render', frame); frame();
}
