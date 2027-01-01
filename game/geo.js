// Geometry on a small flat patch of earth. Points are [longitude, latitude]; distances are metres.
const R = 111320;

export function flat(ref) {
  const xy = p => [(p[0]-ref[0]) * R * Math.cos(ref[1]*Math.PI/180), (p[1]-ref[1]) * R];
  const ll = p => [ref[0] + p[0] / (R*Math.cos(ref[1]*Math.PI/180)), ref[1] + p[1]/R];
  const dist = (a,b) => { const p=xy(a), q=xy(b); return Math.hypot(p[0]-q[0], p[1]-q[1]); };
  const pathLen = t => { let s=0; for (let i=1;i<t.length;i++) s += dist(t[i-1],t[i]); return s; };
  const ringArea = r => { let s=0; const m=r.map(xy); for (let i=0;i<m.length;i++){ const a=m[i], b=m[(i+1)%m.length]; s += a[0]*b[1]-b[0]*a[1]; } return Math.abs(s/2); };
  const multiArea = mp => mp.reduce((s,poly) => s + poly.reduce((q,r,i) => q + (i ? -1 : 1)*ringArea(r), 0), 0);
  const cross = (a,b,c,d) => { // where segment ab meets cd
    const [A,B,C,D] = [a,b,c,d].map(xy);
    const r=[B[0]-A[0],B[1]-A[1]], s=[D[0]-C[0],D[1]-C[1]], k=r[0]*s[1]-r[1]*s[0];
    if (Math.abs(k) < 1e-9) return null;
    const t=((C[0]-A[0])*s[1]-(C[1]-A[1])*s[0])/k, u=((C[0]-A[0])*r[1]-(C[1]-A[1])*r[0])/k;
    return t>=0 && t<=1 && u>=0 && u<=1 ? ll([A[0]+t*r[0], A[1]+t*r[1]]) : null;
  };
  return {ref, xy, ll, dist, pathLen, ringArea, multiArea, cross};
}

export const distance = (a,b) => flat(a).dist(a,b);

export function pointIn(multi, p) { // even-odd, so holes work
  let c = false;
  for (const poly of multi) for (const r of poly) for (let i=0,j=r.length-1;i<r.length;j=i++) {
    const a=r[i], b=r[j];
    if ((a[1]>p[1]) !== (b[1]>p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) c = !c;
  }
  return c;
}
