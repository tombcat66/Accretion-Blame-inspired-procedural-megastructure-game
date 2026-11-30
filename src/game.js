(function(){
'use strict';
const $ = id => document.getElementById(id);
const MX = 576, MY = 384, MZ = 576;
const TYPE_NAMES = ['CHASM','ARCOLOGY','TRUSSWORK','SHAFT','TIERS','WARREN','ESCARPMENT','ENGINE HALL','MONOLITHS'];

// ======================= shared SDF -> JS =======================
const SEED = (window.__seed || (Math.random()*0x7fffffff)) | 0;
CITY.start(SEED, [0, 0, 0]);
const W = { sdWorld: CITY.sdWorld, getMat: CITY.getMat, hash3: CITY.hash3, fr: CITY.fr, megaType(){ return 0; } };
// ======================= world queries (CPU) =======================
const holes = [];
let nearHoles = [];
let now = 0;
let matJ = 0;
function sdScene(x,y,z){
  let d = W.sdWorld(x,y,z); matJ = W.getMat();
  for (let i=0;i<nearHoles.length;i++){
    const h = nearHoles[i];
    const mx=x-h.mx, my=y-h.my, mz=z-h.mz, rr=h.half+h.r*1.2+1;
    if (mx*mx+my*my+mz*mz > rr*rr) continue;
    const r = h.r;
    const ax=x-h.ax, ay=y-h.ay, az=z-h.az;
    const bax=h.bx-h.ax, bay=h.by-h.ay, baz=h.bz-h.az, bb=bax*bax+bay*bay+baz*baz;
    const k = bb > 1e-9 ? Math.min(1, Math.max(0, (ax*bax+ay*bay+az*baz)/bb)) : 0;
    const qx=ax-bax*k, qy=ay-bay*k, qz=az-baz*k;
    let hd = Math.hypot(qx,qy,qz) - r;
    const fade = Math.min(1, Math.max(0, 1 - Math.abs(hd)/(0.25*r + 0.5)));
    if (fade > 0) hd += fade*(r*0.08*Math.sin(qx*3.1/r+1.3)*Math.sin(qy*2.7/r+0.7)*Math.sin(qz*3.3/r+2.1) + r*0.04*Math.sin(qx*7.9/r)*Math.sin(qy*7.1/r)*Math.sin(qz*8.3/r));
    hd *= 0.65;
    if (-hd > d){ d = -hd; matJ = 7; }
  }
  return d;
}
const NRM = [0,1,0];
function normalAt(x,y,z,e){
  e = e || 0.03;
  const a=sdScene(x+e,y-e,z-e), b=sdScene(x-e,y-e,z+e), c=sdScene(x-e,y+e,z-e), d=sdScene(x+e,y+e,z+e);
  let nx=a-b-c+d, ny=-a-b+c+d, nz=-a+b-c+d; const l=Math.hypot(nx,ny,nz);
  if (l < 1e-9){ NRM[0]=0;NRM[1]=1;NRM[2]=0; return NRM; }
  NRM[0]=nx/l; NRM[1]=ny/l; NRM[2]=nz/l; return NRM;
}
function raycast(ox,oy,oz,dx,dy,dz,maxT){
  if (!Number.isFinite(ox+oy+oz+dx+dy+dz)) return -1;
  let t = 0;
  for (let i=0;i<300;i++){
    const d = sdScene(ox+dx*t, oy+dy*t, oz+dz*t);
    if (d < 0.02 + t*0.0006) return t;
    t += Math.max(d*0.9, 0.01);
    if (t > maxT) return -1;
  }
  return -1;
}
function refreshNearHoles(){ if (holes.length <= 32){ nearHoles = holes; return; } for (const h of holes) h.pd = segDist(P.x, P.y+1.6, P.z, h) - h.r; nearHoles = holes.slice().sort((a,b)=>a.pd-b.pd).slice(0,32); }
function segDist(px,py,pz,h){
  const ax=px-h.ax, ay=py-h.ay, az=pz-h.az, bax=h.bx-h.ax, bay=h.by-h.ay, baz=h.bz-h.az, bb=bax*bax+bay*bay+baz*baz;
  const k = bb > 1e-9 ? Math.min(1, Math.max(0, (ax*bax+ay*bay+az*baz)/bb)) : 0;
  return Math.hypot(ax-bax*k, ay-bay*k, az-baz*k);
}
function makeHole(ax,ay,az,bx,by,bz,r){
  const h = {ax,ay,az,bx,by,bz,r,r0:r,t0:now,mender:null, mx:(ax+bx)/2, my:(ay+by)/2, mz:(az+bz)/2, half:Math.hypot(bx-ax,by-ay,bz-az)/2, x:ax, y:ay, z:az};
  return h;
}
function addHole(x,y,z,r){
  for (const h of holes){ if (h.half > 0.01) continue; const d = Math.hypot(x-h.ax,y-h.ay,z-h.az); if (d + r <= h.r*1.05){ h.t0 = now; return; } if (d < h.r*0.5 && r >= h.r*0.6){ h.r = Math.max(h.r, d + r); h.r0 = Math.max(h.r0, h.r); h.t0 = now; return; } }
  holes.push(makeHole(x,y,z,x,y,z,r));
  if (holes.length > 200) holes.shift();
}
function addTunnel(ax,ay,az,bx,by,bz,r){
  const h = makeHole(ax,ay,az,bx,by,bz,r);
  // the focus menders gather at: the first place the bore met the city
  const L = h.half*2, dx=(bx-ax)/L, dy=(by-ay)/L, dz=(bz-az)/L;
  const t = raycast(ax,ay,az,dx,dy,dz,L);
  const f = t > 0 ? t + r : Math.min(L, 20);
  h.x = ax+dx*f; h.y = ay+dy*f; h.z = az+dz*f;
  holes.push(h);
  if (holes.length > 200) holes.shift();
  return h;
}

// ======================= district / the Architect =======================
const PREFIX = ['CONDENSER','OSSUARY','CISTERN','SPILLWAY','INTAKE','FOUNDRY','RELIQUARY','VENTRICLE','MERIDIAN','SILENT','DROWNED','ASHEN','LOWER','FORGOTTEN','SEVERED','HOLLOW','GREY','SALT','IRON','NINTH','WEEPING','CARDINAL','BLIND','ORPHAN','SLAG','CHOIR','TALLOW','MERCY'];
const TYPEWORDS = [
  ['CHASM','RIFT','GULF','VOID SPAN','GORGE'],
  ['ARCOLOGY','TOWER FIELD','SPIRE DISTRICT','BLOCKWORKS','STALACTITE CITY'],
  ['TRUSSWORK','LATTICE','FRAMEYARD','SCAFFOLD SEA','GIRDER FOREST'],
  ['SHAFT','WELL','BORE','DESCENT','THROAT'],
  ['TIERS','HABITAT STACK','DECKS','TERRACES','DORMITORY'],
  ['WARREN','UNDERCROFT','BURROWS','CATACOMB','MASS'],
  ['ESCARPMENT','TERRACES','STAIRWALL','CLIFFWORKS','ASCENT'],
  ['ENGINE HALL','DRUMWORKS','TURBINE NAVE','DEAD FOUNDRY','MACHINE CRYPT'],
  ['MONOLITHS','SLAB FIELD','SLOT CANYONS','MASSIFS','STANDING BLOCKS']];
const PURPOSE = [
  ['load relief','thermal venting','none recorded','separation of strata'],
  ['housing (abandoned)','administration','unknown','counting'],
  ['load distribution','scaffold awaiting infill','storage of pressure','none recorded'],
  ['vertical transit','ventilation','drainage','listening'],
  ['housing','cultivation','waiting','assembly'],
  ['filler mass','archival','unknown','burial'],
  ['ascent','retaining','unknown','pilgrimage'],
  ['propulsion (dormant)','pressure','unknown','heat exchange'],
  ['storage of silence','counterweight','unknown','memory']];
function districtInfo(){
  const c = CITY.chamberAt(P.x, P.y, P.z);
  if (!c) return {t:0, integ:0.5, name:'THE MASS', code:'0000', age:0, purpose:'none', key:'mass'};
  const i = c.id;
  const h = CITY.hash3(i, 3, 7, 1001);
  const KIND = {hall:'HALL', cathedral:'CATHEDRAL', well:'WELL', abyss:'ABYSS', rift:'RIFT', titan:'EXPANSE', avenue:'AVENUE'};
  const ZONE = {monument:'MONUMENTAL', industry:'INDUSTRIAL', dwelling:'INHABITED', ruin:'DERELICT'};
  return {t:0, integ: CITY.fr(h, 3.1), name: c.name, code: (i*2654435761>>>0).toString(16).toUpperCase().slice(0,4), age: Math.floor(6000 + Math.pow(CITY.fr(h,3.3),2)*940000),
    span: Math.min(c.w, c.d), purpose: (ZONE[c.zone]||'') + ' ' + KIND[c.kind] + ' · ' + Math.round(Math.max(c.w, c.d)) + ' × ' + Math.round(c.h) + ' M', key: 'c'+i, kind: c.kind};
}
const FOGS = [
  {c:[0.42,0.42,0.44], d:0.0019},
  {c:[0.38,0.365,0.34], d:0.0026},
  {c:[0.36,0.38,0.38], d:0.0024},
  {c:[0.27,0.29,0.32], d:0.0022},
  {c:[0.36,0.31,0.26], d:0.003},
  {c:[0.09,0.088,0.095], d:0.006},
  {c:[0.4,0.385,0.37], d:0.0022},
  {c:[0.36,0.3,0.25], d:0.0026},
  {c:[0.38,0.385,0.4], d:0.0021}];

// ======================= GL setup =======================
const canvas = $('c');
const gl = canvas.getContext('webgl2', {antialias:false, depth:true, alpha:false, powerPreference:'high-performance', preserveDrawingBuffer:false});
if (!gl){ $('title').innerHTML = '<h1>ACCRETION</h1><p>This needs WebGL2, which this browser does not provide.</p>'; return; }
function compile(type, src){
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)){ const log = gl.getShaderInfoLog(s); console.error(log); throw new Error('shader: '+log); }
  return s;
}
const pcExt = gl.getExtension('KHR_parallel_shader_compile');
let cbf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
function startProgram(vs, fs, name){
  const p = gl.createProgram();
  const v = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(v, vs); gl.compileShader(v);
  const f = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(f, fs); gl.compileShader(f);
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  return {p, v, f, name, u:null};
}
function programDone(pr){ return !pcExt || gl.getProgramParameter(pr.p, pcExt.COMPLETION_STATUS_KHR); }
function finishProgram(pr){
  if (!gl.getProgramParameter(pr.p, gl.LINK_STATUS)){
    const log = (gl.getShaderInfoLog(pr.f)||'') + (gl.getShaderInfoLog(pr.v)||'') + (gl.getProgramInfoLog(pr.p)||'');
    console.error(pr.name, log); throw new Error(pr.name + ' shader failed: ' + log.slice(0, 300));
  }
  const u = {}; const n = gl.getProgramParameter(pr.p, gl.ACTIVE_UNIFORMS);
  for (let i=0;i<n;i++){ const info = gl.getActiveUniform(pr.p,i); const nm = info.name.replace(/\[0\]$/,''); u[nm] = gl.getUniformLocation(pr.p, info.name); }
  pr.u = u;
}
let progRM = null, progEnt = null, progPost = null, shadersReady = false, shaderT0 = 0;
function beginShaders(){
  shaderT0 = performance.now();
  progPost = startProgram(VS_FULL, FS_POST, 'post');
  progEnt = startProgram(VS_ENT, FS_ENT, 'entities');
  progRM = startProgram(VS_FULL, makeRaymarchFS(), 'raymarch');
}
function pollShaders(){
  if (shadersReady || !progRM) return shadersReady;
  if (!(programDone(progPost) && programDone(progEnt) && programDone(progRM))) return false;
  finishProgram(progPost); finishProgram(progEnt); finishProgram(progRM);
  shadersReady = true;
  if (CITY.ready()){ $('go').textContent = 'CLICK TO WAKE'; $('go').classList.remove('loading'); }
  else $('go').textContent = 'THE ARCHITECT IS GROWING THE CITY…';
  console.log('shaders ready in', Math.round(performance.now() - shaderT0), 'ms');
  return true;
}
function dataTex(arr, w, h, fmt){
  const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
  if (fmt === 'r') gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, arr);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, arr);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tx;
}
// ---------------- world textures: double-buffered and streamed ----------------
// A new snapshot is written into the back set a few rows per frame while the front set keeps rendering;
// when every row has landed the sets swap and physics switches to the same snapshot in the same frame.
// Shapes never change once made, so the shape texture only ever needs its new rows.
const TFMT = { f4: () => [gl.RGBA32F, gl.RGBA, gl.FLOAT, 4], i4: () => [gl.RGBA32I, gl.RGBA_INTEGER, gl.INT, 4], i1: () => [gl.R32I, gl.RED_INTEGER, gl.INT, 1] };
const SLOTS = [['prim','primTex','primH','f4'], ['chead','chead','cheadH','i4'], ['clist','clTex','clH','i1'], ['hash','hslots','hashH','i4'], ['flist','flTex','flH','i1']];
const texSets = [{}, {}];
let front = 0, upload = null, snapCount = 0, lastSnapAt = 0;
const UPLOAD_BYTES = 1.5e6;    // per frame
function ensureTex(set, slot, kind, rows){
  let T = set[slot];
  rows = Math.max(1, rows);
  if (T && T.cap >= rows) return T;
  if (T) gl.deleteTexture(T.tx);
  const f = TFMT[kind](), cap = Math.ceil(rows*1.5/16)*16;
  const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
  gl.texStorage2D(gl.TEXTURE_2D, 1, f[0], 2048, cap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return (set[slot] = {tx, cap, validPrims: 0});
}
function beginUpload(S){
  const set = texSets[1 - front], jobs = [];
  for (const [slot, key, hkey, kind] of SLOTS){
    const rows = Math.max(1, S[hkey]);
    const T = ensureTex(set, slot, kind, rows);
    let from = 0;
    if (slot === 'prim') from = Math.floor(Math.min(T.validPrims, S.meta.stats.prims)*2/2048);
    jobs.push({T, arr: S[key], kind, row: from, rows, rowBytes: 2048*TFMT[kind]()[3]*4});
  }
  upload = {S, set, jobs};
}
function stepUpload(budget){
  if (!upload) return false;
  let bytes = 0;
  for (const j of upload.jobs){
    if (j.row >= j.rows) continue;
    const f = TFMT[j.kind]();
    gl.bindTexture(gl.TEXTURE_2D, j.T.tx);
    while (j.row < j.rows && bytes < budget){
      const n = Math.min(j.rows - j.row, Math.max(1, Math.floor((budget - bytes)/j.rowBytes)));
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, j.row, 2048, n, f[1], f[2], j.arr, j.row*2048*f[3]);
      j.row += n; bytes += n*j.rowBytes;
    }
    if (bytes >= budget) break;
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (upload.jobs.every(j => j.row >= j.rows)){
    upload.set.prim.validPrims = upload.S.meta.stats.prims;
    front = 1 - front;
    CITY.activate(upload.S);
    snapCount++; lastSnapAt = now;
    upload = null;
    return true;
  }
  return false;
}
const TX = { get prim(){ return texSets[front].prim; }, get chead(){ return texSets[front].chead; }, get clist(){ return texSets[front].clist; }, get hash(){ return texSets[front].hash; }, get flist(){ return texSets[front].flist; } };
const triVAO = gl.createVertexArray(); gl.bindVertexArray(triVAO);
const triBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);

// cube + instances
const MAXB = 4000;
const inst = new Float32Array(MAXB*16);
let nBox = 0;
const cubeVAO = gl.createVertexArray(); gl.bindVertexArray(cubeVAO);
(function(){
  const v = [];
  const F = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  for (const n of F){
    const u = n[0]!==0 ? [0,1,0] : [1,0,0];
    const w = [n[1]*u[2]-n[2]*u[1], n[2]*u[0]-n[0]*u[2], n[0]*u[1]-n[1]*u[0]];
    const c = (a,b)=>[n[0]+u[0]*a+w[0]*b, n[1]+u[1]*a+w[1]*b, n[2]+u[2]*a+w[2]*b];
    const q = [c(-1,-1),c(1,-1),c(1,1),c(-1,-1),c(1,1),c(-1,1)];
    for (const p of q) v.push(p[0],p[1],p[2],n[0],n[1],n[2]);
  }
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);
})();
const instBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
for (let i=0;i<5;i++){ const loc = 2+i; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, i<4?3:4, gl.FLOAT, false, 64, i*12); gl.vertexAttribDivisor(loc,1); }
gl.bindVertexArray(null);

// low-res target
let lowW = 0, lowH = 0, fbo = null, colTex = null, depTex = null;
const RES_STEPS = [180, 216, 252, 288, 324, 360, 432, 540];
let resIdx = 1, autoRes = true;
function makeTargets(){
  const aspect = canvas.width / canvas.height;
  lowH = Math.min(RES_STEPS[resIdx], canvas.height); lowW = Math.max(1, Math.round(lowH*aspect));
  if (fbo){ gl.deleteFramebuffer(fbo); gl.deleteTexture(colTex); gl.deleteTexture(depTex); }
  colTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, colTex);
  // half-float colour keeps the deep shadows free of banding
  if (cbf) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,lowW,lowH,0,gl.RGBA,gl.HALF_FLOAT,null);
  else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,lowW,lowH,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  depTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, depTex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,lowW,lowH,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colTex, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depTex, 0);
  if (cbf && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE){ gl.bindTexture(gl.TEXTURE_2D, colTex); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,lowW,lowH,0,gl.RGBA,gl.UNSIGNED_BYTE,null); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function resize(){
  const s = Math.min(window.devicePixelRatio||1, 1.25);
  canvas.width = Math.max(2, Math.floor(innerWidth*s)); canvas.height = Math.max(2, Math.floor(innerHeight*s));
  makeTargets();
}
addEventListener('resize', resize);
resize();

// ======================= small math =======================
function rotY(a){ const c=Math.cos(a), s=Math.sin(a); return [c,0,-s, 0,1,0, s,0,c]; }
function rotX(a){ const c=Math.cos(a), s=Math.sin(a); return [1,0,0, 0,c,s, 0,-s,c]; }
function rotZ(a){ const c=Math.cos(a), s=Math.sin(a); return [c,s,0, -s,c,0, 0,0,1]; }
function mul(A,B){ const r = new Array(9); for (let j=0;j<3;j++){ const bx=B[j*3], by=B[j*3+1], bz=B[j*3+2]; r[j*3]=A[0]*bx+A[3]*by+A[6]*bz; r[j*3+1]=A[1]*bx+A[4]*by+A[7]*bz; r[j*3+2]=A[2]*bx+A[5]*by+A[8]*bz; } return r; }
function at(p,R,x,y,z){ return [p[0]+R[0]*x+R[3]*y+R[6]*z, p[1]+R[1]*x+R[4]*y+R[7]*z, p[2]+R[2]*x+R[5]*y+R[8]*z]; }
function basisUpFwd(up, f){
  let fx=f[0], fy=f[1], fz=f[2]; const d = fx*up[0]+fy*up[1]+fz*up[2];
  fx-=up[0]*d; fy-=up[1]*d; fz-=up[2]*d; let l=Math.hypot(fx,fy,fz);
  if (l<1e-4){ const alt = Math.abs(up[1])<0.9?[0,1,0]:[1,0,0]; const d2=alt[0]*up[0]+alt[1]*up[1]+alt[2]*up[2]; fx=alt[0]-up[0]*d2; fy=alt[1]-up[1]*d2; fz=alt[2]-up[2]*d2; l=Math.hypot(fx,fy,fz); }
  fx/=l; fy/=l; fz/=l;
  const xx = up[1]*fz-up[2]*fy, xy = up[2]*fx-up[0]*fz, xz = up[0]*fy-up[1]*fx;
  return [xx,xy,xz, up[0],up[1],up[2], fx,fy,fz];
}
function box(c,R,hx,hy,hz,r,g,b,e){
  if (nBox>=MAXB) return; const o=nBox*16;
  inst[o]=c[0]; inst[o+1]=c[1]; inst[o+2]=c[2];
  inst[o+3]=R[0]*hx; inst[o+4]=R[1]*hx; inst[o+5]=R[2]*hx;
  inst[o+6]=R[3]*hy; inst[o+7]=R[4]*hy; inst[o+8]=R[5]*hy;
  inst[o+9]=R[6]*hz; inst[o+10]=R[7]*hz; inst[o+11]=R[8]*hz;
  inst[o+12]=r; inst[o+13]=g; inst[o+14]=b; inst[o+15]=e||0; nBox++;
}
function limb(j,R,hx,hy,hz,col,e){ box(at(j,R,0,-hy,0),R,hx,hy,hz,col[0],col[1],col[2],e||0); return at(j,R,0,-2*hy,0); }
const I3 = [1,0,0,0,1,0,0,0,1];
const clamp = (x,a,b)=>x<a?a:x>b?b:x;
const rand = (a,b)=>a+Math.random()*(b-a);
function dist3(a,b){ return Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z); }

// ======================= input =======================
const keys = {};
let mouseDX = 0, mouseDY = 0, locked = false, lmb = false, started = false, freeLook = false;
function lockPointer(){
  if (freeLook) return;
  try { const r = canvas.requestPointerLock && canvas.requestPointerLock(); if (r && r.catch) r.catch(()=>enableFreeLook()); } catch(e){ enableFreeLook(); }
  setTimeout(()=>{ if (started && !locked && !freeLook) enableFreeLook(); }, 1200);
}
function enableFreeLook(){ if (freeLook) return; freeLook = true; $('paused').style.display='none'; showSub('MOUSE CAPTURE BLOCKED HERE \u2014 MOVE THE MOUSE TO LOOK, OR USE ARROW KEYS'); }
document.addEventListener('pointerlockerror', ()=>enableFreeLook());
addEventListener('keydown', e => { if (!keys[e.code]) onKeyPress(e.code); keys[e.code] = true; if (['Space','Tab'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('mousedown', e => {
  if (!locked && !freeLook){ lockPointer(); return; }
  if (e.button === 0){ lmb = true; startCharge(); }
  if (e.button === 2){ punch(); }
  if (e.button === 1){ e.preventDefault(); fireHook(); }
});
addEventListener('mouseup', e => { if (e.button === 0 && lmb && (locked || freeLook)){ lmb = false; releaseCharge(); } });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { cam.dist = clamp(cam.dist + Math.sign(e.deltaY)*0.6, 2.2, 14); });
function clearInput(){ for (const k in keys) keys[k] = false; lmb = false; if (P.charging){ P.charging = false; chargeSound(false); } }
addEventListener('blur', clearInput);
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (!locked) clearInput(); $('paused').style.display = (started && !locked && !freeLook) ? 'flex' : 'none'; });
addEventListener('mousemove', e => { if (locked || freeLook){ mouseDX += e.movementX||0; mouseDY += e.movementY||0; } });

// ======================= audio =======================
let AC = null, master = null, noiseBuf = null, windGain = null;
function initAudio(){
  if (AC) return;
  try { AC = new (window.AudioContext||window.webkitAudioContext)(); } catch(e){ return; }
  master = AC.createGain(); master.gain.value = 0.55; master.connect(AC.destination);
  noiseBuf = AC.createBuffer(1, AC.sampleRate*2, AC.sampleRate);
  const ch = noiseBuf.getChannelData(0); let last = 0;
  for (let i=0;i<ch.length;i++){ const w = Math.random()*2-1; last = (last + 0.02*w)/1.02; ch[i] = w*0.5 + last*3.0; }
  const n = AC.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  const lp = AC.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value = 170;
  const g = AC.createGain(); g.gain.value = 0.32;
  n.connect(lp); lp.connect(g); g.connect(master); n.start();
  { const wn = AC.createBufferSource(); wn.buffer = noiseBuf; wn.loop = true; const bp = AC.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6; windGain = AC.createGain(); windGain.gain.value = 0; wn.connect(bp); bp.connect(windGain); windGain.connect(master); wn.start(); }
  for (const f of [41.2, 61.7, 82.4, 123.1]){
    const o = AC.createOscillator(); o.type='sawtooth'; o.frequency.value = f*(1+Math.random()*0.004);
    const f2 = AC.createBiquadFilter(); f2.type='lowpass'; f2.frequency.value = 140;
    const og = AC.createGain(); og.gain.value = 0.028;
    const lfo = AC.createOscillator(); lfo.frequency.value = 0.03+Math.random()*0.05; const lg = AC.createGain(); lg.gain.value = 0.02;
    lfo.connect(lg); lg.connect(og.gain); lfo.start();
    o.connect(f2); f2.connect(og); og.connect(master); o.start();
  }
}
function sNoise(dur, freq, gain, type, q, delay){
  if (!AC) return; const t = AC.currentTime + (delay||0);
  const s = AC.createBufferSource(); s.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = type||'lowpass'; f.frequency.value = freq; f.Q.value = q||0.7;
  const g = AC.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t+dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()*1.5); s.stop(t+dur+0.05);
}
function sTone(f0, f1, dur, gain, type, delay){
  if (!AC) return; const t = AC.currentTime + (delay||0);
  const o = AC.createOscillator(); o.type = type||'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1,1), t+dur);
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t+0.01); g.gain.exponentialRampToValueAtTime(0.0008, t+dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t+dur+0.05);
}
let chargeOsc = null, chargeGain = null;
function chargeSound(on, k){
  if (!AC) return;
  if (on && !chargeOsc){ chargeOsc = AC.createOscillator(); chargeOsc.type='square'; chargeGain = AC.createGain(); chargeGain.gain.value = 0.0; const f=AC.createBiquadFilter(); f.type='lowpass'; f.frequency.value=900; chargeOsc.connect(f); f.connect(chargeGain); chargeGain.connect(master); chargeOsc.start(); }
  if (chargeOsc){ if (on){ chargeOsc.frequency.value = 55 + k*260; chargeGain.gain.value = 0.02 + k*0.05; } else { chargeOsc.stop(); chargeOsc = null; } }
}
function groan(){
  if (!AC) return; const t = AC.currentTime;
  const o = AC.createOscillator(); o.type='sawtooth'; const f0 = rand(38,70);
  o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0*rand(0.6,0.9), t+4);
  const bp = AC.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value = rand(180,420); bp.Q.value = 6;
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(0.09, t+1.5); g.gain.linearRampToValueAtTime(0.0001, t+4.5);
  o.connect(bp); bp.connect(g); g.connect(master); o.start(t); o.stop(t+4.6);
}

// ======================= camera =======================
const cam = { roll: 0, rFlat:[-1,0,0], yaw: 0, pitch: -0.1, dist: 4.6, x:0,y:0,z:0, f:[0,0,1], r:[-1,0,0], u:[0,1,0], shake: 0, fov: 1.15 };
function camBasis(){
  const cp = Math.cos(cam.pitch);
  const f = [Math.sin(cam.yaw)*cp, Math.sin(cam.pitch), Math.cos(cam.yaw)*cp];
  let r = [-f[2], 0, f[0]]; const rl = Math.hypot(r[0],r[2])||1; r = [r[0]/rl, 0, r[2]/rl];
  let u = [r[1]*f[2]-r[2]*f[1], r[2]*f[0]-r[0]*f[2], r[0]*f[1]-r[1]*f[0]];
  const cr = Math.cos(cam.roll||0), sr = Math.sin(cam.roll||0);
  const r2 = [r[0]*cr + u[0]*sr, r[1]*cr + u[1]*sr, r[2]*cr + u[2]*sr];
  const u2 = [u[0]*cr - r[0]*sr, u[1]*cr - r[1]*sr, u[2]*cr - r[2]*sr];
  cam.f = f; cam.r = r2; cam.u = u2; cam.rFlat = r;
}
function viewProj(){
  const f = cam.f, r = cam.r, u = cam.u, e = [cam.x, cam.y, cam.z];
  const V = [r[0],u[0],-f[0],0, r[1],u[1],-f[1],0, r[2],u[2],-f[2],0, -(r[0]*e[0]+r[1]*e[1]+r[2]*e[2]), -(u[0]*e[0]+u[1]*e[1]+u[2]*e[2]), (f[0]*e[0]+f[1]*e[1]+f[2]*e[2]), 1];
  const n = NEAR, fa = FAR, th = Math.tan(cam.fov/2), asp = canvas.width/canvas.height;
  const P = [1/(th*asp),0,0,0, 0,1/th,0,0, 0,0,(fa+n)/(n-fa),-1, 0,0,2*fa*n/(n-fa),0];
  const M = new Float32Array(16);
  for (let c=0;c<4;c++) for (let rr=0;rr<4;rr++){ let s=0; for (let k=0;k<4;k++) s += P[k*4+rr]*V[c*4+k]; M[c*4+rr]=s; }
  return M;
}
const NEAR = 0.05, FAR = 6000;

// ======================= player: movement =======================
const P = { x:0,y:0,z:0, vx:0,vy:0,vz:0, yaw:0, mode:'air', hp:100, cn:[0,0,1],
  grabCD:0, coyote:0, jumpBuf:0, djump:true, slide:false, slideCD:0, crouch:false, landGrace:0,
  wr:null, wrCD:0, lastWallN:[0,0,0], lastWallT:-9, climbBoost:0, cvx:0, cvy:0, cvz:0,
  vault:null, hook:{state:'idle', cd:0, ax:0,ay:0,az:0, prog:0, dist:0, len:0, t:0, los:0},
  charging:false, charge:0, fireCD:0, punchT:0, punchCD:0, aimT:0, walkPh:0, climbPh:0, hurtT:0, dead:false, deadT:0,
  safe:[0,0,0], safeT:0, stuckT:0, landT:0, fallT:0, groundN:[0,1,0], scarf:[], speed:0, wrSide:0, vaultPose:0 };
const PR = 0.42, SPH_STAND = [0.45, 1.0, 1.5], SPH_LOW = [0.45, 0.88];
const GRAV = 22;
let disturbance = 0, calmT = 0;
let years = 0, rumors = 0, traveled = 0;
let flash = {x:0,y:0,z:0,i:0,c:[1,0.6,0.3]};

function collidePlayer(){
  const S = (P.slide || P.crouch) ? SPH_LOW : SPH_STAND;
  let grounded = false, gn = null;
  for (let it=0; it<4; it++){
    let any = false;
    for (let s=0;s<S.length;s++){
      const oy = S[s];
      const d = sdScene(P.x, P.y+oy, P.z) - PR;
      if (d < 0){
        const n = normalAt(P.x, P.y+oy, P.z, 0.04);
        const k = -d + 0.001;
        P.x += n[0]*k; P.y += n[1]*k; P.z += n[2]*k;
        const vn = P.vx*n[0]+P.vy*n[1]+P.vz*n[2];
        if (vn < 0){ P.vx -= n[0]*vn; P.vy -= n[1]*vn; P.vz -= n[2]*vn; }
        if (s===0 && n[1] > 0.6){ grounded = true; gn = [n[0],n[1],n[2]]; }
        any = true;
      }
    }
    if (!any) break;
  }
  if (!grounded && P.vy <= 0.5){
    const d = sdScene(P.x, P.y+0.35, P.z) - PR;
    if (d < 0.02){ const n = normalAt(P.x, P.y+0.35, P.z, 0.04); if (n[1] > 0.6){ grounded = true; gn = [n[0],n[1],n[2]]; } }
  }
  if (gn) P.groundN = gn;
  return grounded;
}
function hurtPlayer(dmg, kx, ky, kz){
  if (P.dead) return;
  P.hp -= dmg; P.hurtT = Math.min(1, P.hurtT + dmg/40);
  if (kx !== undefined){ P.vx += kx; P.vy += ky; P.vz += kz; if (P.mode==='climb' || P.mode==='wallrun'){ P.mode='air'; P.grabCD=0.5; } }
  sNoise(0.25, 300, 0.4, 'lowpass');
  if (P.hp <= 0){ P.hp = 0; P.dead = true; P.deadT = 0; P.charging=false; chargeSound(false); releaseHook(false); }
}
function wallInfo(h, maxD){
  const d = sdScene(P.x, P.y+h, P.z);
  if (d > (maxD||1.1) || matJ < 0) return null;
  const n = normalAt(P.x, P.y+h, P.z, 0.05);
  return {d, n:[n[0],n[1],n[2]]};
}
function wallProbe(maxD){
  let best = 1e9, nx = 0, nz = 0, cnt = 0;
  for (const h of [0.55, 1.05, 1.55]){
    const d = sdScene(P.x, P.y+h, P.z); if (d > maxD || matJ < 0) continue;
    const n = normalAt(P.x, P.y+h, P.z, 0.06); if (Math.abs(n[1]) > 0.5) continue;
    const hl = Math.hypot(n[0], n[2]) || 1; nx += n[0]/hl; nz += n[2]/hl; cnt++; best = Math.min(best, d);
  }
  if (!cnt) return null;
  const l = Math.hypot(nx, nz) || 1;
  return {d:best, n:[nx/l, 0, nz/l]};
}
function puff(n, sp, col){
  for (let i=0;i<n;i++) parts.push({x:P.x+rand(-0.2,0.2), y:P.y+rand(0,0.3), z:P.z+rand(-0.2,0.2), vx:rand(-sp,sp), vy:rand(-1,1.5), vz:rand(-sp,sp), s:rand(0.03,0.07), life:rand(0.4,0.9), em:col||0, spin:rand(-6,6), a:0, light:true});
}

// ---------- jumps ----------
function doJump(){
  P.vy = Math.max(P.vy, 0) + 8.1; P.mode = 'air'; P.coyote = 0; P.jumpBuf = 0;
  if (P.slide){ P.slide = false; }
  P.crouch = false;
  sNoise(0.1, 520, 0.16);
}
function doubleJump(wx, wz, wl){
  P.vy = 8.6; P.djump = false; P.jumpBuf = 0;
  const hs = Math.hypot(P.vx, P.vz);
  if (wl > 0){
    const dot = hs > 0.1 ? (P.vx*wx + P.vz*wz)/hs : 1;
    const keep = Math.max(hs*0.92, 7.5);
    if (dot > -0.35){ P.vx = wx*keep; P.vz = wz*keep; } else { P.vx = P.vx*0.35 + wx*5.5; P.vz = P.vz*0.35 + wz*5.5; }
  }
  puff(10, 3, 1); sNoise(0.22, 1600, 0.2, 'bandpass', 1.2); sTone(140, 60, 0.18, 0.12, 'square');
}

// ---------- vault / mantle ----------
function tryVault(fx, fz, fromClimb){
  const fl = Math.hypot(fx,fz); if (fl < 0.1) return false; fx/=fl; fz/=fl;
  const feet = P.y;
  if (!fromClimb){
    const o1 = sdScene(P.x+fx*0.7, feet+0.65, P.z+fz*0.7), o2 = sdScene(P.x+fx*0.7, feet+1.35, P.z+fz*0.7);
    if (o1 > 0.32 && o2 > 0.32) return false;
  }
  const reach = fromClimb ? 2.4 : 2.75;
  for (const fwd of [0.85, 1.25]){
    const sx = P.x + fx*fwd, sz = P.z + fz*fwd, sy = feet + reach;
    if (sdScene(sx, sy, sz) < 0.35) continue;
    const t = raycast(sx, sy, sz, 0, -1, 0, reach);
    if (t < 0) continue;
    const top = sy - t, hgt = top - feet;
    if (hgt < 0.32 || hgt > reach - 0.1) continue;
    const n = normalAt(sx, top+0.03, sz, 0.05); if (n[1] < 0.7) continue;
    if (sdScene(sx+fx*0.2, top+0.95, sz+fz*0.2) < 0.42 || sdScene(sx+fx*0.2, top+1.6, sz+fz*0.2) < 0.4) continue;
    if (sdScene(P.x, feet + hgt + 1.0, P.z) < 0.3) continue;
    const hs = Math.hypot(P.vx, P.vz);
    P.vault = {t:0, dur:0.14 + hgt*0.085, x0:P.x, y0:P.y, z0:P.z, x1:sx+fx*0.2, y1:top+0.04, z1:sz+fz*0.2, sp:clamp(Math.max(hs, fromClimb?4.5:6.0), 0, 14), fx, fz, h:hgt};
    P.mode = 'vault'; P.slide = false; P.crouch = false; P.yaw = Math.atan2(fx, fz);
    sNoise(0.12, 700, 0.18); sNoise(0.08, 260, 0.2, 'lowpass', 1, 0.08);
    return true;
  }
  return false;
}
function doVault(dt){
  const V = P.vault; V.t += dt; const s = Math.min(1, V.t/V.dur);
  const sy = 1 - Math.pow(1 - Math.min(1, s*1.45), 2);
  const sxz = s*s*(3-2*s);
  P.x = V.x0 + (V.x1-V.x0)*sxz; P.z = V.z0 + (V.z1-V.z0)*sxz;
  P.y = V.y0 + (V.y1-V.y0)*sy + Math.sin(s*Math.PI)*0.12;
  P.vaultPose = Math.sin(s*Math.PI);
  if (s >= 1){
    P.vault = null; P.vx = V.fx*V.sp; P.vz = V.fz*V.sp; P.vy = 0; P.mode = 'air';
    collidePlayer(); P.landGrace = 0.18; P.vaultPose = 0;
  }
}

// ---------- climbing ----------
function startClimb(n, boost){
  P.mode = 'climb'; P.cn = [n[0], 0, n[2]]; const l = Math.hypot(P.cn[0], P.cn[2]) || 1; P.cn[0]/=l; P.cn[2]/=l;
  P.cvx = 0; P.cvy = Math.max(0, Math.min(P.vy, 6)); P.cvz = 0;
  P.vx = P.vy = P.vz = 0; P.climbBoost = boost || 0; P.djump = true;
  releaseHook(false);
  sNoise(0.08, 900, 0.15, 'bandpass', 3);
}
function leaveClimb(vx, vy, vz){ P.mode = 'air'; P.vx = vx; P.vy = vy; P.vz = vz; P.grabCD = 0.3; P.lastWallN = P.cn.slice(); P.lastWallT = now; }
function doClimb(dt, ix, iz, sprint){
  const n = P.cn; if (window.__trace) window.__trace.push(['c', +P.y.toFixed(2), +P.cvy.toFixed(2), +sdScene(P.x,P.y+1.1,P.z).toFixed(2)]);
  // tangent frame: up along the wall, side relative to camera
  let tux = -n[0]*n[1], tuy = 1-n[1]*n[1], tuz = -n[2]*n[1]; const tl = Math.hypot(tux,tuy,tuz)||1; tux/=tl; tuy/=tl; tuz/=tl;
  let sx = tuy*n[2]-tuz*n[1], sy = tuz*n[0]-tux*n[2], sz = tux*n[1]-tuy*n[0];
  if (sx*cam.r[0]+sz*cam.r[2] < 0){ sx=-sx; sy=-sy; sz=-sz; }
  const sp = sprint ? 6.0 : 4.6;
  let mx = tux*iz + sx*ix, my = tuy*iz + sy*ix, mz = tuz*iz + sz*ix; const ml = Math.hypot(mx,my,mz);
  if (ml > 0){ mx = mx/ml*sp; my = my/ml*sp; mz = mz/ml*sp; }
  if (P.climbBoost > 0){ P.climbBoost -= dt; if (iz >= 0) my += 4.0; }
  const k = Math.min(1, dt*14);
  P.cvx += (mx-P.cvx)*k; P.cvy += (my-P.cvy)*k; P.cvz += (mz-P.cvz)*k;
  const y0c = P.y;
  P.x += P.cvx*dt; P.y += P.cvy*dt; P.z += P.cvz*dt;
  P.climbPh += Math.hypot(P.cvx,P.cvy,P.cvz)*dt*2.4;
  if (P.cvy > 0.5 || P.climbBoost > 0){ if (tryVault(-n[0], -n[2], true)) return; }
  if (P.jumpBuf > 0){
    P.jumpBuf = 0; sNoise(0.12, 600, 0.2);
    if (keys.KeyS) leaveClimb(n[0]*8.5 + cam.f[0]*2, 5.5, n[2]*8.5 + cam.f[2]*2);
    else if (ix !== 0) leaveClimb(sx*ix*7.5 + n[0]*3.5, 6.5, sz*ix*7.5 + n[2]*3.5);
    else leaveClimb(n[0]*2.2, 9.2, n[2]*2.2);
    P.djump = true; return;
  }
  let d = sdScene(P.x, P.y+1.1, P.z);
  if (matJ < 0) d = 99;
  if (d > 1.4){
    if (P.cvy > 0.5){ leaveClimb(-n[0]*2.8, 5.2, -n[2]*2.8); P.grabCD = 0.35; }
    else leaveClimb(P.cvx, P.cvy, P.cvz);
    return;
  }
  const nn = normalAt(P.x, P.y+1.1, P.z, 0.05);
  if (nn[1] > 0.75){ leaveClimb(-n[0]*2.0, 3.0, -n[2]*2.0); return; }
  if (nn[1] < -0.75){ if (P.cvy > 0){ P.cvy = 0; } }
  else {
    let hx = n[0] + (nn[0]-n[0])*Math.min(1, dt*18), hz = n[2] + (nn[2]-n[2])*Math.min(1, dt*18);
    const hl = Math.hypot(hx, hz) || 1; P.cn = [hx/hl, 0, hz/hl];
  }
  const push = (d - 0.5)*Math.min(1, dt*16);
  P.x -= nn[0]*push; P.y -= nn[1]*push*0.3; P.z -= nn[2]*push;
  P.vx = P.vy = P.vz = 0;
  const g = collidePlayer();
  if (g && iz < 0){ P.mode = 'ground'; }
  // blocked by an overhang while climbing up: swing out and up around it
  if (P.cvy > 2 && P.y - y0c < P.cvy*dt*0.25){
    P.blockT = (P.blockT||0) + dt;
    if (P.blockT > 0.2){
      P.blockT = 0;
      // swing out around the overhang only if there is open air beyond its lip
      const ox = P.x + P.cn[0]*2.4, oz = P.z + P.cn[2]*2.4;
      if (sdScene(ox, P.y + 2.6, oz) > 0.7 && matJ >= -1 && sdScene(ox, P.y + 1.2, oz) > 0.6){ leaveClimb(P.cn[0]*4.2, 7.8, P.cn[2]*4.2); P.grabCD = 0.12; P.lastWallT = -9; sNoise(0.12, 600, 0.2); return; }
      P.cvy = 0; if (!P.ceilT || now - P.ceilT > 2){ P.ceilT = now; showSub('NO WAY UP HERE \u2014 MOVE ALONG THE WALL'); }
    }
  } else P.blockT = 0;
  P.yaw = Math.atan2(-P.cn[0], -P.cn[2]);
}

// ---------- wall-running ----------
function startWallrun(w){
  P.mode = 'wallrun'; P.wr = {n:w.n, t:0}; P.djump = true;
  P.vy = clamp(P.vy*0.3 + 3.2, 1.8, 6.0);
  sNoise(0.15, 1200, 0.12, 'bandpass', 2);
}
function doWallrun(dt, ix, iz, wx, wz){
  const R = P.wr; R.t += dt;
  let w = wallProbe(1.8);
  if (!w){ R.lost = (R.lost||0) + dt; if (R.lost < 0.18 && R.n) w = {d:0.62, n:R.n}; } else R.lost = 0;
  let end = !w || R.t > 2.8;
  if (!end){
    const n = w.n; R.n = n;
    const vn = P.vx*n[0] + P.vz*n[2];
    let ax = P.vx - n[0]*vn, az = P.vz - n[2]*vn; const al = Math.hypot(ax, az);
    if (al < 3) end = true;
    else {
      ax /= al; az /= al;
      const fwdIn = iz > 0 || (wx*ax + wz*az) > 0.3;
      let sp = fwdIn ? Math.min(Math.max(al, 9.5) + 2.5*dt, 13.5) : al - 7*dt;
      if (sp < 4) end = true;
      P.vx = ax*sp; P.vz = az*sp;
      P.vy -= (R.t < 0.55 ? 2.5 : 9.0)*dt; if (P.vy < -5) P.vy = -5;
      const stick = (w.d - 0.62)*Math.min(1, dt*12); P.x -= n[0]*stick; P.z -= n[2]*stick;
      if (iz <= 0 && wx*n[0] + wz*n[2] > 0.6) end = true;
      P.yaw = Math.atan2(ax, az);
      P.wrSide = n[0]*Math.cos(P.yaw) - n[2]*Math.sin(P.yaw);
      P.walkPh += sp*dt*1.6;
      if (P.jumpBuf > 0){
        P.jumpBuf = 0;
        P.vx = ax*sp*0.95 + n[0]*7.5; P.vz = az*sp*0.95 + n[2]*7.5; P.vy = 8.4;
        P.mode = 'air'; P.djump = true; P.lastWallN = n.slice(); P.lastWallT = now; P.wrCD = 0.18;
        sNoise(0.18, 1500, 0.22, 'bandpass', 1.5); puff(6, 2);
        return;
      }
    }
  }
  if (end && window.__trace) window.__trace.push(['wrend', R.t.toFixed(2), w? w.d.toFixed(2):'nowall', w? w.n.map(v=>v.toFixed(2)).join(','):'', (wx*(R.n||[0,0,0])[0] + wz*(R.n||[0,0,0])[2]).toFixed(2)]);
  if (end){ P.mode = 'air'; P.wrCD = 0.3; P.lastWallN = (R.n||[0,0,0]).slice(); P.lastWallT = now; }
}

// ---------- grappling hook ----------
function handPos(){ return at([P.x,P.y,P.z], rotY(P.yaw), 0.32, 1.35, 0.3); }
function fireHook(){
  const H = P.hook;
  if (H.state === 'attached' || H.state === 'fly'){ releaseHook(false); return; }
  if (H.cd > 0 || P.dead || !started) return;
  const t = raycast(cam.x, cam.y, cam.z, cam.f[0], cam.f[1], cam.f[2], 420);
  const hp = handPos();
  const T = t > 0 ? t : 160;
  H.ax = cam.x+cam.f[0]*T; H.ay = cam.y+cam.f[1]*T; H.az = cam.z+cam.f[2]*T;
  H.state = t > 0 ? 'fly' : 'miss'; H.prog = 0; H.t = 0;
  H.dist = Math.hypot(H.ax-hp[0], H.ay-hp[1], H.az-hp[2]);
  sTone(900, 300, 0.12, 0.1, 'sawtooth'); sNoise(0.15, 3000, 0.1, 'highpass');
}
function releaseHook(arrived){
  const H = P.hook;
  if (H.state === 'attached' || H.state === 'fly'){ H.cd = 0.7; sNoise(0.06, 1800, 0.08, 'bandpass', 3); }
  H.state = 'idle';
  if (arrived) P.vy = Math.max(P.vy, 5);
}
function updateHook(dt){
  const H = P.hook; H.cd = Math.max(0, H.cd - dt);
  if (H.state === 'fly' || H.state === 'miss'){
    H.prog += 520*dt;
    if (H.prog >= H.dist){
      if (H.state === 'fly'){
        H.state = 'attached'; H.t = 0; H.los = 0.1; H.blocked = 0;
        H.len = Math.hypot(H.ax-P.x, H.ay-P.y-1.1, H.az-P.z);
        P.djump = true;
        { const dx = H.ax-P.x, dy = H.ay-P.y-1.1, dz = H.az-P.z, l = Math.hypot(dx,dy,dz)||1; P.vx += dx/l*7; P.vy += dy/l*7 + 2; P.vz += dz/l*7; }
        if (P.mode === 'climb' || P.mode === 'wallrun' || P.mode === 'ground'){ P.mode = 'air'; P.vy = Math.max(P.vy, 3.5); P.slide = false; }
        sTone(220, 110, 0.15, 0.2, 'square'); sNoise(0.1, 2500, 0.2, 'bandpass', 4);
        for (let i=0;i<8;i++) parts.push({x:H.ax,y:H.ay,z:H.az,vx:rand(-3,3),vy:rand(-1,3),vz:rand(-3,3),s:0.04,life:0.5,em:1,spin:0,a:0});
      } else { H.state = 'idle'; H.cd = 0.35; }
    }
  }
  if (H.state === 'attached'){
    if (P.mode === 'vault' || P.dead){ releaseHook(false); return; }
    H.t += dt;
    const cx = P.x, cy = P.y+1.1, cz = P.z;
    let dx = H.ax-cx, dy = H.ay-cy, dz = H.az-cz; const dist = Math.hypot(dx,dy,dz)||1e-4; dx/=dist; dy/=dist; dz/=dist;
    if (P.mode !== 'air'){ P.mode = 'air'; P.vy = Math.max(P.vy, 3.5); }
    const pull = 46;
    const sp0 = Math.hypot(P.vx,P.vy,P.vz);
    P.vx += dx*pull*dt; P.vy += dy*pull*dt + 8*dt; P.vz += dz*pull*dt;
    H.len = Math.min(H.len, dist) - 9*dt;
    if (dist > H.len){ const vr = P.vx*dx+P.vy*dy+P.vz*dz; if (vr < 0){ P.vx -= dx*vr; P.vy -= dy*vr; P.vz -= dz*vr; } }
    const sp = Math.hypot(P.vx,P.vy,P.vz), cap = Math.max(40, sp0); if (sp > cap){ P.vx *= cap/sp; P.vy *= cap/sp; P.vz *= cap/sp; }
    H.los -= dt;
    if (H.los <= 0){ H.los = 0.1; const t = raycast(cx,cy,cz,dx,dy,dz,dist); if (t >= 0 && t < dist - 2.5){ H.blocked = (H.blocked||0) + 0.1; if (H.blocked > 0.5){ if (window.__trace) window.__trace.push(['los', t.toFixed(2), dist.toFixed(2)]); releaseHook(false); return; } } else H.blocked = 0; }
    if (dist < 2.4){ if (window.__trace) window.__trace.push(['arrive']); releaseHook(true); tryVault(dx, dz, false); return; }
    if (H.t > 9) { releaseHook(false); return; }
    if (P.jumpBuf > 0){ P.jumpBuf = 0; releaseHook(false); P.vy = Math.max(P.vy, 0) + 6.5; sNoise(0.15, 900, 0.2); }
  }
}

// ---------- ground / air ----------
function integrate(dt){
  const sp = Math.hypot(P.vx,P.vy,P.vz);
  const steps = Math.min(12, Math.max(1, Math.ceil(sp*dt/0.25)));
  const h = dt/steps;
  let g = false;
  const px0 = P.x, pz0 = P.z;
  for (let i=0;i<steps;i++){
    const ox=P.x, oy=P.y, oz=P.z;
    P.x += P.vx*h; P.y += P.vy*h; P.z += P.vz*h;
    if (sdScene(P.x,P.y+0.7,P.z) < -0.6 && sdScene(ox,oy+0.7,oz) > -0.3){ P.x=ox; P.z=oz; P.vx*=0.2; P.vz*=0.2; }
    g = collidePlayer() || g;
  }
  traveled += Math.hypot(P.x-px0, P.z-pz0);
  return g;
}
function doMove(dt, ix, iz, wx, wz, wl, sprint, crouchHeld){
  const wasGround = P.mode === 'ground';
  const hooked = P.hook.state === 'attached';
  let hs = Math.hypot(P.vx, P.vz);
  if (wasGround){
    P.coyote = 0.12; P.djump = true;
    if (crouchHeld && !P.slide && hs > 5.5){
      P.slide = true;
      if (P.slideCD <= 0){ const ns = Math.max(hs, Math.min(hs + 3.8, 18)); P.vx *= ns/hs; P.vz *= ns/hs; P.slideCD = 1.0; }
      sNoise(0.55, 700, 0.2, 'bandpass', 1.2);
    }
    const headroom = sdScene(P.x, P.y+1.5, P.z) > PR + 0.05;
    if (P.slide && ((!crouchHeld && headroom) || hs < 2.0)) P.slide = false;
    P.crouch = !P.slide && (crouchHeld || !headroom);
    if (P.slide){
      const n = P.groundN;
      P.vx += GRAV*n[0]*n[1]*dt; P.vz += GRAV*n[2]*n[1]*dt;
      const k = Math.max(0, 1 - 0.06*dt); P.vx *= k; P.vz *= k;
      if (wl > 0 && hs > 0.1){
        // steer the slide without bleeding speed
        const ang = Math.atan2(P.vx, P.vz), tgt = Math.atan2(wx, wz);
        let da = tgt - ang; while (da > Math.PI) da -= 2*Math.PI; while (da < -Math.PI) da += 2*Math.PI;
        if (Math.abs(da) < 1.8){ const r = clamp(da, -1.4*dt, 1.4*dt), c = Math.cos(r), sn = Math.sin(r); const vx = P.vx*c + P.vz*sn, vz = -P.vx*sn + P.vz*c; P.vx = vx; P.vz = vz; }
      }
      if (Math.random() < dt*30) parts.push({x:P.x+rand(-0.3,0.3),y:P.y+0.05,z:P.z+rand(-0.3,0.3),vx:-P.vx*0.1+rand(-1,1),vy:rand(0.5,2),vz:-P.vz*0.1+rand(-1,1),s:0.03,life:0.4,em:1,spin:0,a:0});
    } else {
      const maxS = P.crouch ? 3.6 : (sprint ? 10.5 : 7.4);
      if (P.landGrace <= 0 && hs > 0){ const drop = Math.max(hs, 2.0)*9.5*dt; const ns = Math.max(hs - drop, 0); P.vx *= ns/hs; P.vz *= ns/hs; }
      if (wl > 0){ const cur = P.vx*wx + P.vz*wz; const add = maxS - cur; if (add > 0){ const acc = Math.min(add, 12*maxS*dt); P.vx += wx*acc; P.vz += wz*acc; } }
    }
    if (P.jumpBuf > 0) doJump();
  } else {
    P.slide = false; P.crouch = false;
    if (hooked){ if (wl > 0){ P.vx += wx*11*dt; P.vz += wz*11*dt; } }
    else if (wl > 0){
      if (hs > 1.0){
        const ang = Math.atan2(P.vx, P.vz), tgt = Math.atan2(wx, wz);
        let da = tgt - ang; while (da > Math.PI) da -= 2*Math.PI; while (da < -Math.PI) da += 2*Math.PI;
        if (Math.abs(da) < 2.0){ const r = clamp(da, -2.4*dt, 2.4*dt); const c = Math.cos(r), s = Math.sin(r); const vx = P.vx*c + P.vz*s, vz = -P.vx*s + P.vz*c; P.vx = vx; P.vz = vz; }
      }
      const cur = P.vx*wx + P.vz*wz; const add = 7.5 - cur;
      if (add > 0){ const acc = Math.min(add, 24*dt); P.vx += wx*acc; P.vz += wz*acc; }
    }
    P.coyote -= dt;
    if (P.jumpBuf > 0){
      if (P.coyote > 0) doJump();
      else if (P.djump && !hooked) doubleJump(wx, wz, wl);
    }
    // wall-run / climb detection
    if (!hooked && P.grabCD <= 0){
      const w = wallProbe(1.55);
      if (w){
        hs = Math.hypot(P.vx, P.vz);
        const hdx = hs > 0.5 ? P.vx/hs : wx, hdz = hs > 0.5 ? P.vz/hs : wz;
        const into = -(hdx*w.n[0] + hdz*w.n[2]);
        const wishInto = -(wx*w.n[0] + wz*w.n[2]);
        const same = (now - P.lastWallT < 0.75) && (w.n[0]*P.lastWallN[0] + w.n[2]*P.lastWallN[2] > 0.85);
        if (!same && P.wrCD <= 0 && hs > 5.0 && into < 0.72 && into > -0.25 && wl > 0 && P.vy > -14){ startWallrun(w); return; }
        if (w.d < 1.0 && iz > 0 && wishInto > 0.45 && P.vy < 8 && !(same && now - P.lastWallT < 0.3)){ startClimb(w.n, (hs > 3 || P.vy > 0) ? 0.5 : 0.25); return; }
      }
    }
  }
  P.vy -= GRAV*dt; if (P.vy < -60) P.vy = -60;
  const impact = -P.vy;
  let g = integrate(dt);
  // stick to stairs and slopes when walking down
  if (!g && wasGround && P.vy <= 0.1){
    const t = raycast(P.x, P.y+0.45, P.z, 0, -1, 0, 1.15);
    if (t >= 0 && t - 0.45 < 0.62){ P.y -= (t - 0.45); P.vy = 0; g = true; }
  }
  if (g){
    if (!wasGround){
      P.landGrace = 0.12; P.landT = Math.min(0.3, impact/60);
      if (impact > 6) sNoise(0.2, 220, Math.min(0.45, impact/50));
      if (impact > 18){ cam.shake = Math.min(0.6, impact/90); puff(8, 2.5); }
    }
    P.mode = 'ground'; if (P.vy < 0) P.vy = 0;
  } else if (P.mode === 'ground'){ P.mode = 'air'; }
  // vault when running/jumping into a ledge
  if (wl > 0 && P.mode !== 'vault' && !hooked){
    if (P.mode === 'ground' ? Math.hypot(P.vx,P.vz) > 0.5 : P.vy < 7) tryVault(wx, wz, false);
  }
  if (P.mode === 'ground' || P.mode === 'air'){
    P.yaw = cam.yaw;
  }
}

function updatePlayer(dt){
  if (P.dead){
    P.deadT += dt;
    if (P.deadT > 3.2) respawn('SIGNAL RESTORED', Math.floor(rand(3, 60)));
    return;
  }
  P.grabCD = Math.max(0, P.grabCD - dt); P.fireCD = Math.max(0, P.fireCD - dt); P.punchCD = Math.max(0, P.punchCD - dt);
  P.hurtT = Math.max(0, P.hurtT - dt*0.8); P.aimT = Math.max(0, P.aimT - dt); P.jumpBuf = Math.max(0, P.jumpBuf - dt);
  P.slideCD = Math.max(0, P.slideCD - dt); P.wrCD = Math.max(0, P.wrCD - dt); P.landGrace = Math.max(0, P.landGrace - dt); P.landT = Math.max(0, P.landT - dt);
  if (P.hp < 100 && P.hurtT < 0.05) P.hp = Math.min(100, P.hp + dt*4);
  const fwd = [Math.sin(cam.yaw), 0, Math.cos(cam.yaw)], rgt = [-Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
  const ix = (keys.KeyD?1:0) - (keys.KeyA?1:0), iz = (keys.KeyW?1:0) - (keys.KeyS?1:0);
  let wx = fwd[0]*iz + rgt[0]*ix, wz = fwd[2]*iz + rgt[2]*ix; const wl = Math.hypot(wx,wz); if (wl>0){ wx/=wl; wz/=wl; }
  const sprint = keys.ShiftLeft || keys.ShiftRight;
  const crouchHeld = keys.KeyC || keys.ControlLeft || keys.ControlRight;
  if (P.charging){ P.charge = Math.min(1, P.charge + dt/1.6); chargeSound(true, P.charge); }
  updateHook(dt);
  if (P.mode === 'vault') doVault(dt);
  else if (P.mode === 'climb') doClimb(dt, ix, iz, sprint);
  else if (P.mode === 'wallrun'){ doWallrun(dt, ix, iz, wx, wz); if (P.mode === 'wallrun' || P.mode === 'air'){ P.vy -= (P.mode==='air'?GRAV:0)*dt; const g = integrate(dt); if (g){ P.mode = 'ground'; P.vy = 0; } } }
  else doMove(dt, ix, iz, wx, wz, wl, sprint, crouchHeld);
  P.speed = Math.hypot(P.vx, P.vz);
  if (P.mode === 'ground'){
    const ph = P.walkPh; P.walkPh += P.speed*dt*1.45;
    if (!P.slide && Math.floor(ph/Math.PI) !== Math.floor(P.walkPh/Math.PI) && P.speed > 1) sNoise(0.07, 380+Math.random()*120, 0.12*Math.min(1,P.speed/6));
    P.safeT += dt;
    if (P.safeT > 1.5 && P.hp > 30){ P.safeT = 0; P.safe = [P.x,P.y,P.z]; }
  }
  if (P.mode === 'wallrun'){ const ph = P.walkPh; if (Math.floor(ph/Math.PI) !== Math.floor((ph+0.0001)/Math.PI)) {} }
  // the void is endless: after a very long drop, wake somewhere solid

  if (sdScene(P.x, P.y+1.0, P.z) < -0.5 && P.mode !== 'vault'){ P.stuckT += dt; if (P.stuckT > 0.6){ P.x=P.safe[0]; P.y=P.safe[1]+0.2; P.z=P.safe[2]; P.vx=P.vy=P.vz=0; P.stuckT=0; P.mode='air'; showSub('DISPLACED'); } } else P.stuckT = 0;
  if (P.punchT > 0){ const before = P.punchT; P.punchT -= dt; if (before > 0.2 && P.punchT <= 0.2) punchHit(); }
}
function respawn(msg, slept){
  P.dead = false; P.hp = 100; P.fallT = 0; P.x = P.safe[0]; P.y = P.safe[1]+0.1; P.z = P.safe[2]; P.vx=P.vy=P.vz=0; P.mode='air';
  releaseHook(false); years += slept; disturbance = 0;
  showMsg(msg, 'DORMANT ' + slept + ' YEARS');
  for (const e of ents){ if (e.type==='censor') e.dead = true; if (e.type==='mender') e.hostile = false; }
}
function grabToggle(){
  if (P.mode === 'climb'){ leaveClimb(P.cn[0]*1.0, 0, P.cn[2]*1.0); return; }
  const w = wallInfo(1.1, 1.15);
  if (w && Math.abs(w.n[1]) < 0.8) startClimb(w.n, 0);
}
function onKeyPress(code){
  if (!started) return;
  if (code === 'Space'){ if (!P.dead) P.jumpBuf = 0.16; }
  if (code === 'KeyE') grabToggle();
  if ((code === 'KeyC' || code === 'ControlLeft') && P.mode === 'climb') leaveClimb(P.cn[0]*1.0, 0, P.cn[2]*1.0);
  if (code === 'KeyQ') fireHook();
  if (code === 'KeyF') punch();
  if (code === 'Tab') { style = (style+1)%3; showSub('STYLE: ' + ['ASH','INK','SODIUM'][style]); }
  if (code === 'BracketLeft'){ autoRes=false; resIdx = Math.max(0,resIdx-1); makeTargets(); showSub('INTERNAL RES ' + lowH + 'p (AUTO OFF)'); }
  if (code === 'BracketRight'){ autoRes=false; resIdx = Math.min(RES_STEPS.length-1,resIdx+1); makeTargets(); showSub('INTERNAL RES ' + lowH + 'p (AUTO OFF)'); }
  if (code === 'Backslash'){ autoRes = !autoRes; showSub('AUTO RESOLUTION ' + (autoRes?'ON':'OFF')); }
  if (code === 'KeyG'){ quality = (quality+1)%3; showSub('QUALITY ' + ['LOW','MEDIUM','HIGH'][quality]); }
  if (code === 'KeyM'){ if (master) master.gain.value = master.gain.value > 0 ? 0 : 0.55; }
  if (code === 'KeyH'){ const h = $('help'); h.style.display = h.style.display === 'block' ? 'none' : 'block'; }
}

// ======================= weapons =======================
const projs = [];
function muzzle(){ return [cam.x + cam.r[0]*0.24 - cam.u[0]*0.2 + cam.f[0]*0.75, cam.y + cam.r[1]*0.24 - cam.u[1]*0.2 + cam.f[1]*0.75, cam.z + cam.r[2]*0.24 - cam.u[2]*0.2 + cam.f[2]*0.75]; }
const beams = [];
function aimPoint(){
  const t = raycast(cam.x, cam.y, cam.z, cam.f[0], cam.f[1], cam.f[2], 900);
  const tt = t < 0 ? 900 : t;
  return [cam.x+cam.f[0]*tt, cam.y+cam.f[1]*tt, cam.z+cam.f[2]*tt];
}
function startCharge(){ if (!started || P.dead || P.fireCD > 0) return; P.charging = true; P.charge = 0; }
function releaseCharge(){
  if (!P.charging) return; P.charging = false; chargeSound(false);
  const k = P.charge;
  const dx = cam.f[0], dy = cam.f[1], dz = cam.f[2];
  const R = 3.0 + 7.0*Math.pow(k, 1.1);
  const L = 620;
  const s0 = 1.1 + R*0.95;
  const ax = cam.x + dx*s0, ay = cam.y + dy*s0, az = cam.z + dz*s0;
  const bx = cam.x + dx*L, by = cam.y + dy*L, bz = cam.z + dz*L;
  const first = raycast(cam.x, cam.y, cam.z, dx, dy, dz, L);
  const h = addTunnel(ax,ay,az,bx,by,bz,R);
  holes.push(makeHole(cam.x+dx*1.1, cam.y+dy*1.1, cam.z+dz*1.1, ax, ay, az, 1.4));
  const m = muzzle();
  beams.push({ax:m[0],ay:m[1],az:m[2],bx,by,bz,r:R,t:0,life:0.55+k*0.5});
  // everything along the bore takes it
  for (const e of ents){ if (e.dead || e.type==='hauler' || e.type==='worm') continue; const de = segDist(e.x, e.y+(e.hitY||0), e.z, h); if (de < R + (e.rad||0.8)) damageEnt(e, 120 + 260*k, cam.x, cam.y, cam.z); }
  P.fireCD = 0.45 + k*0.9; vm.kick = 1;
  const kick = 1.5 + 9*k; P.vx -= dx*kick; P.vy -= dy*kick*0.7; P.vz -= dz*kick;
  if ((P.mode === 'climb' || P.mode === 'wallrun') && k > 0.55){ P.mode = 'air'; P.grabCD = 0.6; }
  if (P.mode === 'ground' && k > 0.45) P.mode = 'air';
  cam.shake = Math.min(1.2, cam.shake + 0.3 + k*0.7);
  disturbance = Math.min(100, disturbance + 4 + R*2.2); calmT = 0;
  if (first > 0){
    const hx = cam.x+dx*first, hy = cam.y+dy*first, hz = cam.z+dz*first;
    flash = {x:hx - dx*3, y:hy - dy*3, z:hz - dz*3, i:2.5+R*0.8, c:[1,0.55,0.25]};
    const nd = Math.min(140, 30 + R*16);
    for (let i=0;i<nd;i++){
      // debris bursts outward from the bore wall, not back at the shooter
      let ox = rand(-1,1), oy = rand(-1,1), oz = rand(-1,1); const od = ox*dx+oy*dy+oz*dz; ox -= dx*od; oy -= dy*od; oz -= dz*od; const ol = Math.hypot(ox,oy,oz)||1; ox/=ol; oy/=ol; oz/=ol;
      const along = rand(0, 30), sp = rand(2, 7 + R*1.5);
      parts.push({x:hx + dx*along + ox*R, y:hy + dy*along + oy*R, z:hz + dz*along + oz*R, vx:-ox*sp + dx*rand(-2,2), vy:-oy*sp + rand(0,2), vz:-oz*sp + dz*rand(-2,2), s:rand(0.04, 0.08 + R*0.025), life:rand(1.5,4.5), em: Math.random()<0.3?1:0, spin:rand(-9,9), a:0});
    }
    sNoise(1.0+R*0.15, 240+R*20, Math.min(0.9, 0.4+R*0.07), 'lowpass', 1, 0.02 + first/340);
    sTone(65, 20, 1.1+R*0.1, Math.min(0.8, 0.3+R*0.06), 'sine', first/340);
  } else flash = {x:m[0],y:m[1],z:m[2],i:3+k*3,c:[1,0.55,0.25]};
  sNoise(0.25+k*0.3, 2400, 0.4+k*0.3, 'highpass'); sTone(320, 30, 0.45+k*0.4, 0.35+k*0.3, 'sawtooth'); sNoise(1.6, 120, 0.3, 'lowpass');
}
function detonate(x,y,z,R){
  addHole(x,y,z,R);
  flash = {x,y,z,i:6+R*1.5,c:[1,0.5,0.2]};
  const dp = Math.hypot(P.x-x, P.y+1-y, P.z-z);
  cam.shake = Math.min(1.5, cam.shake + 0.2 + R/(dp*0.25+4));
  if (dp < R + 3){ const f = (R+3-dp)*1.2; P.vx += (P.x-x)/(dp+0.1)*f; P.vy += Math.max(2,(P.y+1-y)/(dp+0.1)*f); P.vz += (P.z-z)/(dp+0.1)*f; if (P.mode!=='air') P.mode='air'; }
  for (const e of ents){ const de = Math.hypot(e.x-x,e.y+(e.hitY||0)-y,e.z-z); if (de < R*1.35+1){ damageEnt(e, 220*(1-de/(R*1.35+1))+20, x,y,z); } }
  disturbance = Math.min(100, disturbance + 5 + R*1.6); calmT = 0;
  const nd = Math.min(140, 18 + R*7);
  const n0 = normalAt(x,y,z,0.2);
  for (let i=0;i<nd;i++){
    const s = rand(0.06, 0.12 + R*0.05);
    let vx = rand(-1,1), vy = rand(-1,1), vz = rand(-1,1); const l = Math.hypot(vx,vy,vz)||1; const sp = rand(4, 10+R*2.2);
    parts.push({x:x+n0[0]*R*0.3, y:y+n0[1]*R*0.3, z:z+n0[2]*R*0.3, vx:(vx/l+n0[0]*0.8)*sp, vy:(vy/l+n0[1]*0.8)*sp+3, vz:(vz/l+n0[2]*0.8)*sp, s, life:rand(2,5), em: Math.random()<0.25?1:0, spin:rand(-8,8), a:0});
  }
  sNoise(1.2+R*0.12, 260+R*20, Math.min(0.9, 0.35+R*0.05)); sTone(70, 22, 1.0+R*0.08, Math.min(0.8,0.3+R*0.04), 'sine'); sNoise(0.6, 2400, 0.12, 'bandpass', 2, 0.15);
}
function punch(){
  if (!started || P.dead || P.punchCD > 0) return;
  P.punchT = 0.34; P.punchCD = 0.42;
}
function punchHit(){
  let dx, dy, dz;
  if (P.mode === 'climb'){ dx=-P.cn[0]; dy=-P.cn[1]; dz=-P.cn[2]; }
  else { const a = aimPoint(); const ox=P.x, oy=P.y+1.3, oz=P.z; dx=a[0]-ox; dy=a[1]-oy; dz=a[2]-oz; const l=Math.hypot(dx,dy,dz)||1; dx/=l; dy/=l; dz/=l; P.yaw = Math.atan2(dx,dz); }
  const ox=P.x, oy=P.y+1.3, oz=P.z;
  let hitEnt = false;
  for (const e of ents){ if (e.type==='hauler'||e.type==='worm') continue; const ex=e.x-ox, ey=e.y+(e.hitY||0)-oy, ez=e.z-oz; const de=Math.hypot(ex,ey,ez)||1e-6; if (de < 2.6 && (ex*dx+ey*dy+ez*dz)/de > 0.3){ damageEnt(e, 26, ox,oy,oz); e.vx = (e.vx||0)+dx*9; e.vy=(e.vy||0)+4; e.vz=(e.vz||0)+dz*9; hitEnt = true; } }
  const t = raycast(ox,oy,oz,dx,dy,dz,2.3);
  if (t >= 0){
    const hx=ox+dx*(t+0.35), hy=oy+dy*(t+0.35), hz=oz+dz*(t+0.35);
    addHole(hx,hy,hz, rand(0.85,1.15));
    for (let i=0;i<10;i++) parts.push({x:hx-dx*0.6,y:hy-dy*0.6,z:hz-dz*0.6, vx:-dx*rand(1,4)+rand(-2,2), vy:rand(0,4), vz:-dz*rand(1,4)+rand(-2,2), s:rand(0.04,0.1), life:rand(1,2.5), em:0, spin:rand(-8,8), a:0});
    sNoise(0.22, 180, 0.6); sNoise(0.08, 2000, 0.15, 'bandpass', 2);
    cam.shake = Math.min(1, cam.shake + 0.18);
    disturbance = Math.min(100, disturbance + 0.8); calmT = 0;
  } else if (!hitEnt) sNoise(0.06, 1200, 0.06, 'bandpass', 1);
  if (hitEnt) sNoise(0.15, 400, 0.5);
}
function updateProjs(dt){
  for (const p of projs){
    p.life -= dt; if (p.life <= 0){ p.dead = true; continue; }
    const travel = p.speed*dt; let t = 0, tw = travel, hit = false;
    while (t < travel){
      const d = sdScene(p.x+p.dx*t, p.y+p.dy*t, p.z+p.dz*t);
      if (d < 0.08){ hit = true; tw = t; break; }
      t += Math.max(d, 0.08);
    }
    if (p.owner === 'p'){
      for (const e of ents){
        if (e.dead || e.type==='hauler' || e.type==='worm') continue;
        const ex=e.x-p.x, ey=e.y+(e.hitY||0)-p.y, ez=e.z-p.z; const proj=ex*p.dx+ey*p.dy+ez*p.dz;
        if (proj < 0 || proj > tw) continue;
        const cx=ex-p.dx*proj, cy=ey-p.dy*proj, cz=ez-p.dz*proj;
        if (cx*cx+cy*cy+cz*cz < (e.rad||0.8)**2){ hit = true; tw = proj; }
      }
    } else if (!P.dead){
      const ex=P.x-p.x, ey=P.y+1.0-p.y, ez=P.z-p.z; const proj=ex*p.dx+ey*p.dy+ez*p.dz;
      if (proj>0 && proj<tw){ const cx=ex-p.dx*proj, cy=ey-p.dy*proj, cz=ez-p.dz*proj; if (cx*cx+cy*cy+cz*cz < 0.8){ hurtPlayer(p.dmg, p.dx*4, 2, p.dz*4); p.dead = true; continue; } }
    }
    p.x += p.dx*tw; p.y += p.dy*tw; p.z += p.dz*tw;
    if (hit){
      p.dead = true;
      if (p.owner === 'p') detonate(p.x,p.y,p.z,p.R);
      else { for (let i=0;i<6;i++) parts.push({x:p.x,y:p.y,z:p.z,vx:rand(-3,3),vy:rand(0,3),vz:rand(-3,3),s:0.05,life:0.6,em:2,spin:0,a:0}); }
    }
  }
  for (let i=projs.length-1;i>=0;i--) if (projs[i].dead) projs.splice(i,1);
}

// ======================= particles & dust =======================
const parts = [];
const dust = []; for (let i=0;i<90;i++) dust.push({x:rand(-20,20),y:rand(-12,12),z:rand(-20,20),p:rand(0,6.28)});
function updateParts(dt){
  for (const q of parts){
    q.life -= dt; if (q.life <= 0){ q.dead = true; continue; }
    if (q.rest) continue;
    q.vy -= 18*dt; q.x += q.vx*dt; q.y += q.vy*dt; q.z += q.vz*dt; q.a += q.spin*dt;
    if (sdScene(q.x,q.y,q.z) < Math.min(q.s, 0.3)){
      const n = normalAt(q.x,q.y,q.z,0.05); const vn = q.vx*n[0]+q.vy*n[1]+q.vz*n[2];
      if (vn < 0){ q.vx -= 1.6*vn*n[0]; q.vy -= 1.6*vn*n[1]; q.vz -= 1.6*vn*n[2]; q.vx*=0.5; q.vy*=0.5; q.vz*=0.5; q.spin*=0.5; }
      q.x += n[0]*0.02; q.y += n[1]*0.02; q.z += n[2]*0.02;
      if (Math.hypot(q.vx,q.vy,q.vz) < 0.6) q.rest = true;
    }
  }
  for (let i=parts.length-1;i>=0;i--) if (parts[i].dead) parts.splice(i,1);
  if (parts.length > 500) parts.splice(0, parts.length-500);
}

// ======================= inhabitants of the city =======================
const ents = [];
const RUMOR_A = ['They say','My mother\'s mother swore','A wire-trader from the lower decks told me','The old ones whisper','I heard it in the pipes:','Someone scratched it into the stair:','A mender dropped a plate once, and on it'];
const RUMOR_B = ['there is a window','there is an opening','the ceiling ends','there is a floor with no roof above it','the walls simply stop','there is light that nobody built','you can see something that is not the city'];
const RUMOR_C = ['eleven thousand floors up','past the drowned stair','beyond the third chasm','where the girders sing at night','above the salt foundry','behind the wall that breathes','at the top of the long shaft','where the menders never go'];
const RUMOR_D = ['',' Nobody came back to say.',' I never went.',' It moves when you get close.',' Maybe it is a story for children.',' Go up. Always up.',' My brother went. That was before the lamps.'];
const IDLE_LINES = ['Keep your lamp low. The menders notice light.','Do not break the walls. The city remembers.','We trade wire for water here.','You walk like you have somewhere to be.','The floor below us fell in my grandmother\'s time. We just moved up.','Rustmites in the vents again. Keep moving.','Nobody draws maps. The city does not stay drawn.','Sit. Nobody is in a hurry here. Where would we go?'];
const pick = a => a[Math.floor(Math.random()*a.length)];
const claimed = h => h.mender && !h.mender.dead && !h.mender.hostile && ents.indexOf(h.mender) >= 0;
function releaseClaim(e){ if (e.hole && e.hole.mender === e) e.hole.mender = null; e.hole = null; }
function rumorLine(){ return pick(RUMOR_A)+' '+pick(RUMOR_B)+' '+pick(RUMOR_C)+'.'+pick(RUMOR_D); }

function spawnEnt(type, x,y,z, extra){ const e = Object.assign({type,x,y,z,vx:0,vy:0,vz:0,t:Math.random()*10,hp:30,dead:false,rad:0.8,yaw:Math.random()*6.28}, extra||{}); ents.push(e); return e; }
function damageEnt(e, dmg, sx,sy,sz){
  if (e.type==='hauler'||e.type==='worm'||e.dead) return;
  e.hp -= dmg; e.hitT = 0.15;
  if (e.type==='mender'){ e.hostile = true; releaseClaim(e); disturbance = Math.min(100, disturbance + 6); }
  if (e.type==='settler'){ e.flee = 8; disturbance = Math.min(100, disturbance + 10); showSub('THEY SCATTER FROM YOU'); }
  if (e.hp <= 0){
    e.dead = true;
    const col = e.type==='mender' ? 2 : 0;
    for (let i=0;i<24;i++) parts.push({x:e.x,y:e.y,z:e.z,vx:rand(-5,5),vy:rand(0,7),vz:rand(-5,5),s:rand(0.04,0.14),life:rand(1.5,4),em:col?(Math.random()<0.5?2:0):(Math.random()<0.15?1:0),spin:rand(-9,9),a:0});
    if (e.type==='censor'){ disturbance = Math.max(0, disturbance - 45); showSub('THE CENSOR COLLAPSES INTO STATIC'); }
    sNoise(0.5, 700, 0.35);
  }
}
function randomSurfaceNear(cx,cy,cz, rmin, rmax){
  for (let i=0;i<8;i++){
    let dx=rand(-1,1), dy=rand(-0.8,0.5), dz=rand(-1,1); const l=Math.hypot(dx,dy,dz)||1; dx/=l; dy/=l; dz/=l;
    const t = raycast(cx,cy,cz,dx,dy,dz,rmax);
    if (t > rmin && t < rmax) return [cx+dx*(t-0.4), cy+dy*(t-0.4), cz+dz*(t-0.4)];
  }
  return null;
}
function freePointNear(cx,cy,cz, r){
  for (let i=0;i<6;i++){
    let dx=rand(-1,1), dy=rand(-0.3,0.6), dz=rand(-1,1); const l=Math.hypot(dx,dy,dz)||1; dx/=l; dy/=l; dz/=l;
    const t = raycast(cx,cy,cz,dx,dy,dz,r); const tt = t<0 ? r : t-3;
    if (tt > 8) return [cx+dx*tt, cy+dy*tt, cz+dz*tt];
  }
  return [cx, cy+20, cz];
}
let spawnT = 0, groanT = 15, architectT = 30;
function curCell(){ return [Math.floor(P.x/MX), Math.floor(P.y/MY), Math.floor(P.z/MZ)]; }
function spawner(dt){
  spawnT -= dt; if (spawnT > 0) return; spawnT = 0.5;
  const [cx,cy,cz] = curCell(); const type = W.megaType(cx,cy,cz)|0;
  const count = t => ents.reduce((n,e)=>n+(e.type===t&&!e.dead?1:0),0);
  for (const e of ents){ const d = Math.hypot(e.x-P.x,e.y-P.y,e.z-P.z); const lim = (e.type==='hauler'||e.type==='worm') ? 1400 : (e.type==='mender' ? 230 : 130); if (d > lim) e.dead = true; }
  for (const e of ents) if (e.dead && e.type==='mender') releaseClaim(e);
  // rustmites
  const miteRate = 0.14;
  if (count('mite') < 10 && Math.random() < miteRate){
    const p = randomSurfaceNear(P.x,P.y+1,P.z, 18, 45);
    if (p){ const n = Math.floor(rand(2,5)); for (let i=0;i<n;i++) spawnEnt('mite', p[0]+rand(-1,1), p[1]+rand(-0.5,0.5), p[2]+rand(-1,1), {hp:22, rad:0.55, n:[0,1,0]}); }
  }
  // menders come for damage
  const unmended = holes.filter(h => !claimed(h) && h.r > 0.6 && Math.hypot(h.x-P.x,h.y-P.y,h.z-P.z) < 160 && now - h.t0 > 2);
  if (unmended.length && count('mender') < 6){
    const p = freePointNear(P.x,P.y+2,P.z, 70);
    const m = spawnEnt('mender', p[0],p[1],p[2], {hp:45, rad:0.9, hostile: disturbance > 60});
    m.hole = unmended[0]; unmended[0].mender = m;
  }
  if (disturbance > 60) for (const e of ents) if (e.type==='mender' && !e.hostile){ e.hostile = true; releaseClaim(e); }
  // censors when the city is truly disturbed
  if (disturbance >= 90 && count('censor') < 2 && Math.random() < 0.4){
    const bx = P.x - cam.f[0]*rand(25,40) + rand(-8,8), bz = P.z - cam.f[2]*rand(25,40) + rand(-8,8);
    spawnEnt('censor', bx, P.y+rand(0,4), bz, {hp:160, rad:1.3, hitY:1.8, fade:0});
    showSub('SOMETHING TALL IS WATCHING');
    sNoise(2.5, 3000, 0.25, 'bandpass', 4);
  }
  // settlers keep to their huddled settlements
  let nearS = null; for (const q of CITY.settlements){ if (Math.hypot(q[0]-P.x, q[1]-P.y, q[2]-P.z) < 140){ nearS = q; break; } }
  if (nearS && count('settler') < 6 && Math.random() < 0.5){
    const x = nearS[0] + rand(-18,18), z = nearS[2] + rand(-18,18), y = nearS[1] + 6;
    const t = raycast(x,y,z,0,-1,0,14);
    if (t > 0){ const fy = y-t; const n = normalAt(x,fy+0.05,z); if (n[1] > 0.85 && sdScene(x,fy+1.0,z) > 0.6 && Math.hypot(x-P.x,z-P.z) > 8) spawnEnt('settler', x, fy, z, {hp:30, rad:0.7, hitY:0.75, line:null, flee:0}); }
  }
  const chm = CITY.chamberAt(P.x, P.y, P.z);
  if (chm && Math.max(chm.w, chm.h) > 450 && count('worm') < 1 && Math.random() < 0.03){
    const ang = rand(0,6.28), dd = rand(120, Math.max(160, Math.min(chm.w, chm.d)*0.45));
    const wx = chm.c[0] + Math.cos(ang)*dd*0.5, wz = chm.c[2] + Math.sin(ang)*dd*0.5, wy = clamp(P.y + rand(-60, 80), chm.floor + 40, chm.ceil - 40);
    if (sdScene(wx, wy, wz) > 20){ const w = spawnEnt('worm', wx, wy, wz, {hdg: ang + Math.PI*rand(0.6,1.4), seg:[], life:150, size:rand(2.5,5)}); for (let i=0;i<30;i++) w.seg.push([w.x,w.y,w.z]); }
  }
  for (let i=ents.length-1;i>=0;i--) if (ents[i].dead) ents.splice(i,1);
}
function canSee(e){
  const dx=e.x-cam.x, dy=e.y+1.5-cam.y, dz=e.z-cam.z; const d=Math.hypot(dx,dy,dz);
  if ((dx*cam.f[0]+dy*cam.f[1]+dz*cam.f[2])/d < 0.72) return false;
  return true;
}
function updateEnts(dt){
  const pc = [P.x, P.y+1.0, P.z];
  let staticAmt = 0;
  for (const e of ents){
    if (e.dead) continue;
    e.t += dt; e.hitT = Math.max(0,(e.hitT||0)-dt);
    const dx = pc[0]-e.x, dy = pc[1]-e.y, dz = pc[2]-e.z; const dp = Math.hypot(dx,dy,dz) || 1e-4;
    if (e.type === 'mite'){
      e.cd = Math.max(0,(e.cd||0)-dt);
      if (!e.air){
        const d = sdScene(e.x,e.y,e.z);
        if (d > 1.0 || matJ < 0){ e.air = true; }
        else {
          const n = normalAt(e.x,e.y,e.z,0.05);
          let tx, ty, tz, sp;
          if (dp < 32 && !P.dead){ tx=dx; ty=dy; tz=dz; sp = 6.2; }
          else { if (!e.wd || Math.random()<0.01) e.wd=[rand(-1,1),rand(-1,1),rand(-1,1)]; tx=e.wd[0]; ty=e.wd[1]; tz=e.wd[2]; sp=1.4; }
          const dn = tx*n[0]+ty*n[1]+tz*n[2]; tx-=n[0]*dn; ty-=n[1]*dn; tz-=n[2]*dn; const tl=Math.hypot(tx,ty,tz)||1;
          e.fx=tx/tl; e.fy=ty/tl; e.fz=tz/tl; e.n=[n[0],n[1],n[2]];
          e.x += e.fx*sp*dt; e.y += e.fy*sp*dt; e.z += e.fz*sp*dt;
          const d2 = sdScene(e.x,e.y,e.z); const n2 = normalAt(e.x,e.y,e.z,0.05);
          e.x -= n2[0]*(d2-0.28); e.y -= n2[1]*(d2-0.28); e.z -= n2[2]*(d2-0.28);
          e.moving = sp;
          if (dp < 5.5 && dp > 1.6 && e.cd <= 0 && Math.random() < dt*1.5){ e.air = true; e.vx = dx/dp*9; e.vy = dy/dp*9+3.5; e.vz = dz/dp*9; e.cd = 1.2; sNoise(0.1, 2600, 0.08, 'bandpass', 5); }
        }
      } else {
        e.vy -= 20*dt; e.x += e.vx*dt; e.y += e.vy*dt; e.z += e.vz*dt;
        if (sdScene(e.x,e.y,e.z) < 0.3){ e.air = false; e.vx=e.vy=e.vz=0; }
      }
      if (dp < 1.3 && e.cd <= 0.6 && !P.dead){ hurtPlayer(7, -dx/dp*2, 1, -dz/dp*2); e.cd = 1.1; sNoise(0.08, 3000, 0.12, 'bandpass', 4); }
    }
    else if (e.type === 'mender'){
      let gx, gy, gz;
      e.beam = null;
      if (e.hostile && disturbance < 25) e.hostile = false;
      if (e.hostile){
        const a = e.t*0.6 + e.yaw;
        gx = pc[0] + Math.cos(a)*13; gy = pc[1] + 5 + Math.sin(e.t*1.3)*2; gz = pc[2] + Math.sin(a)*13;
        e.fireT = (e.fireT||rand(1,2)) - dt;
        if (e.fireT <= 0 && dp < 60 && !P.dead){ e.fireT = rand(1.8,2.8); projs.push({x:e.x,y:e.y,z:e.z,dx:dx/dp,dy:dy/dp,dz:dz/dp,speed:26,life:4,owner:'m',dmg:9}); sTone(1400, 700, 0.25, 0.08, 'triangle'); }
      } else {
        const h = e.hole;
        if (!h || holes.indexOf(h) < 0){
          const cand = holes.filter(q => !claimed(q) && q.r > 0.6 && Math.hypot(q.x-e.x,q.y-e.y,q.z-e.z) < 200);
          if (cand.length){ e.hole = cand[0]; cand[0].mender = e; } else { e.hole = null; }
        }
        if (e.hole){
          const q = e.hole; let ox=e.x-q.x, oy=e.y-q.y, oz=e.z-q.z; const ol=Math.hypot(ox,oy,oz)||1;
          gx = q.x + ox/ol*(q.r+3); gy = q.y + oy/ol*(q.r+3); gz = q.z + oz/ol*(q.r+3);
          if (ol < q.r + 7){
            const pin = segDist(P.x, P.y+1, P.z, q) < q.r + 0.7;
            if (!pin){ q.r -= dt*(0.35 + q.r0*0.05)/(1 + q.half/150); e.beam = [q.x,q.y,q.z]; if (Math.random()<dt*4) sTone(rand(900,1600), rand(600,900), 0.4, 0.025, 'sine'); }
            if (q.r < 0.45){ holes.splice(holes.indexOf(q),1); e.hole = null; }
          }
        } else { e.idle = (e.idle||0)+dt; gx = e.x; gy = e.y + 4; gz = e.z; if (e.idle > 12) e.dead = true; }
      }
      let vx = gx-e.x, vy = gy-e.y, vz = gz-e.z; const vl = Math.hypot(vx,vy,vz); const sp = Math.min(9, vl*1.2);
      if (vl > 0.01){ e.x += vx/vl*sp*dt; e.y += vy/vl*sp*dt; e.z += vz/vl*sp*dt; }
      e.yaw += dt*0.8;
    }
    else if (e.type === 'censor'){
      if (disturbance < 30){ e.fade = (e.fade||0) + dt; if (e.fade > 2) e.dead = true; }
      const seen = canSee(e);
      if (!seen && !P.dead){
        const sp = 10; e.x += dx/dp*sp*dt; e.y += (dy-1.0)/dp*sp*dt; e.z += dz/dp*sp*dt;
      } else if (seen && Math.random()<dt*0.3){ sNoise(0.4, 4000, 0.06, 'bandpass', 6); }
      e.yaw = Math.atan2(dx, dz);
      e.cd = Math.max(0,(e.cd||0)-dt);
      if (dp < 1.9 && e.cd <= 0 && !P.dead){ hurtPlayer(28, dx/dp*-9, 5, dz/dp*-9); e.cd = 1.5; const a = rand(0,6.28); e.x = P.x + Math.cos(a)*30; e.z = P.z + Math.sin(a)*30; sNoise(0.5, 200, 0.6); }
      staticAmt = Math.max(staticAmt, clamp(1 - dp/30, 0, 1)*(seen?0.9:0.5));
    }
    else if (e.type === 'settler'){
      e.flee = Math.max(0, (e.flee||0)-dt);
      if (disturbance > 60) e.flee = Math.max(e.flee, 2);
      const hd = Math.hypot(dx,dz) || 1e-4;
      if (e.flee > 0){
        const sx = -dx/hd, sz = -dz/hd; const nx = e.x + sx*4.5*dt, nz = e.z + sz*4.5*dt;
        const t = raycast(nx, e.y+1.0, nz, 0,-1,0, 1.6);
        if (t > 0 && sdScene(nx, e.y+1.0, nz) > 0.4){ e.x = nx; e.z = nz; e.y = e.y + 1.0 - t; e.walk = (e.walk||0)+dt*8; }
        e.yaw = Math.atan2(sx, sz);
      } else {
        if (hd < 9) e.yaw += ((Math.atan2(dx,dz) - e.yaw + 9*Math.PI) % (2*Math.PI) - Math.PI)*Math.min(1,dt*3);
        if (hd < 4 && !P.dead){ if (!e.line) e.line = Math.random() < 0.6 ? rumorLine() : pick(IDLE_LINES); speak(e.line); }
        if (hd > 10) e.line = null;
      }
    }
    else if (e.type === 'hauler'){
      e.x += e.vx*dt; e.y += e.vy*dt; e.z += e.vz*dt; e.life -= dt; if (e.life < 0) e.dead = true;
    }
    else if (e.type === 'worm'){
      e.hdg += Math.sin(e.t*0.21)*0.25*dt; const sp = 7;
      e.x += Math.sin(e.hdg)*sp*dt; e.z += Math.cos(e.hdg)*sp*dt; e.y += Math.sin(e.t*0.37)*2.5*dt;
      e.trail = (e.trail||0) + sp*dt;
      if (e.trail > e.size*0.9){ e.trail = 0; e.seg.unshift([e.x,e.y,e.z]); e.seg.length = 30; }
      e.life -= dt; if (e.life < 0) e.dead = true;
    }
  }
  return staticAmt;
}

// ======================= drawing entities =======================
const COAT = [0.13,0.125,0.13], COAT2 = [0.09,0.088,0.095], DARK = [0.07,0.07,0.075], METAL = [0.33,0.34,0.36], SKIN = [0.2,0.19,0.19], SCARF = [0.42,0.09,0.06], HOOD = [0.11,0.105,0.11];
function drawPlayer(){
  if (P.dead && P.deadT > 1.2) return;
  const root = [P.x, P.y, P.z]; let R0 = rotY(P.yaw);
  const hs = P.speed;
  const m = P.mode, climbing = m === 'climb', air = m === 'air', wr = m === 'wallrun', vault = m === 'vault';
  const hooked = P.hook.state === 'attached';
  const ph = P.walkPh;
  const run = (m === 'ground' && !P.slide) ? Math.min(1, hs/7) : (wr ? 1 : 0);
  let lean = m === 'ground' ? Math.min(0.42, hs*0.035) : (wr ? 0.25 : 0.05);
  if (P.slide) lean = -0.5;
  if (vault) lean = 0.5*P.vaultPose;
  if (wr) R0 = mul(R0, rotZ(-0.45*P.wrSide));
  const hipY = P.slide ? 0.52 : (P.crouch ? 0.72 : 1.08 + Math.abs(Math.sin(ph))*0.05*run - P.landT*0.6);
  const pelvis = at(root, R0, 0, hipY, 0);
  const Rt = mul(R0, rotX(lean));
  box(pelvis, Rt, 0.15, 0.1, 0.11, ...DARK);
  const chest = at(pelvis, Rt, 0, 0.38, 0);
  box(chest, Rt, 0.19, 0.27, 0.12, ...COAT);
  box(at(chest, Rt, 0, 0.12, 0.125), Rt, 0.11, 0.1, 0.01, 0.2,0.2,0.21);
  // long coat: two split tails, each in two hinged panels, flaring with speed
  const flare = clamp(0.12 + hs*0.055 + (air ? 0.45 : 0) + (wr ? 0.3 : 0) + (P.slide ? 0.9 : 0), 0, 1.45);
  for (const sd of [1,-1]){
    const flut = Math.sin(now*9 + sd*1.3)*0.08*Math.min(1, hs/5) + Math.sin(now*2.1+sd)*0.03;
    const j = at(pelvis, Rt, sd*0.09, 0.02, -0.06);
    const R1 = mul(Rt, mul(rotX(flare*0.75 + flut), rotZ(sd*0.06)));
    const e1 = limb(j, R1, 0.1, 0.25, 0.018, ...COAT);
    limb(e1, mul(R1, rotX(flare*0.35 + flut*2)), 0.1, 0.22, 0.016, ...COAT2);
  }
  // hood, mask, visor slit
  const head = at(chest, Rt, 0, 0.43, 0.02);
  box(head, Rt, 0.13, 0.15, 0.14, ...HOOD);
  box(at(head, Rt, 0, -0.02, 0.14), Rt, 0.105, 0.11, 0.012, 0.16,0.16,0.17);
  box(at(head, Rt, 0, 0.0, 0.153), Rt, 0.085, 0.016, 0.006, 0.35, 1.0, 0.55, 1.4);
  box(at(head, Rt, 0, 0.12, -0.05), Rt, 0.15, 0.06, 0.16, ...HOOD);
  // scarf trailing in the wind (simple chain that lags behind)
  const neck = at(chest, Rt, 0, 0.27, -0.08);
  if (!P.scarf.length) for (let i=0;i<7;i++) P.scarf.push(neck.slice());
  P.scarf[0] = neck;
  for (let i=1;i<P.scarf.length;i++){
    const p = P.scarf[i], q = P.scarf[i-1];
    p[1] -= 0.012; p[0] += Math.sin(now*7+i)*0.004; p[2] += Math.cos(now*6.3+i*1.7)*0.004;
    let dx = p[0]-q[0], dy = p[1]-q[1], dz = p[2]-q[2]; const l = Math.hypot(dx,dy,dz)||1e-4; const L = 0.17;
    p[0] = q[0]+dx/l*L; p[1] = q[1]+dy/l*L; p[2] = q[2]+dz/l*L;
    const Rs = basisUpFwd([dx/l,dy/l,dz/l], [0,1,0]);
    box([q[0]+dx/l*L*0.5, q[1]+dy/l*L*0.5, q[2]+dz/l*L*0.5], Rs, 0.07 - i*0.006, L*0.55, 0.012, ...SCARF, 0.35);
  }
  // survey pack + lantern mast
  box(at(chest, Rt, 0, 0.04, -0.19), Rt, 0.15, 0.27, 0.07, ...METAL);
  box(at(chest, Rt, 0.1, 0.52, -0.21), Rt, 0.016, 0.32, 0.016, ...DARK);
  const lantern = at(chest, Rt, 0.1, 0.87, -0.21);
  box(lantern, Rt, 0.045, 0.06, 0.045, 1.0, 0.72, 0.38, 0.9);
  lampPos = lantern;
  // arms
  const aiming = P.charging || P.aimT > 0.6;
  const pk = P.punchT > 0 ? Math.sin((1 - P.punchT/0.34)*Math.PI) : 0;
  let swL = -Math.sin(ph)*0.8*run, swR = Math.sin(ph)*0.8*run, bL = -0.35-0.5*run, bR = -0.35-0.5*run;
  let spreadL = 0.08, spreadR = 0.08;
  if (air){ swL = -0.6 + Math.sin(now*3)*0.1; swR = -0.4; bL = -0.9; bR = -0.9; spreadL = 0.5; spreadR = 0.5; }
  if (P.slide){ swL = -0.4; swR = 0.6; bL = -0.3; bR = -0.2; spreadL = 0.7; spreadR = 0.2; }
  if (climbing){ const c = P.climbPh; swL = -2.7 + Math.sin(c)*0.5; swR = -2.7 - Math.sin(c)*0.5; bL = -0.35; bR = -0.35; spreadL = spreadR = 0.15; }
  if (vault){ swL = -1.2; swR = -1.2; bL = -0.2; bR = -0.2; spreadL = spreadR = 0.25; }
  if (aiming){ swR = -1.55 + (P.aimT>0.9 ? 0.3 : 0); bR = 0; spreadR = 0; }
  if (pk > 0){ swR = -1.55*pk - (1-pk)*0.2; bR = -0.2*(1-pk); spreadR = 0; }
  const shL = at(chest, Rt, 0.26, 0.2, 0), shR = at(chest, Rt, -0.26, 0.2, 0);
  let RL = mul(Rt, mul(rotZ(spreadL), rotX(swL)));
  if (hooked || P.hook.state === 'fly'){
    const H = P.hook; const tx = H.state==='attached' ? H.ax : H.ax, ty = H.ay, tz = H.az;
    let dx = tx-shL[0], dy = ty-shL[1], dz = tz-shL[2]; const l = Math.hypot(dx,dy,dz)||1;
    RL = basisUpFwd([-dx/l,-dy/l,-dz/l], [0,1,0]); bL = 0;
  }
  const RR = mul(Rt, mul(rotZ(-spreadR), rotX(swR)));
  const eL = limb(shL, RL, 0.055, 0.16, 0.055, ...COAT);
  const hL = limb(eL, mul(RL, rotX(bL)), 0.048, 0.15, 0.048, ...SKIN);
  handL = hL;
  const eR = limb(shR, RR, 0.055, 0.16, 0.055, ...COAT);
  const RF = mul(RR, rotX(bR));
  box(at(eR, RF, 0, -0.17, 0.02), RF, 0.085, 0.21, 0.095, ...METAL);
  box(at(eR, RF, 0, -0.42, 0.02), RF, 0.06, 0.06, 0.06, ...DARK);
  const glow = P.charging ? P.charge : (P.fireCD > 0 ? 0 : 0.15);
  box(at(eR, RF, 0, -0.16, 0.1), RF, 0.035, 0.15, 0.01, 1.0, 0.45+0.3*glow, 0.15, 0.3 + glow*2.2);
  // legs
  let lgL = Math.sin(ph)*0.95*run, lgR = -Math.sin(ph)*0.95*run, knL = Math.max(0, -Math.cos(ph))*1.1*run + 0.05, knR = Math.max(0, Math.cos(ph))*1.1*run + 0.05;
  if (air){ lgL = -0.7; lgR = 0.25; knL = 1.2; knR = 0.5; }
  if (P.slide){ lgL = -1.45; lgR = -0.9; knL = 0.1; knR = 1.3; }
  if (P.crouch){ lgL = -1.1 + Math.sin(ph)*0.3; lgR = -1.1 - Math.sin(ph)*0.3; knL = 1.8; knR = 1.8; }
  if (climbing){ const c = P.climbPh; lgL = -0.6 - Math.sin(c)*0.5; lgR = -0.6 + Math.sin(c)*0.5; knL = 1.2; knR = 1.2; }
  if (vault){ lgL = -1.4; lgR = -0.3; knL = 1.6; knR = 0.9; }
  const hipL = at(pelvis, Rt, 0.09, -0.06, 0), hipR = at(pelvis, Rt, -0.09, -0.06, 0);
  const RLL = mul(R0, rotX(-lgL)), RLR = mul(R0, rotX(-lgR));
  const kL = limb(hipL, RLL, 0.07, 0.26, 0.075, ...DARK);
  const RkL = mul(RLL, rotX(knL)); const fL = limb(kL, RkL, 0.06, 0.25, 0.065, ...DARK);
  box(at(fL, RkL, 0, -0.03, 0.05), RkL, 0.065, 0.05, 0.12, ...METAL);
  const kR = limb(hipR, RLR, 0.07, 0.26, 0.075, ...DARK);
  const RkR = mul(RLR, rotX(knR)); const fR = limb(kR, RkR, 0.06, 0.25, 0.065, ...DARK);
  box(at(fR, RkR, 0, -0.03, 0.05), RkR, 0.065, 0.05, 0.12, ...METAL);
  // grappling line
  const H = P.hook;
  if (H.state !== 'idle'){
    const hp = handL || handPos();
    let ex, ey, ez;
    if (H.state === 'attached'){ ex = H.ax; ey = H.ay; ez = H.az; }
    else { const k = Math.min(1, H.prog/Math.max(H.dist, 0.01)); ex = hp[0]+(H.ax-hp[0])*k; ey = hp[1]+(H.ay-hp[1])*k; ez = hp[2]+(H.az-hp[2])*k; }
    let dx = ex-hp[0], dy = ey-hp[1], dz = ez-hp[2]; const l = Math.hypot(dx,dy,dz)||1e-4;
    const segs = Math.min(16, Math.max(2, Math.floor(l/6)));
    const sag = H.state === 'attached' ? 0 : 0.0;
    for (let i=0;i<segs;i++){
      const a0 = i/segs, a1 = (i+1)/segs;
      const p0 = [hp[0]+dx*a0, hp[1]+dy*a0 - Math.sin(a0*Math.PI)*sag, hp[2]+dz*a0];
      const p1 = [hp[0]+dx*a1, hp[1]+dy*a1 - Math.sin(a1*Math.PI)*sag, hp[2]+dz*a1];
      const sx = p1[0]-p0[0], sy = p1[1]-p0[1], sz = p1[2]-p0[2]; const sl = Math.hypot(sx,sy,sz)||1e-4;
      box([(p0[0]+p1[0])/2,(p0[1]+p1[1])/2,(p0[2]+p1[2])/2], basisUpFwd([sx/sl,sy/sl,sz/sl],[0,1,0]), 0.022, sl*0.5, 0.022, 0.75,0.7,0.62, 0.5);
    }
    box([ex,ey,ez], basisUpFwd([dx/l,dy/l,dz/l],[0,1,0]), 0.09, 0.16, 0.09, 0.9,0.5,0.2, 1.5);
  }
}
let handL = null;
const vm = { swayX:0, swayY:0, kick:0, ph:0 };
function vpos(x, y, z){ return [cam.x + cam.r[0]*x + cam.u[0]*y + cam.f[0]*z, cam.y + cam.r[1]*x + cam.u[1]*y + cam.f[1]*z, cam.z + cam.r[2]*x + cam.u[2]*y + cam.f[2]*z]; }
function vbox(c, X, Y, Z, hx, hy, hz, col, e){ box(c, [X[0],X[1],X[2], Y[0],Y[1],Y[2], Z[0],Z[1],Z[2]], hx, hy, hz, col[0], col[1], col[2], e||0); }
function seg(a, b, w, col, e){
  const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2]; const l=Math.hypot(dx,dy,dz)||1e-4;
  box([(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2], basisUpFwd([dx/l,dy/l,dz/l], cam.f), w, l/2, w, col[0], col[1], col[2], e||0);
}
function drawViewmodel(dt){
  if (P.dead) return;
  vm.kick = Math.max(0, vm.kick - dt*4);
  const sp = P.speed;
  const bk = P.mode === 'ground' && !P.slide ? Math.min(1, sp/8) : (P.mode === 'wallrun' ? 0.8 : 0);
  const bx = Math.cos(P.walkPh)*0.022*bk + vm.swayX, by = -Math.abs(Math.sin(P.walkPh))*0.018*bk + vm.swayY - P.landT*0.25;
  const R_ = cam.r, U_ = cam.u, F_ = cam.f;
  // ---- right arm + the Cutter
  const k = vm.kick;
  const pk = P.punchT > 0 ? Math.sin((1 - P.punchT/0.34)*Math.PI) : 0;
  let cy = -0.3 + by + (P.mode === 'climb' ? -0.25 : 0) - (P.mode==='vault' ? 0.15 : 0);
  const cx = 0.3 + bx, cz = 0.62 - k*0.13;
  const gunC = vpos(cx, cy + k*0.03, cz);
  // gun axis pitched up slightly on recoil
  const pitch = k*0.25;
  const GF = [F_[0]*Math.cos(pitch) + U_[0]*Math.sin(pitch), F_[1]*Math.cos(pitch) + U_[1]*Math.sin(pitch), F_[2]*Math.cos(pitch) + U_[2]*Math.sin(pitch)];
  const GU = [U_[0]*Math.cos(pitch) - F_[0]*Math.sin(pitch), U_[1]*Math.cos(pitch) - F_[1]*Math.sin(pitch), U_[2]*Math.cos(pitch) - F_[2]*Math.sin(pitch)];
  const at3 = (c, x, y, z) => [c[0]+R_[0]*x+GU[0]*y+GF[0]*z, c[1]+R_[1]*x+GU[1]*y+GF[1]*z, c[2]+R_[2]*x+GU[2]*y+GF[2]*z];
  vbox(gunC, R_, GU, GF, 0.05, 0.058, 0.22, [0.33,0.34,0.36]);
  vbox(at3(gunC, 0, 0.0, 0.25), R_, GU, GF, 0.04, 0.045, 0.035, [0.1,0.1,0.11]);
  vbox(at3(gunC, 0, 0.066, -0.02), R_, GU, GF, 0.028, 0.01, 0.17, [0.16,0.16,0.17]);
  vbox(at3(gunC, -0.052, 0.0, 0.02), R_, GU, GF, 0.004, 0.02, 0.15, [1.0, 0.45, 0.15], P.charging ? 0.4 + P.charge*2.6 : (P.fireCD > 0 ? 0.05 : 0.22));
  vbox(at3(gunC, 0.0, -0.085, -0.08), R_, GU, GF, 0.045, 0.02, 0.1, [0.2,0.2,0.21]);
  if (P.charging){ const g = P.charge; vbox(at3(gunC, 0, 0, 0.29), R_, GU, GF, 0.012+g*0.022, 0.012+g*0.022, 0.006, [1,0.55,0.25], 0.8+g*1.6); }
  const sleeveR = vpos(0.32 + bx, -0.42 + by, 0.12);
  seg(sleeveR, at3(gunC, 0.0, -0.01, -0.22), 0.06, [0.12,0.12,0.13]);
  // ---- left arm: grapple / climb / wallrun / punch
  let hand = null;
  const H = P.hook;
  const shL = vpos(-0.3 + bx, -0.38 + by, 0.08);
  if (H.state === 'attached' || H.state === 'fly' || H.state === 'miss'){
    let tx, ty, tz;
    if (H.state === 'attached'){ tx = H.ax; ty = H.ay; tz = H.az; }
    else { tx = H.ax; ty = H.ay; tz = H.az; }
    const dxh = tx - shL[0], dyh = ty - shL[1], dzh = tz - shL[2]; const l = Math.hypot(dxh,dyh,dzh)||1;
    hand = [shL[0] + dxh/l*0.48, shL[1] + dyh/l*0.48, shL[2] + dzh/l*0.48];
  } else if (P.mode === 'climb'){
    const c = P.climbPh;
    hand = vpos(-0.2, 0.05 + Math.sin(c)*0.12, 0.45);
    const hand2 = vpos(0.05, 0.05 - Math.sin(c)*0.12, 0.45);
    seg(vpos(0.28, -0.4, 0.1), hand2, 0.055, [0.12,0.12,0.13]); vbox(hand2, R_, U_, F_, 0.05, 0.06, 0.03, [0.2,0.19,0.19]);
  } else if (P.mode === 'wallrun' && P.wr && P.wr.n){
    const s2 = P.wr.n[0]*cam.rFlat[0] + P.wr.n[2]*cam.rFlat[2];
    if (s2 > 0) hand = vpos(-0.48, -0.08 + Math.sin(P.walkPh)*0.04, 0.35);
  } else if (pk > 0){
    hand = vpos(-0.12, -0.12, 0.25 + pk*0.42);
  } else if (P.mode === 'vault'){
    hand = vpos(-0.18, -0.3, 0.45);
  }
  if (hand){
    seg(shL, hand, 0.055, [0.12,0.12,0.13]);
    vbox(hand, R_, U_, F_, 0.05, 0.055, 0.045, [0.2,0.19,0.19]);
  }
  handL = hand || vpos(-0.3, -0.45, 0.2);
  // lantern: shoulder-mounted, up and behind left
  { let k2 = 1.0; let lp = vpos(-0.42, 0.12, -0.15); for (let i=0;i<4 && sdScene(lp[0],lp[1],lp[2]) < 0.15;i++){ k2 *= 0.5; lp = vpos(-0.42*k2, 0.12*k2, -0.15*k2); } lampPos = lp; }
}
function drawRope(){
  const H = P.hook;
  if (H.state !== 'idle'){
    const hp = handL || handPos();
    let ex, ey, ez;
    if (H.state === 'attached'){ ex = H.ax; ey = H.ay; ez = H.az; }
    else { const kk = Math.min(1, H.prog/Math.max(H.dist, 0.01)); ex = hp[0]+(H.ax-hp[0])*kk; ey = hp[1]+(H.ay-hp[1])*kk; ez = hp[2]+(H.az-hp[2])*kk; }
    seg(hp, [ex,ey,ez], 0.018, [0.8,0.75,0.65], 0.6);
    box([ex,ey,ez], I3, 0.12, 0.12, 0.12, 0.9,0.5,0.2, 1.5);
  }

}
let nWorldBox = 0;
function drawBeams(dt){
  for (const b of beams){
    b.t += dt; if (b.t > b.life){ b.dead = true; continue; }
    const f = 1 - b.t/b.life;
    const dx=b.bx-b.ax, dy=b.by-b.ay, dz=b.bz-b.az; const l=Math.hypot(dx,dy,dz)||1;
    const R = basisUpFwd([dx/l,dy/l,dz/l], [0,1,0]);
    const w = (0.03 + b.r*0.02)*f;
    const s0 = Math.min(l*0.5, 3.0);
    const sx = b.ax + dx/l*s0, sy = b.ay + dy/l*s0, sz = b.az + dz/l*s0;
    const ll = l - s0;
    box([(sx+b.bx)/2,(sy+b.by)/2,(sz+b.bz)/2], R, w, ll/2, w, 1.0, 0.6, 0.3, 2.0*f);
    box([(sx+b.bx)/2,(sy+b.by)/2,(sz+b.bz)/2], R, w*3.0, ll/2, w*3.0, 1.0, 0.45, 0.15, 0.35*f);
  }
  for (let i=beams.length-1;i>=0;i--) if (beams[i].dead) beams.splice(i,1);
}
function drawEnts(){
  for (const e of ents){
    if (e.dead) continue;
    const dd = Math.hypot(e.x-cam.x, e.y-cam.y, e.z-cam.z);
    const flashHit = e.hitT > 0 ? 1.5 : 0;
    if (e.type === 'mite'){
      if (dd > 110) continue;
      const up = e.n || [0,1,0]; const f = [e.fx||1, e.fy||0, e.fz||0];
      const R = basisUpFwd(up, f); const c = [e.x, e.y, e.z];
      box(at(c,R,0,0.02,0), R, 0.28, 0.12, 0.42, 0.24+flashHit*0.3, 0.15, 0.1, flashHit);
      box(at(c,R,0,0.12,-0.1), R, 0.2, 0.06, 0.28, 0.33, 0.21, 0.13);
      box(at(c,R,0,0.04,0.46), R, 0.17, 0.09, 0.12, 0.15,0.1,0.08);
      box(at(c,R,0.08,0.07,0.57), R, 0.03,0.03,0.02, 1,0.15,0.05, 2);
      box(at(c,R,-0.08,0.07,0.57), R, 0.03,0.03,0.02, 1,0.15,0.05, 2);
      const mv = e.moving > 2 ? 1 : 0.3;
      for (let i=0;i<6;i++){
        const side = i<3 ? 1 : -1, row = (i%3)-1;
        const a = Math.sin(e.t*22 + i*2.1)*0.5*mv;
        const j = at(c,R, side*0.26, 0.04, row*0.28);
        const RL = mul(R, mul(rotY(a*side), rotZ(side*1.1)));
        limb(j, RL, 0.025, 0.2, 0.025, 0.12,0.09,0.07);
      }
    } else if (e.type === 'mender'){
      const c = [e.x, e.y + Math.sin(e.t*2)*0.15, e.z];
      const R = mul(rotY(e.yaw*2), rotX(0.6)); const R2 = mul(R, rotZ(0.785));
      const hostile = e.hostile;
      const ec = hostile ? [1,0.25,0.2] : [0.45,0.95,1.0];
      box(c, R2, 0.32, 0.32, 0.32, ...ec, 2.2 + flashHit);
      for (let i=0;i<3;i++){
        const a = e.t*1.7 + i*2.094;
        const Ro = mul(rotY(a), rotX(0.4+i*0.3));
        box(at(c, Ro, 0, 0, 0.85), Ro, 0.42, 0.04, 0.18, 0.3,0.32,0.34, 0);
      }
      box(at(c,I3,0,-0.6,0), rotY(e.yaw), 0.04, 0.3, 0.04, 0.2,0.2,0.22);
      if (e.beam){
        const bx = e.beam[0]-c[0], by = e.beam[1]-c[1], bz = e.beam[2]-c[2]; const bl = Math.hypot(bx,by,bz);
        const R3 = basisUpFwd([bx/bl,by/bl,bz/bl], [0,0,1]);
        box([c[0]+bx*0.5, c[1]+by*0.5, c[2]+bz*0.5], R3, 0.03+0.02*Math.sin(now*40), bl*0.5, 0.03, 0.5,1,1, 3);
      }
    } else if (e.type === 'censor'){
      const R = rotY(e.yaw); const flick = Math.random() < 0.15 ? 0.03 : 0; const c = [e.x + (Math.random()-0.5)*flick*5, e.y, e.z];
      const fadeK = e.fade ? Math.max(0, 1 - e.fade/2) : 1;
      if (fadeK <= 0) continue;
      const s = fadeK;
      box(at(c,R,0,1.75,0), R, 0.22*s, 1.05, 0.12*s, 0.02,0.02,0.025, 0);
      box(at(c,R,0,3.0,0), R, 0.17*s, 0.24, 0.14*s, 0.02,0.02,0.02, 0);
      box(at(c,R,0,3.0,0.15), R, 0.12*s, 0.17, 0.01, 0.95,0.95,0.92, 2.0);
      const sw = Math.sin(e.t*1.3)*0.1;
      limb(at(c,R,0.3,2.65,0), mul(R, rotX(sw)), 0.05*s, 0.75, 0.05*s, 0.03,0.03,0.035);
      limb(at(c,R,-0.3,2.65,0), mul(R, rotX(-sw)), 0.05*s, 0.75, 0.05*s, 0.03,0.03,0.035);
      box(at(c,R,0,0.35,0), R, 0.14*s, 0.4, 0.09*s, 0.02,0.02,0.025);
    } else if (e.type === 'settler'){
      if (dd > 120) continue;
      const R = rotY(e.yaw); const c = [e.x, e.y, e.z];
      const bob = Math.sin(e.t*1.5)*0.02 + (e.flee>0 ? Math.abs(Math.sin(e.walk||0))*0.06 : 0);
      box(at(c,R,0,0.55+bob,0), R, 0.24, 0.55, 0.2, 0.2,0.19,0.18);
      box(at(c,R,0,1.25+bob,0.02), R, 0.15, 0.17, 0.15, 0.17,0.16,0.15);
      box(at(c,R,0,1.24+bob,0.15), R, 0.08, 0.06, 0.01, 0.02,0.02,0.02);
      box(at(c,R,0.28,0.8+bob,0.18), R, 0.05, 0.12, 0.05, 0.2,0.19,0.18);
      box(at(c,R,0.3,0.6+bob,0.24), R, 0.07, 0.09, 0.07, 1.0,0.68,0.3, 1.8);
      box(at(c,R,-0.1,1.0+bob,-0.24), R, 0.18, 0.25, 0.08, 0.27,0.22,0.15);
    } else if (e.type === 'hauler'){
      const s = e.size; const R = e.vy ? rotY(0) : rotY(Math.atan2(e.vx, e.vz)); const c = [e.x,e.y,e.z];
      box(c, R, s*0.5, s*0.35, s, 0.17,0.17,0.18);
      box(at(c,R,0,s*0.38,0), R, s*0.35, s*0.04, s*0.8, 0.12,0.12,0.13);
      for (let i=-2;i<=2;i++){ box(at(c,R,s*0.51,0,i*s*0.35), R, 0.01*s+0.15, s*0.03, s*0.05, 1.0,0.7,0.35, 2.0); box(at(c,R,-s*0.51,0,i*s*0.35), R, 0.01*s+0.15, s*0.03, s*0.05, 1.0,0.7,0.35, 2.0); }
      box(at(c,R,0,-s*0.36,s*0.95), R, s*0.06, s*0.06, s*0.06, 1,0.2,0.1, 2.5*(Math.sin(now*3)>0?1:0.1));
      if (e.vy){ box(at(c,R,0,s*2,0), R, 0.3, s*2, 0.3, 0.1,0.1,0.1); }
    } else if (e.type === 'worm'){
      for (let i=0;i<e.seg.length;i++){
        const p = e.seg[i]; const q = e.seg[Math.min(e.seg.length-1, i+1)];
        let fx = p[0]-q[0], fy = p[1]-q[1], fz = p[2]-q[2]; const fl = Math.hypot(fx,fy,fz); if (fl < 1e-3){ fx=0; fy=0; fz=1; }
        const R = basisUpFwd([0,1,0], [fx,fy,fz]);
        const taper = Math.sin(Math.PI*(i+3)/(e.seg.length+3));
        const s = e.size * (0.4 + 0.8*taper);
        const sw = Math.sin(now*1.5 - i*0.5)*s*0.3;
        const c = at(p, R, sw, 0, 0);
        box(c, R, s*0.9, s*0.75, s*0.55, 0.62,0.6,0.55);
        if (i % 3 === 0) box(at(c,R,0,s*0.76,0), R, s*0.2, s*0.05, s*0.2, 0.6,0.9,0.8, 1.4);
      }
    }
  }
  for (const p of projs){
    if (p.owner === 'p'){ const R = basisUpFwd([p.dx,p.dy,p.dz],[0,1,0]); box([p.x,p.y,p.z], R, 0.12+p.k*0.12, 0.6, 0.12+p.k*0.12, 1.0,0.6,0.25, 3); }
    else box([p.x,p.y,p.z], rotY(now*9), 0.14, 0.14, 0.14, 0.5,1,1, 3);
  }
  for (const q of parts){
    if (Math.abs(q.x-cam.x) + Math.abs(q.y-cam.y) + Math.abs(q.z-cam.z) < 0.9) continue;
    const fade = Math.min(1, q.life);
    const R = mul(rotY(q.a), rotX(q.a*0.7));
    if (q.em === 2) box([q.x,q.y,q.z], R, q.s,q.s,q.s, 0.5,1,1, 2*fade);
    else if (q.em === 1) box([q.x,q.y,q.z], R, q.s,q.s,q.s, 1,0.5,0.15, 2.5*fade);
    else box([q.x,q.y,q.z], R, q.s,q.s*0.8,q.s*1.2, 0.32,0.3,0.28, 0);
  }
  // dust adrift in the lantern light
  for (const d of dust){
    let x = cam.x + ((d.x - cam.x*0.0) % 40), y, z;
    const wx = ((d.x - cam.x) % 40 + 60) % 40 - 20, wy = ((d.y - cam.y + now*0.25) % 24 + 36) % 24 - 12, wz = ((d.z - cam.z) % 40 + 60) % 40 - 20;
    x = cam.x + wx; y = cam.y + wy + Math.sin(now*0.5 + d.p)*0.5; z = cam.z + wz;
    box([x,y,z], I3, 0.018, 0.018, 0.018, 0.9,0.85,0.75, 0.5);
  }
}

// ======================= HUD =======================
let style = 0, quality = 1;
let lampPos = [0,0,0];
let msgT = 0, subT = 0, speakT = 0;
function showMsg(a,b){ $('msgA').textContent = a; $('msgB').textContent = b||''; $('msg').style.opacity = 1; msgT = 4.5; }
function showSub(t){ $('sub').textContent = t; $('sub').style.opacity = 1; subT = 2.5; }
function speak(t){ $('speech').textContent = '“' + t + '”'; $('speech').style.opacity = 1; speakT = 0.4; }
let lastCell = '', districtT = 0;
const signal = { x:0,y:0,z:0 };
function newRumor(first){
  const a = rand(0, 6.28), r = first ? rand(1200, 2200) : rand(1800, 4200);
  signal.x = P.x + Math.cos(a)*r; signal.z = P.z + Math.sin(a)*r; signal.y = P.y + rand(150, 900);
}
function bar(v, n){ const k = Math.round(clamp(v,0,1)*n); return '█'.repeat(k) + '░'.repeat(n-k); }
let hudT = 0;
function updateHUD(dt){
  hudT -= dt;
  const di0 = districtInfo(); const key = di0.key;
  if (key !== lastCell){
    lastCell = key; const di = di0; curDistrict = di;
    $('dA').textContent = 'ARCHITECT // SPACE ' + di.code;
    $('dB').textContent = di.name;
    $('dC').textContent = di.purpose;
    $('dD').textContent = 'LAST REVISED ' + di.age.toLocaleString('en-US') + ' YRS AGO · DEPTH ' + Math.round(P.y) + ' M';
    $('district').style.opacity = 1; districtT = 7;
  }
  districtT -= dt; if (districtT < 0) $('district').style.opacity = 0.0;
  msgT -= dt; if (msgT < 0) $('msg').style.opacity = 0;
  subT -= dt; if (subT < 0) $('sub').style.opacity = 0;
  speakT -= dt; if (speakT < 0) $('speech').style.opacity = 0;
  if (hudT > 0) return; hudT = 0.1;
  $('dmini').textContent = curDistrict ? curDistrict.name : '';
  $('stats').innerHTML = 'YEARS SEARCHING <b>' + String(Math.floor(years)).padStart(4,'0') + '</b><br>RUMORS CHASED <b>' + rumors + '</b><br>LEVEL <b>' + (P.y<0?'-':'') + String(Math.floor(Math.abs(P.y)/4)).padStart(5,'0') + '</b><br>WALKED <b>' + (traveled/1000).toFixed(2) + ' KM</b><br>SKY <b>NOT FOUND</b>';
  const H = P.hook; $('bars').innerHTML = 'VITAL  ' + bar(P.hp/100, 16) + '<br>HOOK   ' + (H.state==='attached' ? 'LINKED' : (H.cd>0 ? bar(1-H.cd/0.7,16) : 'READY')) + '<br>KIT    ' + (P.djump ? '\u25C6 BOOST' : '\u25C7') + '<br>SPEED  ' + Math.hypot(P.vx,P.vy,P.vz).toFixed(1) + ' M/S  ' + P.mode.toUpperCase() + (P.slide?' SLIDE':'') + '<br>CUTTER ' + (P.charging ? bar(P.charge,16) : (P.fireCD>0 ? '░'.repeat(16) : 'READY'));
  $('disturb').innerHTML = 'DISTURBANCE<br>' + bar(disturbance/100, 14) + (disturbance>60?'<br><span style="color:#ff5a3c">MENDERS HOSTILE</span>':'') + (disturbance>=90?'<br><span style="color:#ff5a3c">CENSORS ABROAD</span>':'');
  const dx = signal.x-P.x, dz = signal.z-P.z, dy = signal.y-P.y; const hd = Math.hypot(dx,dz);
  let rel = -(Math.atan2(dx,dz) - cam.yaw); while (rel > Math.PI) rel -= 2*Math.PI; while (rel < -Math.PI) rel += 2*Math.PI;
  const arrows = ['↑','↗','→','↘','↓','↙','←','↖'];
  const ai = ((Math.round(rel/(Math.PI/4)) % 8) + 8) % 8;
  $('signal').innerHTML = 'RUMORED APERTURE ' + arrows[ai] + ' ' + (hd/1000).toFixed(2) + ' KM · ' + (dy>=0?'▲':'▼') + Math.abs(Math.round(dy)) + ' M';
  $('cross').style.transform = 'translate(-50%,-50%) scale(' + (1 + (P.charging ? P.charge*0.8 : 0)) + ')';
  $('cross').style.color = P.charging ? '#ffb070' : '#d8d2c4';
}
let curDistrict = null;

// ======================= spawn location =======================
function findSpawn(){
  const pts = CITY.spawnPts.slice().sort((a,b) => Math.hypot(a[0],a[1],a[2]) - Math.hypot(b[0],b[1],b[2])).slice(0, 60);
  for (let i=0;i<200;i++){
    const p = pts[Math.floor(Math.random()*pts.length)];
    if (!p) break;
    if (sdScene(p[0], p[1]+1.0, p[2]) > 0.6 && sdScene(p[0], p[1]+1.7, p[2]) > 0.55){
      const t = raycast(p[0], p[1]+1.0, p[2], 0, -1, 0, 3);
      if (t >= 0) return [p[0], p[1] + 1.0 - t + 0.05, p[2]];
    }
  }
  return [0, 0, 0];
}
// ======================= render =======================
const holeArr = new Float32Array(128), holeInfo = new Float32Array(128);
const ltA = new Float32Array(96), ltB = new Float32Array(96), ltSel = [];
let fogC = [0.1,0.1,0.1], fogD = 0.0013, fogInit = true, renderDt = 0.016;
function stratumTint(sy){ const h = W.hash3(sy, 0, 0, 777); const h2 = W.fr(h, 3.3), h3 = W.fr(h, 7.1); return [0.85 + 0.35*h2, 0.85 + 0.25*h3, 0.85 + 0.35*(1-h2)]; }
function render(staticAmt){
  // fog/ambient blend by district
  const ck = curDistrict && curDistrict.kind ? curDistrict.kind : 'hall';
  const FT = {hall:[[0.36,0.35,0.33],0.0034], cathedral:[[0.46,0.46,0.47],0.0025], well:[[0.44,0.46,0.5],0.0027], abyss:[[0.5,0.51,0.55],0.0022], rift:[[0.46,0.42,0.37],0.003], titan:[[0.54,0.54,0.55],0.0011], avenue:[[0.3,0.295,0.29],0.003]}[ck] || [[0.38,0.38,0.38],0.003];
  // haze thick enough that a space's own far wall is half-dissolved: every shaft recedes into light above and black below
  const span = curDistrict && curDistrict.span ? curDistrict.span : 300;
  const ft = {c:FT[0], d: clamp(0.5/Math.max(span, 50), 0.0005, 0.004)*0.6 + FT[1]*0.3};
  const kf = fogInit ? 1 : Math.min(1, renderDt*1.2); fogInit = false;
  for (let i=0;i<3;i++) fogC[i] += (ft.c[i]-fogC[i])*kf;
  fogD += (ft.d - fogD)*kf;
  const amb = [fogC[0]*0.55+0.01, fogC[1]*0.55+0.01, fogC[2]*0.55+0.01];
  const VP = viewProj();
  // holes nearest the camera
  const hs = nearHoles.length ? nearHoles.slice(0,32) : [];
  for (let i=0;i<hs.length;i++){ const h=hs[i]; holeArr[i*4]=h.ax; holeArr[i*4+1]=h.ay; holeArr[i*4+2]=h.az; holeArr[i*4+3]=Math.max(0.05,h.r); holeInfo[i*4]=h.bx; holeInfo[i*4+1]=h.by; holeInfo[i*4+2]=h.bz; holeInfo[i*4+3]=Math.max(0, 1-(now-h.t0)/5); }
  const lampCol = P.dead ? [0,0,0] : [1.0*0.95, 0.72*0.95, 0.42*0.95];
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0,0,lowW,lowH);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.depthMask(true);
  const u = progRM.u; gl.useProgram(progRM.p);
  gl.uniform3f(u.uCamPos, cam.x,cam.y,cam.z); gl.uniform3fv(u.uCamF, cam.f); gl.uniform3fv(u.uCamR, cam.r); gl.uniform3fv(u.uCamU, cam.u);
  gl.uniform1f(u.uTanHalf, Math.tan(cam.fov/2)); gl.uniform1f(u.uAspect, lowW/lowH); gl.uniform1f(u.uTime, now);
  gl.uniformMatrix4fv(u.uVP, false, VP);
  gl.uniform4fv(u.uHoles, holeArr); gl.uniform4fv(u.uHoleInfo, holeInfo); gl.uniform1i(u.uHoleCount, hs.length);
  gl.uniform1i(u.uIter, [90,130,180][quality] + 40);
  const SN = CITY.snapshot();
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, TX.prim.tx); gl.uniform1i(u.uPrim, 2);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, TX.chead.tx); gl.uniform1i(u.uCHead, 3);
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, TX.clist.tx); gl.uniform1i(u.uCList, 4);
  gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, TX.hash.tx); gl.uniform1i(u.uHash, 5);
  gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, TX.flist.tx); gl.uniform1i(u.uFList, 6);
  gl.uniform3i(u.uCO, SN.co[0], SN.co[1], SN.co[2]); gl.uniform1i(u.uHashMask, SN.mask); gl.uniform1i(u.uMaxProbe, SN.maxProbe);
  // the nearest light columns
  const LT = CITY.lights; ltSel.length = 0;
  for (const L of LT){ const dxz = Math.hypot(L[0]-cam.x, L[1]-cam.z); const dy = cam.y > L[4] ? cam.y - L[4] : (cam.y < L[5] ? L[5] - cam.y : 0); L.cd = Math.hypot(Math.max(0, dxz - L[2]), dy); if (L.cd < 5500) ltSel.push(L); }
  ltSel.sort((a,b) => a.cd - b.cd); const nl = Math.min(24, ltSel.length);
  for (let i=0;i<nl;i++){ const L = ltSel[i]; ltA[i*4]=L[0]; ltA[i*4+1]=L[1]; ltA[i*4+2]=L[2]; ltA[i*4+3]=L[3]; ltB[i*4]=L[4]; ltB[i*4+1]=L[5]; ltB[i*4+2]=L[6]; ltB[i*4+3]=0; }
  gl.uniform4fv(u.uLtA, ltA); gl.uniform4fv(u.uLtB, ltB); gl.uniform1i(u.uLtN, nl);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform3fv(u.uLampPos, lampPos); gl.uniform3fv(u.uLampCol, lampCol);
  gl.uniform4f(u.uFlash, flash.x,flash.y,flash.z, flash.i); gl.uniform3fv(u.uFlashCol, flash.c);
  gl.uniform1i(u.uSteps, [90,130,180][quality]); gl.uniform1i(u.uShadow, quality>0?1:0); gl.uniform1i(u.uAOn, [3,5,5][quality]);
  const RQ = window.__rq; if (RQ){ if (RQ.steps !== undefined) gl.uniform1i(u.uSteps, RQ.steps); if (RQ.shadow !== undefined) gl.uniform1i(u.uShadow, RQ.shadow); if (RQ.ao !== undefined) gl.uniform1i(u.uAOn, RQ.ao); if (RQ.lt !== undefined) gl.uniform1i(u.uLtN, RQ.lt); if (RQ.holes !== undefined) gl.uniform1i(u.uHoleCount, 0); }
  gl.uniform3fv(u.uFogCol, fogC); gl.uniform1f(u.uFogDen, fogD); gl.uniform3fv(u.uAmb, amb);
  gl.bindVertexArray(triVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
  // entities
  gl.depthFunc(gl.LESS);
  if (nBox > 0){
    const e = progEnt.u; gl.useProgram(progEnt.p);
    gl.uniformMatrix4fv(e.uVP, false, VP); gl.uniform3f(e.uCamPos, cam.x,cam.y,cam.z);
    gl.uniform3fv(e.uLampPos, lampPos); gl.uniform3fv(e.uLampCol, lampCol); gl.uniform3fv(e.uFogCol, fogC); gl.uniform3fv(e.uAmb, amb); gl.uniform1f(e.uFogDen, fogD);
    gl.uniform4f(e.uFlash, flash.x,flash.y,flash.z, flash.i); gl.uniform3fv(e.uFlashCol, flash.c);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, nBox*16);
    gl.bindVertexArray(cubeVAO);
    gl.depthRange(0.02, 1.0); if (nWorldBox > 0) gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, nWorldBox);
    if (nBox > nWorldBox){
      gl.depthRange(0.0, 0.02);
      for (let i=0;i<5;i++) gl.vertexAttribPointer(2+i, i<4?3:4, gl.FLOAT, false, 64, nWorldBox*64 + i*12);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, nBox - nWorldBox);
      for (let i=0;i<5;i++) gl.vertexAttribPointer(2+i, i<4?3:4, gl.FLOAT, false, 64, i*12);
    }
    gl.depthRange(0.0, 1.0);
  }
  gl.disable(gl.DEPTH_TEST);
  // post to screen
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0,0,canvas.width,canvas.height);
  const p = progPost.u; gl.useProgram(progPost.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, colTex); gl.uniform1i(p.uCol, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depTex); gl.uniform1i(p.uDep, 1);
  gl.uniform2f(p.uLow, lowW, lowH); gl.uniform1f(p.uTime, now); gl.uniform1i(p.uStyle, style);
  gl.uniform1f(p.uHurt, P.hurtT); gl.uniform1f(p.uStatic, staticAmt); gl.uniform1f(p.uNear, NEAR); gl.uniform1f(p.uFar, FAR);
  gl.uniform1f(p.uFade, P.dead ? clamp((P.deadT-0.5)/1.2, 0, 1) : 0);
  gl.bindVertexArray(triVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ======================= main loop =======================
let last = performance.now(), ftEMA = 16, resT = 0;
function updateCamera(dt){
  const mdx = mouseDX, mdy = mouseDY;
  cam.yaw -= mdx*0.0022; cam.pitch -= mdy*0.0022; mouseDX = mouseDY = 0;
  vm.swayX += (-mdx*0.0007 - vm.swayX)*Math.min(1, dt*10); vm.swayY += (mdy*0.0007 - vm.swayY)*Math.min(1, dt*10);
  if (keys.ArrowLeft) cam.yaw += dt*2; if (keys.ArrowRight) cam.yaw -= dt*2; if (keys.ArrowUp) cam.pitch += dt*1.5; if (keys.ArrowDown) cam.pitch -= dt*1.5;
  cam.pitch = clamp(cam.pitch, -1.5, 1.5);
  const spd = Math.hypot(P.vx,P.vy,P.vz);
  cam.fov += (1.3 + clamp((spd-9)/22, 0, 1)*0.32 - cam.fov)*Math.min(1, dt*4);
  let rollT = 0;
  if (P.mode === 'wallrun' && P.wr && P.wr.n){ const s2 = P.wr.n[0]*cam.rFlat[0] + P.wr.n[2]*cam.rFlat[2]; rollT = -0.11*Math.sign(s2)*Math.min(1, Math.abs(s2)*2); }
  if (P.slide) rollT = 0.035;
  cam.roll = (cam.roll||0) + (rollT - (cam.roll||0))*Math.min(1, dt*7);
  camBasis();
  const eyeH = P.slide ? 0.78 : (P.crouch ? 1.08 : 1.62);
  cam.eyeH = (cam.eyeH||1.62) + (eyeH - (cam.eyeH||1.62))*Math.min(1, dt*12);
  const bobK = P.mode === 'ground' && !P.slide ? Math.min(1, P.speed/8) : (P.mode === 'wallrun' ? 0.7 : 0);
  const bob = Math.abs(Math.sin(P.walkPh))*0.045*bobK - P.landT*0.55 - (P.mode==='vault' ? P.vaultPose*0.18 : 0);
  cam.x = P.x; cam.y = P.y + cam.eyeH + bob; cam.z = P.z;
  if (windGain) windGain.gain.value = clamp((spd-7)/28, 0, 1)*0.35;
  if (cam.shake > 0){ const s3 = cam.shake*0.1; cam.x += rand(-s3,s3); cam.y += rand(-s3,s3); cam.z += rand(-s3,s3); cam.shake = Math.max(0, cam.shake - dt*2.4); }
}
let lastFrameT = 0, frameCount = 0, frameFence = null, fenceAt = 0, lastDrawAt = 0;
function frame(tms){
  requestAnimationFrame(frame);
  // a new snapshot starts streaming only when the previous one has gone live
  if (!upload && !window.__noSnap){ const S = CITY.poll(); if (S) beginUpload(S); }
  // before the first world exists there is nothing to protect, so it loads in one go
  const tU = performance.now();
  // stream at a steady ~90 MB/s whatever the frame rate, so slow machines don't fall behind the Architect
  const fresh = stepUpload(spawned ? UPLOAD_BYTES*Math.min(8, Math.max(1, (tms - (lastFrameT || tms))*0.06)) : 1e12);
  lastFrameT = tms;
  if (spawned && window.__upStats){ const du = performance.now() - tU; __upStats.max = Math.max(__upStats.max, du); __upStats.n++; if (fresh) __upStats.swaps++; }
  if (fresh && !spawned){ spawned = true; const sp = findSpawn(); P.x = sp[0]; P.y = sp[1]; P.z = sp[2]; P.safe = sp.slice(); P.mode='air'; newRumor(true); if (shadersReady){ $('go').textContent = 'CLICK TO WAKE'; $('go').classList.remove('loading'); } }
  if (fresh && spawned && started) unbury();
  if (!shadersReady){ try { pollShaders(); } catch(e){ $('go').textContent = 'GRAPHICS ERROR \u2014 ' + e.message.slice(0,120); return; } last = tms; if (!shadersReady) return; }
  if (!spawned){ last = tms; return; }
  CITY.observe(P.x, P.y, P.z, 1/60);
  frameCount++; if (window.__dbg) window.__dbg.frames = frameCount;
  let dt = (tms - last)/1000; last = tms; if (dt > 0.05) dt = 0.05; if (dt <= 0) dt = 0.001;
  const live = started && (locked || freeLook || window.__debugFree);
  if (live) now += dt;
  refreshNearHoles();
  if (live){
    updatePlayer(dt);
    years += dt/60;
    disturbance = Math.max(0, disturbance - (calmT > 6 ? dt*2.2 : 0)); calmT += dt;
    updateProjs(dt); updateParts(dt); spawner(dt);
    groanT -= dt; if (groanT < 0){ groanT = rand(14, 40); groan(); }
    architectT -= dt; if (architectT < 0){ architectT = rand(40, 90); const st = CITY.stats || {}; showSub('ARCHITECT: ' + (st.spaces||0).toLocaleString('en-US') + ' SPACES · ' + (st.detailed||0).toLocaleString('en-US') + ' SEALED · ' + (st.prims||0).toLocaleString('en-US') + ' FORMS · ' + (st.openPorts||0) + ' OPENINGS STILL GROWING'); }
    const dsig = Math.hypot(signal.x-P.x, signal.y-P.y, signal.z-P.z);
    if (dsig < 180){ rumors++; showMsg('NOTHING HERE', pick(['ONLY MORE CITY','THE WALLS CONTINUE','ANOTHER CEILING','IT WAS ALWAYS FURTHER UP'])); newRumor(false); }
    flash.i *= Math.exp(-dt*7);
  }
  if (!Number.isFinite(P.x+P.y+P.z+P.vx+P.vy+P.vz)){ P.x=P.safe[0]; P.y=P.safe[1]+0.2; P.z=P.safe[2]; P.vx=P.vy=P.vz=0; }
  updateCamera(dt);
  nBox = 0;
  renderDt = dt;
  const staticAmt = live ? updateEnts(dt) : 0;
  drawEnts(); drawBeams(dt); if (started && !P.dead) drawRope(); nWorldBox = nBox; if (started) drawViewmodel(dt);
  if (live) updateHUD(dt);
  // never let the GPU fall more than one frame behind the mouse: if the last frame is still being drawn,
  // keep simulating but don't queue another (queued frames are what make input feel late)
  let gpuBusy = false;
  if (frameFence){
    const st = gl.getSyncParameter(frameFence, gl.SYNC_STATUS);
    if (st === gl.SIGNALED){ gl.deleteSync(frameFence); frameFence = null; }
    else if (tms - fenceAt < 250) gpuBusy = true;
    else { gl.deleteSync(frameFence); frameFence = null; }
  }
  if (!window.__noRender && !gpuBusy){
    render(staticAmt);
    frameFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    const iv = lastDrawAt ? tms - lastDrawAt : 16; lastDrawAt = tms; fenceAt = tms;
    // adaptive resolution from the interval between frames actually drawn (this is the GPU's real pace)
    ftEMA = ftEMA*0.9 + Math.min(iv, 200)*0.1;
  }
  resT += dt;
  if (autoRes && live && resT > 2.0){
    resT = 0;
    if (ftEMA > 22 && resIdx > 0){ resIdx--; makeTargets(); }
    else if (ftEMA < 13 && resIdx < 5){ resIdx++; makeTargets(); }
  }
  if (window.__debugStats) window.__debugStats.ft = ftEMA;
}

function begin(){
  if (started || !shadersReady) return; started = true;
  initAudio();
  $('title').style.display = 'none';
  showMsg('YOU ARE A SURVEYOR', 'FIND THE SKY');
  setTimeout(()=>showSub('[H] FOR CONTROLS'), 4800);
}
$('title').addEventListener('click', () => { if (!shadersReady) return; begin(); lockPointer(); });
$('paused').addEventListener('click', () => { lockPointer(); });

let spawned = false;
// the city grew around you while you stood: step out of anything that now occupies your place
function unbury(){
  if (sdScene(P.x, P.y + 0.9, P.z) > 0.3) return;
  for (let r = 1; r < 60; r += 1.5) for (let k = 0; k < 24; k++){
    const a = k/24*6.283, e = (k%3 - 1)*0.6;
    const x = P.x + Math.cos(a)*r*Math.cos(e), y = P.y + Math.sin(e)*r, z = P.z + Math.sin(a)*r*Math.cos(e);
    if (sdScene(x, y + 0.9, z) > 0.6 && sdScene(x, y + 1.7, z) > 0.5){ P.x = x; P.y = y; P.z = z; P.vx = P.vy = P.vz = 0; P.mode = 'air'; showSub('THE CITY SHIFTED AROUND YOU'); return; }
  }
}
cam.yaw = Math.random()*6.28;
window.__dbg = { renderOnce(){ render(0); }, mat(){ return matJ; }, beamsLen(){ return beams.length; }, partsNear(){ return parts.filter(q=>Math.hypot(q.x-cam.x,q.y-cam.y,q.z-cam.z)<5).map(q=>[+Math.hypot(q.x-cam.x,q.y-cam.y,q.z-cam.z).toFixed(2), +q.s.toFixed(2), q.em]).slice(0,10); }, clearParts(){ parts.length = 0; }, release(){ P.charging = true; releaseCharge(); }, setCam(x,y,z,yaw,pitch){ P.x=x; P.y=y-1.62; P.z=z; P.vx=P.vy=P.vz=0; P.mode='air'; cam.yaw=yaw; cam.pitch=pitch; }, keys, step(n, dt){ dt = dt||1/60; for (let i=0;i<n;i++){ now += dt; refreshNearHoles(); updatePlayer(dt); updateCamera(dt); updateProjs(dt); } return [P.mode, +P.x.toFixed(2), +P.y.toFixed(2), +P.z.toFixed(2), +Math.hypot(P.vx,P.vz).toFixed(2), +P.vy.toFixed(2)]; }, press(c){ onKeyPress(c); }, fireHook, resetFog(){fogInit=true;}, P, cam, W, sdScene, holes, ents, begin, setPos(x,y,z,yaw,pitch){ P.x=x;P.y=y;P.z=z;P.vx=P.vy=P.vz=0; if(yaw!==undefined)cam.yaw=yaw; if(pitch!==undefined)cam.pitch=pitch; }, findSpawn, addHole, detonate, setQuality(q){quality=q;}, setStyle(s){style=s;}, setRes(i){resIdx=i;autoRes=false;makeTargets();}, districtInfo, spawnEnt };
requestAnimationFrame(() => requestAnimationFrame(() => { beginShaders(); requestAnimationFrame(frame); }));
})();
