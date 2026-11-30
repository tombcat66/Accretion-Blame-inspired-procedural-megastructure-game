
const ARCH_GLSL = `
uniform highp sampler2D uPrim;
uniform highp isampler2D uCHead;
uniform highp isampler2D uCList;
uniform highp isampler2D uHash;
uniform highp isampler2D uFList;
uniform ivec3 uCO;
uniform int uHashMask;
uniform int uMaxProbe;
const float CS = 192.0, CE = 40.0, FS = 32.0, FE = 6.0;
const int CW = 56;
const float STRH = 1536.0;
const float PI = 3.14159265;
const float TAU = 6.2831853;
float gMat = 0.0;
float gPrim = -1.0;
float gEps = 0.3;
float gBnd = 0.3;
float box3(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float box2(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
float stairSD(vec3 l, vec3 h){
  float n = max(1.0, floor(2.0*h.y/0.42));
  float run = 2.0*h.x/n; float rise = 2.0*h.y/n;
  float k0 = clamp(floor((l.x + h.x)/run), 0.0, n - 1.0);
  float d = 1e9;
  for (int j = -1; j <= 1; j++){
    float k = clamp(k0 + float(j), 0.0, n - 1.0);
    float top = -h.y + (k + 1.0)*rise;
    d = min(d, box3(vec3(l.x - (-h.x + (k + 0.5)*run), l.y - (top - h.y)*0.5, l.z), vec3(run*0.5, (top + h.y)*0.5, h.z)));
  }
  return d*0.85;
}
float primSD(int t, vec3 a, vec4 b, vec3 p){
  vec3 d = p - a;
  if (t == 0 || t == 3){
    float c = cos(b.w), s = sin(b.w);
    vec3 l = vec3(d.x*c - d.z*s, d.y, d.x*s + d.z*c);
    return t == 0 ? box3(l, b.xyz) : stairSD(l, b.xyz);
  }
  if (t == 1){
    vec3 ba = b.xyz - a;
    float h = clamp(dot(d, ba)/dot(ba, ba), 0.0, 1.0);
    return length(d - ba*h) - b.w;
  }
  return box2(vec2(length(d.xz), d.y), b.xy);
}
uint wlb32(uint x){ x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
int fineHash(ivec3 b){
  uint k = (uint(b.x + 1048576) * 73856093u) ^ (uint(b.y + 1048576) * 19349663u) ^ (uint(b.z + 1048576) * 83492791u);
  return int(wlb32(k) & uint(uHashMask));
}
ivec2 tx2(int i){ return ivec2(i & 2047, i >> 11); }
float sdWorld(vec3 p){
  gMat = 0.0; gPrim = -1.0;
  ivec3 cg = ivec3(floor(p / CS));
  ivec3 cl = cg - uCO;
  if (any(lessThan(cl, ivec3(0))) || any(greaterThanEqual(cl, ivec3(CW)))) return -1.0;
  int ci = cl.x + CW*(cl.y + CW*cl.z);
  ivec4 H = texelFetch(uCHead, tx2(ci), 0);
  int cs = H.x; int cn = H.y; int flags = H.z; int K = H.w;
  ivec3 fb = ivec3(floor(p / FS));
  int fs = 0; int fn = 0;
  if ((flags & 1) != 0){
    int h = fineHash(fb);
    for (int k = 0; k <= uMaxProbe; k++){
      ivec4 S = texelFetch(uHash, tx2(h), 0);
      if (S.w == 0) break;
      if (S.x == fb.x && S.y == fb.y && S.z == fb.z){ fs = S.w; fn = texelFetch(uFList, tx2(S.w - 1), 0).x; break; }
      h = (h + 1) & uHashMask;
    }
  }
  // the bound on unlisted shapes is known before any listed shape is evaluated; the result is clipped to it
  // when positive, so shapes that cannot pull the value under the bound are skipped (exactly the same field)
  vec3 rr = p - vec3(cg)*CS;
  float dc = min(min(min(rr.x, CS - rr.x), min(rr.y, CS - rr.y)), min(rr.z, CS - rr.z));
  float bound;
  if (K > 0) bound = dc + max(FE, float(K - 1)*CS);
  else if ((flags & 2) == 0) bound = dc + FE;
  else { vec3 f = p - vec3(fb)*FS; bound = min(dc + CE, min(min(min(f.x, FS - f.x), min(f.y, FS - f.y)), min(f.z, FS - f.z)) + FE); }
  float d = -1e5;
  bool lod = gEps > 1.5;
  int i = 0; int j = 0;
  int ec = cn > 0 ? texelFetch(uCList, tx2(cs), 0).x : 0;
  int ef = fn > 0 ? texelFetch(uFList, tx2(fs), 0).x : 0;
  for (int it = 0; it < cn + fn; it++){
    int e;
    if (i < cn && (j >= fn || (ec & 7) <= (ef & 7))){ e = ec; i++; if (i < cn) ec = texelFetch(uCList, tx2(cs + i), 0).x; }
    else { e = ef; j++; if (j < fn) ef = texelFetch(uFList, tx2(fs + j), 0).x; }
    int lv = e & 7;
    if (lod && lv >= 3) break;
    bool sub = (lv & 1) == 0;
    if (sub && d >= bound) continue;
    int idx = e >> 3;
    int i2 = idx*2;
    vec4 A = texelFetch(uPrim, tx2(i2), 0);
    int packed = int(A.w);
    float cd = length(p - A.xyz) - float(packed >> 11)*0.5;
    if (sub ? cd >= -d : cd >= min(d, bound)) continue;
    vec4 B = texelFetch(uPrim, tx2(i2 + 1), 0);
    float s = primSD(packed & 7, A.xyz, B, p);
    if (sub){ if (-s > d){ d = -s; gMat = float((packed >> 6) & 31); gPrim = float(idx); } }
    else if (s < d){ d = s; gMat = float((packed >> 6) & 31); gPrim = float(idx); }
  }
  if (d > 0.0 && bound < d){ d = bound; gMat = -1.0; }
  return d;
}
float sdWorld(float x, float y, float z){ return sdWorld(vec3(x, y, z)); }
`;
// ===================== GLSL =====================
const GLSL_HASH = `
uint lb32(uint x){ x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
float hash3(float a, float b, float c, float s){
  uint k = (uint(int(a) + 1048576) * 0x9E3779B1u) ^ (uint(int(b) + 1048576) * 0x85EBCA77u) ^ (uint(int(c) + 1048576) * 0xC2B2AE3Du) ^ (uint(int(s) + 1048576) * 0x27D4EB2Fu);
  return float(lb32(k) & 0xFFFFFFu) / 16777216.0;
}
`;

const VS_FULL = `#version 300 es
layout(location=0) in vec2 aP;
out vec2 vUV;
void main(){ vUV = aP*0.5+0.5; gl_Position = vec4(aP,0.0,1.0); }`;

const FOG_FN = `
vec3 fogColor(vec3 rd){
  // light comes from above: the haze is bright overhead and black underfoot
  // light comes from above: haze glows overhead, holds a pale level across, and drops to black underfoot
  return uFogCol * mix(0.025, 1.0, smoothstep(-0.5, 0.08, rd.y)) * (1.0 + 0.7*smoothstep(0.08, 0.9, rd.y));
}`;

function makeRaymarchFS(){ return `#version 300 es
precision highp float;
precision highp int;
uniform vec3 uCamPos; uniform vec3 uCamF; uniform vec3 uCamR; uniform vec3 uCamU;
uniform float uTanHalf; uniform float uAspect; uniform float uTime;
uniform mat4 uVP;
uniform vec4 uHoles[32];
uniform vec4 uHoleInfo[32];
// uHoles: capsule start xyz + radius; uHoleInfo: capsule end xyz + heat
uniform int uHoleCount;
uniform int uIter;
uniform vec3 uLampPos; uniform vec3 uLampCol;
uniform vec4 uFlash; uniform vec3 uFlashCol;
uniform int uSteps; uniform int uShadow; uniform int uAOn;
uniform vec3 uFogCol; uniform float uFogDen; uniform vec3 uAmb;
uniform vec4 uLtA[24]; uniform vec4 uLtB[24]; uniform int uLtN;
// light columns falling from summit panels: A = (x, z, radius, intensity), B = (top y, floor y, warm, 0)
in vec2 vUV;
out vec4 oCol;
float gHeat = 0.0;
${ARCH_GLSL}
${FOG_FN}
float hs1(float x){ return fract(sin(x*12.9898)*43758.5453); }
// beyond the draw distance: ghosts of colossal structures standing in the haze
vec3 distantCity(vec3 rd, vec3 ro, vec3 fc, out float emi){
  emi = 0.0;
  float hl = max(length(rd.xz), 1e-3);
  float el = rd.y / hl;
  float az = atan(rd.z, rd.x);
  float sy = floor(ro.y/STRH);
  float top = (sy + 1.0)*STRH - ro.y;
  float bot = ro.y - sy*STRH;
  vec3 col = fc;
  for (int k = 0; k < 3; k++){
    float fk = float(k);
    float dist = 11000.0 - fk*3000.0;
    float cols = 46.0 + fk*26.0;
    float u = (az + PI)/TAU*cols + fk*17.3;
    float id = floor(u) + fk*1000.0;
    float f = fract(u);
    float h = hs1(id);
    float h2 = hs1(id + 0.37);
    float w = 0.2 + 0.65*h2;
    float inCol = step(abs(f - 0.5), w*0.5);
    float towerTop = (h*h*(top + bot)*0.9 - bot)/dist;
    float setback = step(abs(f - 0.5), w*0.32);
    float towerTop2 = towerTop + h2*h2*0.04;
    float hang = (top - (0.15 + 0.6*h2*h)*(top + bot))/dist;
    float solid = max(inCol*step(el, towerTop), setback*step(el, towerTop2));
    solid = max(solid, step(abs(f - 0.5), w*0.28)*step(hang, el)*step(0.55, h2));
    float shade = 0.95 - fk*0.06;
    if (solid > 0.5){
      col = fc*shade;
      float wy = floor(el*dist/6.0);
      float wx = floor(f*cols*6.0);
      float lit = hs1(wy*7.13 + wx*3.1 + id*0.77);
      if (k > 0 && lit < 0.035){ col += vec3(1.0,0.62,0.28)*(0.1 + 0.1*fk); emi = 0.25; }
    }
  }
  // the ceiling of this stratum and the floor below, receding forever
  if (el > 0.0){ float d2 = top/el; float k2 = exp(-d2*0.00012); col = mix(col, fc*0.82, k2*0.6);
    vec2 g = fract(rd.xz/rd.y*top/192.0); if (max(abs(g.x-0.5),abs(g.y-0.5)) > 0.47) col *= 1.0 - 0.15*k2; }
  if (el < 0.0){ float d3 = bot/(-el); float k3 = exp(-d3*0.0001); col = mix(col, fc*0.55, k3*0.7); }
  return col;
}
float holeD(vec3 q, vec3 ba, float r){
  float hh = clamp(dot(q, ba)/max(dot(ba, ba), 1e-6), 0.0, 1.0);
  vec3 w = q - ba*hh;
  float hd = length(w) - r;
  float fade = clamp(1.0 - abs(hd)/(0.25*r + 0.5), 0.0, 1.0);
  if (fade > 0.0) hd += fade*(r*0.08*sin(w.x*3.1/r+1.3)*sin(w.y*2.7/r+0.7)*sin(w.z*3.3/r+2.1) + r*0.04*sin(w.x*7.9/r)*sin(w.y*7.1/r)*sin(w.z*8.3/r));
  return hd*0.65;
}
float sdScene(vec3 p){
  float d = sdWorld(p.x, p.y, p.z);
  for (int i = 0; i < uHoleCount; i++){
    vec4 h = uHoles[i];
    vec4 e = uHoleInfo[i];
    vec3 ba = e.xyz - h.xyz;
    vec3 q = p - h.xyz;
    vec3 mid = q - ba*0.5;
    float rr = length(ba)*0.5 + h.w*1.2 + 1.0;
    if (dot(mid,mid) > rr*rr) continue;
    float hd = holeD(q, ba, h.w);
    if (-hd > d){ d = -hd; gMat = 7.0; gHeat = e.w; }
  }
  return d;
}
float h31(vec3 p){ p = fract(p*0.1031); p += dot(p, p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float gPrimHit = 0.0;
vec3 shadeMat(float m, vec3 p, vec3 n, out vec3 em){
  em = vec3(0.0);
  float tone = fract(sin(gPrimHit*12.9898 + 1.7)*43758.5453);
  float tone2 = fract(tone*7.31 + 0.13);
  vec3 tg = abs(n.y) < 0.85 ? normalize(cross(vec3(0.0,1.0,0.0), n)) : vec3(1.0,0.0,0.0);
  float u = dot(p, tg);
  float v = abs(n.y) < 0.85 ? p.y : dot(p, vec3(0.0,0.0,1.0));
  float pu = 2.2 + 9.0*tone2, pv = 1.6 + 5.5*tone;
  vec2 g = abs(fract(vec2(u/pu, v/pv)) - 0.5);
  float seam = smoothstep(0.46, 0.5, max(g.x, g.y));
  float band = smoothstep(0.47, 0.5, abs(fract(p.y/(9.0 + 40.0*tone)) - 0.5))*step(abs(n.y), 0.85);
  float streak = h31(vec3(floor(u*0.8), floor(v*0.05), tone*91.0));
  float blot = h31(floor(p/(6.0 + 14.0*tone2)) + 0.5);
  vec3 base = mix(vec3(0.52,0.49,0.45), vec3(0.38,0.41,0.45), tone)*(0.6 + 0.6*tone2)*(0.8 + 0.32*blot);
  if (m < -0.5) { base *= 0.9; }
  else if (m < 0.5) { }
  else if (m < 1.5) { base = vec3(0.27,0.28,0.30)*(0.75+0.4*tone); seam *= 0.4; }
  else if (m < 2.5) { em = vec3(1.0,0.62,0.26)*2.6; base = vec3(0.9); }
  else if (m < 3.5) { base *= 0.32; }
  else if (m < 4.5) { base = vec3(0.30,0.22,0.16)*(0.6+0.6*blot); seam = 0.0; }
  else if (m < 5.5) { base *= 0.82; }
  else if (m < 6.5) { base = vec3(0.24,0.24,0.25)*(0.6+0.5*step(0.5, fract(u*1.6))); seam = 0.0; }
  else if (m < 7.5) { base = vec3(0.075,0.065,0.06)*(0.7+0.6*blot); em = vec3(1.0,0.36,0.07)*gHeat*gHeat*1.8; seam = 0.0; }
  else if (m < 8.5) { base *= 0.4; float fl = tone < 0.04 ? step(0.35, fract(sin(floor(uTime*9.0)+tone*731.0)*43758.5)) : 1.0; em = mix(vec3(1.0,0.7,0.42), vec3(0.78,0.88,1.0), step(0.82, tone2))*(0.28 + 0.5*max(n.y,0.0))*(0.6 + 0.5*tone)*fl; }
  else if (m < 9.5) { em = vec3(0.7,0.9,1.0)*2.4; base = vec3(0.9); }
  else if (m > 10.5) { em = vec3(0.92,0.95,1.0)*3.2; base = vec3(1.0); seam *= 0.3; }
  else { base = vec3(0.46,0.43,0.39)*(0.8+0.3*tone); }
  base *= (1.0 - 0.5*seam) * (1.0 - 0.25*band) * (0.84 + 0.3*streak*(1.0 - abs(n.y)));
  return base;
}
vec3 shafts(vec3 ro, vec3 rd, float tEnd){
  vec3 acc = vec3(0.0);
  for (int k = 0; k < uLtN; k++){
    vec4 A = uLtA[k]; vec4 B = uLtB[k];
    vec2 oc = ro.xz - A.xy; vec2 dr = rd.xz;
    float a = dot(dr, dr); if (a < 1e-6) { if (dot(oc,oc) > A.z*A.z) continue; }
    float b = dot(oc, dr), c = dot(oc, oc) - A.z*A.z;
    float t0 = 0.0, t1 = tEnd;
    if (a >= 1e-6){ float disc = b*b - a*c; if (disc <= 0.0) continue; float sq = sqrt(disc); t0 = max((-b - sq)/a, 0.0); t1 = min((-b + sq)/a, tEnd); }
    // clamp to the column's vertical extent
    if (abs(rd.y) > 1e-5){ float ta = (B.y - ro.y)/rd.y, tb = (B.x - ro.y)/rd.y; t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb)); }
    else if (ro.y < B.y || ro.y > B.x) continue;
    if (t1 <= t0) continue;
    float tm = 0.5*(t0 + t1);
    float ym = ro.y + rd.y*tm;
    float hk = clamp((ym - B.y)/max(B.x - B.y, 1.0), 0.0, 1.0);
    // closest approach to the axis: brighter core
    vec2 pm = ro.xz + rd.xz*tm - A.xy;
    float core = 1.0 - clamp(length(pm)/A.z, 0.0, 1.0);
    float len = (t1 - t0)/(2.0*A.z);
    float g = A.w*min(len, 1.6)*(0.25 + 0.75*hk*hk)*(0.35 + 0.65*core)*exp(-tm*uFogDen*0.35);
    acc += mix(vec3(0.62,0.72,0.86), vec3(1.0,0.78,0.5), B.z)*g;
  }
  return acc*0.4;
}
void main(){
  vec2 uv = vUV*2.0-1.0;
  vec3 rd = normalize(uCamF + uCamR*(uv.x*uTanHalf*uAspect) + uCamU*(uv.y*uTanHalf));
  vec3 ro = uCamPos;
  const float MAXD = 6000.0;
  // ONE loop, ONE call site for the world SDF: march -> 4 normal taps -> AO taps -> lantern shadow.
  // (Keeps the compiled shader small; ANGLE/D3D inline every call site.)
  int phase = 0; int sub = 0;
  float t = 0.02; float st = 0.0; float lastD = 1e4; bool hit = false; bool lastB = false;
  vec3 hp = ro; vec3 nAcc = vec3(0.0); vec3 n = vec3(0.0,1.0,0.0); float eN = 0.01;
  float mat = 0.0; float heat = 0.0; float epsHit = 0.3; float primHit = 0.0;
  float ao = 1.0; float aoAcc = 0.0; float aoW = 1.0; float dSum = 0.0;
  vec3 lv = vec3(0.0); float ld = 1e9; vec3 l = vec3(0.0,1.0,0.0);
  float sh = 1.0; float shT = 0.15; bool wantSh = false;
  int skyI = -1; float sky = 1.0; float skyT = 0.6; float skyTop = 0.0; float open = 1.0; float skyLim = 280.0; bool wantSky = false;
  for (int i = 0; i < uIter; i++){
    if (phase == 4) break;
    vec3 q; vec3 o = vec3(0.0); float hAO = 0.0; float thr = 0.0;
    if (phase == 0){ q = ro + rd*t; thr = 0.0016*t + 0.002; gEps = max(0.3, thr*2.5); gBnd = max(0.5, 0.012*t); }
    else if (phase == 1){
      o = sub == 0 ? vec3(1.0,-1.0,-1.0) : (sub == 1 ? vec3(-1.0,-1.0,1.0) : (sub == 2 ? vec3(-1.0,1.0,-1.0) : vec3(1.0)));
      q = hp + o*eN; gEps = epsHit; gBnd = max(0.3, epsHit);
    }
    else if (phase == 2){ hAO = sub == 0 ? 0.25 : (sub == 1 ? 0.8 : (sub == 2 ? 2.2 : (sub == 3 ? 6.0 : 15.0))); q = hp + n*hAO; }
    else if (phase == 3){ q = hp + n*0.05 + l*shT; }
    else { q = hp + n*0.3 + vec3(0.0, skyT, 0.0); }
    float d = sdScene(q);
    if (phase == 0){
      if (d < thr && gMat > -0.5){ hit = true; }
      else { lastD = d; lastB = gMat < -0.5; t += max(d, thr)*0.92; st += 1.0; }
      bool stop = hit || t > MAXD || int(st) >= uSteps;
      if (stop && !hit && t < MAXD && lastD < 0.02*t && !lastB) hit = true;
      if (stop){
        if (!hit){ phase = 4; }
        else { hp = ro + rd*t; mat = gMat; heat = gHeat; primHit = gPrim; eN = 0.012 + 0.003*t; epsHit = gEps; phase = 1; sub = 0; }
      }
    } else if (phase == 1){
      nAcc += o*d; dSum += d; sub++;
      if (sub == 4){
        n = normalize(nAcc);
        lv = uLampPos - hp; ld = length(lv); l = lv/max(ld,1e-4);
        wantSh = uShadow > 0 && ld < 32.0 && dot(n,l) > 0.0;
        for (int k = 0; k < uLtN; k++){
          vec4 A = uLtA[k]; vec4 B = uLtB[k];
          if (hp.y < B.x && hp.y > B.y - 8.0 && length(hp.xz - A.xy) < A.z*1.35){ skyI = k; skyTop = B.x - 3.0; }
        }
        if (n.y < -0.2) skyI = -1;
        wantSky = uShadow > 0 && t < 700.0 && n.y > -0.6;
        if (!wantSky) skyI = -1;
        skyLim = skyI >= 0 ? max(skyTop - hp.y, 1.0) : 280.0;
        if (!wantSky) open = n.y > -0.6 ? 0.6 : 0.2;
        sub = 0;
        phase = (t < 900.0 && uAOn > 0) ? 2 : (wantSh ? 3 : (wantSky ? 5 : 4));
        if (t >= 900.0) ao = 0.7;
      }
    } else if (phase == 2){
      if (gMat < -0.5) d = max(d, hAO);
      aoAcc += aoW*clamp((hAO - d)/hAO, 0.0, 1.0); aoW *= 0.75; sub++;
      if (sub >= uAOn){ ao = clamp(1.0 - aoAcc*0.3, 0.2, 1.0); sub = 0; phase = wantSh ? 3 : (wantSky ? 5 : 4); }
    } else if (phase == 3){
      if (d < 0.01 && gMat > -0.5){ sh = 0.0; sub = 0; phase = wantSky ? 5 : 4; }
      else { if (gMat > -0.5) sh = min(sh, 6.0*d/shT); shT += clamp(d, 0.15 + shT*0.08, 4.0); sub++; if (shT >= ld - 0.3 || sub >= 14){ sub = 0; phase = wantSky ? 5 : 4; } }
    } else {
      // light falling from above: how much open void stands over this point, and can it see its summit panel?
      if (d < 0.05 && gMat > -0.5 && gMat != 11.0){ sky = 0.0; open = 0.12 + 0.88*smoothstep(4.0, 280.0, skyT); phase = 4; }
      else { skyT += max(d*0.9, 0.8 + skyT*0.22); sub++; if (skyT >= skyLim){ open = 1.0; phase = 4; } else if (sub >= 14){ open = 0.3 + 0.7*smoothstep(4.0, 280.0, skyT); sky = skyI >= 0 ? 0.5 : 1.0; phase = 4; } }
    }
  }
  vec3 fc = fogColor(rd);
  {
    float yEnd = ro.y + rd.y*min(t, 900.0);
    float rise = smoothstep(-2500.0, 2500.0, yEnd);
    fc *= 0.45 + 0.6*rise;
  }
  if (!hit){
    float emi0 = 0.0;
    vec3 dc = distantCity(rd, ro, fc, emi0)*0.6 + shafts(ro, rd, MAXD);
    oCol = vec4(dc, emi0);
    gl_FragDepth = 1.0;
    return;
  }
  sh = clamp(sh, 0.0, 1.0);
  gMat = mat; gHeat = heat; gPrimHit = primHit;
  vec3 p = hp;
  vec3 em;
  vec3 base = shadeMat(mat, p, n, em);
  // worn edges and grimy creases: the normal taps already measure how the surface bends
  float curv = clamp(dSum/(4.0*eN), -1.0, 1.0);
  base *= 1.0 + clamp(curv*0.9, -0.4, 0.5);
  float hemi = 0.5 + 0.5*n.y;
  vec3 L = normalize(vec3(0.18, 0.96, 0.12));
  float key = max(dot(n, L), 0.0);
  // ambient is the haze's light, and the haze is lit from above: open void overhead brightens, overhangs drown in black
  float topLit = open*open;
  // directional sky light gives every face of a block its own value, so forms read even in haze
  vec3 L2 = normalize(vec3(-0.55, 0.35, 0.62));
  float side = 0.5 + 0.5*dot(n, L2);
  vec3 light = uAmb*(0.10 + 0.9*topLit)*(0.22 + 0.78*hemi)*(0.6 + 0.6*side)*ao*1.25 + vec3(0.36,0.355,0.34)*key*topLit*(0.3 + 0.7*ao)*1.1;
  light += vec3(0.85,0.5,0.28)*0.03*max(-n.y,0.0);
  // pools of light under the summit panels
  for (int k = 0; k < uLtN; k++){
    vec4 A = uLtA[k]; vec4 B = uLtB[k];
    if (p.y > B.x || p.y < B.y - 30.0) continue;
    float q = length(p.xz - A.xy);
    vec3 lc = mix(vec3(0.62,0.72,0.86), vec3(1.0,0.78,0.5), B.z);
    float hk = clamp((p.y - B.y)/max(B.x - B.y, 1.0), 0.0, 1.0);
    float pool = smoothstep(A.z*1.25, A.z*0.55, q);
    float up = max(n.y, 0.0) + 0.3*(1.0 - abs(n.y));
    float sk = (k == skyI) ? sky : 1.0;
    light += lc*A.w*pool*up*sk*(1.6 + 1.4*hk);
    light += lc*A.w*0.18*exp(-max(q - A.z, 0.0)/(A.z*0.9 + 20.0))*(0.4 + 0.6*hemi);
  }
  if (ld < 45.0){
    float dif = max(dot(n,l),0.0);
    float att = 1.0/(1.0 + ld*ld*0.045);
    light += uLampCol*dif*att*(wantSh ? sh : 1.0)*2.2;
  }
  if (uFlash.w > 0.01){
    vec3 fv = uFlash.xyz - p; float fd = length(fv);
    light += uFlashCol*uFlash.w*max(dot(n, fv/fd), 0.0)/(1.0 + fd*fd*0.003);
  }
  vec3 col = base*light + em;
  float fog = 1.0 - exp(-t*uFogDen);
  col += shafts(ro, rd, t)*(1.0 - 0.5*fog);
  col = mix(col, fc, fog*(1.0 - 0.6*min(length(em),1.0)));
  float emi = clamp(length(em)*(1.0-fog*0.5), 0.0, 1.0);
  oCol = vec4(col, emi);
  vec4 clip = uVP*vec4(p,1.0);
  gl_FragDepth = 0.02 + 0.98*clamp((clip.z/clip.w)*0.5+0.5, 0.0, 1.0);
}`; }

const VS_ENT = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
layout(location=2) in vec3 iC; layout(location=3) in vec3 iX; layout(location=4) in vec3 iY; layout(location=5) in vec3 iZ; layout(location=6) in vec4 iCol;
uniform mat4 uVP;
out vec3 vW; out vec3 vN; out vec4 vC;
void main(){
  vec3 w = iC + iX*aP.x + iY*aP.y + iZ*aP.z;
  vW = w;
  vN = normalize(normalize(iX)*aN.x + normalize(iY)*aN.y + normalize(iZ)*aN.z);
  vC = iCol;
  gl_Position = uVP*vec4(w,1.0);
}`;
const FS_ENT = `#version 300 es
precision highp float;
uniform vec3 uCamPos; uniform vec3 uLampPos; uniform vec3 uLampCol; uniform vec3 uFogCol; uniform vec3 uAmb; uniform float uFogDen;
uniform vec4 uFlash; uniform vec3 uFlashCol;
in vec3 vW; in vec3 vN; in vec4 vC;
out vec4 o;
${FOG_FN}
void main(){
  vec3 n = normalize(vN);
  float hemi = 0.5+0.5*n.y;
  vec3 L = normalize(vec3(0.32,0.88,0.22));
  vec3 light = uAmb*(0.45+0.55*hemi) + vec3(0.42,0.40,0.37)*max(dot(n,L),0.0);
  vec3 lv = uLampPos - vW; float ld = length(lv);
  light += uLampCol*max(dot(n, lv/max(ld,0.001)),0.0)*2.2/(1.0+ld*ld*0.045);
  if (uFlash.w > 0.01){ vec3 fv = uFlash.xyz - vW; float fd = length(fv); light += uFlashCol*uFlash.w*max(dot(n,fv/fd),0.0)/(1.0+fd*fd*0.003); }
  vec3 col = vC.rgb*light + vC.rgb*vC.a*1.6;
  float t = length(vW-uCamPos);
  float fog = 1.0-exp(-t*uFogDen);
  col = mix(col, fogColor(normalize(vW-uCamPos)), fog*(1.0-0.6*min(vC.a,1.0)));
  o = vec4(col, clamp(vC.a,0.0,1.0));
}`;

const FS_POST = `#version 300 es
precision highp float;
uniform sampler2D uCol; uniform sampler2D uDep;
uniform vec2 uLow; uniform float uTime; uniform int uStyle; uniform float uHurt; uniform float uStatic; uniform float uNear; uniform float uFar; uniform float uFade;
in vec2 vUV; out vec4 o;
float lin(float z){ if (z < 0.02) return 0.3 + z*20.0; z = (z-0.02)/0.98; float n = z*2.0-1.0; return 2.0*uNear*uFar/(uFar+uNear-n*(uFar-uNear)); }
float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
float bayer(ivec2 p){
  int x = p.x & 3; int y = p.y & 3;
  int b[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return float(b[y*4+x])/16.0;
}
vec3 ramp(float x, int s){
  vec3 a, b, c;
  if (s == 0){ a = vec3(0.025,0.028,0.036); b = vec3(0.40,0.385,0.355); c = vec3(0.92,0.88,0.78); }
  else if (s == 1){ a = vec3(0.015,0.015,0.02); b = vec3(0.5,0.49,0.47); c = vec3(0.93,0.91,0.86); }
  else { a = vec3(0.03,0.015,0.01); b = vec3(0.42,0.22,0.08); c = vec3(1.0,0.84,0.52); }
  return x < 0.5 ? mix(a,b,x*2.0) : mix(b,c,(x-0.5)*2.0);
}
void main(){
  vec2 uv = vUV;
  if (uStatic > 0.0){
    float row = floor(uv.y*uLow.y*0.5);
    float tq = floor(uTime*24.0);
    float j = hh(vec2(row, tq)) - 0.5;
    uv.x += j*uStatic*0.05*step(0.75, hh(vec2(row*1.7, tq+3.0)));
  }
  vec2 px = 1.0/uLow;
  vec4 c4 = texture(uCol, uv);
  vec3 c = c4.rgb; float em = c4.a;
  // glow bleeding off lamps, embers and lit windows
  vec3 glow = vec3(0.0);
  for (int k = 0; k < 8; k++){
    float a = float(k)*0.7854 + 0.39;
    vec2 o = vec2(cos(a), sin(a))*(1.0/uLow)*1.6;
    vec4 s1 = texture(uCol, uv + o); vec4 s2 = texture(uCol, uv + o*2.6);
    glow += s1.rgb*s1.a*0.6 + s2.rgb*s2.a*0.4;
  }
  glow *= 1.0/8.0;
  float d0 = lin(texture(uDep, uv).r);
  float d1 = lin(texture(uDep, uv+vec2(px.x,0.0)).r);
  float d2 = lin(texture(uDep, uv-vec2(px.x,0.0)).r);
  float d3 = lin(texture(uDep, uv+vec2(0.0,px.y)).r);
  float d4 = lin(texture(uDep, uv-vec2(0.0,px.y)).r);
  float edge = max(max(abs(d1-d0),abs(d2-d0)),max(abs(d3-d0),abs(d4-d0)))/max(d0,0.1);
  float ink = smoothstep(0.05, 0.14, edge)*(1.0-smoothstep(300.0,1200.0,d0));
  float l = dot(c, vec3(0.299,0.587,0.114));
  float th = bayer(ivec2(uv*uLow)) - 0.5;
  // gentler grade: a continuous tone ramp, lightly banded and only faintly dithered
  float lt = clamp(pow(clamp(l*1.4,0.0,1.0), 0.6), 0.0, 1.0);
  // filmic S-curve: separates dark structure from luminous haze instead of a uniform mid-grey
  lt = mix(lt, lt*lt*(3.0 - 2.0*lt), 0.5);
  float lv = (uStyle == 1) ? 4.0 : 14.0;
  float lq = clamp(floor(lt*lv + th*0.3 + 0.5)/lv, 0.0, 1.0);
  float lg = mix(lt, lq, (uStyle == 1) ? 0.8 : 0.08);
  vec3 pal = ramp(lg, uStyle);
  float mx = max(c.r,max(c.g,c.b)); float mn = min(c.r,min(c.g,c.b));
  float sat = (mx-mn)/(mx+0.03);
  float keep = clamp(em*1.4 + sat*em, 0.0, 1.0);
  if (uStyle == 1) keep *= 0.8;
  vec3 hue = c/max(mx,0.03) * max(lg, 0.35+0.65*em);
  vec3 outc = mix(pal, hue, keep);
  outc *= 1.0 - ink*0.5;
  outc += glow*0.55;
  outc += (hh(floor(uv*uLow) + fract(uTime)*91.0) - 0.5)*0.018;
  vec2 vv = vUV - 0.5;
  outc *= 1.0 - 0.35*pow(length(vv)*1.3, 2.6);
  outc = mix(outc, vec3(0.55,0.04,0.02), uHurt*0.55*clamp(length(vv)*2.0,0.25,1.0));
  if (uStatic > 0.0){ outc = mix(outc, vec3(hh(floor(vUV*uLow*0.5)+floor(uTime*30.0)*1.31)), uStatic*0.45); }
  outc *= 1.0 - uFade;
  o = vec4(outc, 1.0);
}`;
