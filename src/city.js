// =====================================================================
//  CITY — main-thread face of the growth front. Runs the Architect in a
//  worker, receives snapshots of the living structure graph, and
//  evaluates the world SDF with exactly the GPU kernel's rules.
// =====================================================================
const CITY = (function(){
'use strict';
const {CS, CE, FS, FE, CW, fhash, primSD} = WC;
let snap = null, pending = null;
let gMat = 0, gPrim = -1, LOD = false;
const listeners = [];
let worker = null;
let local = null;
function startLocal(seed, pos){
  // fallback when the page may not spawn workers: the Architect shares the main thread
  if (local) return;
  console.warn('architect: running on the main thread');
  const make = new Function('postMessage', 'var onmessage; ' + WORKER_SRC + '\n; return function(m){ onmessage({data:m}); };');
  local = make((m) => { if (m.type === 'snap') pending = m; });
  local({type:'start', seed, pos});
}
function send(m){ if (worker) worker.postMessage(m); else if (local) local(m); }
function start(seed, pos){
  if (typeof window !== 'undefined' && window.__forceLocal){ startLocal(seed, pos); return; }
  try {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], {type:'text/javascript'}));
    worker = new Worker(url);
    worker.onmessage = (e) => { const m = e.data; if (m.type === 'snap') pending = m; };
    worker.onerror = (e) => { console.error('architect worker', e.message || e); if (!snap){ worker = null; startLocal(seed, pos); } };
    worker.postMessage({type:'start', seed, pos});
  } catch (err){ worker = null; startLocal(seed, pos); }
}
// called once per frame by the game: swap in a pending snapshot
function inject(m){ pending = m; }
// the newest snapshot the worker has delivered (not yet live)
function poll(){ const m = pending; pending = null; return m; }
// make a snapshot live for physics and queries (called once its GPU upload has finished)
function activate(S){
  snap = S;
  snap.mask = (1 << snap.hashBits) - 1;
  CITY.spaces = snap.meta.spaces; CITY.settlements = snap.meta.settlements; CITY.spawnPts = snap.meta.spawnPts; CITY.lights = snap.meta.lights; CITY.stats = snap.meta.stats;
  for (const f of listeners) f(snap);
}
let posT = 0;
function observe(x, y, z, dt){ posT -= dt; if (posT > 0) return; posT = 0.5; send({type:'pos', pos:[x, y, z]}); }
// ---------------- the world SDF (CPU mirror of ARCH_GLSL.sdWorld) ----------------
function sdWorld(x, y, z){
  gMat = 0; gPrim = -1;
  const S = snap; if (!S) return -1;
  const cgx = Math.floor(x/CS), cgy = Math.floor(y/CS), cgz = Math.floor(z/CS);
  const lx = cgx - S.co[0], ly = cgy - S.co[1], lz = cgz - S.co[2];
  if (lx < 0 || ly < 0 || lz < 0 || lx >= CW || ly >= CW || lz >= CW) return -1;
  const ci = (lx + CW*(ly + CW*lz))*4, H = S.chead;
  const cs = H[ci], cn = H[ci+1], flags = H[ci+2], K = H[ci+3];
  const fbx = Math.floor(x/FS), fby = Math.floor(y/FS), fbz = Math.floor(z/FS);
  let fs = 0, fn = 0;
  if (flags & 1){
    let h = fhash(fbx, fby, fbz, S.mask);
    const HS = S.hslots;
    for (let k=0; k<=S.maxProbe; k++){
      const o = h*4, w = HS[o+3];
      if (w === 0) break;
      if (HS[o] === fbx && HS[o+1] === fby && HS[o+2] === fbz){ fs = w; fn = S.flTex[w-1]; break; }
      h = (h + 1) & S.mask;
    }
  }
  const rx = x - cgx*CS, ry = y - cgy*CS, rz = z - cgz*CS;
  const dc = Math.min(rx, CS-rx, ry, CS-ry, rz, CS-rz);
  let bound;
  if (K > 0) bound = dc + Math.max(FE, (K-1)*CS);
  else if (!(flags & 2)) bound = dc + FE;
  else { const fx = x - fbx*FS, fy = y - fby*FS, fz = z - fbz*FS; bound = Math.min(dc + CE, Math.min(fx, FS-fx, fy, FS-fy, fz, FS-fz) + FE); }
  const CL = S.clTex, FL = S.flTex, P = S.primTex;
  let d = -1e5, i = 0, j = 0;
  while (i < cn || j < fn){
    let e;
    if (i < cn && (j >= fn || (CL[cs+i] & 7) <= (FL[fs+j] & 7))) e = CL[cs + i++]; else e = FL[fs + j++];
    const lv = e & 7;
    if (LOD && lv >= 3) break;
    const sub = (lv & 1) === 0;
    if (sub && d >= bound) continue;
    const idx = e >> 3, o = idx*8;
    const ddx = x-P[o], ddy = y-P[o+1], ddz = z-P[o+2];
    const cd = Math.sqrt(ddx*ddx+ddy*ddy+ddz*ddz) - Math.floor(P[o+3]/2048)*0.5;
    if (sub ? cd >= -d : cd >= Math.min(d, bound)) continue;
    const v = primSD(P, o, x, y, z);
    if (sub){ if (-v > d){ d = -v; gMat = (P[o+3] >> 6) & 31; gPrim = idx; } }
    else if (v < d){ d = v; gMat = (P[o+3] >> 6) & 31; gPrim = idx; }
  }
  if (d > 0 && bound < d){ d = bound; gMat = -1; }
  return d;
}
function spaceAt(x, y, z){
  const L = CITY.spaces; if (!L) return null;
  let best = null, bd = 1e18;
  for (const c of L){ const d = Math.hypot((x-c.c[0])/(c.w*0.5+1), (y-c.c[1])/(c.h*0.5+1), (z-c.c[2])/(c.d*0.5+1)); if (d < bd){ bd = d; best = c; } }
  return best;
}
function h3i(x,y,z,s){ let k = Math.imul(x|0,0x9E3779B1) ^ Math.imul(y|0,0x85EBCA77) ^ Math.imul(z|0,0xC2B2AE3D) ^ Math.imul(s|0,0x27D4EB2F); k ^= k>>>16; k = Math.imul(k,0x7feb352d); k ^= k>>>15; k = Math.imul(k,0x846ca68b); k ^= k>>>16; return (k>>>0)/4294967296; }
return {
  start, poll, activate, inject, observe, sdWorld, spaceAt, chamberAt: spaceAt,
  ready: () => !!snap, snapshot: () => snap, onSnap: f => listeners.push(f), snapNow: () => send({type:'snapnow'}), startLocal,
  getMat: () => gMat, getPrim: () => gPrim, setLOD: v => { LOD = v; },
  spaces: [], settlements: [], spawnPts: [], lights: [], stats: {},
  hash3: (a,b,c,s) => h3i(a,b,c,s),
  fr: (h,k) => { const v = h*k + 0.317; return v - Math.floor(v); },
};
})();
