// =====================================================================
//  THE ARCHITECT v4 — growth front
//  The city is one persistent structure graph grown outward from the
//  observer by builder agents. Spaces open ports; ports bore toward
//  existing spaces (closing loops) or grow new spaces beyond a gap.
//  A space is detailed only once sealed (no open port within SEAL m),
//  and later growth may never touch a sealed space, so every anchor
//  holds forever. Default state of the world: solid.
// =====================================================================
(function(){
'use strict';
const {CS, CE, FS, FE, LARGE, CW, fhash, primSD, packCode} = WC;
const R_STRUCT = 5000;      // structure grown out to this radius
const R_DETAIL = 3200;      // sealed spaces detailed out to this radius
const SEAL = 400;
const PROTECT = 60;
const LOCAL = typeof window !== 'undefined';   // main-thread fallback: smaller bites

let seed = 0x5EED1E;
function rng(){ seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const R = (a,b) => a + (b-a)*rng();
const RI = (a,b) => Math.floor(R(a, b+1));
const pw = (a,b,k) => a + (b-a)*Math.pow(rng(), k);
const clamp = (x,a,b) => x < a ? a : (x > b ? b : x);
function h3i(x,y,z,s){ let k = Math.imul(x|0,0x9E3779B1) ^ Math.imul(y|0,0x85EBCA77) ^ Math.imul(z|0,0xC2B2AE3D) ^ Math.imul(s|0,0x27D4EB2F); k ^= k>>>16; k = Math.imul(k,0x7feb352d); k ^= k>>>15; k = Math.imul(k,0x846ca68b); k ^= k>>>16; return (k>>>0)/4294967296; }
function vnoise(x,y,z,s){
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x-xi, fy = y-yi, fz = z-zi; fx = fx*fx*(3-2*fx); fy = fy*fy*(3-2*fy); fz = fz*fz*(3-2*fz);
  const L = (a,b,t) => a + (b-a)*t, c = (i,j,k) => h3i(xi+i, yi+j, zi+k, s);
  return L(L(L(c(0,0,0),c(1,0,0),fx), L(c(0,1,0),c(1,1,0),fx), fy), L(L(c(0,0,1),c(1,0,1),fx), L(c(0,1,1),c(1,1,1),fx), fy), fz);
}
// ---------- growth fields: the city's slow intentions ----------
const F = {
  yaw:   (x,y,z) => (vnoise(x/2600, y/3000, z/2600, 7) - 0.5)*3.0 + (vnoise(x/700, y/900, z/700, 8) - 0.5)*0.5,
  scale: (x,y,z) => 0.45 + 1.9*Math.pow(vnoise(x/3200, y/2600, z/3200, 9), 1.6),       // incomprehensible scale swings
  dens:  (x,y,z) => vnoise(x/2400, y/2000, z/2400, 10),                                    // tight clusters vs open emptiness
  vert:  (x,y,z) => vnoise(x/1800, y/2400, z/1800, 11),                                    // vertical tendency
  zone:  (x,y,z) => { const a = vnoise(x/2200, y/2200, z/2200, 12), b = vnoise(x/1500, y/1900, z/1500, 13); return a < 0.33 ? 'monument' : (a < 0.55 ? 'industry' : (b < 0.6 ? 'dwelling' : 'ruin')); },
  light: (x,y,z) => vnoise(x/2000, y/2000, z/2000, 14),
};

// ---------- primitives ----------
let nPrims = 0;     // committed shapes live only in PF and the indexes
function finish(p){
  const b = p.b;
  if (p.t === 0 || p.t === 3){ p.cs = Math.cos(b[3]); p.sn = Math.sin(b[3]); p.rad = Math.hypot(b[0], b[1], b[2]); }
  else if (p.t === 1) p.rad = Math.hypot(b[0]-p.a[0], b[1]-p.a[1], b[2]-p.a[2]) + b[3];
  else p.rad = Math.hypot(b[0], b[1]);
  p.bb = aabb(p, 0);
}
function aabb(p, e){
  const a = p.a, b = p.b;
  if (p.t === 0 || p.t === 3){ const ex = Math.abs(p.cs)*b[0] + Math.abs(p.sn)*b[2], ez = Math.abs(p.sn)*b[0] + Math.abs(p.cs)*b[2]; return [a[0]-ex-e, a[1]-b[1]-e, a[2]-ez-e, a[0]+ex+e, a[1]+b[1]+e, a[2]+ez+e]; }
  if (p.t === 1){ const r = b[3]+e; return [Math.min(a[0],b[0])-r, Math.min(a[1],b[1])-r, Math.min(a[2],b[2])-r, Math.max(a[0],b[0])+r, Math.max(a[1],b[1])+r, Math.max(a[2],b[2])+r]; }
  return [a[0]-b[0]-e, a[1]-b[1]-e, a[2]-b[0]-e, a[0]+b[0]+e, a[1]+b[1]+e, a[2]+b[0]+e];
}
// staging: detail builders stage prims first and commit only if they respect the protected zone
let staging = null;
function mk(t, lv, m, a, b){
  const p = {t, lv, m, a, b}; finish(p);
  if (staging){ staging.push(p); return p; }
  commit(p); return p;
}
const box = (lv,m,cx,cy,cz,hx,hy,hz,yaw) => mk(0, lv, m, [cx,cy,cz], [hx,hy,hz,yaw||0]);
const cap = (lv,m,ax,ay,az,bx,by,bz,r) => mk(1, lv, m, [ax,ay,az], [bx,by,bz,r]);
const cyl = (lv,m,cx,cy,cz,r,hy) => mk(2, lv, m, [cx,cy,cz], [r,hy,0,0]);
const stairs = (lv,m,cx,cy,cz,hx,hy,hz,yaw) => mk(3, lv, m, [cx,cy,cz], [hx,hy,hz,yaw]);

// ---------- sparse indexes (no partition of the structure itself, only lookup) ----------
const coarse = new Map();   // key -> {list:[entries], small:int}
const fine = new Map();     // key -> [entries]
const KO = 65536, KM = 131072;
const ckey = (x,y,z) => ((x+KO)*KM + (y+KO))*KM + (z+KO);
function insertSorted(arr, e){ const lv = e & 7; let i = arr.length; while (i > 0 && (arr[i-1] & 7) > lv) i--; arr.splice(i, 0, e); }
let dirty = 0;
function commit(p){
  p.id = nPrims++; dirty++;
  const e = p.id*8 + p.lv;
  const bb = p.bb;
  const big = Math.max(bb[3]-bb[0], bb[4]-bb[1], bb[5]-bb[2]) > LARGE;
  p.big = big;
  if (big){
    const x0 = Math.floor((bb[0]-CE)/CS), y0 = Math.floor((bb[1]-CE)/CS), z0 = Math.floor((bb[2]-CE)/CS), x1 = Math.floor((bb[3]+CE)/CS), y1 = Math.floor((bb[4]+CE)/CS), z1 = Math.floor((bb[5]+CE)/CS);
    for (let z=z0;z<=z1;z++) for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++){ const k = ckey(x,y,z); let c = coarse.get(k); if (!c){ c = {list:[], small:0, smallU:0, bigU:0}; coarse.set(k, c); } insertSorted(c.list, e); if (p.lv & 1) c.bigU++; }
  } else {
    const x0 = Math.floor((bb[0]-FE)/FS), y0 = Math.floor((bb[1]-FE)/FS), z0 = Math.floor((bb[2]-FE)/FS), x1 = Math.floor((bb[3]+FE)/FS), y1 = Math.floor((bb[4]+FE)/FS), z1 = Math.floor((bb[5]+FE)/FS);
    for (let z=z0;z<=z1;z++) for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++){ const k = ckey(x,y,z); let f = fine.get(k); if (!f){ f = []; fine.set(k, f); } insertSorted(f, e); }
    const cx0 = Math.floor((bb[0]-FE)/CS), cy0 = Math.floor((bb[1]-FE)/CS), cz0 = Math.floor((bb[2]-FE)/CS), cx1 = Math.floor((bb[3]+FE)/CS), cy1 = Math.floor((bb[4]+FE)/CS), cz1 = Math.floor((bb[5]+FE)/CS);
    for (let z=cz0;z<=cz1;z++) for (let y=cy0;y<=cy1;y++) for (let x=cx0;x<=cx1;x++){ const k = ckey(x,y,z); let c = coarse.get(k); if (!c){ c = {list:[], small:0, smallU:0, bigU:0}; coarse.set(k, c); } c.small++; if (p.lv & 1) c.smallU++; }
  }
}
// packed float mirror for primSD
let PF = new Float32Array(8*65536);
function pf(p){
  const o = p.id*8;
  if (o + 8 > PF.length){ const n = new Float32Array(PF.length*2); n.set(PF); PF = n; }
  PF[o] = p.a[0]; PF[o+1] = p.a[1]; PF[o+2] = p.a[2]; PF[o+3] = packCode(p.t, p.lv, p.m, p.rad);
  PF[o+4] = p.b[0]; PF[o+5] = p.b[1]; PF[o+6] = p.b[2]; PF[o+7] = p.b[3];
}
const _commit = commit;
function commitPF(p){ _commit(p); pf(p); }
// evaluation over the live indexes (identical rules to the snapshot / GPU kernel)
function evalW(x, y, z){
  const cgx = Math.floor(x/CS), cgy = Math.floor(y/CS), cgz = Math.floor(z/CS);
  const C = coarse.get(ckey(cgx, cgy, cgz));
  const cl = C ? C.list : null, cn = cl ? cl.length : 0;
  const smallFree = !C || C.small === 0;
  let fl = null, fn = 0;
  const fbx = Math.floor(x/FS), fby = Math.floor(y/FS), fbz = Math.floor(z/FS);
  if (!smallFree){ fl = fine.get(ckey(fbx, fby, fbz)) || null; fn = fl ? fl.length : 0; }
  let d = -1e5, i = 0, j = 0;
  while (i < cn || j < fn){
    let e;
    if (i < cn && (j >= fn || (cl[i] & 7) <= (fl[j] & 7))) e = cl[i++]; else e = fl[j++];
    const lv = e & 7, o = (e >> 3)*8;
    const ddx = x-PF[o], ddy = y-PF[o+1], ddz = z-PF[o+2];
    const cd = Math.sqrt(ddx*ddx+ddy*ddy+ddz*ddz) - Math.floor(PF[o+3]/2048)*0.5;
    if ((lv & 1) === 0 ? cd >= -d : cd >= d) continue;
    const v = primSD(PF, o, x, y, z);
    if ((lv & 1) === 0){ if (-v > d) d = -v; } else if (v < d) d = v;
  }
  if (d > 0){
    const rx = x - cgx*CS, ry = y - cgy*CS, rz = z - cgz*CS;
    const dc = Math.min(rx, CS-rx, ry, CS-ry, rz, CS-rz);
    let bound = dc + CE;
    if (smallFree) bound = Math.min(bound, dc + FE);
    else { const fx = x - fbx*FS, fy = y - fby*FS, fz = z - fbz*FS; bound = Math.min(bound, Math.min(fx, FS-fx, fy, FS-fy, fz, FS-fz) + FE); }
    if (bound < d) d = bound;
  }
  return d;
}
function nrm(x,y,z){ const e = 0.25; const nx = evalW(x+e,y,z)-evalW(x-e,y,z), ny = evalW(x,y+e,z)-evalW(x,y-e,z), nz = evalW(x,y,z+e)-evalW(x,y,z-e); const l = Math.hypot(nx,ny,nz)||1; return [nx/l, ny/l, nz/l]; }
function ray(ox,oy,oz, dx,dy,dz, maxT){
  let t = 0;
  for (let i=0;i<500;i++){
    const d = evalW(ox+dx*t, oy+dy*t, oz+dz*t);
    if (d < 0.05) return t;
    t += Math.max(d*0.95, 0.05);
    if (t > maxT) return -1;
  }
  return -1;
}
const free = (x,y,z,r) => evalW(x,y,z) > r;

// =====================================================================
//  THE GRAPH: spaces, ports, connectors
// =====================================================================
const spaces = [];
const spaceGrid = new Map();   // 512 m lookup of spaces by AABB
const portGrid = new Map();    // 512 m lookup of open ports
const SG = 512;
const sgk = (x,y,z) => ckey(Math.floor(x/SG), Math.floor(y/SG), Math.floor(z/SG));
function gridAdd(G, bb, v){ for (let z=Math.floor(bb[2]/SG); z<=Math.floor(bb[5]/SG); z++) for (let y=Math.floor(bb[1]/SG); y<=Math.floor(bb[4]/SG); y++) for (let x=Math.floor(bb[0]/SG); x<=Math.floor(bb[3]/SG); x++){ const k = ckey(x,y,z); let a = G.get(k); if (!a){ a = []; G.set(k, a); } a.push(v); } }
function gridQuery(G, bb){ const out = new Set(); for (let z=Math.floor(bb[2]/SG); z<=Math.floor(bb[5]/SG); z++) for (let y=Math.floor(bb[1]/SG); y<=Math.floor(bb[4]/SG); y++) for (let x=Math.floor(bb[0]/SG); x<=Math.floor(bb[3]/SG); x++){ const a = G.get(ckey(x,y,z)); if (a) for (const v of a) out.add(v); } return out; }
const bbGrow = (bb, e) => [bb[0]-e, bb[1]-e, bb[2]-e, bb[3]+e, bb[4]+e, bb[5]+e];
const bbHit = (a, b) => a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2];
const bbVol = b => Math.max(0,b[3]-b[0])*Math.max(0,b[4]-b[1])*Math.max(0,b[5]-b[2]);
function bbInter(a, b){ return [Math.max(a[0],b[0]), Math.max(a[1],b[1]), Math.max(a[2],b[2]), Math.min(a[3],b[3]), Math.min(a[4],b[4]), Math.min(a[5],b[5])]; }
function boxBB(cx,cy,cz,hx,hy,hz,yaw){ const c = Math.cos(yaw), s = Math.sin(yaw); const ex = Math.abs(c)*hx + Math.abs(s)*hz, ez = Math.abs(s)*hx + Math.abs(c)*hz; return [cx-ex, cy-hy, cz-ez, cx+ex, cy+hy, cz+ez]; }

const NAMES_A = ['CONDENSER','OSSUARY','CISTERN','SPILLWAY','INTAKE','FOUNDRY','RELIQUARY','VENTRICLE','MERIDIAN','SILENT','DROWNED','ASHEN','LOWER','FORGOTTEN','SEVERED','HOLLOW','GREY','SALT','IRON','NINTH','WEEPING','CARDINAL','BLIND','ORPHAN','SLAG','CHOIR','TALLOW','MERCY','UNNUMBERED','PATIENT','COLD','LAST'];
const NAMES_B = { hall:['HALL','NAVE','GALLERY','CHAMBER'], cathedral:['CATHEDRAL','VAULT','BASILICA','SANCTUM'], well:['WELL','THROAT','BORE','DESCENT'], abyss:['ABYSS','DEEP','GULF','PIT'], rift:['RIFT','SCAR','FISSURE','SEAM'], titan:['EXPANSE','VOID','HOLLOW','FIRMAMENT'], avenue:['AVENUE','CONDUIT','PASSAGE','CORRIDOR'] };

function pickKind(x,y,z){
  const s = F.scale(x,y,z), v = F.vert(x,y,z);
  const w = { hall: 1.0, cathedral: 0.9, well: 0.35 + 1.2*v, abyss: 0.15 + 0.9*v*v, rift: 0.25, avenue: 0.45 + 0.3*(1-v), titan: s > 1.4 ? 0.5*(s-1.2) : 0.02 };
  let tot = 0; for (const k in w) tot += w[k];
  let r = rng()*tot; for (const k in w){ if ((r -= w[k]) <= 0) return k; } return 'hall';
}
function sizeFor(kind, x,y,z){
  const s = F.scale(x,y,z);
  let w, h, d;
  if (kind === 'hall'){ const S = pw(180, 650, 1.4)*s; w = S*R(0.6,1.5); d = S*R(0.6,1.5); h = S*R(0.25,0.55); }
  else if (kind === 'cathedral'){ const S = pw(160, 560, 1.4)*s; w = S*R(0.6,1.3); d = S*R(0.6,1.3); h = S*R(0.9,1.8); }
  else if (kind === 'well'){ w = pw(70, 300, 1.5)*s; d = w*R(0.6,1.5); h = pw(500, 2000, 1.2)*Math.sqrt(s); }
  else if (kind === 'abyss'){ w = pw(140, 460, 1.4)*s; d = w*R(0.6,1.5); h = pw(1300, 3200, 1.1); }
  else if (kind === 'rift'){ w = R(14, 46); d = pw(500, 1900, 1.2)*Math.sqrt(s); h = pw(500, 1800, 1.2)*Math.sqrt(s); }
  else if (kind === 'avenue'){ w = pw(45, 220, 1.6)*Math.sqrt(s); h = w*R(0.6,1.8); d = pw(800, 2600, 1.2); }
  else { w = pw(1000, 2600, 1.3); d = w*R(0.6,1.2); h = pw(700, 1900, 1.2); }
  return [w, Math.min(h, 3600), d];
}
let nextPortId = 0;
const ports = [];
let openList = [];
function addPort(S, pos, dir, vertical){
  const pt = {id: nextPortId++, space: S.id, pos, dir, vertical, done:false};
  ports.push(pt); openList.push(pt); S.ports.push(pt);
  gridAdd(portGrid, [pos[0],pos[1],pos[2],pos[0],pos[1],pos[2]], pt);
  return pt;
}
function makeSpace(kind, cx, cy, cz, w, h, d, yaw, check){
  const S = {id: spaces.length, kind, c:[cx,cy,cz], w, h, d, yaw, lobes:[], ports:[], galleries:[], sealed:false, detailed:false,
    zone: F.zone(cx,cy,cz), scale: F.scale(cx,cy,cz), lit: clamp(0.03 + 0.3*F.light(cx,cy,cz), 0.02, 0.35),
    name: NAMES_A[RI(0, NAMES_A.length-1)] + ' ' + NAMES_B[kind][RI(0,3)], floor: cy - h/2, ceil: cy + h/2};
  const plan = [[cx, cy, cz, w/2, h/2, d/2, yaw]];
  if (kind !== 'rift' && kind !== 'avenue'){
    const nl = kind === 'titan' ? RI(2, 5) : RI(0, 3);
    for (let i=0;i<nl;i++){
      const lw = w*R(0.25,0.8), ld = d*R(0.25,0.8), lh = h*R(0.2,1.0);
      const ang = yaw + (rng() < 0.55 ? R(-0.7,0.7) : (rng()<0.5?1:-1)*Math.PI/2 + R(-0.2,0.2));
      const ox = R(-0.6,0.6)*w, oz = R(-0.6,0.6)*d, oy = R(-0.5,0.5)*(h - lh);
      plan.push([cx + ox*Math.cos(yaw) + oz*Math.sin(yaw), cy + oy, cz - ox*Math.sin(yaw) + oz*Math.cos(yaw), lw/2, lh/2, ld/2, ang]);
    }
    if (rng() < 0.45 && kind !== 'titan'){ const pw2 = w*R(0.15,0.45), pd = d*R(0.15,0.45), ph = R(60, 360); plan.push([cx + R(-0.2,0.2)*w, S.floor - ph/2 + 6, cz + R(-0.2,0.2)*d, pw2/2, ph/2, pd/2, yaw]); }
  }
  let bb = null;
  for (const l of plan){ const b = boxBB(l[0],l[1],l[2],l[3],l[4],l[5],l[6]); bb = bb ? [Math.min(bb[0],b[0]), Math.min(bb[1],b[1]), Math.min(bb[2],b[2]), Math.max(bb[3],b[3]), Math.max(bb[4],b[4]), Math.max(bb[5],b[5])] : b; }
  if (check && (overlapBad(bb) || sealedConflict(bbGrow(bb, 30), null))) return null;
  for (const l of plan) S.lobes.push(box(0, 5, l[0], l[1], l[2], l[3], l[4], l[5], l[6]));
  S.bb = bb;
  spaces.push(S); gridAdd(spaceGrid, bb, S);
  // ports: openings toward the unknown
  const ax = [[Math.sin(yaw),0,Math.cos(yaw)], [Math.cos(yaw),0,-Math.sin(yaw)]];
  const big = Math.max(w, d);
  let np = kind === 'avenue' ? 2 : 2 + Math.floor(big/450) + RI(0, 2);
  if (kind === 'avenue'){ for (const s of [1,-1]) addPort(S, [cx + ax[0][0]*s*d/2, S.floor + R(0.1,0.6)*h, cz + ax[0][2]*s*d/2], [ax[0][0]*s, 0, ax[0][2]*s], false); np = RI(0, 2); }
  for (let i=0;i<np;i++){
    const v = F.vert(cx,cy,cz);
    if (rng() < 0.18 + 0.4*v || kind === 'well' || kind === 'abyss' && rng() < 0.6){
      const up = rng() < 0.5 ? 1 : -1;
      addPort(S, [cx + R(-0.3,0.3)*w, up > 0 ? S.ceil : S.floor, cz + R(-0.3,0.3)*d], [0, up, 0], true);
    } else {
      const a = ax[rng()<0.5?0:1], s = rng()<0.5?1:-1, ext = (a === ax[0] ? d : w)/2;
      const lat = R(-0.4,0.4)*(a === ax[0] ? w : d), la = a === ax[0] ? ax[1] : ax[0];
      addPort(S, [cx + a[0]*s*ext + la[0]*lat, S.floor + R(0.05, 0.7)*h, cz + a[2]*s*ext + la[2]*lat], [a[0]*s, 0, a[2]*s], false);
    }
  }
  return S;
}
function sealedConflict(bb, ignore){
  for (const T of gridQuery(spaceGrid, bbGrow(bb, PROTECT))){ if (T.sealed && T !== ignore && bbHit(bb, bbGrow(T.bb, PROTECT))) return true; }
  return false;
}
function overlapBad(bb){
  for (const T of gridQuery(spaceGrid, bb)){ const I = bbInter(bb, T.bb); const v = bbVol(I); if (v > 0.22*Math.min(bbVol(bb), bbVol(T.bb))) return true; }
  return false;
}
// connectors: galleries, elbows, stepped ramps, shafts
function galleryBox(a, b, wid, hei){
  const dx = b[0]-a[0], dz = b[2]-a[2], L = Math.hypot(dx,dz);
  if (L < 4) return null;
  const yaw = Math.atan2(dx, dz);
  return {c:[(a[0]+b[0])/2, a[1] + hei/2 - 4, (a[2]+b[2])/2], h:[wid/2, hei/2, L/2 + wid*0.5], yaw};
}
function connect(A, port, B, target){
  const p0 = port.pos;
  const pB = target || [B.c[0] + R(-0.3,0.3)*B.w, clamp(B.floor + R(0.05,0.55)*B.h, B.floor + 8, B.ceil - 20), B.c[2] + R(-0.3,0.3)*B.d];
  const zone = A.zone;
  const major = rng() < 0.4;
  const wid = major ? pw(30, 160, 1.5) : pw(10, 70, 1.7), hei = major ? pw(24, 180, 1.5) : pw(8, 80, 1.7);
  const boxes = [];
  if (port.vertical){
    const sr = Math.max(wid*0.5, R(12, 60));
    const y0 = Math.min(p0[1], pB[1]) - 8, y1 = Math.max(p0[1], pB[1]) + 10;
    boxes.push(rng() < 0.5 ? {cyl:true, c:[p0[0], (y0+y1)/2, p0[2]], r:sr, hy:(y1-y0)/2} : {c:[p0[0], (y0+y1)/2, p0[2]], h:[sr, (y1-y0)/2, sr*R(0.6,1.4)], yaw:F.yaw(p0[0],p0[1],p0[2])});
    const g = galleryBox([p0[0], pB[1], p0[2]], pB, wid, hei); if (g) boxes.push(g);
  } else {
    const dy = pB[1] - p0[1], hd = Math.hypot(pB[0]-p0[0], pB[2]-p0[2]);
    if (Math.abs(dy) < Math.max(0.16*hd, hei*0.6)){ const g = galleryBox(p0, [pB[0], p0[1], pB[2]], wid, Math.max(hei, Math.abs(dy) + 14)); if (g) boxes.push(g); }
    else if (rng() < 0.4 && Math.abs(dy) < hd*0.7){
      // stepped ramp of chambers climbing toward the target
      const n = RI(3, 6);
      for (let i=0;i<n;i++){ const t0 = i/n, t1 = (i+1)/n; const a = [p0[0]+(pB[0]-p0[0])*t0, p0[1]+dy*t0, p0[2]+(pB[2]-p0[2])*t0], b = [p0[0]+(pB[0]-p0[0])*t1, a[1], p0[2]+(pB[2]-p0[2])*t1]; const g = galleryBox(a, b, wid, hei + Math.abs(dy)/n + 6); if (g){ if (dy < 0) g.c[1] -= Math.abs(dy)/n; boxes.push(g); } }
    } else {
      const mid = [pB[0] + R(-0.25,0.25)*B.w, p0[1], pB[2] + R(-0.25,0.25)*B.d];
      const g1 = galleryBox(p0, mid, wid, hei); if (g1) boxes.push(g1);
      const sr = Math.max(wid*0.55, R(12, 50)), y0 = Math.min(p0[1], pB[1]) - 6, y1 = Math.max(p0[1], pB[1]) + hei;
      boxes.push(rng() < 0.5 ? {cyl:true, c:[mid[0], (y0+y1)/2, mid[2]], r:sr, hy:(y1-y0)/2} : {c:[mid[0], (y0+y1)/2, mid[2]], h:[sr, (y1-y0)/2, sr*R(0.6,1.3)], yaw:F.yaw(mid[0],mid[1],mid[2])});
      const g2 = galleryBox([mid[0], pB[1], mid[2]], pB, wid*R(0.6,1), hei*R(0.6,1)); if (g2) boxes.push(g2);
    }
  }
  // never carve into sealed architecture
  for (const b of boxes){ const bb = b.cyl ? [b.c[0]-b.r, b.c[1]-b.hy, b.c[2]-b.r, b.c[0]+b.r, b.c[1]+b.hy, b.c[2]+b.r] : boxBB(b.c[0],b.c[1],b.c[2],b.h[0],b.h[1],b.h[2],b.yaw); if (sealedConflict(bb, null)) return false; }
  for (const b of boxes){ if (b.cyl) cyl(0, 5, b.c[0], b.c[1], b.c[2], b.r, b.hy); else box(0, 5, b.c[0], b.c[1], b.c[2], b.h[0], b.h[1], b.h[2], b.yaw); }
  const gal = {a:p0.slice(), b:pB.slice(), wid, hei, spaces:[A.id, B ? B.id : -1], boxes};
  galleries.push(gal); A.galleries.push(gal); if (B) B.galleries.push(gal);
  return true;
}
const galleries = [];

let observer = [0, 0, 0];
const dist3 = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
function processPort(pt){
  pt.done = true;
  const S = spaces[pt.space];
  // 1) bore toward an existing, unsealed space in this direction: the city closes loops
  if (rng() < 0.42){
    const reach = R(300, 1500);
    const q = [pt.pos[0] + pt.dir[0]*reach*0.5, pt.pos[1] + pt.dir[1]*reach*0.5, pt.pos[2] + pt.dir[2]*reach*0.5];
    let best = null, bd = 1e18;
    for (const T of gridQuery(spaceGrid, [q[0]-reach, q[1]-reach, q[2]-reach, q[0]+reach, q[1]+reach, q[2]+reach])){
      if (T === S || T.sealed) continue;
      const v = [T.c[0]-pt.pos[0], T.c[1]-pt.pos[1], T.c[2]-pt.pos[2]], l = Math.hypot(v[0],v[1],v[2]);
      if (l > reach + Math.max(T.w, T.d)*0.5) continue;
      if ((v[0]*pt.dir[0] + v[1]*pt.dir[1] + v[2]*pt.dir[2])/l < 0.45) continue;
      if (l < bd){ bd = l; best = T; }
    }
    if (best && connect(S, pt, best)) return;
  }
  // 2) grow a new space beyond a gap shaped by the density field
  for (let attempt=0; attempt<6; attempt++){
    const probe = [pt.pos[0] + pt.dir[0]*400, pt.pos[1] + pt.dir[1]*400, pt.pos[2] + pt.dir[2]*400];
    let kind = pickKind(probe[0], probe[1], probe[2]);
    if (pt.vertical && (kind === 'avenue' || kind === 'hall') && rng() < 0.5) kind = rng() < 0.5 ? 'well' : 'cathedral';
    let [w, h, d] = sizeFor(kind, probe[0], probe[1], probe[2]);
    if (attempt > 2){ w *= 0.6; h *= 0.6; d *= 0.6; }
    const dens = F.dens(probe[0], probe[1], probe[2]);
    const gap = pw(30, 700, 1.3) * (0.4 + 1.6*dens);
    let yaw = F.yaw(probe[0], probe[1], probe[2]);
    if (kind === 'avenue' && !pt.vertical) yaw = Math.atan2(pt.dir[0], pt.dir[2]) + R(-0.4, 0.4);
    const along = pt.vertical ? h/2 : Math.max(w, d)/2*0.8;
    const cx = pt.pos[0] + pt.dir[0]*(gap + along) + (pt.vertical ? R(-0.3,0.3)*w : 0);
    const cy = pt.pos[1] + pt.dir[1]*(gap + along) + (pt.vertical ? 0 : R(-0.35,0.35)*h);
    const cz = pt.pos[2] + pt.dir[2]*(gap + along) + (pt.vertical ? R(-0.3,0.3)*d : 0);
    const T = makeSpace(kind, cx, cy, cz, w, h, d, yaw, true);
    if (!T) continue;
    if (!connect(S, pt, T)){ /* stays a sealed-off space reachable from elsewhere */ }
    return;
  }
  // 3) a dead-end alcove: the city sometimes just stops
  const s = pw(20, 120, 1.5);
  const c = [pt.pos[0] + pt.dir[0]*s*0.5, pt.pos[1] + pt.dir[1]*s*0.5, pt.pos[2] + pt.dir[2]*s*0.5];
  const bb = [c[0]-s/2, c[1]-s/2, c[2]-s/2, c[0]+s/2, c[1]+s/2, c[2]+s/2];
  if (!sealedConflict(bb, null)) box(0, 5, c[0], c[1], c[2], s/2, s/2*R(0.5,1.2), s/2, F.yaw(c[0],c[1],c[2]));
}
function trySeal(S){
  if (S.sealed) return true;
  const q = bbGrow(S.bb, SEAL);
  for (const pt of gridQuery(portGrid, q)){ if (!pt.done) return false; }
  S.sealed = true; return true;
}

// =====================================================================
//  DETAILING a sealed space: megastructure, carving, human scale
// =====================================================================
const settlements = [], spawnPts = [], lights = [];
function detail(S){
  S.detailed = true;
  const zoneBB = bbGrow(S.bb, PROTECT - 5);
  const inZone = p => { const b = p.bb; return b[0] >= zoneBB[0] && b[1] >= zoneBB[1] && b[2] >= zoneBB[2] && b[3] <= zoneBB[3] && b[4] <= zoneBB[4] && b[5] <= zoneBB[5]; };
  const stage = () => { staging = []; };
  const flush = () => { const st = staging; staging = null; let ok = true; for (const p of st) if (!inZone(p)) { ok = false; break; } if (ok) for (const p of st) commitPF(p); return ok; };
  const flushEach = () => { const st = staging; staging = null; for (const p of st) if (inZone(p)) commitPF(p); };
  const sc = clamp(S.scale, 0.6, 2.4);
  const big = Math.max(S.w, S.d);
  const area = (S.w*S.h + S.d*S.h)*2 + S.w*S.d;
  const z = S.zone;
  const yaw = S.yaw;
  const axes = [[Math.sin(yaw),0,Math.cos(yaw)], [Math.cos(yaw),0,-Math.sin(yaw)]];
  const sample = (clear) => {
    for (let k=0;k<40;k++){
      const l = S.lobes[rng() < 0.7 ? 0 : RI(0, S.lobes.length-1)];
      const hx = l.b[0]*0.9, hy = l.b[1]*0.9, hz = l.b[2]*0.9;
      const u = R(-hx, hx), v = R(-hz, hz);
      const c = Math.cos(l.b[3]), s = Math.sin(l.b[3]);
      const x = l.a[0] + u*c + v*s, zz = l.a[2] - u*s + v*c, y = l.a[1] + R(-hy, hy);
      if (free(x, y, zz, clear)) return [x, y, zz];
    }
    return null;
  };
  const wallHit = (p, horiz) => {
    let dx, dy = 0, dz;
    if (horiz === 'axis'){ const a = axes[rng()<0.5?0:1], s = rng()<0.5?1:-1; dx = a[0]*s; dz = a[2]*s; }
    else { const a = R(0, 6.28); dx = Math.sin(a); dz = Math.cos(a); if (horiz === 'any'){ dy = R(-0.3,0.3); const l = Math.hypot(dx,dy,dz); dx/=l; dy/=l; dz/=l; } }
    const t = ray(p[0],p[1],p[2], dx,dy,dz, 2600); if (t < 0) return null;
    const h = [p[0]+dx*t, p[1]+dy*t, p[2]+dz*t]; const n = nrm(h[0],h[1],h[2]);
    return {h, n, t, dir:[dx,dy,dz]};
  };
  const isMono = z === 'monument', isInd = z === 'industry', isDwell = z === 'dwelling', isRuin = z === 'ruin';
  const vertKind = S.kind === 'well' || S.kind === 'abyss' || S.kind === 'rift';

  // ---- LEVEL 1: megastructure ----
  if (!vertKind){
    const np = Math.round((S.kind === 'hall' || S.kind === 'titan' ? R(2, 9) : R(0, 4)) * Math.min(3, big/400) * (isMono ? 1.5 : 1));
    for (let i=0;i<np;i++){
      const p = sample(20); if (!p) continue;
      const dn = ray(p[0],p[1],p[2], 0,-1,0, 3500), up = ray(p[0],p[1],p[2], 0,1,0, 3500);
      if (dn < 0 || up < 0) continue;
      const y0 = p[1] - dn - 5, y1 = p[1] + up + 5, r = pw(4, 34, 1.8)*sc;
      const cluster = rng() < 0.3 ? RI(2,4) : 1;
      for (let k=0;k<cluster;k++){
        stage();
        const ox = k ? R(-3,3)*r : 0, oz = k ? R(-3,3)*r : 0, rr = k ? r*R(0.3,0.7) : r;
        const broken = isRuin && rng() < 0.4;
        const top = broken ? y0 + (y1-y0)*R(0.2, 0.7) : y1;
        if (rng() < 0.5) cyl(1, 0, p[0]+ox, (y0+top)/2, p[2]+oz, rr, (top-y0)/2);
        else box(1, 0, p[0]+ox, (y0+top)/2, p[2]+oz, rr, (top-y0)/2, rr*R(0.5,1.5), yaw);
        if (!broken && rng() < 0.6) box(1, 1, p[0]+ox, y1 - 5 - rr*0.6, p[2]+oz, rr*1.6, rr*0.6, rr*1.6, yaw);
        if (rng() < 0.6) box(1, 0, p[0]+ox, y0 + 5 + rr*0.5, p[2]+oz, rr*1.5, rr*0.5 + 2, rr*1.5, yaw);
        flush();
      }
    }
    // megablocks with recursive accretion
    const nb = Math.round(R(1, 6) * Math.min(4, big/320) * (isMono ? 1.6 : 1));
    const block = (x, y, zz, w, h, d, yw, depth, anchor) => {
      box(1, 0, x, y, zz, w/2, h/2, d/2, yw);
      if (depth >= 2) return;
      const kids = RI(0, depth === 0 ? 4 : 2);
      for (let i=0;i<kids;i++){
        const f = RI(0, 5); const cw = w*R(0.25,0.7), ch = h*R(0.2,0.65), cd = d*R(0.25,0.7);
        let ox = 0, oy = 0, oz = 0;
        if (f === 0 && anchor !== 'ceiling'){ oy = h/2 + ch/2 - ch*0.15; ox = R(-0.4,0.4)*(w-cw); oz = R(-0.4,0.4)*(d-cd); }
        else if (f === 1 && anchor !== 'floor'){ oy = -h/2 - ch/2 + ch*0.15; ox = R(-0.4,0.4)*(w-cw); oz = R(-0.4,0.4)*(d-cd); }
        else if (f === 2){ ox = (rng()<0.5?1:-1)*(w/2 + cw/2 - cw*0.2); oy = R(-0.45,0.45)*(h-ch); oz = R(-0.4,0.4)*(d-cd); }
        else { oz = (rng()<0.5?1:-1)*(d/2 + cd/2 - cd*0.2); oy = R(-0.45,0.45)*(h-ch); ox = R(-0.4,0.4)*(w-cw); }
        const c = Math.cos(yw), s = Math.sin(yw);
        block(x + ox*c + oz*s, y + oy, zz - ox*s + oz*c, cw, ch, cd, yw + (rng()<0.25 ? R(-0.4,0.4) : 0), depth+1, anchor);
      }
    };
    for (let i=0;i<nb;i++){
      const p = sample(15); if (!p) continue;
      const mode = rng(); const yw = yaw + (rng()<0.3 ? R(-0.5,0.5) : (rng()<0.5 ? 0 : Math.PI/2));
      const w = pw(14, big*0.36, 1.6), d = pw(14, big*0.36, 1.6), h = pw(18, S.h*0.75, 1.4);
      stage();
      if (mode < 0.4){ const dn = ray(p[0],p[1],p[2],0,-1,0,3500); if (dn < 0){ staging = null; continue; } block(p[0], p[1]-dn + h/2 - 3, p[2], w, h, d, yw, 0, 'floor'); }
      else if (mode < 0.72){ const up = ray(p[0],p[1],p[2],0,1,0,3500); if (up < 0){ staging = null; continue; } block(p[0], p[1]+up - h*0.4 + 3, p[2], w, h*0.8, d, yw, 0, 'ceiling'); }
      else { const W = wallHit(p, 'free'); if (!W || Math.abs(W.n[1]) > 0.3){ staging = null; continue; } const wy = Math.atan2(W.n[0], W.n[2]), dep = pw(12, big*0.3, 1.5); block(W.h[0] + W.n[0]*(dep/2 - 6), p[1], W.h[2] + W.n[2]*(dep/2 - 6), w, h*0.6, dep, wy, 0, 'wall'); }
      flush();
    }
  }
  // spans wall to wall (rungs across wells and rifts)
  const ns = Math.round((vertKind ? R(6, 22) : R(1, 6)) * Math.min(3, Math.max(1, S.h/400)) * (isInd ? 1.6 : 1));
  for (let i=0;i<ns;i++){
    const p = sample(6); if (!p) continue;
    const ax2 = axes[rng()<0.5?0:1];
    const t1 = ray(p[0],p[1],p[2], ax2[0],0,ax2[2], 2600), t2 = ray(p[0],p[1],p[2], -ax2[0],0,-ax2[2], 2600);
    if (t1 < 0 || t2 < 0) continue;
    const L = t1 + t2, mx = p[0] + ax2[0]*(t1-t2)/2, mz = p[2] + ax2[2]*(t1-t2)/2, yw = Math.atan2(ax2[0], ax2[2]);
    stage();
    if (rng() < (isInd ? 0.5 : 0.75)){
      const th = pw(2, 22, 1.7)*sc, wd = pw(3, 30, 1.6)*sc;
      box(1, rng() < 0.4 ? 1 : 0, mx, p[1], mz, wd/2, th/2, L/2 + 8, yw);
      if (rng() < 0.4) box(1, 1, mx, p[1] - th/2 - th*0.4, mz, wd*0.15, th*0.4, L/2 + 8, yw);
    } else {
      const n = RI(2, 8), r = pw(0.8, 5, 1.5)*sc, sx = Math.cos(yw), sz = -Math.sin(yw);
      for (let k=0;k<n;k++){ const o = (k - (n-1)/2)*r*2.4, oy = (k%2)*r*1.2; cap(1, 4, mx - ax2[0]*(L/2+6) + sx*o, p[1]+oy, mz - ax2[2]*(L/2+6) + sz*o, mx + ax2[0]*(L/2+6) + sx*o, p[1]+oy, mz + ax2[2]*(L/2+6) + sz*o, r); }
    }
    flush();
  }
  // catenary cables between ceiling points
  const nc = Math.round(R(0, 3) * (isInd ? 2 : 1));
  for (let i=0;i<nc;i++){
    const p = sample(3); if (!p) continue;
    const a = R(0, 6.28), sp = R(40, Math.min(600, big*0.9));
    const q = [p[0] + Math.sin(a)*sp, p[1], p[2] + Math.cos(a)*sp];
    if (!free(q[0],q[1],q[2],2)) continue;
    const u1 = ray(p[0],p[1],p[2],0,1,0,3500), u2 = ray(q[0],q[1],q[2],0,1,0,3500);
    if (u1 < 0 || u2 < 0) continue;
    const A = [p[0], p[1]+u1+1, p[2]], B = [q[0], q[1]+u2+1, q[2]], sag = R(0.12, 0.4)*sp, r = pw(0.35, 2.5, 2);
    stage();
    let prev = A;
    for (let k=1;k<=6;k++){ const t = k/6; const cur = [A[0]+(B[0]-A[0])*t, A[1]+(B[1]-A[1])*t - sag*4*t*(1-t), A[2]+(B[2]-A[2])*t]; cap(1, 4, prev[0],prev[1],prev[2], cur[0],cur[1],cur[2], r); prev = cur; }
    flush();
  }
  // buttress fins: irregular vertical rhythm on the great walls
  const nf = Math.round(area/45000 * (isMono ? 2.2 : 1));
  for (let it=0; it<nf; it++){
    const p = sample(6); if (!p) continue;
    const W = wallHit(p, 'axis'); if (!W || Math.abs(W.n[1]) > 0.2) continue;
    const dn = ray(W.h[0] + W.n[0], p[1], W.h[2] + W.n[2], 0,-1,0, 3500), up = ray(W.h[0] + W.n[0], p[1], W.h[2] + W.n[2], 0,1,0, 3500);
    if (dn < 0 || up < 0) continue;
    const wy = Math.atan2(W.n[0], W.n[2]), tx = Math.cos(wy), tz = -Math.sin(wy);
    const k = RI(1, 6); let off = 0; const fw = pw(1.5, 14, 1.6)*sc, fd = pw(1.5, 16, 1.7)*sc;
    const y0 = p[1] - dn - 3, y1 = rng() < 0.7 ? p[1] + up + 3 : p[1] + R(0.2,0.9)*up;
    stage();
    for (let i=0;i<k;i++){ box(1, rng()<0.2 ? 1 : 0, W.h[0] + tx*off + W.n[0]*(fd/2 - 1), (y0+y1)/2, W.h[2] + tz*off + W.n[2]*(fd/2 - 1), fw/2, (y1-y0)/2, fd/2, wy); off += fw*R(2.2, 6.5); }
    flushEach();
  }
  // decay: collapse voids gnawing at ruined spaces
  if (isRuin){ for (let i=0;i<RI(1,4);i++){ const p = sample(4); if (!p) continue; const W = wallHit(p, 'free'); if (!W) continue; const r = pw(15, 70, 1.5)*sc; stage(); box(2, 3, W.h[0] - W.n[0]*r*0.4, W.h[1], W.h[2] - W.n[2]*r*0.4, r, r*R(0.6,1.2), r, R(0,6.28)); flush(); } }

  // ---- LEVEL 2: carving ----
  const ncav = Math.round(area/1800 * (isDwell ? 1.7 : (isMono ? 0.8 : 1.1)));
  for (let it=0, made=0; it<ncav*2 && made < ncav; it++){
    const p = sample(4); if (!p) continue;
    const W = wallHit(p, 'any'); if (!W || Math.abs(W.n[1]) > 0.35) continue;
    const wy = Math.atan2(W.n[0], W.n[2]), tx = Math.cos(wy), tz = -Math.sin(wy);
    const lit = rng() < S.lit*(isDwell ? 2.2 : 1.4);
    const bigc = rng() < 0.12;
    const cn = bigc ? RI(1,3) : RI(2, 14);
    const w0 = bigc ? pw(20, 110, 1.4) : pw(1.8, 22, 2.2), h0 = bigc ? pw(14, 90, 1.4) : pw(1.8, 16, 2.0);
    stage();
    for (let k=0;k<cn;k++){
      const w = k ? w0*R(0.35,1.1) : w0, h = k ? h0*R(0.35,1.1) : h0;
      const ou = k ? R(-2.4, 2.4)*w0 : 0, ov = k ? R(-2.0, 2.0)*h0 : 0;
      const dep = bigc ? R(30, 180) : pw(2.5, 26, 1.8);
      box(2, lit && rng() < 0.85 ? 8 : 3, W.h[0] + tx*ou - W.n[0]*(dep/2 - 0.6), W.h[1] + ov, W.h[2] + tz*ou - W.n[2]*(dep/2 - 0.6), w/2, h/2, dep/2, wy);
      made++;
    }
    flushEach();
  }
  // horizontal bands and vertical slots: walls read as layered floors
  const nbands = Math.round(area/9000 * (isMono ? 1.6 : 1));
  for (let it=0; it<nbands; it++){
    const p = sample(6); if (!p) continue;
    const W = wallHit(p, 'axis'); if (!W || Math.abs(W.n[1]) > 0.2) continue;
    const wy = Math.atan2(W.n[0], W.n[2]), tx = Math.cos(wy), tz = -Math.sin(wy);
    const vertical = rng() < 0.22;
    const L = vertical ? pw(20, 300, 1.4)*sc : pw(30, 480, 1.3)*sc, th = vertical ? pw(2, 10, 1.6) : pw(2.2, 10, 1.8), dep = pw(4, 34, 1.6);
    const lit = rng() < S.lit*1.3;
    const shift = R(-0.4, 0.4)*L;
    const cx = W.h[0] + tx*shift - W.n[0]*(dep/2 - 0.8), cz = W.h[2] + tz*shift - W.n[2]*(dep/2 - 0.8);
    stage();
    if (vertical) box(2, lit ? 8 : 3, cx, p[1], cz, th/2, L/2, dep/2, wy);
    else {
      box(2, lit ? 8 : 3, cx, p[1], cz, L/2, th/2, dep/2, wy);
      const reps = rng() < 0.45 ? RI(2, 10) : 0, pitch = th*R(1.6, 3.2);
      for (let r=1;r<=reps;r++){ const sh = R(-0.08,0.08)*L; box(2, rng() < 0.7 && lit ? 8 : 3, cx + tx*sh, p[1] + r*pitch, cz + tz*sh, L/2*R(0.6,1.05), th/2*R(0.7,1.2), dep/2, wy); }
    }
    flushEach();
  }

  // ---- LEVEL 3: the human scale ----
  const nled = Math.round(area/14000 * (isDwell ? 2 : 1));
  for (let it=0, made=0; it<nled*3 && made < nled; it++){
    const p = sample(3); if (!p) continue;
    const W = wallHit(p, 'free'); if (!W || Math.abs(W.n[1]) > 0.2) continue;
    const wy = Math.atan2(W.n[0], W.n[2]), tx = Math.cos(wy), tz = -Math.sin(wy), n = W.n, y = p[1];
    const wx = W.h[0], wz = W.h[2];
    let L = 0; const want = pw(12, 160, 1.6);
    for (let s=2; s<=want; s+=2){ const dd = evalW(wx + tx*s + n[0]*0.6, y, wz + tz*s + n[2]*0.6); if (dd > 2.5 || dd < 0.1) break; L = s; }
    if (L < 10) continue;
    const dep = R(1.8, 4.5);
    const cx = wx + tx*L/2 + n[0]*(dep/2 - 0.3), cz = wz + tz*L/2 + n[2]*(dep/2 - 0.3);
    if (!free(cx, y + 2, cz, 1.2)) continue;
    stage();
    box(3, 6, cx, y - 0.3, cz, L/2, 0.3, dep/2, wy);
    box(3, 1, cx + n[0]*(dep/2 - 0.08), y + 0.75, cz + n[2]*(dep/2 - 0.08), L/2, 0.5, 0.06, wy);
    for (let s = R(2,6); s < L; s += R(9, 22)) box(3, 1, wx + tx*s + n[0]*0.6, y - 1.4, wz + tz*s + n[2]*0.6, 0.25, 1.0, dep*0.45, wy);
    for (let s = R(3,9); s < L; s += R(7, 30)) if (rng() < 0.7) box(3, rng()<0.8 ? 2 : 9, wx + tx*s + n[0]*0.25, y + 2.6, wz + tz*s + n[2]*0.25, 0.25, 0.18, 0.25, wy);
    if (rng() < 0.55){
      const dir = rng() < 0.5 ? 1 : -1;
      const sx0 = wx + tx*(dir > 0 ? L : 0), sz0 = wz + tz*(dir > 0 ? L : 0);
      const drop = pw(4, 34, 1.4), run = drop*1.3;
      const ex = sx0 + tx*dir*run, ez = sz0 + tz*dir*run;
      const below = ray(ex + n[0]*2, y - 0.5, ez + n[2]*2, 0, -1, 0, drop + 20);
      if (below >= 0){
        const rd = Math.min(drop, below);
        if (rd >= 2){
          const rr = rd*1.3;
          stairs(3, 6, sx0 + tx*dir*rr/2 + n[0]*1.2, y - rd/2 - 0.3, sz0 + tz*dir*rr/2 + n[2]*1.2, rr/2, rd/2, 1.1, dir > 0 ? wy + Math.PI : wy);
          if (below > rd + 0.5){ const lx = sx0 + tx*dir*(rr + 3), lz = sz0 + tz*dir*(rr + 3); box(3, 6, lx + n[0]*1.6, y - rd - 0.3, lz + n[2]*1.6, 3.5, 0.3, 1.8, wy); }
        }
      }
    }
    if (flush()){ made++; spawnPts.push([cx, y + 0.05, cz]); }
  }
  // walkways across the void, wall to wall, sometimes at dizzying heights
  const nwalk = Math.round(R(1, 5) * Math.min(4, big/300));
  for (let it=0, made=0; it<nwalk*5 && made < nwalk; it++){
    const p = sample(4); if (!p) continue;
    const a = yaw + (rng()<0.5 ? 0 : Math.PI/2) + (rng() < 0.1 ? R(-0.3,0.3) : 0), dx = Math.sin(a), dz = Math.cos(a);
    const t1 = ray(p[0],p[1],p[2], dx,0,dz, 1600), t2 = ray(p[0],p[1],p[2], -dx,0,-dz, 1600);
    if (t1 < 0 || t2 < 0 || t1 + t2 < 20 || t1 + t2 > 1400) continue;
    const L = t1 + t2, mx = p[0] + dx*(t1-t2)/2, mz = p[2] + dz*(t1-t2)/2, wd = R(1.4, 3.2), sx = Math.cos(a), sz = -Math.sin(a);
    stage();
    box(3, 6, mx, p[1], mz, wd, 0.3, L/2 + 3, a);
    if (rng() < 0.8) for (const s of [1,-1]) box(3, 1, mx + sx*s*(wd - 0.05), p[1] + 0.9, mz + sz*s*(wd - 0.05), 0.05, 0.6, L/2 + 3, a);
    if (rng() < 0.4) box(3, 1, mx, p[1] - 1.1, mz, 0.4, 0.8, L/2 + 3, a);
    for (let s = -L/2 + R(4,10); s < L/2; s += R(12, 40)) if (rng() < 0.6) box(3, 2, mx + dx*s + sx*(wd - 0.2), p[1] + 1.6, mz + dz*s + sz*(wd - 0.2), 0.15, 0.15, 0.15, a);
    if (flush()){ made++; spawnPts.push([mx, p[1] + 0.35, mz]); }
  }
  // settlements on real floors
  const nset = isDwell ? RI(1, 4) : (rng() < 0.35 ? 1 : 0);
  for (let it=0, made=0; it<nset*6 && made < nset; it++){
    const p = sample(6); if (!p) continue;
    const dn = ray(p[0],p[1],p[2],0,-1,0,3500); if (dn < 0) continue;
    const fx = p[0], fy = p[1]-dn, fz = p[2];
    if (nrm(fx, fy + 0.05, fz)[1] < 0.9) continue;
    const yw = yaw + R(-0.3, 0.3), c = Math.cos(yw), s = Math.sin(yw);
    let cx = 0, cz = 0, placed = 0;
    stage();
    for (let i=0;i<RI(4, 16);i++){
      const w = R(1.6, 4.5), h = R(1.8, 4.2), d = R(1.6, 4.5);
      const hx = fx + cx*c + cz*s, hz = fz - cx*s + cz*c;
      const under = ray(hx, fy + 6, hz, 0, -1, 0, 12);
      if (under < 0 || Math.abs((fy + 6 - under) - fy) > 1.5){ cx += R(-4,4); cz += R(-4,4); continue; }
      const by = fy + 6 - under, stack = rng() < 0.3 && placed > 2 ? h : 0;
      box(3, 10, hx, by + h/2 - 0.2 + stack, hz, w/2, h/2, d/2, yw);
      if (rng() < 0.75) box(3, rng() < 0.85 ? 2 : 9, hx + s*(d/2 + 0.02), by + h*0.55 + stack, hz + c*(d/2 + 0.02), w*0.18, h*0.12, 0.04, yw);
      if (rng() < 0.6) box(4, 3, hx - s*(d/2), by + 1.0 + stack, hz - c*(d/2), 0.5, 1.0, 0.4, yw);
      placed++; cx += R(-1,1)*w*1.6; cz += R(-1,1)*d*1.6;
    }
    if (placed >= 3 && flush()){ made++; settlements.push([fx, fy, fz]); spawnPts.push([fx + R(-6,6), fy + 0.2, fz + R(-6,6)]); }
    else staging = null;
  }
  // vertical pipes hugging walls, floor to ceiling
  const npipe = Math.round(area/60000 * (isInd ? 3 : 1));
  for (let it=0; it<npipe; it++){
    const p = sample(3); if (!p) continue;
    const W = wallHit(p, 'free'); if (!W || Math.abs(W.n[1]) > 0.2) continue;
    const r = pw(0.3, 2.2, 1.8)*sc, px = W.h[0] + W.n[0]*(r + 0.3), pz = W.h[2] + W.n[2]*(r + 0.3);
    const dn = ray(px, p[1], pz, 0,-1,0, 3500), up = ray(px, p[1], pz, 0,1,0, 3500);
    if (dn < 0 || up < 0) continue;
    const wy = Math.atan2(W.n[0], W.n[2]), tx = Math.cos(wy), tz = -Math.sin(wy);
    stage();
    for (let i=0;i<RI(1,4);i++) cap(3, 4, px + tx*i*r*2.3, p[1]-dn-1, pz + tz*i*r*2.3, px + tx*i*r*2.3, p[1]+up+1, pz + tz*i*r*2.3, r);
    flush();
  }
  // light falling from above: luminous panels at the summits, light columns falling the full height
  const tall = S.kind === 'well' || S.kind === 'abyss' || S.kind === 'titan' || S.kind === 'cathedral' || S.kind === 'rift';
  const lchance = tall ? 0.45 + 0.5*F.light(S.c[0], S.c[1], S.c[2]) : 0.12 + 0.35*F.light(S.c[0], S.c[1], S.c[2]);
  if (rng() < lchance){
    const nlt = S.kind === 'titan' ? RI(2, 5) : (big > 500 ? RI(1, 3) : 1);
    for (let k=0;k<nlt;k++){
      const p = sample(10); if (!p) continue;
      const up = ray(p[0],p[1],p[2],0,1,0,4000), dn = ray(p[0],p[1],p[2],0,-1,0,4000);
      if (up < 0 || dn < 0 || up + dn < (tall ? 150 : 40)) continue;
      const r = clamp(Math.min(S.w, S.d)*R(0.08, 0.26), 5, 150);
      const ty = p[1] + up - 1;
      stage();
      if (rng() < 0.5) box(3, 11, p[0], ty, p[2], r, 1.4, r*R(0.5,1.5), yaw);
      else { const sl = RI(3, 7); const cy2 = Math.cos(yaw), sy2 = Math.sin(yaw); for (let q=0;q<sl;q++){ const o = (q - (sl-1)/2)*(2*r/sl); box(3, 11, p[0] + cy2*o, ty, p[2] - sy2*o, r/sl*0.38, 1.2, r*R(0.7,1.1), yaw); } }
      if (flush()) lights.push([p[0], p[2], r*1.1, 0.5 + 0.8*rng(), ty, p[1] - dn, rng() < 0.65 ? 0 : 1]);
    }
  }
  // pipe runs along this space's galleries
  for (const g of S.galleries){
    if (g.piped || rng() < 0.5) continue; g.piped = true;
    const dx = g.b[0]-g.a[0], dz = g.b[2]-g.a[2], L = Math.hypot(dx,dz); if (L < 30) continue;
    const yw = Math.atan2(dx, dz), sx = Math.cos(yw), sz = -Math.sin(yw), ux = dx/L, uz = dz/L;
    const r = pw(0.6, 3.5, 1.6), side = (rng()<0.5?1:-1)*(g.wid/2 - r - 1), y = g.a[1] - 4 + R(0.3, 0.9)*g.hei;
    stage();
    for (let k=0;k<RI(1,4);k++){ const o = side - Math.sign(side)*k*r*2.3; cap(1, 4, g.a[0] + sx*o, y + (k%2)*r, g.a[2] + sz*o, g.a[0] + ux*L + sx*o, y + (k%2)*r, g.a[2] + uz*L + sz*o, r); }
    flushEach();
  }
}

// =====================================================================
//  SNAPSHOT for the renderer and the physics (same data, same rules)
// =====================================================================
const TM = {port:0, ports:0, seal:0, detail:0, details:0, sort:0};
let lastSnap = 0, firstSent = false, snapPending = false;
function buildSnapshot(){
  const np = nPrims;
  const W = 2048;
  const primTex = new Float32Array(W * Math.max(1, Math.ceil(np*2/W)) * 4);
  primTex.set(PF.subarray(0, np*8));
  // coarse window centred on the observer: (start, count, flags, K)
  const co = [Math.floor(observer[0]/CS) - (CW>>1), Math.floor(observer[1]/CS) - (CW>>1), Math.floor(observer[2]/CS) - (CW>>1)];
  const NC = CW*CW*CW;
  const chead = new Int32Array(W * Math.ceil(NC/W) * 4);
  const clist = [];
  const KC = 15, kx = new Uint8Array(NC);
  for (let z=0;z<CW;z++) for (let y=0;y<CW;y++) for (let x=0;x<CW;x++){
    const ci = x + CW*(y + CW*z);
    const C = coarse.get(ckey(co[0]+x, co[1]+y, co[2]+z));
    chead[ci*4] = clist.length; chead[ci*4+1] = C ? C.list.length : 0;
    chead[ci*4+2] = C ? ((C.small > 0 ? 1 : 0) | (C.smallU > 0 ? 2 : 0)) : 0;
    kx[ci] = C && (C.bigU > 0 || C.smallU > 0) ? 0 : KC;
    if (C) for (const e of C.list) clist.push(e);
  }
  // Chebyshev distance (cells) to the nearest cell holding any solid-adding shape, separable
  const pass = (src, stride, n0, n1, n2, s0, s1, s2) => {
    const dst = new Uint8Array(NC), line = new Uint8Array(CW);
    for (let a=0;a<CW;a++) for (let b=0;b<CW;b++){
      const base = a*s1 + b*s2;
      for (let i=0;i<CW;i++) line[i] = src[base + i*s0];
      for (let i=0;i<CW;i++){ let m = line[i]; for (let j=Math.max(0,i-KC); j<=Math.min(CW-1,i+KC); j++){ const v = Math.max(Math.abs(i-j), line[j]); if (v < m) m = v; } dst[base + i*s0] = m; }
    }
    return dst;
  };
  let kk = pass(kx, 0, 0,0,0, 1, CW, CW*CW);
  kk = pass(kk, 0, 0,0,0, CW, 1, CW*CW);
  kk = pass(kk, 0, 0,0,0, CW*CW, 1, CW);
  for (let i=0;i<NC;i++) chead[i*4+3] = kk[i];
  const clTex = new Int32Array(W * Math.max(1, Math.ceil(clist.length/W)));
  clTex.set(clist);
  // fine buckets near the observer into an open-addressed hash: (bx, by, bz, offset+1); list[offset] = count
  const lim = R_DETAIL + 600;
  const keys = [];
  let flen = 0;
  for (const [k, arr] of fine){
    const bz = (k % KM) - KO, rest = Math.floor(k / KM), by = (rest % KM) - KO, bx = Math.floor(rest / KM) - KO;
    const dx = (bx+0.5)*FS - observer[0], dy = (by+0.5)*FS - observer[1], dz = (bz+0.5)*FS - observer[2];
    if (dx*dx + dy*dy + dz*dz > lim*lim) continue;
    keys.push(bx, by, bz, k); flen += arr.length + 1;
  }
  const nk = keys.length/4;
  let bits = 16; while ((1 << bits) < nk*2.2 && bits < 24) bits++;
  const HS = 1 << bits, mask = HS - 1;
  const hslots = new Int32Array(HS*4);
  const flTex = new Int32Array(W * Math.max(1, Math.ceil(flen/W)));
  let fo = 0, maxProbe = 0, maxFine = 0;
  for (let i=0;i<nk;i++){
    const bx = keys[i*4], by = keys[i*4+1], bz = keys[i*4+2], arr = fine.get(keys[i*4+3]);
    let h = fhash(bx, by, bz, mask), probe = 0;
    while (hslots[h*4+3] !== 0){ h = (h + 1) & mask; probe++; }
    if (probe > maxProbe) maxProbe = probe;
    if (arr.length > maxFine) maxFine = arr.length;
    hslots[h*4] = bx; hslots[h*4+1] = by; hslots[h*4+2] = bz; hslots[h*4+3] = fo + 1;
    flTex[fo] = arr.length;
    for (let j=0;j<arr.length;j++) flTex[fo + 1 + j] = arr[j];
    fo += arr.length + 1;
  }
  const near = spaces.filter(S => S.detailed || dist3(S.c, observer) < 3000).map(S => ({c:S.c, w:S.w, h:S.h, d:S.d, yaw:S.yaw, kind:S.kind, name:S.name, zone:S.zone, floor:S.floor, ceil:S.ceil, id:S.id, detailed:S.detailed}));
  const msg = {type:'snap', primTex, primH: primTex.length/(W*4), chead, cheadH: chead.length/(W*4), clTex, clH: clTex.length/W, hslots, hashBits: bits, hashH: HS/W, flTex, flH: flTex.length/W, co, CW, maxProbe, observer: observer.slice(),
    meta: {spaces: near, settlements: settlements.slice(), spawnPts: spawnPts.slice(-3000), lights: lights.slice(), stats: {prims: np, spaces: spaces.length, sealed: spaces.filter(s=>s.sealed).length, detailed: spaces.filter(s=>s.detailed).length, openPorts: openList.length, fineBuckets: nk, maxProbe, maxFine, hashBits: bits, clist: clist.length, flen, TM}}};
  postMessage(msg, [primTex.buffer, chead.buffer, clTex.buffer, hslots.buffer, flTex.buffer]);
  lastSnap = Date.now(); dirty = 0; firstSent = true;
}

// =====================================================================
//  the builders' loop
// =====================================================================
function begin(){
  commit = commitPF;   // all prims mirror into PF from here on
  const T = makeSpace('cathedral', 0, 0, 0, 520, 640, 460, F.yaw(0,0,0));
  T.name = 'THE FIRST ' + NAMES_B.cathedral[0];
}
function tick(){
  const t0 = Date.now();
  // structure: resolve open ports nearest the observer, out to R_STRUCT
  openList = openList.filter(p => !p.done);
  let open = openList.filter(p => dist3(p.pos, observer) < R_STRUCT);
  open.sort((a,b) => dist3(a.pos, observer) - dist3(b.pos, observer));
  let k = 0;
  while (k < open.length && Date.now() - t0 < (LOCAL ? 6 : 25)){ processPort(open[k++]); }
  TM.port += Date.now() - t0; TM.ports += k;
  // detail: sealed spaces nearest the observer, out to R_DETAIL
  const t1 = Date.now();
  const cand = spaces.filter(S => !S.detailed && dist3(S.c, observer) < R_DETAIL + Math.max(S.w, S.d)*0.5).sort((a,b) => dist3(a.c, observer) - dist3(b.c, observer));
  for (const S of cand){ if (Date.now() - t1 > (LOCAL ? 6 : 30)) break; const a = Date.now(); const ok = trySeal(S); TM.seal += Date.now() - a; if (ok){ const b = Date.now(); detail(S); TM.detail += Date.now() - b; TM.details++; } }
  TM.sort += 0;
  const now = Date.now();
  const anyDetailNear = spaces.some(S => S.detailed && dist3(S.c, observer) < 1200);
  if (!firstSent && anyDetailNear && spawnPts.length > 5) buildSnapshot();
  else if (firstSent && dirty > 0 && now - lastSnap > 4000) buildSnapshot();
  setTimeout(tick, LOCAL ? 24 : (open.length || cand.length ? 0 : 200));
}
onmessage = (e) => {
  const m = e.data;
  if (m.type === 'start'){ if (m.seed) seed = m.seed; observer = m.pos || [0,0,0]; begin(); tick(); }
  else if (m.type === 'pos'){ observer = m.pos; }
  else if (m.type === 'snapnow'){ if (firstSent) buildSnapshot(); }
};
})();
