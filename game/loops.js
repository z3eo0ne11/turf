// When does a walked trail become a loop? No screen, no clock, no saving.

export function loopArea(pts, g, L) { // 0 when the loop is too small, short or thin
  if (pts.length < 4) return 0;
  const closed = [...pts, pts[0]], len = g.pathLen(closed), a = g.ringArea(pts);
  return len >= L.minWalk && a >= L.minArea && 2*a/len >= L.minWidth ? a : 0;
}

// Adds one trusted position. home: the position is inside the walker's own turf.
// Returns the new trail, whether its timer starts again, and the loop if this step closed one.
export function stepTrail(trail, p, home, g, L) {
  if (home) {
    if (trail.length > 2) { const loop=[...trail,p]; if (loopArea(loop,g,L)) return {trail, loop}; }
    return {trail:[p], restart:true};
  }
  if (!trail.length) return {trail:[p], restart:true};
  const last = trail[trail.length-1];
  if (g.dist(last,p) < L.minStep) return {trail};
  let best=null, bestA=0;
  for (let i=0;i<trail.length-2;i++) {           // crossed the old trail
    const x = g.cross(trail[i],trail[i+1],last,p);
    if (x) { const loop=[x,...trail.slice(i+1)], a=loopArea(loop,g,L); if (a>bestA) { best=loop; bestA=a; } }
  }
  const next = [...trail, p];
  if (!best) for (let i=0;i<next.length-3;i++)   // or came close enough to it
    if (g.dist(next[i],p) <= L.snap) { const loop=next.slice(i), a=loopArea(loop,g,L); if (a>bestA) { best=loop; bestA=a; } }
  return {trail:next, loop:best};
}
