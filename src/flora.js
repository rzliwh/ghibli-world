// 植被：包裹式高草丛、多色小花、棒棒糖树与樱花林
import * as THREE from 'three';
import { mulberry32, fbm } from './noise.js';
import { GLSL_NOISE, patch } from './glsl.js';
import { WORLD, HALF, WATER_Y, LAKE, ISLAND, HOUSE, PIER, pathRamp, pathX, SIDE_PATH, sidePathT, sidePathZ, nC, nB, clamp } from './world.js';

// ================= 草 =================
function bladeGeometry(segs) {
  const pos = [], idx = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs; pos.push(-0.5, t, 0.5, t); }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  return { pos: new Float32Array(pos), idx };
}

export function createGrass(world, shared, opts) {
  const { count, tile, hMin, hMax, wMin, wMax, near, far, key } = opts;
  const rnd = mulberry32(opts.seed || 1);
  const geo = new THREE.InstancedBufferGeometry();
  const b = bladeGeometry(5);
  geo.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
  geo.setIndex(b.idx);
  const off = new Float32Array(count * 3), parm = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    off[i * 3] = rnd() * tile; off[i * 3 + 1] = rnd() * tile; off[i * 3 + 2] = rnd();
    parm[i * 4] = hMin + rnd() * (hMax - hMin);
    parm[i * 4 + 1] = wMin + rnd() * (wMax - wMin);
    parm[i * 4 + 2] = rnd() * Math.PI * 2;
    parm[i * 4 + 3] = rnd();
  }
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
  geo.setAttribute('aParm', new THREE.InstancedBufferAttribute(parm, 4));
  geo.instanceCount = count;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const mat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    key,
    uniforms: {
      tHeight: { value: world.tHeight }, tColor: { value: world.tColor }, tMask: { value: world.tMask },
      uTime: shared.uTime, uTile: { value: tile }, uCamXZ: shared.uCamXZ,
      uUvScale: { value: world.uvScale }, uUvOffset: { value: world.uvOffset },
      uNear: { value: near }, uFar: { value: far },
    },
    vpars: /* glsl */ `
      attribute vec3 aOff; attribute vec4 aParm;
      uniform sampler2D tHeight, tColor, tMask;
      uniform float uTime, uTile, uNear, uFar, uUvScale, uUvOffset; uniform vec2 uCamXZ;
      varying vec3 vGrassCol; varying float vT;
      vec2 gDir; vec2 gSide;`,
    vnormal: /* glsl */ `
      float gRnd = aOff.z; float gAng = aParm.z;
      gDir = vec2(cos(gAng), sin(gAng)); gSide = vec2(-gDir.y, gDir.x);
      vec3 objectNormal = normalize(vec3(gDir.x*0.28, 1.0, gDir.y*0.28));`,
    vbegin: /* glsl */ `
      vec2 gRel = mod(aOff.xy - uCamXZ + uTile*0.5, uTile) - uTile*0.5;
      vec2 gXZ = uCamXZ + gRel;
      float gDist = length(gRel);
      float gFade = (1.0 - smoothstep(uTile*0.36, uTile*0.49, gDist)) * smoothstep(uNear, uFar, gDist);
      vec2 gUv = gXZ*uUvScale + uUvOffset;
      float gH = texture2D(tHeight, gUv).r;
      vec4 gC = texture2D(tColor, gUv);
      float gKeep = step(gRnd*0.98 + 0.01, gC.a);
      float gTall = mix(0.55, 1.5, smoothstep(0.35, 0.75, texture2D(tMask, gUv).b));
      float gBH = aParm.x * gTall * gFade * gKeep;
      float gT = position.y;
      float gBW = aParm.y * (1.0 - 0.88*pow(gT, 1.6)) * (0.35 + 0.65*gFade);
      float gW1 = sin(uTime*1.6 + gXZ.x*0.21 + gXZ.y*0.17 + gRnd*6.283);
      float gW2 = sin(uTime*0.7 + gXZ.x*0.05 - gXZ.y*0.07);
      float gGust = 0.10*gW1 + 0.14*gW2 + 0.05;
      float gBend = (0.22 + gGust) * gT * gT;
      vec3 transformed;
      transformed.xz = gXZ + gSide*position.x*gBW + gDir*(gBend*gBH) + vec2(0.65, 0.38)*(gGust*1.3)*gT*gT*gBH;
      transformed.y = gH + gT*gBH*(1.0 - 0.22*gBend);
      vGrassCol = gC.rgb * (0.80 + 0.45*gRnd);
      vT = gT;`,
    fpars: 'varying vec3 vGrassCol; varying float vT;',
    fcolor: /* glsl */ `
      vec3 gTip = vGrassCol*vec3(1.22,1.20,0.80) + vec3(0.02,0.04,0.0);
      vec3 gRoot = vGrassCol*vec3(0.40,0.52,0.42);
      diffuseColor.rgb = mix(gRoot, gTip, smoothstep(0.0, 0.95, vT));`,
    fnormal: 'normal = normalize(vNormal);',
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.name = key;
  mesh.userData.fullCount = count;
  return mesh;
}

// ================= 小花 =================
function flowerGeometry(petals) {
  const pos = [], part = [], idx = [];
  // 茎
  pos.push(-0.06, 0, 0, 0.06, 0, 0, -0.06, 1, 0, 0.06, 1, 0);
  part.push(0, 0, 0, 0);
  idx.push(0, 1, 2, 1, 3, 2);
  // 花瓣：每瓣由根部、肩部、花尖轮廓 + 花心（黄色）组成，瓣间留缝
  const w = (Math.PI * 2) / petals;
  const OUT = [[0.07, -0.27], [0.34, -0.45], [0.49, -0.20], [0.55, 0.0], [0.49, 0.20], [0.34, 0.45], [0.07, 0.27]];
  for (let i = 0; i < petals; i++) {
    const a0 = i * w;
    const c = pos.length / 3;
    pos.push(Math.cos(a0) * 0.20, 1.05, Math.sin(a0) * 0.20); part.push(2);
    for (const [r, da] of OUT) {
      pos.push(Math.cos(a0 + da * w) * r, 1.0 + r * 0.14, Math.sin(a0 + da * w) * r); part.push(1);
    }
    for (let k = 0; k < OUT.length - 1; k++) idx.push(c, c + 2 + k, c + 1 + k);
  }
  return { pos: new Float32Array(pos), part: new Float32Array(part), idx };
}

const PALETTE_5 = [0xf08fb0, 0xfdfdf5, 0xe5484d, 0xf7b6c8].map((h) => new THREE.Color(h));
const PALETTE_6 = [0xf7c948, 0x5b8def, 0xfdfdf5, 0xe5484d].map((h) => new THREE.Color(h));

export function createFlowers(world, shared, opts) {
  const { count, tile, sizeMin, sizeMax, near, far, key, petals } = opts;
  const rnd = mulberry32(opts.seed || 5);
  const g = flowerGeometry(petals || 6);
  const PAL = (petals || 6) === 5 ? PALETTE_5 : PALETTE_6;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
  geo.setAttribute('aPart', new THREE.BufferAttribute(g.part, 1));
  geo.setIndex(g.idx);
  const off = new Float32Array(count * 3), parm = new Float32Array(count * 4), colr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    off[i * 3] = rnd() * tile; off[i * 3 + 1] = rnd() * tile; off[i * 3 + 2] = rnd();
    parm[i * 4] = 0.45 + rnd() * 0.4;
    parm[i * 4 + 1] = sizeMin + rnd() * (sizeMax - sizeMin);
    parm[i * 4 + 2] = rnd() * Math.PI * 2;
    parm[i * 4 + 3] = rnd();
    const c = PAL[Math.floor(rnd() * PAL.length)];
    colr[i * 3] = c.r; colr[i * 3 + 1] = c.g; colr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
  geo.setAttribute('aParm', new THREE.InstancedBufferAttribute(parm, 4));
  geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(colr, 3));
  geo.instanceCount = count;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const mat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    key,
    uniforms: {
      tHeight: { value: world.tHeight }, tColor: { value: world.tColor }, tMask: { value: world.tMask },
      uTime: shared.uTime, uTile: { value: tile }, uCamXZ: shared.uCamXZ,
      uUvScale: { value: world.uvScale }, uUvOffset: { value: world.uvOffset },
      uNear: { value: near }, uFar: { value: far },
    },
    vpars: /* glsl */ `
      attribute vec3 aOff; attribute vec4 aParm; attribute vec3 aCol; attribute float aPart;
      uniform sampler2D tHeight, tColor, tMask;
      uniform float uTime, uTile, uNear, uFar, uUvScale, uUvOffset; uniform vec2 uCamXZ;
      varying vec3 vFCol;`,
    vnormal: 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);',
    vbegin: /* glsl */ `
      float fRnd = aOff.z;
      vec2 fRel = mod(aOff.xy - uCamXZ + uTile*0.5, uTile) - uTile*0.5;
      vec2 fXZ = uCamXZ + fRel;
      float fDist = length(fRel);
      float fFade = (1.0 - smoothstep(uTile*0.36, uTile*0.49, fDist)) * smoothstep(uNear, uFar, fDist);
      vec2 fUv = fXZ*uUvScale + uUvOffset;
      float fH = texture2D(tHeight, fUv).r;
      float fDens = texture2D(tMask, fUv).g;
      float fKeep = step(fRnd*0.98 + 0.01, fDens);
      float fSize = aParm.y * fFade * fKeep;
      float fAng = aParm.z + sin(uTime*1.4 + fXZ.x*0.3 + fXZ.y*0.2 + fRnd*6.0)*0.25;
      float fca = cos(fAng), fsa = sin(fAng);
      vec2 fl = vec2(position.x*fca - position.z*fsa, position.x*fsa + position.z*fca) * fSize;
      float isHead = step(0.5, aPart);
      float fy = mix(position.y*aParm.x, aParm.x + (position.y - 1.0)*aParm.y, isHead);
      float fsway = sin(uTime*1.6 + fXZ.x*0.21 + fXZ.y*0.17)*0.06*aParm.x;
      vec3 transformed = vec3(fXZ.x + fl.x + fsway, fH + fy*fFade*fKeep, fXZ.y + fl.y);
      vec3 stemCol = vec3(0.10,0.26,0.08);
      vec3 headCol = aCol * (0.85 + 0.3*fRnd);
      vec3 ctrCol = mix(headCol, vec3(0.95,0.75,0.15), 0.7);
      vFCol = aPart < 0.5 ? stemCol : (aPart < 1.5 ? headCol : ctrCol);`,
    fpars: 'varying vec3 vFCol;',
    fcolor: 'diffuseColor.rgb = vFCol;',
    fnormal: 'normal = normalize(vNormal);',
    femis: 'totalEmissiveRadiance += vFCol*0.14;',
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = key;
  mesh.userData.fullCount = count;
  return mesh;
}

// ================= 树 =================
function mergeGeos(list) {
  const pos = [], nor = [], idx = [];
  let base = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    const ix = g.index;
    for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    base += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

// 圆润树冠（棒棒糖）：略带起伏的球
function canopyGeometry(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position, nrm = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.12 * fbm(nB, x * 1.5 + y * 1.2 + 5, z * 1.5 - y * 1.0 + 9, 2);
    x *= k; z *= k; y *= k * (y < 0 ? 0.84 : 1.0);
    p.setXYZ(i, x, y, z);
    const l = 1 / Math.hypot(x, y, z);
    nrm.setXYZ(i, x * l, y * l, z * l);
  }
  return g;
}

// 针叶杉：四层叠锥，单位高度 -1..1.5，底部半径 1
function coniferGeometry(segs) {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const r = 1.0 - i * 0.21, h = 1.0, y0 = -1 + i * 0.5;
    const g = new THREE.ConeGeometry(r, h, segs, 1, false);
    g.translate(0, y0 + h / 2, 0);
    const p = g.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v), y = p.getY(v), z = p.getZ(v);
      const k = 1 + 0.17 * fbm(nB, x * 2.0 + i * 3.1, z * 2.0 + y * 1.5, 2);
      p.setXYZ(v, x * k, y, z * k);
    }
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeos(parts);
}

const GREENS = [0x4c9143, 0x5aa046, 0x3f8240, 0x6aae4c, 0x3a7a44, 0x559a48].map((h) => new THREE.Color(h));
const CONIFERS = [0x2f6b4a, 0x3a7a52, 0x2a5f48, 0x35755a, 0x2c6650, 0x33704f].map((h) => new THREE.Color(h));
const PINK_LIGHT = [0xffdbe4, 0xfccbd8, 0xfabdcd, 0xf8b0c4].map((h) => new THREE.Color(h));
const PINK_DEEP = [0xee9fb4, 0xe88ca6, 0xf2a8bc, 0xdf819b].map((h) => new THREE.Color(h));
const PEACH_LIGHT = [0xfbc6c0, 0xf7b4b6, 0xf4a3ad, 0xf9b9b4].map((h) => new THREE.Color(h));
const PEACH_DEEP = [0xeb8496, 0xe5748b, 0xef96a2, 0xe76b83].map((h) => new THREE.Color(h));
const LEAF_ACCENT = [0x6f8f4c, 0x7d9c52, 0x5d7d47, 0x8aa15b].map((h) => new THREE.Color(h));
const PINKS = [...PINK_LIGHT, ...PINK_DEEP];

const fract = (x) => x - Math.floor(x);

// ================= 花树（樱花 / 桃花） =================
// 花簇树冠：把 N 个小簇合并成一个几何体（单位椭球：x/z 半径 1，y 半径 sy）
// 每个簇有独立的球面法线 → 簇与簇之间明暗分明，不再是"一坨"
function blossomCanopyGeometry(rnd, K, clumps, perClump, detail, flowersPer) {
  const base = new THREE.IcosahedronGeometry(1, detail);
  const bp = base.attributes.position, vc = bp.count;
  const total = clumps * perClump;
  const fv = 11;                                   // 一朵五瓣花：1 中心 + 5 瓣尖 + 5 凹点
  const ftris = flowersPer ? total * flowersPer * 10 : 0;
  const nVert = total * vc + ftris * 3;
  const pos = new Float32Array(nVert * 3);
  const nor = new Float32Array(nVert * 3);
  const aH = new Float32Array(nVert);
  const aR = new Float32Array(nVert);
  const aF = new Float32Array(nVert);
  let o = 0;
  const push = (x, y, z, nx, ny, nz, h, r, f) => {
    pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
    nor[o * 3] = nx; nor[o * 3 + 1] = ny; nor[o * 3 + 2] = nz;
    aH[o] = h; aR[o] = r; aF[o] = f;
    o++;
  };
  for (let c = 0; c < clumps; c++) {
    // 团心：斐波那契球面分布（均匀铺开、不留大缝隙），偏上半成伞形
    const u = 1 - ((c + 0.5) / clumps) * 1.62;
    const th = c * 2.399963 + rnd() * 0.55;
    const rr = 0.60 + rnd() * 0.40;
    const sx = Math.sqrt(Math.max(0, 1 - u * u));
    const ccx = Math.cos(th) * sx * rr, ccz = Math.sin(th) * sx * rr;
    const ccy = u * rr * K.sy;
    const clumpR = K.clumpR * (0.80 + rnd() * 0.45);
    for (let k = 0; k < perClump; k++) {
      const a = rnd() * 6.2832, b = rnd() * 2 - 1, rr2 = Math.pow(rnd(), 0.5);
      const s2 = Math.sqrt(Math.max(0, 1 - b * b));
      const cx = ccx + Math.cos(a) * s2 * rr2 * clumpR;
      const cy = ccy + b * rr2 * clumpR * 0.72;
      const cz = ccz + Math.sin(a) * s2 * rr2 * clumpR;
      const rad = K.rMin + (K.rMax - K.rMin) * rnd();
      const hN = Math.min(1, Math.max(0, (cy / K.sy) * 0.5 + 0.5));
      const rn = rnd();
      const gl = 1 / (Math.hypot(cx, cy / K.sy, cz) || 1);
      const gx = cx * gl, gy = (cy / K.sy) * gl, gz = cz * gl;
      for (let v = 0; v < vc; v++) {
        let x = bp.getX(v), y = bp.getY(v), z = bp.getZ(v);
        // 两层噪声：大起伏 + 高频碎边，轮廓不再是光滑球
        const kk = 1 + 0.30 * (fbm(nB, x * 2.6 + o * 0.37, z * 2.6 - y * 2.1, 2))
          + 0.17 * (fbm(nC, x * 7.5 - o * 0.11, z * 7.5 + y * 6.3, 2));
        x *= kk; y *= kk * (y < 0 ? K.flat : 1); z *= kk;
        const mx = x * 0.70 + gx * 0.30, my = y * 0.70 + gy * 0.30, mz = z * 0.70 + gz * 0.30;
        const ml = 1 / (Math.hypot(mx, my, mz) || 1);
        push(cx + x * rad, cy + y * rad, cz + z * rad, mx * ml, my * ml, mz * ml, hN, rn, 0);
      }
      // 簇表面撒五瓣小花（朝向树冠外侧）
      for (let f = 0; f < (flowersPer || 0); f++) {
        let dx = rnd() * 2 - 1, dy = rnd() * 2 - 1, dz = rnd() * 2 - 1;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl; dy /= dl; dz /= dl;
        if (dx * gx + dy * gy + dz * gz < -0.15) { dx = -dx; dy = -dy; dz = -dz; }
        const fr = rad * (0.34 + rnd() * 0.22);
        const px = cx + dx * rad * 1.04, py = cy + dy * rad * 1.04, pz = cz + dz * rad * 1.04;
        // 花所在平面的两个切向量
        let ux = -dz, uy = 0, uz = dx;
        const ul = Math.hypot(ux, uz) || 1;
        ux /= ul; uz /= ul;
        const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
        const fr0 = rnd() * 6.2832;
        const pt = (ang, r) => [
          px + (ux * Math.cos(ang) + wx * Math.sin(ang)) * r,
          py + (uy * Math.cos(ang) + wy * Math.sin(ang)) * r,
          pz + (uz * Math.cos(ang) + wz * Math.sin(ang)) * r,
        ];
        const frn = rnd();
        for (let i = 0; i < 5; i++) {
          const a0 = fr0 + (i / 5) * 6.2832, a1 = fr0 + ((i + 0.5) / 5) * 6.2832, a2 = fr0 + ((i + 1) / 5) * 6.2832;
          const pA = pt(a1, fr), pB = pt(a2, fr * 0.46);
          push(px, py, pz, dx, dy, dz, hN, frn, 1);
          push(pA[0], pA[1], pA[2], dx, dy, dz, hN, frn, 1);
          push(pB[0], pB[1], pB[2], dx, dy, dz, hN, frn, 1);
          const pC = pt(a0, fr * 0.46);
          push(px, py, pz, dx, dy, dz, hN, frn, 1);
          push(pC[0], pC[1], pC[2], dx, dy, dz, hN, frn, 1);
          push(pA[0], pA[1], pA[2], dx, dy, dz, hN, frn, 1);
        }
      }
    }
  }
  base.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aH', new THREE.BufferAttribute(aH, 1));
  g.setAttribute('aR', new THREE.BufferAttribute(aR, 1));
  g.setAttribute('aF', new THREE.BufferAttribute(aF, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.8);
  return g;
}

// 花树骨架：主枝从分叉点伸向树冠，每根主枝再分两根细枝
function floweringSkeleton(t, rnd, K) {
  const R = t.r;
  const forkY = t.y + t.th * K.fork;
  const cy = t.y + t.th + R * 0.34;
  const segs = [];
  const primaryTips = [], twigTips = [];
  const nb = K.nb;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * 6.2832 + rnd() * 0.8;
    const reach = R * (0.46 + rnd() * 0.40);
    const rise = (cy - forkY) + R * K.sy * (0.05 + rnd() * 0.60);
    const ex = t.x + Math.cos(a) * reach, ez = t.z + Math.sin(a) * reach, ey = forkY + rise;
    const mx = t.x + Math.cos(a) * reach * 0.52, mz = t.z + Math.sin(a) * reach * 0.52, my = forkY + rise * 0.62;
    segs.push([t.x, forkY, t.z, mx, my, mz, R * 0.056]);
    segs.push([mx, my, mz, ex, ey, ez, R * 0.034]);
    primaryTips.push([ex, ey, ez]);
    for (let j = 0; j < 2; j++) {
      const a2 = a + (rnd() - 0.5) * 1.7;
      const r2 = reach * (0.30 + rnd() * 0.42);
      const tx = mx + Math.cos(a2) * r2, ty = my + (ey - my) * (0.35 + rnd() * 0.6), tz = mz + Math.sin(a2) * r2;
      segs.push([mx, my, mz, tx, ty, tz, R * 0.020]);
      twigTips.push([tx, ty, tz]);
    }
  }
  // 花簇锚点只取自主枝梢与部分细枝梢，保证枝干和花朵使用同一份骨架
  const anchors = primaryTips.slice();
  for (let i = 0; anchors.length < K.clumps && i < twigTips.length; i++) anchors.push(twigTips[i]);
  return { segs, cy, forkY, anchors };
}

const BLOSSOM = {
  // 樱花：伞状宽冠、簇密、顶部粉白底部玫红
  s: { clumps: 19, per: 7, clumpsLow: 9, perLow: 4, clumpR: 0.26, rMin: 0.072, rMax: 0.128, sy: 0.60, flat: 0.66, light: PINK_LIGHT, deep: PINK_DEEP, bark: 0x5e4030, nb: 6, fork: 0.42 },
  // 桃花：疏朗、簇小、枝干外露、花色更艳
  p: { clumps: 15, per: 5, clumpsLow: 6, perLow: 3, clumpR: 0.22, rMin: 0.058, rMax: 0.102, sy: 0.70, flat: 0.74, light: PEACH_LIGHT, deep: PEACH_DEEP, bark: 0x553a30, nb: 7, fork: 0.34 },
};

// 桃花专用：逐棵按真实枝梢位置生成花簇，枝梢位于花簇中心，不再与树冠各自随机
function peachBlossomGeometry(plans, rnd) {
  const K = BLOSSOM.p;
  const base = new THREE.IcosahedronGeometry(1, 0);
  const bp = base.attributes.position;
  const pos = [], nor = [], aH = [], aR = [], aF = [];
  const push = (x, y, z, nx, ny, nz, h, r, f) => {
    pos.push(x, y, z); nor.push(nx, ny, nz); aH.push(h); aR.push(r); aF.push(f);
  };
  for (const { t, sk } of plans) {
    const R = t.r;
    for (const [ax, ay, az] of sk.anchors) {
      const clumpR = R * K.clumpR * (0.80 + rnd() * 0.45);
      const anchorH = clamp(0.52 + (ay - sk.cy) / (R * 0.85) * 0.46, 0, 1);
      for (let k = 0; k < K.per; k++) {
        const a = rnd() * 6.2832, b = rnd() * 2 - 1, rr2 = Math.sqrt(rnd());
        const s2 = Math.sqrt(Math.max(0, 1 - b * b));
        // 第一团与枝梢同心，其余花团围绕它展开，保证枝梢始终插在花簇内部
        const cx = ax + (k === 0 ? 0 : Math.cos(a) * s2 * rr2 * clumpR * 0.72);
        const cy = ay + (k === 0 ? 0 : b * rr2 * clumpR * 0.52);
        const cz = az + (k === 0 ? 0 : Math.sin(a) * s2 * rr2 * clumpR * 0.72);
        const rad = R * (K.rMin + (K.rMax - K.rMin) * rnd());
        const hN = clamp(anchorH + (cy - ay) / Math.max(0.01, clumpR) * 0.14, 0, 1);
        const rn = rnd();
        const gl = Math.hypot((cx - t.x) / Math.max(0.1, R), (cy - sk.cy) / Math.max(0.1, R * 0.8), (cz - t.z) / Math.max(0.1, R)) || 1;
        const gx = (cx - t.x) / Math.max(0.1, R) / gl;
        const gy = (cy - sk.cy) / Math.max(0.1, R * 0.8) / gl;
        const gz = (cz - t.z) / Math.max(0.1, R) / gl;
        for (let v = 0; v < bp.count; v++) {
          let x = bp.getX(v), y = bp.getY(v), z = bp.getZ(v);
          const kk = 1 + 0.30 * fbm(nB, x * 2.6 + cx * 0.37, z * 2.6 - y * 2.1, 2)
            + 0.17 * fbm(nC, x * 7.5 - cz * 0.11, z * 7.5 + y * 6.3, 2);
          x *= kk; y *= kk * (y < 0 ? K.flat : 1); z *= kk;
          const mx = x * 0.70 + gx * 0.30, my = y * 0.70 + gy * 0.30, mz = z * 0.70 + gz * 0.30;
          const ml = 1 / (Math.hypot(mx, my, mz) || 1);
          push(cx + x * rad, cy + y * rad, cz + z * rad, mx * ml, my * ml, mz * ml, hN, rn, 0);
        }
        // 簇面五瓣小花
        for (let f = 0; f < 5; f++) {
          let dx = rnd() * 2 - 1, dy = rnd() * 2 - 1, dz = rnd() * 2 - 1;
          const dl = Math.hypot(dx, dy, dz) || 1;
          dx /= dl; dy /= dl; dz /= dl;
          if (dx * gx + dy * gy + dz * gz < -0.15) { dx = -dx; dy = -dy; dz = -dz; }
          const fr = rad * (0.34 + rnd() * 0.22);
          const px = cx + dx * rad * 1.04, py = cy + dy * rad * 1.04, pz = cz + dz * rad * 1.04;
          let ux = -dz, uy = 0, uz = dx;
          const ul = Math.hypot(ux, uz) || 1;
          ux /= ul; uz /= ul;
          const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
          const fr0 = rnd() * 6.2832, frn = rnd();
          const pt = (ang, r) => [
            px + (ux * Math.cos(ang) + wx * Math.sin(ang)) * r,
            py + (uy * Math.cos(ang) + wy * Math.sin(ang)) * r,
            pz + (uz * Math.cos(ang) + wz * Math.sin(ang)) * r,
          ];
          for (let i = 0; i < 5; i++) {
            const a0 = fr0 + (i / 5) * 6.2832, a1 = fr0 + ((i + 0.5) / 5) * 6.2832, a2 = fr0 + ((i + 1) / 5) * 6.2832;
            const pA = pt(a1, fr), pB = pt(a2, fr * 0.46), pC = pt(a0, fr * 0.46);
            push(px, py, pz, dx, dy, dz, hN, frn, 1);
            push(pA[0], pA[1], pA[2], dx, dy, dz, hN, frn, 1);
            push(pB[0], pB[1], pB[2], dx, dy, dz, hN, frn, 1);
            push(px, py, pz, dx, dy, dz, hN, frn, 1);
            push(pC[0], pC[1], pC[2], dx, dy, dz, hN, frn, 1);
            push(pA[0], pA[1], pA[2], dx, dy, dz, hN, frn, 1);
          }
        }
      }
    }
  }
  base.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 1));
  g.setAttribute('aR', new THREE.Float32BufferAttribute(aR, 1));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(aF, 1));
  g.computeBoundingSphere();
  return g;
}

// 小路左侧的向日葵花田范围（d = 花株到路中心的左侧距离）
function inSunflowerZone(x, z, pad = 0) {
  if (z < 164 - pad || z > 204 + pad) return false;
  const d = pathX(z) - x;
  return d > 4.8 - pad && d < 17 + pad;
}

export function createTrees(world, shared) {
  const rnd = mulberry32(777);
  const trees = [];
  const hc = Math.cos(HOUSE.rot), hs = Math.sin(HOUSE.rot);
  const housePoint = (lx, lz) => ({ x: HOUSE.x + lx * hc + lz * hs, z: HOUSE.z - lx * hs + lz * hc });
  const houseLocal = (x, z) => {
    const dx = x - HOUSE.x, dz = z - HOUSE.z;
    return { x: dx * hc - dz * hs, z: dx * hs + dz * hc };
  };
  const add = (x, z, r, th, type, list, lobes) => {
    const y = world.height(x, z);
    if (y < 1.2) return;
    const t = { x, y, z, r, th, type, lobes: lobes || 0 };
    trees.push(t);
    if (list) list.push(t);
  };
  const okSpot = (x, z, minH = 2.0) => {
    const y = world.height(x, z);
    if (y < minH || y > 175) return false;
    if (world.slope(x, z) > 0.55) return false;
    if (pathRamp(x, z) > 0.02) return false;
    if (Math.hypot(x - HOUSE.x, z - HOUSE.z) < 16) return false;
    if (Math.hypot(x - ISLAND.x, z - ISLAND.z) < 70) return false;
    if (Math.hypot(x - pathX(140), z - 140) < 36) return false;
    if (Math.abs(x - PIER.x) < 9 && z < PIER.z0 + 26 && z > PIER.z1) return false;
    if (inSunflowerZone(x, z, 3)) return false;
    const hl = houseLocal(x, z);
    if (hl.x > 6 && hl.x < 47 && hl.z > -36 && hl.z < 0) return false;
    return true;
  };

  const near = [], far = [];

  // 手工摆放的特写大树
  const sx = (z) => pathX(z);
  add(sx(205) + 17, 205, 9.0, 9.0, 'g', near, 3);
  add(sx(186) - 16, 186, 7.6, 7.0, 's', near, 2);
  add(sx(300) - 19, 300, 8.6, 8.5, 'g', near, 3);
  add(sx(335) + 21, 335, 7.2, 6.5, 's', near, 2);
  add(sx(118) - 23, 118, 6.0, 6.0, 'g', near, 2);
  add(sx(132) + 23, 132, 6.4, 6.0, 's', near, 2);
  add(sx(96) - 28, 96, 4.6, 5.4, 'c', near);
  add(sx(160) + 26, 160, 5.2, 6.2, 'c', near);
  add(sx(215) - 25, 215, 4.8, 5.6, 'c', near);
  add(sx(265) + 24, 265, 5.4, 6.4, 'c', near);
  add(HOUSE.x - 3, HOUSE.z - 17, 4.8, 4.6, 's', near);
  add(HOUSE.x + 17, HOUSE.z - 13, 5.6, 5.4, 'g', near, 2);
  add(HOUSE.x - 24, HOUSE.z + 9, 4.4, 5.2, 'c', near);
  add(PIER.x - 13, PIER.z0 + 12, 5.0, 5.0, 'g', near, 2);
  add(PIER.x + 14, PIER.z0 + 16, 4.6, 4.4, 's', near);

  // 小屋右后方：近、中、远三层樱花，株型逐层增高并留出天空缺口
  [
    [11, -8, 3.1, 3.5], [38, -9, 3.3, 3.8],
    [19, -15, 3.9, 4.5], [29, -17, 3.7, 4.3],
    [14, -24, 4.3, 5.4], [24, -30, 4.7, 5.8], [36, -28, 4.1, 5.2],
  ].forEach(([lx, lz, r, th]) => {
    const p = housePoint(lx, lz);
    add(p.x, p.z, r, th, 's', near, 2);
  });

  // 湖心岛：一主六辅的桃林，错落围合但仍给中央与传送点留出视线
  add(ISLAND.x + 9, ISLAND.z - 5, 4.1, 4.4, 'p', near, 2);
  add(ISLAND.x - 18, ISLAND.z - 14, 3.2, 3.6, 'p', near, 2);
  add(ISLAND.x + 4, ISLAND.z + 22, 3.0, 3.4, 'p', near, 2);
  add(ISLAND.x - 24, ISLAND.z + 8, 2.5, 2.8, 'p', near, 2);
  add(ISLAND.x + 24, ISLAND.z + 14, 2.9, 3.4, 'p', near, 2);
  add(ISLAND.x - 6, ISLAND.z - 28, 3.1, 3.8, 'p', near, 2);
  add(ISLAND.x + 25, ISLAND.z - 20, 2.7, 3.3, 'p', near, 2);

  const heroN = near.length;   // 手工摆放的树（含小屋后樱花、湖心岛桃树）用高精度花簇树冠

  // 草原散布：樱花 / 阔叶 / 针叶混生
  for (let gz = -280; gz < 1090; gz += 24) {
    for (let gx = -780; gx < 780; gx += 24) {
      const x = gx + (rnd() - 0.5) * 20, z = gz + (rnd() - 0.5) * 20;
      if (!okSpot(x, z)) continue;
      const fn = fbm(nC, x * 0.006 + 3, z * 0.006 + 8, 2) * 0.5 + 0.5;
      if (fn < 0.55) continue;
      const sn = fbm(nB, x * 0.0045 + 60, z * 0.0045 + 25, 2) * 0.5 + 0.5;
      const type = sn > 0.5 ? 's' : (rnd() < 0.32 ? 'c' : 'g');
      const r = 3.0 + rnd() * 2.6, th = r * (0.85 + rnd() * 0.35);
      add(x, z, r, th, type, Math.hypot(x, z - 60) < 430 ? near : far);
    }
  }
  // 远处丘陵上的连绵树群（针叶为主）
  for (let gz = -700; gz < 1180; gz += 16) {
    for (let gx = -1180; gx < 1180; gx += 16) {
      if (Math.abs(gx) < 500 && gz < 700 && gz > -280) continue;
      const x = gx + (rnd() - 0.5) * 14, z = gz + (rnd() - 0.5) * 14;
      if (!okSpot(x, z, 4)) continue;
      const fn = fbm(nC, x * 0.005 + 13, z * 0.005 + 31, 2) * 0.5 + 0.5;
      if (fn < 0.5) continue;
      const type = rnd() < 0.62 ? 'c' : 'g';
      const r = 3.2 + rnd() * 3.2, th = r * (0.8 + rnd() * 0.4);
      add(x, z, r, th, type, far);
    }
  }

  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  const swayV = /* glsl */ `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x*0.13 + instanceMatrix[3].z*0.11;
        float amp = 0.030*(1.0 + position.y);
        transformed.x += sin(uTime*1.2 + ph)*amp;
        transformed.z += cos(uTime*0.95 + ph*1.3)*amp;
        transformed.y += sin(uTime*1.6 + ph*0.7)*amp*0.5;
        vSeed = fract(ph*0.37);
      #else
        vSeed = 0.0;
      #endif
      vLoc = position;`;
  const canopyMat = patch(new THREE.MeshLambertMaterial(), {
    key: 'canopy',
    uniforms: { uTime: shared.uTime },
    vpars: 'uniform float uTime; varying vec3 vLoc; varying float vSeed;',
    vbegin: swayV,
    fpars: 'varying vec3 vLoc; varying float vSeed;\n' + GLSL_NOISE,
    fcolor: /* glsl */ `
      float leafN = vnoise3(vLoc*5.0 + vSeed*17.0);
      float leafN2 = vnoise3(vLoc*13.0 + vSeed*5.0);
      float top = smoothstep(-0.8, 0.8, vLoc.y);
      float clump = smoothstep(0.24, 0.76, leafN);
      diffuseColor.rgb *= mix(0.68, 1.28, top) * mix(0.86, 1.14, clump) * (0.96 + 0.08*leafN2);`,
  });
  // 花簇树冠材质：按簇的高度混入深浅两色，簇间有明暗与细碎噪声
  const blossomMat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    key: 'blossom',
    uniforms: { uTime: shared.uTime },
    vpars: 'uniform float uTime; attribute float aH; attribute float aR; attribute float aF; varying float vH; varying float vR; varying float vF; varying vec3 vB;',
    vbegin: /* glsl */ `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x*0.13 + instanceMatrix[3].z*0.11;
        float amp = 0.030*(1.0 + position.y);
        transformed.x += sin(uTime*1.2 + ph)*amp;
        transformed.z += cos(uTime*0.95 + ph*1.3)*amp;
        transformed.y += sin(uTime*1.6 + ph*0.7)*amp*0.5;
      #endif
      vH = aH; vR = aR; vF = aF; vB = position;`,
    fpars: 'varying float vH; varying float vR; varying float vF; varying vec3 vB;\n' + GLSL_NOISE,
    fcolor: /* glsl */ `
      float hh = clamp(vH + (vR - 0.5) * 0.36, 0.0, 1.0);
      vec3 deepC = diffuseColor.rgb * vec3(0.95, 0.56, 0.72);
      diffuseColor.rgb = mix(deepC, diffuseColor.rgb, smoothstep(0.08, 0.80, hh));
      float fine = vnoise3(vB * 7.0);
      diffuseColor.rgb *= (0.82 + 0.34 * vR) * (0.90 + 0.20 * fine) * mix(0.78, 1.10, smoothstep(0.0, 0.9, vH));
      // 表面五瓣小花：更亮更白，瓣尖带一点粉
      if (vF > 0.5) {
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.10, 1.08) + vec3(0.05), 0.85);
      }`,
  });
  const peachBlossomMat = new THREE.MeshLambertMaterial({ color: 0xf8c3c7, side: THREE.DoubleSide });
  peachBlossomMat.onBeforeCompile = blossomMat.onBeforeCompile;
  peachBlossomMat.customProgramCacheKey = blossomMat.customProgramCacheKey;
  const coniferMat = patch(new THREE.MeshLambertMaterial(), {
    key: 'conifer',
    uniforms: { uTime: shared.uTime },
    vpars: 'uniform float uTime; varying vec3 vLoc; varying float vSeed;',
    vbegin: swayV,
    fpars: 'varying vec3 vLoc; varying float vSeed;\n' + GLSL_NOISE,
    fcolor: /* glsl */ `
      float leafN = vnoise3(vLoc*6.0 + vSeed*17.0);
      float top = smoothstep(-1.0, 1.5, vLoc.y);
      float tier = fract((vLoc.y + 1.0)/0.5);
      float ao = mix(0.60, 1.0, smoothstep(0.0, 0.55, tier));
      float clump = smoothstep(0.24, 0.76, leafN);
      diffuseColor.rgb *= mix(0.82, 1.22, top) * ao * mix(0.86, 1.14, clump);`,
  });

  // 把树展开成实例记录；近景花树用多簇树冠，远景保留单冠以控制绘制量
  function expand(list, detailed = false, heroLimit = 0, plans = null) {
    const round = [], conifer = [];
    const blossom = { s: [], p: [] }, hero = { s: [], p: [] };
    let idx = 0;
    for (const t of list) {
      const isHero = idx < heroLimit;
      idx++;
      if (t.type === 'c') {
        const R = t.r * 0.62, H = t.th * 0.55 + t.r * 2.1, sy = H / 2.5;
        conifer.push({ x: t.x, y: t.y + t.th * 0.35 + sy, z: t.z, sx: R, sy, sz: R, rot: rnd() * 6.28, pal: CONIFERS });
      } else if (detailed && (t.type === 's' || t.type === 'p')) {
        const K = BLOSSOM[t.type];
        // 桃花走逐棵真实枝梢花簇，不进入通用实例花冠
        if (t.type === 'p') continue;
        const sk = plans && plans.get(t) || floweringSkeleton(t, rnd, K);
        (isHero ? hero : blossom).s.push({
          x: t.x, y: sk.cy, z: t.z,
          sx: t.r * (0.96 + rnd() * 0.10), sy: t.r, sz: t.r * (0.96 + rnd() * 0.10),
          rot: rnd() * 6.28, pal: K.light,
        });
      } else {
        const sx2 = t.r * (0.92 + rnd() * 0.2), sy2 = t.r * (0.80 + rnd() * 0.45);
        const pal = t.type === 's' ? PINKS : GREENS;
        round.push({
          x: t.x, y: t.y + t.th + t.r * 0.5, z: t.z,
          sx: sx2, sy: sy2, sz: sx2, rot: rnd() * 6.28, pal,
        });
        const lobes = t.lobes || (rnd() < 0.28 ? 2 : 1);
        for (let i = 1; i < lobes; i++) {
          const a = rnd() * 6.28, d = t.r * 0.55, k = 0.60 + rnd() * 0.22;
          round.push({
            x: t.x + Math.cos(a) * d, y: t.y + t.th + t.r * 0.5 + (rnd() - 0.3) * t.r * 0.5, z: t.z + Math.sin(a) * d,
            sx: sx2 * k, sy: sy2 * k, sz: sx2 * k, rot: rnd() * 6.28, pal,
          });
        }
      }
    }
    return { round, conifer, blossom, hero };
  }

  function buildInst(recs, geo, mat, cast, cull) {
    const mesh = new THREE.InstancedMesh(geo, mat, recs.length);
    recs.forEach((r, i) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.rotation.set(0, r.rot, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.copy(r.pal[Math.floor(rnd() * r.pal.length)]);
      col.offsetHSL((rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.05);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = cast; mesh.receiveShadow = true;
    mesh.frustumCulled = !!cull;
    if (cull) mesh.computeBoundingSphere();
    return mesh;
  }
  function buildTrunk(list, cull) {
    const g = new THREE.CylinderGeometry(0.5, 0.78, 1, 7, 1).translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial(), list.length);
    col.setRGB(1, 1, 1);
    list.forEach((t, i) => {
      const isC = t.type === 'c';
      const flowering = t.type === 's' || t.type === 'p';
      const h = isC ? t.th * 0.5 + 1.4 : (flowering ? t.th * BLOSSOM[t.type].fork + t.r * 0.12 : t.th + t.r * 0.62);
      const rad = isC ? t.r * 0.13 : t.r * 0.15;
      dummy.position.set(t.x, t.y - 0.4, t.z);
      dummy.scale.set(rad, h, rad);
      dummy.rotation.set(0, rnd() * 6.28, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHex(t.type === 'p' ? 0x5b3d32 : (t.type === 's' ? 0x684733 : (isC ? 0x574537 : 0x755038)));
      col.offsetHSL(0, 0, (rnd() - 0.5) * 0.06);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.frustumCulled = !!cull;
    if (cull) mesh.computeBoundingSphere();
    return mesh;
  }
  function buildFloweringBranches(list, flowerPlans = null) {
    const flowering = list.filter((t) => t.type === 's' || t.type === 'p');
    if (!flowering.length) return null;
    const rndB = mulberry32(3131);
    const plans = flowering.map((t) => ({ t, sk: flowerPlans && flowerPlans.get(t) || floweringSkeleton(t, rndB, BLOSSOM[t.type]) }));
    const total = plans.reduce((sum, p) => sum + p.sk.segs.length, 0);
    const geo = new THREE.CylinderGeometry(0.62, 1.0, 1, 6).translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), total);
    const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), pos = new THREE.Vector3();
    let n = 0;
    for (const { t, sk } of plans) {
      const K = BLOSSOM[t.type];
      for (const [x1, y1, z1, x2, y2, z2, rad] of sk.segs) {
        pos.set(x1, y1, z1);
        dir.set(x2 - x1, y2 - y1, z2 - z1);
        const len = dir.length();
        if (len < 1e-4) continue;
        dir.normalize();
        dummy.position.copy(pos);
        dummy.quaternion.setFromUnitVectors(up, dir);
        dummy.scale.set(rad, len, rad);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        col.setHex(K.bark).offsetHSL(0, 0, (rnd() - 0.5) * 0.06);
        mesh.setColorAt(n, col);
        n++;
      }
    }
    dummy.quaternion.identity();
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  // 先固定每棵花树的枝干与枝梢方案，树冠、花朵、枝干全部引用同一份数据
  const rndPlan = mulberry32(9091);
  const flowerPlans = new Map(), peachPlans = [];
  for (const t of near) {
    if (t.type !== 's' && t.type !== 'p') continue;
    const sk = floweringSkeleton(t, rndPlan, BLOSSOM[t.type]);
    flowerPlans.set(t, sk);
    if (t.type === 'p') peachPlans.push({ t, sk });
  }
  const eNear = expand(near, true, heroN, flowerPlans);
  const flowerBranches = buildFloweringBranches(near, flowerPlans);
  group.add(
    buildInst(eNear.round, canopyGeometry(4), canopyMat, true),
    buildInst(eNear.conifer, coniferGeometry(10), coniferMat, true),
    buildTrunk(near),
  );
  // 花簇树冠：樱花 / 桃花 × 高质（手工摆放）/ 低质（草原散布）
  {
    const rndC = mulberry32(2024);
    for (const kind of ['s']) {
      const K = BLOSSOM[kind];
      const hi = blossomCanopyGeometry(rndC, K, K.clumps, K.per, 0, 5);
      const lo = blossomCanopyGeometry(rndC, K, K.clumpsLow, K.perLow, 0, 3);
      if (eNear.hero[kind].length) group.add(buildInst(eNear.hero[kind], hi, blossomMat, true));
      if (eNear.blossom[kind].length) group.add(buildInst(eNear.blossom[kind], lo, blossomMat, true));
    }
  }
  if (peachPlans.length) {
    const peachMesh = new THREE.Mesh(peachBlossomGeometry(peachPlans, mulberry32(2025)), peachBlossomMat);
    peachMesh.castShadow = true; peachMesh.receiveShadow = true;
    group.add(peachMesh);
  }
  if (flowerBranches) group.add(flowerBranches);

  // 远处的树按 6×6 分块，每块独立做视锥剔除（画面完全一致，只是少画看不见的树）
  const CELLS = 6, cellSize = (HALF * 2) / CELLS;
  const farRoundGeo = canopyGeometry(1), farConiferGeo = coniferGeometry(6);
  const cells = new Map();
  for (const t of far) {
    const k = Math.floor((t.x + HALF) / cellSize) * 100 + Math.floor((t.z + HALF) / cellSize);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(t);
  }
  for (const arr of cells.values()) {
    const e = expand(arr, false);
    group.add(buildInst(e.round, farRoundGeo, canopyMat, false, true));
    group.add(buildInst(e.conifer, farConiferGeo, coniferMat, false, true));
    group.add(buildTrunk(arr, true));
  }
  group.name = 'trees';
  return { group, count: trees.length, nearCount: near.length, farCount: far.length, records: trees };
}

// ================= 向日葵花田 =================
// 单片花瓣：根部窄、肩部宽、花尖收拢；沿长度向后卷，中脉下陷成 V 形（不再是平面圆片）
function petalStripGeo(len, wid, curl, segs, dipAmt) {
  const pos = [], aT = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = wid * (t < 0.42
      ? 0.34 + 0.66 * Math.sin((t / 0.42) * Math.PI / 2)
      : Math.pow(Math.max(0, Math.cos(((t - 0.42) / 0.58) * Math.PI / 2)), 0.48));
    const y = t * len;
    const z0 = -curl * t * t;
    const dip = dipAmt * (1 - t * 0.6);
    pos.push(-w / 2, y, z0 + dip * 0.9, 0, y, z0 - dip * 0.5, w / 2, y, z0 + dip * 0.9);
    aT.push(t, t, t);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 3, b = (i + 1) * 3;
    idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 合并几何体（保留 position / normal / aT）
function mergeWithT(list) {
  const pos = [], nor = [], aT = [], idx = [];
  let base = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.aT;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      aT.push(t ? t.getX(i) : 0);
    }
    const ix = g.index;
    for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    base += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
  out.setIndex(idx);
  return out;
}

// 花头：外层长瓣 + 内层短瓣错位排列，整体向后翻成浅碟形
function sunflowerHeadGeometry() {
  const parts = [];
  const ring = (n, len, wid, r0, curl, off) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + off;
      const g = petalStripGeo(len, wid, curl, 2, 0.013);
      g.rotateZ(a - Math.PI / 2);
      g.translate(Math.cos(a) * r0, Math.sin(a) * r0, 0);
      parts.push(g);
    }
  };
  ring(13, 0.215, 0.098, 0.088, 0.070, 0);
  ring(13, 0.150, 0.078, 0.070, 0.022, Math.PI / 13);
  const out = mergeWithT(parts);
  out.rotateX(-0.22).translate(0, 1.93, 0);
  return out;
}

// 花盘：微凸的扁球（不是薄圆片）
function sunflowerCenterGeometry() {
  const g = new THREE.SphereGeometry(0.105, 14, 8);
  g.scale(1, 1, 0.36);
  g.translate(0, 0, 0.010);
  g.computeVertexNormals();
  g.rotateX(-0.22).translate(0, 1.93, 0);
  return g;
}

// 心形大叶：中脉下陷、叶尖下垂
function heartLeafGeo(len, wid) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(-wid * 0.85, -len * 0.06, -wid * 1.18, len * 0.22, -wid * 0.78, len * 0.55);
  s.bezierCurveTo(-wid * 0.46, len * 0.80, -wid * 0.15, len * 0.94, 0, len);
  s.bezierCurveTo(wid * 0.15, len * 0.94, wid * 0.46, len * 0.80, wid * 0.78, len * 0.55);
  s.bezierCurveTo(wid * 1.18, len * 0.22, wid * 0.85, -len * 0.06, 0, 0);
  const g = new THREE.ShapeGeometry(s, 5);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), t = y / len;
    const fold = Math.abs(x) * 0.16;                 // 两侧上翘
    const droop = -0.26 * len * t * t;               // 叶尖下垂
    const wave = Math.sin(t * 7.0 + x * 9.0) * 0.010;
    p.setZ(i, fold + droop + wave);
  }
  g.computeVertexNormals();
  g.rotateX(-Math.PI / 2);                           // 叶尖朝 -Z，厚度方向变 Y
  return g;
}

function sunflowerStemGeometry() {
  const stem = new THREE.CylinderGeometry(0.017, 0.032, 1.92, 6, 6).translate(0, 0.96, 0);
  const sp = stem.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const y = sp.getY(i);
    sp.setX(i, sp.getX(i) + 0.055 * Math.sin(y * 1.15));
    sp.setZ(i, sp.getZ(i) + 0.030 * Math.sin(y * 0.8 + 0.6));
  }
  stem.computeVertexNormals();
  const stemT = new THREE.BufferGeometry();
  stemT.copy(stem);
  const parts = [stemT];
  // 6 片心形叶，螺旋分布，越往上越小
  [[0.32, 0.0, 0.38, 0.27], [0.60, 2.2, 0.40, 0.29], [0.86, 4.3, 0.36, 0.26],
    [1.10, 1.1, 0.32, 0.23], [1.32, 3.3, 0.27, 0.19], [1.54, 5.4, 0.22, 0.15], [1.72, 0.7, 0.17, 0.12]].forEach(([y, yaw, len, wid], i) => {
    const g = heartLeafGeo(len, wid);
    g.rotateY(yaw);
    g.translate(Math.cos(yaw) * 0.03, y, -Math.sin(yaw) * 0.03);
    const n = g.attributes.position.count;
    const aT = new Float32Array(n).fill(0.0);
    g.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    parts.push(g);
  });
  return mergeWithT(parts);
}

export function createSunflowers(world, shared, treeRecords = []) {
  const rnd = mulberry32(4242);
  const specs = [];
  const smooth = (v) => v * v * (3 - 2 * v);
  const length = Math.hypot(SIDE_PATH.x1 - SIDE_PATH.x0, SIDE_PATH.z1 - SIDE_PATH.z0);
  const tStep = 1.72 / length, dStep = 1.82;
  for (let t = 0.04; t <= 0.965; t += tStep) {
    const u = (t - 0.04) / 0.925;
    const taper = Math.pow(Math.max(0, Math.sin(Math.PI * (0.07 + u * 0.86))), 0.58);
    const edgeOff = 2.55 + 12.0 * taper;
    const x0 = SIDE_PATH.x0 + (SIDE_PATH.x1 - SIDE_PATH.x0) * t;
    const z0 = sidePathZ(x0);
    const slope = (sidePathZ(x0 + 0.25) - sidePathZ(x0 - 0.25)) / 0.5;
    const il = 1 / Math.hypot(1, slope);
    for (const side of [-1, 1]) {
      const nx = side * (-slope) * il, nz = side * il;
      for (let off = 2.65; off < edgeOff; off += dStep) {
        if (rnd() < 0.06) continue;
        const tt = Math.min(0.98, Math.max(0.025, t + (rnd() - 0.5) * tStep * 0.78));
        const px = SIDE_PATH.x0 + (SIDE_PATH.x1 - SIDE_PATH.x0) * tt;
        const pz = sidePathZ(px);
        const sl = (sidePathZ(px + 0.25) - sidePathZ(px - 0.25)) / 0.5;
        const il2 = 1 / Math.hypot(1, sl);
        const enx = side * (-sl) * il2, enz = side * il2;
        const edge = edgeOff + Math.sin(px * 0.14 + side) * 1.45 + Math.sin(pz * 0.09 + 1.4) * 0.9;
        const dd = off + (rnd() - 0.5) * 1.35;
        if (dd > edge) continue;
        const x = px + enx * dd, zz = pz + enz * dd;
        const y = world.height(x, zz);
        if (y < 1.5 || world.slope(x, zz) > 0.42) continue;

        let blocked = false, nearest = 99;
        for (const tr of treeRecords) {
          const dist = Math.hypot(x - tr.x, zz - tr.z);
          const trunk = tr.r * (tr.type === 'c' ? 0.20 : 0.16) + 0.55;
          if (dist < trunk) { blocked = true; break; }
          const edgeDist = dist - tr.r * (tr.type === 'c' ? 0.55 : 0.68);
          if (edgeDist < nearest) nearest = edgeDist;
        }
        if (blocked) continue;
        const open = smooth(Math.max(0, Math.min(1, (nearest - 1.5) / 9)));
        const roadLift = 1 - smooth(Math.max(0, Math.min(1, (dd - 3.2) / 9)));
        const s = 0.82 + open * 0.44 + roadLift * 0.06 + rnd() * 0.10;
        specs.push({
          x, y, z: zz, s,
          yaw: Math.atan2(-enx, -enz) + (rnd() - 0.5) * 0.95,
          shade: rnd(),
        });
      }
    }
  }
  // 靠路主花分布在两侧路肩，保证每一段支路都有正对花盘
  [0.12, 0.25, 0.39, 0.53, 0.67, 0.81, 0.92].forEach((t, i) => {
    const px = SIDE_PATH.x0 + (SIDE_PATH.x1 - SIDE_PATH.x0) * t, pz = sidePathZ(px);
    const slope = (sidePathZ(px + 0.25) - sidePathZ(px - 0.25)) / 0.5, il = 1 / Math.hypot(1, slope);
    const side = i % 2 ? 1 : -1, nx = side * (-slope) * il, nz = side * il, off = 2.35;
    const x = px + nx * off, z = pz + nz * off, y = world.height(x, z);
    if (y > 1.5) specs.push({ x, y, z, s: 1.26 + (i % 3) * 0.045, yaw: Math.atan2(-nx, -nz) + (rnd() - 0.5) * 0.32, shade: rnd() });
  });

  const swayPars = 'uniform float uTime;';
  const swayBegin = /* glsl */ `
    vec3 transformed = vec3(position);
    #ifdef USE_INSTANCING
      float sfPh = instanceMatrix[3].x*0.21 + instanceMatrix[3].z*0.15;
      float sfBend = sin(uTime*0.72 + sfPh)*0.040 + sin(uTime*1.13 + sfPh*1.6)*0.015;
      float sfTop = max(position.y, 0.0);
      transformed.x += sfBend*sfTop*sfTop*0.17;
      transformed.z += sfBend*sfTop*sfTop*0.11;
    #endif`;
  const swayMat = (key, color, opt = {}, extra = {}) => patch(new THREE.MeshLambertMaterial({
    color, side: THREE.DoubleSide, ...opt,
  }), {
    key, uniforms: { uTime: shared.uTime },
    vpars: swayPars + (extra.vpars || ''),
    vbegin: swayBegin + String.fromCharCode(10) + (extra.vbegin || ''),
    fpars: extra.fpars, fcolor: extra.fcolor,
  });

  const stemMat = swayMat('sunflowerStem', 0xffffff);
  // 花瓣：根部深橙 → 尖端亮黄，瓣间有细微色差
  const petalMat = swayMat('sunflowerPetal', 0xffffff, { emissive: 0x6b4a00, emissiveIntensity: 0.2 }, {
    vpars: 'attribute float aT; varying float vT;',
    vbegin: 'vT = aT;',
    fpars: 'varying float vT;',
    fcolor: `
      vec3 rootCol = diffuseColor.rgb * vec3(0.92, 0.50, 0.14);
      vec3 tipCol = diffuseColor.rgb * vec3(1.10, 1.06, 0.74);
      diffuseColor.rgb = mix(rootCol, tipCol, smoothstep(0.04, 0.70, vT));`,
  });
  // 花盘：中心深棕 + 细密籽粒 + 外圈橙黄环
  const centerMat = swayMat('sunflowerCenter', 0xffffff, {}, {
    vpars: 'varying vec3 vC;',
    vbegin: 'vC = position;',
    fpars: 'varying vec3 vC;\n' + GLSL_NOISE,
    fcolor: `
      vec2 q = vC.xy - vec2(0.0, 1.93);
      float rr = length(q) / 0.105;
      float seed = vnoise(q * 190.0) * 0.55 + vnoise(q * 420.0) * 0.45;
      vec3 core = diffuseColor.rgb * vec3(0.66, 0.60, 0.52);
      vec3 ringC = diffuseColor.rgb * vec3(1.85, 1.08, 0.40);
      vec3 cc = mix(core, ringC, smoothstep(0.60, 0.97, rr));
      diffuseColor.rgb = cc * (0.70 + 0.60 * seed);`,
  });
  const stemMesh = new THREE.InstancedMesh(sunflowerStemGeometry(), stemMat, specs.length);
  const petalMesh = new THREE.InstancedMesh(sunflowerHeadGeometry(), petalMat, specs.length);
  const centerMesh = new THREE.InstancedMesh(sunflowerCenterGeometry(), centerMat, specs.length);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  specs.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    stemMesh.setMatrixAt(i, dummy.matrix); petalMesh.setMatrixAt(i, dummy.matrix); centerMesh.setMatrixAt(i, dummy.matrix);
    col.setHex(0x3d7a30).offsetHSL((p.shade - 0.5) * 0.03, 0, (p.shade - 0.5) * 0.09);
    stemMesh.setColorAt(i, col);
    col.setHex(0xffd034).offsetHSL((p.shade - 0.5) * 0.025, 0, (p.shade - 0.5) * 0.07);
    petalMesh.setColorAt(i, col);
    col.setHex(0x70431f).offsetHSL(0, 0, (p.shade - 0.5) * 0.07);
    centerMesh.setColorAt(i, col);
  });
  [stemMesh, petalMesh, centerMesh].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = true; m.receiveShadow = true;
    m.computeBoundingSphere();
  });
  const group = new THREE.Group();
  group.name = 'sunflowers';
  group.add(stemMesh, petalMesh, centerMesh);
  return { group, count: specs.length };
}

// ================= 飘落的樱花瓣 =================
export function createPetals(world, shared) {
  const count = 900, tile = 80;
  const rnd = mulberry32(99);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  const off = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { off[i * 3] = rnd() * tile; off[i * 3 + 1] = rnd() * tile; off[i * 3 + 2] = rnd(); }
  geo.setAttribute('aOff', new THREE.BufferAttribute(off, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: {
      uTime: shared.uTime, uTile: { value: tile }, uCamXZ: shared.uCamXZ, uScale: shared.uPointScale,
      tHeight: { value: world.tHeight }, uUvScale: { value: world.uvScale }, uUvOffset: { value: world.uvOffset },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOff;
      uniform float uTime, uTile, uScale, uUvScale, uUvOffset; uniform vec2 uCamXZ; uniform sampler2D tHeight;
      varying float vA; varying float vRot;
      void main(){
        float rnd = aOff.z;
        vec2 rel = mod(aOff.xy - uCamXZ + uTile*0.5, uTile) - uTile*0.5;
        vec2 xz = uCamXZ + rel;
        float h = texture2D(tHeight, xz*uUvScale + uUvOffset).r;
        float fall = fract(uTime*0.055*(0.7 + 0.6*rnd) + rnd*7.0);
        float y = max(h, 0.0) + 10.0*(1.0 - fall) + 0.4;
        xz += vec2(sin(uTime*0.8 + rnd*40.0)*1.3 + fall*7.0, cos(uTime*0.6 + rnd*30.0)*1.3 + fall*3.0);
        float dist = length(rel);
        vA = smoothstep(0.0, 0.08, fall) * smoothstep(1.0, 0.85, fall) * (1.0 - smoothstep(uTile*0.36, uTile*0.49, dist));
        vRot = uTime*2.0 + rnd*30.0;
        vec4 mv = viewMatrix * vec4(xz.x, y, xz.y, 1.0);
        gl_PointSize = min(0.20 * uScale / max(-mv.z, 0.1), 14.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying float vRot;
      void main(){
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vRot), s = sin(vRot);
        p = vec2(p.x*c - p.y*s, p.x*s + p.y*c);
        p.x *= 1.9;
        float a = smoothstep(0.5, 0.34, length(p)) * vA * 0.9;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.95, 0.55, 0.66), a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  pts.name = 'petals';
  return pts;
}
