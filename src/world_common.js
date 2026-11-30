// =====================================================================
//  shared by the growth worker and the main thread: primitive math,
//  packing, sparse hashing. (GPU mirror lives in shaders.js)
// =====================================================================
const WC = (function(){
'use strict';
const CS = 192, CE = 40;      // coarse index: cell size, margin (colossal shapes)
const FS = 32,  FE = 6;       // fine index: bucket size, margin (everything else)
const LARGE = 120;            // shapes larger than this live in the coarse index
const CW = 56;                // coarse window, cells per axis (~10.7 km) sent to the GPU
function lb32(x){ x ^= x>>>16; x = Math.imul(x,0x7feb352d); x ^= x>>>15; x = Math.imul(x,0x846ca68b); x ^= x>>>16; return x>>>0; }
function fhash(bx,by,bz,mask){ return (lb32((Math.imul((bx+1048576)|0, 73856093) ^ Math.imul((by+1048576)|0, 19349663) ^ Math.imul((bz+1048576)|0, 83492791)) >>> 0) & mask) >>> 0; }
function box3(x,y,z,bx,by,bz){ const qx=Math.abs(x)-bx, qy=Math.abs(y)-by, qz=Math.abs(z)-bz; const ox=qx>0?qx:0, oy=qy>0?qy:0, oz=qz>0?qz:0; return Math.sqrt(ox*ox+oy*oy+oz*oz) + Math.min(Math.max(qx,Math.max(qy,qz)),0); }
function box2(x,y,bx,by){ const qx=Math.abs(x)-bx, qy=Math.abs(y)-by; const ox=qx>0?qx:0, oy=qy>0?qy:0; return Math.sqrt(ox*ox+oy*oy) + Math.min(Math.max(qx,qy),0); }
function stairSD(lx, ly, lz, hx, hy, hz){
  const n = Math.max(1, Math.floor(2*hy/0.42)), run = 2*hx/n, rise = 2*hy/n;
  const k0 = Math.min(n-1, Math.max(0, Math.floor((lx+hx)/run)));
  let d = 1e9;
  for (let j=-1;j<=1;j++){
    const k = Math.min(n-1, Math.max(0, k0+j));
    const top = -hy + (k+1)*rise;
    d = Math.min(d, box3(lx - (-hx + (k+0.5)*run), ly - (top - hy)*0.5, lz, run*0.5, (top + hy)*0.5, hz));
  }
  return d*0.85;
}
// primitive record in a Float32Array, 8 floats: ax ay az packed | b0 b1 b2 b3
// packed = t + 8*lv + 64*m + 2048*round(rad*2)
function primSD(P, o, x, y, z){
  const t = (P[o+3] | 0) & 7;
  const dx = x-P[o], dy = y-P[o+1], dz = z-P[o+2];
  if (t === 0 || t === 3){
    const c = Math.cos(P[o+7]), s = Math.sin(P[o+7]);
    const lx = dx*c - dz*s, lz = dx*s + dz*c;
    return t === 0 ? box3(lx, dy, lz, P[o+4], P[o+5], P[o+6]) : stairSD(lx, dy, lz, P[o+4], P[o+5], P[o+6]);
  }
  if (t === 1){
    const bx = P[o+4]-P[o], by = P[o+5]-P[o+1], bz = P[o+6]-P[o+2];
    let h = (dx*bx+dy*by+dz*bz)/(bx*bx+by*by+bz*bz); h = h < 0 ? 0 : (h > 1 ? 1 : h);
    const ex = dx-bx*h, ey = dy-by*h, ez = dz-bz*h;
    return Math.sqrt(ex*ex+ey*ey+ez*ez) - P[o+7];
  }
  return box2(Math.sqrt(dx*dx+dz*dz), dy, P[o+4], P[o+5]);
}
function packCode(t, lv, m, rad){ return t + 8*lv + 64*m + 2048*Math.min(8191, Math.ceil(rad*2 + 1)); }
function unpackRad(packed){ return Math.floor(packed/2048)*0.5; }
return {CS, CE, FS, FE, LARGE, CW, lb32, fhash, box3, box2, stairSD, primSD, packCode, unpackRad};
})();
