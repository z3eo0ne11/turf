// Haboob visuals: physically based ground, roads, parks, water and buildings.
// Draws only. It reads the map's camera and street data and never touches game state.
// Any failure leaves (or restores) the classic look.

export const LOOK = {
  exposure: 1.02,
  sun: {azimuth: 220, elevation: 48, color: '#ffe0b4', intensity: 4.2}, // same compass side as the classic light
  sky: 1,                                                             // strength of image-based light
  tile: {sand: 11, road: 9, wall: 8, roof: 7, grass: 7, water: 16},     // metres covered by one texture
  // Parallax occlusion mapping. Heights are metres, exaggerated so they read from the game camera.
  pom: {on:true, height:{sand:.35, road:.3, wall:.4}, scale:1, minSteps:8, maxSteps:32, shadow:.85, near:450, far:900}, // near/far: metres from camera where it fades to normal mapping
  shadows: {on:true, radius:450, size:2048, strength:.9},               // shadows cast by buildings
  // road widths in metres
  width: {path: 2.5, track: 3, service: 5, minor: 7.5, tertiary: 11, secondary: 14, primary: 17, trunk: 20, motorway: 22}
};
const ORDER = ['path', 'track', 'service', 'minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
const CLASSIC = ['green', 'park', 'water', 'path', 'small', 'mid', 'large'];
const TEX = new URL('./tex/', import.meta.url).href;

// ---------- Textures ----------
// name_albedo.jpg  sRGB colour
// name_nh.jpg      linear: R,G = normal (OpenGL), B = height
// name_arm.jpg     linear: R = ambient occlusion, G = roughness, B = metallic
async function loadSet(THREE, name, anisotropy) {
  const L = new THREE.TextureLoader(), get = async (kind, space) => {
    const t = await L.loadAsync(TEX + name + '_' + kind + '.jpg');
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = space; t.anisotropy = anisotropy; return t;
  };
  const [map, nh, arm] = await Promise.all([get('albedo', THREE.SRGBColorSpace), get('nh', THREE.NoColorSpace), get('arm', THREE.NoColorSpace)]);
  return {map, normalMap: nh, aoMap: arm, roughnessMap: arm, metalnessMap: arm};
}
async function loadSky(THREE) { // RGBE panorama, turned so its sun sits where the sun light is
  const res = await fetch(TEX + 'sky_256x128_rgbe.bin'); if (!res.ok) throw new Error('sky ' + res.status);
  const src = new Uint8Array(await res.arrayBuffer()), W = 256, H = 128, out = new Uint16Array(W*H*4), half = THREE.DataUtils.toHalfFloat;
  const a = LOOK.sun.azimuth*Math.PI/180, want = Math.atan2(-Math.cos(a), Math.sin(a))/(2*Math.PI) + .5, roll = Math.round((want - .595)*W);
  for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
    const i = (y*W+x)*4, o = ((H-1-y)*W + (((x+roll)%W)+W)%W)*4, f = 2**(src[i+3]-136);
    out[o]=half(src[i]*f); out[o+1]=half(src[i+1]*f); out[o+2]=half(src[i+2]*f); out[o+3]=half(1);
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function ripples(THREE) { // generated water normals, periodic
  const N = 256, d = new Uint8Array(N*N*4), W = [[1,3,1.1],[4,-2,.8],[-3,5,.6],[7,4,.35],[-6,-9,.3],[11,-7,.2]];
  for (let y=0;y<N;y++) for (let x=0;x<N;x++) {
    let p=0,q=0; for (const [a,b,h] of W) { const c=Math.cos(2*Math.PI*(a*x+b*y)/N + a*b)*h*.05; p-=a*c/3; q-=b*c/3; }
    const l=Math.hypot(p,q,1), i=(y*N+x)*4; d[i]=(p/l*.5+.5)*255; d[i+1]=(q/l*.5+.5)*255; d[i+2]=128; d[i+3]=255;
  }
  const t = new THREE.DataTexture(d,N,N); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.magFilter=THREE.LinearFilter; t.minFilter=THREE.LinearMipmapLinearFilter; t.generateMipmaps=true; t.needsUpdate=true; return t;
}

// ---------- Material ----------
function swap(s, a, b) { if (!s.includes(a)) throw new Error('shader chunk changed: ' + a.slice(0,50)); return s.replace(a, b); }
const WORLD_V = `
varying vec3 vW, vT, vB, vN2;`, WORLD_V2 = `
vW = position; vN2 = normal;
if (normal.y > .5) { vT = vec3(1.,0.,0.); vB = vec3(0.,0.,-1.); } else { vB = vec3(0.,1.,0.); vT = cross(vB, normal); }`;
const WORLD_F = `
varying vec3 vW, vT, vB, vN2;
uniform vec3 uSun; uniform mat4 uShadowM; uniform highp sampler2DShadow uShadowT; uniform vec2 uShadowK; // strength, texel
uniform vec4 uPomA; // on*scale, min steps, max steps, self-shadow
uniform vec2 uPomB; // fade start, fade end
uniform vec2 uRelief; // height in metres, tile in metres
float buildingShade() { // soft building shadow, fading out at the edge of the covered area
  if (uShadowK.x <= 0. || dot(vN2, uSun) <= 0.) return 1.;
  vec4 q = uShadowM*vec4(vW + vN2*.35, 1.); vec3 p = q.xyz*.5 + .5; p.z -= .0004;
  vec2 m = abs(q.xy); float edge = 1. - smoothstep(.85, .98, max(m.x, m.y)); if (edge <= 0.) return 1.;
  float s = 0.; for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) s += texture(uShadowT, vec3(p.xy + vec2(x,y)*uShadowK.y, p.z));
  return 1. - (1. - s/9.)*edge*uShadowK.x;
}`;
const POM_F = `
float hgtAt(vec2 uv, vec2 dx, vec2 dy) { return textureGrad(normalMap, uv, dx, dy).b; }
// Marches the height map in tangent space. 1 = flush with the surface, 0 = deepest. Returns shifted uv and depth.
vec3 march(vec2 uv, vec3 V, float H, vec2 dx, vec2 dy) {
  float n = ceil(mix(uPomA.z, uPomA.y, clamp(V.z, 0., 1.))), d = 1./n;  // more steps at grazing angles
  vec2 run = -V.xy/max(V.z, .06)*H*d;
  vec2 u = uv; float ray = 0., was = 0., h = 1. - hgtAt(u, dx, dy);
  for (int i=0; i<96; i++) { if (ray >= h || ray >= 1.) break; was = h - ray; u += run; ray += d; h = 1. - hgtAt(u, dx, dy); }
  if (ray > 0.) { float over = ray - h, k = over/max(over + was, 1e-4); u -= run*k; ray -= d*k; } // between the last two steps
  return vec3(u, ray);
}
float selfShade(vec3 hit, vec3 L, float H, vec2 dx, vec2 dy) {          // soft shadow toward the sun
  if (L.z <= .02 || hit.z <= .01) return 1.;
  float n = ceil(mix(uPomA.z, uPomA.y, L.z)*.6), d = hit.z/n, dark = 0.; vec2 run = L.xy/L.z*H*d, u = hit.xy; float ray = hit.z;
  for (int i=1; i<64; i++) { if (float(i) >= n) break; u += run; ray -= d; dark = max(dark, (ray - (1. - hgtAt(u, dx, dy)))*(1. - float(i)/n)); }
  return 1. - clamp(dark*7., 0., 1.);
}`;
function pbr(THREE, maps, {macro=0, edge=false, world=null, relief=0, tile=1, ...rest} = {}) {
  const m = new THREE.MeshStandardMaterial({metalness:1, roughness:1, vertexColors:true, ...maps, ...rest});
  m.onBeforeCompile = s => {
    let f = s.fragmentShader, v = s.vertexShader;
    if (world) {
      Object.assign(s.uniforms, world, {uRelief:{value:new THREE.Vector2(relief,tile)}});
      v = swap(v, '#include <common>', '#include <common>' + WORLD_V); v = swap(v, '#include <begin_vertex>', '#include <begin_vertex>' + WORLD_V2);
      f = swap(f, '#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>' + WORLD_F + (relief ? POM_F : ''));
      f = swap(f, '#include <lights_fragment_begin>', swap(THREE.ShaderChunk.lights_fragment_begin, 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunny;'));
    }
    // Gradients come from the unshifted uv, so mip levels stay right where the parallax jumps.
    let before = `
      vec2 pUv = vNormalMapUv, pDx = dFdx(pUv), pDy = dFdy(pUv); float sunny = 1.;
      { // some GPUs skip anisotropic filtering with explicit gradients: shorten the long axis so edge-on walls stay crisp
        float a = length(pDx), b = length(pDy), q = max(a,b)/max(min(a,b),1e-7), cut = 1./clamp(q*.5, 1., 3.);
        if (a > b) pDx *= cut; else pDy *= cut;
      }`;
    if (world) before += `
      sunny = buildingShade();`;
    if (relief) before += `
      float away = distance(cameraPosition, vW), fade = uPomA.x*(1. - smoothstep(uPomB.x, uPomB.y, away));
      if (fade > .01) {
        vec3 E = normalize(cameraPosition - vW), V = vec3(dot(E,vT), dot(E,vB), dot(E,vN2)), L = vec3(dot(uSun,vT), dot(uSun,vB), dot(uSun,vN2));
        float H = uRelief.x*fade/uRelief.y;
        vec3 hit = march(pUv, V, H, pDx, pDy); pUv = hit.xy;
        if (uPomA.w > 0. && sunny > .02) sunny *= mix(1., selfShade(hit, L, H, pDx, pDy), uPomA.w*min(fade,1.));
      }`;
    // blue holds height, so rebuild the normal's z from x and y
    f = swap(f, '#include <normal_fragment_maps>', `
      vec3 mapN; mapN.xy = (textureGrad(normalMap, pUv, pDx, pDy).xy*2. - 1.) * normalScale;
      mapN.z = sqrt(max(.05, 1. - dot(mapN.xy, mapN.xy)));
      normal = normalize(tbn * mapN);`);
    let after = (maps.normalMap ? before : '') + (`
      #ifdef USE_MAP
        diffuseColor *= textureGrad(map, MAPUV, pDx, pDy);
      #endif`).replace('MAPUV', world ? 'pUv' : 'vMapUv').replace(', pDx, pDy', world ? ', pDx, pDy' : ', dFdx(vMapUv), dFdy(vMapUv)');
    if (macro) after += `
      float big = texture2D(map, vMapUv*.113 + .37).g, mid = texture2D(map, vMapUv.yx*.31 + .11).g, avg = textureLod(map, vMapUv, 20.).g;
      diffuseColor.rgb *= 1. + ${macro.toFixed(2)}*((big + mid)/(2.*avg) - 1.);`;
    if (edge) {
      v = swap(v, '#include <common>', '#include <common>\nattribute vec2 aEdge; varying vec2 vEdge;');
      v = swap(v, '#include <begin_vertex>', '#include <begin_vertex>\nvEdge = aEdge;');
      f = swap(f, '#include <common>', '#include <common>\nvarying vec2 vEdge;');
      after += `
      float inside = (1. - abs(vEdge.x))*vEdge.y, hgt = textureGrad(normalMap, pUv, pDx, pDy).b;
      diffuseColor.a *= smoothstep(.05, .55, inside + (hgt - .6)*.5);`;
    }
    f = swap(f, '#include <map_fragment>', after);
    if (maps.roughnessMap) { // one fetch for AO, roughness and metallic
      f = swap(f, '#include <roughnessmap_fragment>', 'vec4 arm = textureGrad(roughnessMap, pUv, pDx, pDy); float roughnessFactor = roughness*arm.g;');
      f = swap(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = metalness*arm.b;');
      f = swap(f, '#include <aomap_fragment>', swap(THREE.ShaderChunk.aomap_fragment, 'texture2D( aoMap, vAoMapUv )', 'arm'));
    }
    s.fragmentShader = f; s.vertexShader = v;
  };
  m.customProgramCacheKey = () => ['haboob', macro, edge, !!world, !!relief, !!maps.roughnessMap].join();
  return m;
}

// ---------- Geometry from street data, in metres around an anchor (x east, y up, z south) ----------
class Bag {
  constructor(edge) { this.p=[]; this.n=[]; this.u=[]; this.c=[]; this.i=[]; this.e=edge?[]:null; }
  get count() { return this.p.length/3; }
  v(x,y,z, nx,ny,nz, u,w, c,k, es,eh) { this.p.push(x,y,z); this.n.push(nx,ny,nz); this.u.push(u,w); this.c.push(c.r*k,c.g*k,c.b*k); if (this.e) this.e.push(es,eh); }
  geometry(THREE) {
    const g = new THREE.BufferGeometry(), F = (a,n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position',F(this.p,3)); g.setAttribute('normal',F(this.n,3)); g.setAttribute('uv',F(this.u,2)); g.setAttribute('color',F(this.c,3));
    if (this.e) g.setAttribute('aEdge',F(this.e,2));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i),1)); return g;
  }
}
const area2 = r => { let s=0; for (let i=0,j=r.length-1;i<r.length;j=i++) s += r[j].x*r[i].y - r[i].x*r[j].y; return s; };

export async function attach(map, maplibregl, THREE) {
  const gl2 = typeof WebGL2RenderingContext !== 'undefined';
  if (!gl2) return false;
  const M = maplibregl.MercatorCoordinate;
  const color = (c, k=1) => new THREE.Color(c).multiplyScalar(k);
  const [sand, road, wall, roof, grass, sky] = await Promise.all([...['sand','road','wall','roof','grass'].map(n => loadSet(THREE, n, 8)), loadSky(THREE)]);
  if (!map.style) return false;

  const az = LOOK.sun.azimuth*Math.PI/180, el = LOOK.sun.elevation*Math.PI/180;
  const sunDir = new THREE.Vector3(Math.sin(az)*Math.cos(el), Math.sin(el), -Math.cos(az)*Math.cos(el));
  const depth = new THREE.DepthTexture(LOOK.shadows.size, LOOK.shadows.size, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
  const world = {uSun:{value:sunDir}, uShadowM:{value:new THREE.Matrix4()}, uShadowT:{value:depth}, uShadowK:{value:new THREE.Vector2(0,1/LOOK.shadows.size)},
    uPomA:{value:new THREE.Vector4()}, uPomB:{value:new THREE.Vector2()}};
  const P = LOOK.pom, tune = () => { world.uPomA.value.set(P.on?P.scale:0, P.minSteps, Math.max(P.minSteps,P.maxSteps), P.shadow); world.uPomB.value.set(P.near,P.far); map.triggerRepaint(); };
  tune();
  const raised = n => ({world, relief:P.height[n], tile:LOOK.tile[n]});
  const flat = {world, depthTest:false, depthWrite:false};
  const mat = {
    sand:  pbr(THREE, sand,  {...flat, ...raised('sand'), macro:.35, normalScale:new THREE.Vector2(1.5,1.5)}),
    grass: pbr(THREE, grass, {...flat, macro:.5}),
    water: pbr(THREE, {map:ripples(THREE), normalMap:ripples(THREE)}, {...flat, metalness:0, roughness:.07}),
    road:  pbr(THREE, road,  {...flat, ...raised('road'), macro:.3, edge:true, transparent:true, normalScale:new THREE.Vector2(1.4,1.4)}),
    wall:  pbr(THREE, wall,  {...raised('wall'), macro:.3, normalScale:new THREE.Vector2(1.5,1.5)}),
    roof:  pbr(THREE, roof,  {world, macro:.9, normalScale:new THREE.Vector2(1.6,1.6)})
  };
  mat.water.map = null; // colour comes from the vertices

  // one scene below the turf and trail, one above
  const low = new THREE.Scene(), high = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
  cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = false;
  for (const s of [low, high]) {
    s.environment = sky; s.environmentIntensity = LOOK.sky;
    const sun = new THREE.DirectionalLight(LOOK.sun.color, LOOK.sun.intensity);
    sun.position.copy(sunDir); s.add(sun);
  }
  const mesh = (scene, material, order) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), material); m.frustumCulled=false; m.renderOrder=order; m.visible=false; scene.add(m); return m; };
  const part = { sand:mesh(low,mat.sand,0), grass:mesh(low,mat.grass,1), water:mesh(low,mat.water,2), road:mesh(low,mat.road,3),
    wall:mesh(high,mat.wall,0), roof:mesh(high,mat.roof,1) };

  // Building shadows: one depth picture from the sun, redrawn only when buildings load or you move on.
  const casters = new THREE.Scene(), ink = new THREE.MeshBasicMaterial({colorWrite:false, side:THREE.DoubleSide});
  const castWall = mesh(casters,ink,0), castRoof = mesh(casters,ink,0), lamp = new THREE.OrthographicCamera(-LOOK.shadows.radius,LOOK.shadows.radius,LOOK.shadows.radius,-LOOK.shadows.radius,1,2400);
  const sheet = new THREE.WebGLRenderTarget(LOOK.shadows.size, LOOK.shadows.size, {format:THREE.RedFormat, depthTexture:depth, generateMipmaps:false});
  const drawn = new THREE.Vector2(1e9,1e9); let stale = true;
  function castShadows() {
    const live = LOOK.shadows.on && castWall.visible;
    if (!live) world.uShadowK.value.x = 0;
    if (!live && !stale) return;                   // the first pass always runs, so the texture exists before it is read
    const c = toLocal(map.getCenter()); if (!stale && c.distanceTo(drawn) < 80) return;
    stale = false; drawn.copy(c); lamp.position.set(c.x,0,-c.y).addScaledVector(sunDir,1200); lamp.lookAt(c.x,0,-c.y); lamp.updateMatrixWorld();
    renderer.resetState(); renderer.setRenderTarget(sheet); renderer.clear(true,true,false); renderer.render(casters,lamp); renderer.setRenderTarget(null); renderer.resetState();
    world.uShadowM.value.multiplyMatrices(lamp.projectionMatrix, lamp.matrixWorldInverse); world.uShadowK.value.x = live ? LOOK.shadows.strength : 0;
  }

  let anchor=null, unit=1; // mercator anchor, mercator units per metre
  const setAnchor = c => { anchor = M.fromLngLat(c); unit = anchor.meterInMercatorCoordinateUnits(); };
  const toLocal = p => { const m = M.fromLngLat(p); return new THREE.Vector2((m.x-anchor.x)/unit, (anchor.y-m.y)/unit); }; // x east, y north
  const metresFromAnchor = () => toLocal(map.getCenter()).length();

  function groundPlane() {
    const b = new Bag(), S = 9000, t = LOOK.tile.sand, c = color('#ffdfae', 2.5);
    for (const [x,y] of [[-S,-S],[S,-S],[S,S],[-S,S]]) b.v(x,0,-y, 0,1,0, x/t,y/t, c,1);
    b.i.push(0,1,2, 0,2,3); return b;
  }
  const ring = (r, ccw) => { const o = r.map(toLocal); if (o.length>1 && o[0].distanceTo(o[o.length-1])<.01) o.pop(); if ((area2(o)>0) !== ccw) o.reverse(); return o; };
  const polys = g => g.type==='Polygon' ? [g.coordinates] : g.type==='MultiPolygon' ? g.coordinates : [];
  const lines = g => g.type==='LineString' ? [g.coordinates] : g.type==='MultiLineString' ? g.coordinates : [];
  function cap(b, rings, y, tile, c, k=1) {
    const s = b.count, all = rings.flat();
    for (const p of all) b.v(p.x,y,-p.y, 0,1,0, p.x/tile,p.y/tile, c,k, 0,9);
    for (const f of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) b.i.push(s+f[0], s+f[1], s+f[2]);
  }
  const area = (b, f, tile, c) => { for (const p of polys(f.geometry)) { const r = p.map((q,i) => ring(q, !i)).filter(q => q.length>2); if (r.length) cap(b, r, 0, tile, c); } };

  const ROAD = color('#ffeacb', 1.75), PATH = color('#ffdba6', 1.6), BIG = color('#f2dfc4', 1.45);
  function street(b, f) {
    const cls = f.properties.class, hw = LOOK.width[cls]/2, t = LOOK.tile.road, c = ORDER.indexOf(cls)<2 ? PATH : ORDER.indexOf(cls)>5 ? BIG : ROAD;
    for (const p of polys(f.geometry)) { const r = p.map((q,i) => ring(q,!i)).filter(q => q.length>2); if (r.length) cap(b, r, 0, t, c); }
    for (const l of lines(f.geometry)) {
      const q = l.map(toLocal);
      for (let i=0;i<q.length;i++) {
        const a=q[i], s=b.count; // round joint
        b.v(a.x,0,-a.y, 0,1,0, a.x/t,a.y/t, c,1, 0,hw);
        for (let k=0;k<12;k++) { const w=k*Math.PI/6, x=a.x+Math.cos(w)*hw, y=a.y+Math.sin(w)*hw; b.v(x,0,-y, 0,1,0, x/t,y/t, c,1, 1,hw); b.i.push(s, s+1+k, s+1+(k+1)%12); }
        if (!i) continue;
        const o=q[i-1], dx=a.x-o.x, dy=a.y-o.y, n=Math.hypot(dx,dy); if (n<.05) continue;
        const nx=-dy/n*hw, ny=dx/n*hw, e=b.count;
        for (const [x,y,side] of [[o.x-nx,o.y-ny,-1],[a.x-nx,a.y-ny,-1],[a.x+nx,a.y+ny,1],[o.x+nx,o.y+ny,1]]) b.v(x,0,-y, 0,1,0, x/t,y/t, c,1, side,hw);
        b.i.push(e,e+1,e+2, e,e+2,e+3);
      }
    }
  }
  const CLAY = [color('#d99a62'), color('#c98352'), color('#e2b07c'), color('#bd7447'), color('#e6c596')];
  function building(w, r, f) {
    const h = +(f.properties.render_height ?? 5), base = +(f.properties.render_min_height ?? 0); if (!(h > base)) return;
    for (const p of polys(f.geometry)) {
      const rings = p.map((q,i) => ring(q,!i)).filter(q => q.length>2); if (!rings.length) continue;
      const key = Math.abs(Math.round((f.id ?? 0)*7 + h*13 + rings[0].length*31 + p[0][0][0]*1e5 + p[0][0][1]*3e5)), c = CLAY[key%CLAY.length], tint = 1.05*(.9 + (key%17)/85), tw = LOOK.tile.wall;
      cap(r, rings, h, LOOK.tile.roof, c, tint*1.35);
      for (const q of rings) { let run = key%7; for (let i=0;i<q.length;i++) {
        const a=q[i], d=q[(i+1)%q.length], dx=d.x-a.x, dy=d.y-a.y, n=Math.hypot(dx,dy); if (n<.05) continue;
        const nx=dy/n, nz=dx/n, s=w.count, u0=run/tw, u1=(run+n)/tw, lo=tint*(base?1:.72); run += n; // darker where a wall meets the ground
        w.v(a.x,base,-a.y, nx,0,nz, u0,base/tw, c,lo); w.v(d.x,base,-d.y, nx,0,nz, u1,base/tw, c,lo);
        w.v(d.x,h,-d.y, nx,0,nz, u1,h/tw, c,tint); w.v(a.x,h,-a.y, nx,0,nz, u0,h/tw, c,tint);
        w.i.push(s,s+1,s+2, s,s+2,s+3);
      } }
    }
  }

  // ---------- Rebuild in small slices so the game never stalls ----------
  let busy=false, again=false, sign='', old=false;             // old: showing the classic look for comparison
  const stats = {buildings:0, buildMs:0, longestSlice:0};
  const hide = ids => ids.forEach(id => map.getLayer(id) && map.setLayoutProperty(id,'visibility','none'));
  const put = (name, bag) => { const m=part[name]; m.geometry.dispose(); m.visible=bag.count>0; if (m.visible) m.geometry=bag.geometry(THREE); };
  function rest(start) { const ms = performance.now()-start; stats.longestSlice = Math.max(stats.longestSlice, ms); return ms > 6 ? new Promise(r => requestAnimationFrame(() => r(performance.now()))) : start; }
  async function rebuild() {
    if (busy) { again=true; return; } busy=true;
    try {
      if (metresFromAnchor() > 3000) { setAnchor(map.getCenter()); sign=''; }
      const q = (layer, filter) => map.querySourceFeatures('omt', {sourceLayer:layer, filter});
      const B = q('building', ['!=',['get','hide_3d'],true]), T = q('transportation', ['in',['get','class'],['literal',ORDER]]),
        G = [...q('landcover', ['in',['get','class'],['literal',['grass','wood','farmland']]]), ...q('park')], W = q('water');
      const now = [B,T,G,W].map(a => a.length).join() + '|' + anchor.x + '|' + [B[0],B[B.length-1],T[0]].map(f => f?.id ?? f?.properties?.render_height).join();
      if (now === sign || !(B.length+T.length+G.length+W.length)) return;
      let t = performance.now(); const began = t; stats.longestSlice = 0;
      const g=new Bag(), wa=new Bag(), ro=new Bag(true), wl=new Bag(), rf=new Bag(), green=color('#f1ffc8',1.25), blue=color('#1d6f7d',.7);
      for (const f of G) { area(g, f, LOOK.tile.grass, green); t = await rest(t); }
      for (const f of W) { area(wa, f, LOOK.tile.water, blue); t = await rest(t); }
      T.sort((a,b) => ORDER.indexOf(a.properties.class)-ORDER.indexOf(b.properties.class));
      for (const f of T) { street(ro, f); t = await rest(t); }
      for (const f of B) { building(wl, rf, f); t = await rest(t); }
      put('grass',g); put('water',wa); put('road',ro); put('wall',wl); put('roof',rf); castWall.geometry=part.wall.geometry; castRoof.geometry=part.roof.geometry; castWall.visible=castRoof.visible=part.wall.visible; stale=true;
      stats.buildings = B.length; stats.buildMs = performance.now()-began;
      if (!old) hide([...CLASSIC,'build']); sign = now; map.triggerRepaint();
    } catch (e) { fail(e); }
    finally { busy=false; if (again) { again=false; setTimeout(rebuild,300); } }
  }

  // ---------- Drawing inside the map's own frame ----------
  let renderer=null, dead=false;
  function fail(e) { // put the classic look back
    if (dead) return; dead=true; console.warn('Haboob: using classic visuals.', e);
    setTimeout(() => { for (const id of ['pbrLow','pbrHigh','pbrTurfGhost','pbrTrailGhost']) if (map.getLayer(id)) map.removeLayer(id); for (const id of [...CLASSIC,'build']) if (map.getLayer(id)) map.setLayoutProperty(id,'visibility','visible'); });
  }
  const basis=new THREE.Matrix4(), full=new THREE.Matrix4(), shift=new THREE.Matrix4(), eye=new THREE.Vector3(), solve=new THREE.Matrix3();
  function aim(main) {
    basis.set(unit,0,0,anchor.x, 0,0,unit,anchor.y, 0,unit,0,0, 0,0,0,1);
    full.fromArray(main).multiply(basis); const e=full.elements; // the eye is where clip x, y and w are all zero
    solve.set(e[0],e[4],e[8], e[1],e[5],e[9], e[3],e[7],e[11]).invert(); eye.set(-e[12],-e[13],-e[15]).applyMatrix3(solve);
    cam.position.copy(eye); shift.makeTranslation(eye.x,eye.y,eye.z); cam.matrix.copy(shift); cam.matrixWorld.copy(shift);
    cam.matrixWorldInverse.makeTranslation(-eye.x,-eye.y,-eye.z); cam.projectionMatrix.multiplyMatrices(full,shift); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  const layer = (id, scene) => ({ id, type:'custom', renderingMode: id==='pbrHigh' ? '3d' : '2d',
    onAdd(m, gl) {
      if (renderer || dead) return;
      if (!(gl instanceof WebGL2RenderingContext)) return fail('no WebGL2');
      renderer = new THREE.WebGLRenderer({canvas:m.getCanvas(), context:gl});
      renderer.autoClear=false; renderer.debug.onShaderError = () => fail("shader did not compile"); renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=LOOK.exposure;
    },
    prerender: id==='pbrLow' ? () => { if (renderer && !dead) try { castShadows(); } catch (e) { fail(e); } } : undefined,
    render(gl, args) {
      if (!renderer || dead || old) return;
      try { aim(args.defaultProjectionData.mainMatrix); renderer.resetState(); const c=map.getCanvas(); renderer.setViewport(0,0,c.width,c.height); renderer.render(scene,cam); renderer.resetState(); }
      catch (e) { fail(e); }
    } });
  setAnchor(map.getCenter()); put('sand', groundPlane());
  map.addLayer(layer('pbrLow',low), 'grid'); map.addLayer(layer('pbrHigh',high), 'build');
  // The classic buildings were see-through, so turf and trail showed faintly behind them. Keep that with solid walls.
  map.addLayer({id:'pbrTurfGhost',type:'fill',source:'turf',paint:{'fill-color':'#00907c','fill-opacity':.12}}, 'names');
  map.addLayer({id:'pbrTrailGhost',type:'line',source:'trail',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#e0245e','line-width':8,'line-opacity':.3}}, 'names');
  let timer=0; const soon = () => { clearTimeout(timer); timer=setTimeout(rebuild,250); };
  map.on('data', e => { if (e.sourceId==='omt' && (e.tile || e.isSourceLoaded)) soon(); });
  rebuild();
  const look = mode => { // 'pom', 'normal' or 'classic'
    old = mode==='classic'; if (!old) P.on = mode==='pom';
    for (const id of [...CLASSIC,'build']) map.setLayoutProperty(id,'visibility', old || !sign ? 'visible' : 'none');
    for (const id of ['pbrTurfGhost','pbrTrailGhost']) map.setLayoutProperty(id,'visibility', old ? 'none' : 'visible');
    tune();
  };
  try { P.on = localStorage.getItem(SAVED) !== 'normal'; tune(); } catch {}
  toggle(P, look);
  self.haboobLook = {LOOK, apply:tune, look, stats};           // change LOOK.pom values, then call apply()
  if (new URLSearchParams(location.search).has('fps')) bench(map, look, P, stats);
  if (new URLSearchParams(location.search).has('tune')) panel(P, tune);
  return true;
}

// ---------- Quality toggle, at the bottom of the Report screen ----------
const SAVED = 'haboob-graphics';
function toggle(P, look) {
  const card = document.querySelector('#menu .card'); if (!card) return;
  const b = document.createElement('button'), name = () => { b.textContent = 'Graphics: ' + (P.on ? 'parallax' : 'normal mapping'); };
  b.id = 'graphics'; b.className = 'alt'; name(); card.append(b);
  b.onclick = () => { look(P.on ? 'normal' : 'pom'); name(); try { localStorage.setItem(SAVED, P.on ? 'pom' : 'normal'); } catch {} };
}

// ---------- Speed test, only with ?fps in the link ----------
function bench(map, look, P, stats) {
  const box = document.createElement('div'), live = document.createElement('b'), run = document.createElement('button'), out = document.createElement('textarea');
  box.id = 'bench'; box.style.cssText = 'position:fixed;z-index:9;left:12px;top:calc(100px + env(safe-area-inset-top));width:170px;background:#fff4e0;border-radius:14px;padding:10px 12px;font:14px/1.35 system-ui;color:#3a1620';
  run.textContent = 'Run speed test'; run.style.cssText = 'width:100%;margin-top:6px;background:#00907c;color:#fff;font-size:15px;padding:0 8px';
  out.readOnly = true; out.hidden = true; out.style.cssText = 'width:100%;height:230px;margin-top:8px;font:12px/1.4 ui-monospace,monospace;border:0;border-radius:8px;padding:6px;background:#f6e4c5;color:#3a1620;user-select:text;-webkit-user-select:text';
  box.append(live, run, out); document.body.append(box);
  let n=0, since=performance.now(), last=since, gaps=null, busy=false;
  const tick = t => { requestAnimationFrame(tick); if (gaps) { gaps.push(t-last); map.triggerRepaint(); } last=t; n++; if (t-since>1000) { live.textContent = Math.round(n*1000/(t-since)) + ' FPS'; n=0; since=t; } };
  requestAnimationFrame(tick);
  const wait = ms => new Promise(r => setTimeout(r,ms)), settle = async () => { await wait(1200); for (let i=0;i<40 && !map.areTilesLoaded();i++) await wait(150); await wait(500); };
  const gl = () => { const c=map.getCanvas(); return c.getContext('webgl2') || c.getContext('webgl'); }, px = new Uint8Array(4);
  const finish = g => g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px);
  async function measure() {
    gaps=[]; await wait(4000); const g=(gaps.length>10 ? gaps.slice(5) : gaps).sort((a,b)=>a-b); gaps=null; if (!g.length) g.push(4000);
    const avg=g.reduce((a,b)=>a+b,0)/Math.max(1,g.length), worst=g.slice(-Math.max(1,Math.ceil(g.length/100))), low=worst.reduce((a,b)=>a+b,0)/worst.length;
    const c=gl(), K=12; map.redraw(); finish(c); const t=performance.now(); for (let i=0;i<K;i++) map.redraw(); finish(c); // full frames back to back, not held to the screen's rate
    return {fps:1000/avg, low:1000/low, ms:(performance.now()-t)/K};
  }
  run.onclick = async () => {
    if (busy) return out.hidden || navigator.clipboard?.writeText(out.value).then(() => { run.textContent='Copied'; }, () => out.select());
    busy=true; out.hidden=true; const zoom=map.getZoom(), was=P.on, rows=[], c=map.getCanvas(); let step=0;
    for (const [where,z] of [['default zoom',17.6],['closest zoom',19.5]]) for (const [mode,label] of [['classic','old look'],['normal','normal map'],['pom','parallax']]) {
      run.textContent = 'Testing ' + (++step) + ' of 6'; map.setZoom(z); look(mode); await settle();
      const m = await measure(); rows.push(`${where}, ${label}: ${m.fps.toFixed(0)} FPS, 1% low ${m.low.toFixed(0)}, ${m.ms.toFixed(1)} ms`);
    }
    map.setZoom(zoom); look(was?'pom':'normal');
    out.value = ['Haboob speed test', ...rows, `Canvas ${c.width}x${c.height}, density ${devicePixelRatio}`, `Buildings ${stats.buildings}, built in ${stats.buildMs.toFixed(0)} ms, longest pause ${stats.longestSlice.toFixed(0)} ms`, `Look active: ${map.getLayer('pbrHigh') ? 'PBR' : 'classic fallback'}`].join('\n');
    out.hidden=false; run.textContent='Copy results';
  };
}

// ---------- Sliders, only with ?tune in the link ----------
function panel(P, apply) {
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;z-index:9;left:12px;top:calc(100px + env(safe-area-inset-top));width:190px;background:#fff4e0;border-radius:14px;padding:10px 12px;font:14px/1.3 system-ui';
  for (const [name,key,min,max,step] of [['Height scale','scale',0,2,.05],['Min steps','minSteps',2,32,1],['Max steps','maxSteps',8,64,1]]) {
    const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('b'); l.style.display = 'block';
    Object.assign(i,{type:'range',min,max,step,value:P[key]}); i.style.width = '100%'; i.style.height = '32px'; o.textContent = P[key];
    i.oninput = () => { P[key] = +i.value; o.textContent = i.value; apply(); }; l.append(name + ' ', o, i); box.append(l);
  }
  document.body.append(box);
}

// ---------- The walker: same model, physically based materials ----------
export async function dressWalker(THREE, renderer, scene, skin) {
  const [cloth, sky] = await Promise.all([loadSet(THREE,'cloth',4), loadSky(THREE)]);
  renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=LOOK.exposure*1.25; scene.environment=sky; scene.environmentIntensity=LOOK.sky;
  scene.traverse(o => { if (o.isHemisphereLight) o.visible=false; if (o.isDirectionalLight) { o.color.set(LOOK.sun.color); o.intensity=LOOK.sun.intensity*.8; } });
  const done = new Map();
  scene.traverse(o => {
    if (!o.isMesh || !o.material.isMeshLambertMaterial) return;
    const old=o.material;
    if (!done.has(old)) {
      const fabric = !skin.includes(old.color.getHex()), m = pbr(THREE, fabric ? cloth : {normalMap:cloth.normalMap}, {vertexColors:false, color:old.color.clone(), side:old.side});
      if (!fabric) { m.metalness=0; m.roughness=.55; m.normalScale.set(.08,.08); }
      if (old.map) m.map=old.map; // the red check pattern stays
      done.set(old,m);
    }
    o.material=done.get(old);
  });
}
