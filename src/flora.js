// 植被：包裹式高草丛、多色小花、棒棒糖树与樱花林
import * as THREE from 'three';
import { mulberry32, fbm } from './noise.js';
import { GLSL_NOISE, patch } from './glsl.js';
import { WORLD, HALF, WATER_Y, LAKE, ISLAND, HOUSE, PIER, pathRamp, pathX, nC, nB, clamp } from './world.js';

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
const PINKS = [0xf6b3c6, 0xf9c5d4, 0xf2a0b8, 0xf7c2d2, 0xee9bb4, 0xf4aec4].map((h) => new THREE.Color(h));

export function createTrees(world, shared) {
  const rnd = mulberry32(777);
  const trees = [];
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
  add(HOUSE.x + 15, HOUSE.z + 4, 5.2, 5.0, 's', near, 2);
  add(HOUSE.x - 3, HOUSE.z - 17, 4.8, 4.6, 's', near);
  add(HOUSE.x + 17, HOUSE.z - 13, 5.6, 5.4, 'g', near, 2);
  add(HOUSE.x - 24, HOUSE.z + 9, 4.4, 5.2, 'c', near);
  add(PIER.x - 13, PIER.z0 + 12, 5.0, 5.0, 'g', near, 2);
  add(PIER.x + 14, PIER.z0 + 16, 4.6, 4.4, 's', near);

  // 湖心岛：一圈樱花
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + rnd() * 0.25;
    const rad = 24 + rnd() * 9;
    add(ISLAND.x + Math.cos(a) * rad, ISLAND.z + Math.sin(a) * rad, 3.2 + rnd() * 1.3, 3.4 + rnd() * 1.2, 's', near, rnd() < 0.3 ? 2 : 1);
  }
  add(ISLAND.x + 3, ISLAND.z - 2, 5.2, 5.4, 's', near, 2);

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

  // 把树展开成实例记录（阔叶可带多瓣）
  function expand(list) {
    const round = [], conifer = [];
    for (const t of list) {
      if (t.type === 'c') {
        const R = t.r * 0.62, H = t.th * 0.55 + t.r * 2.1, sy = H / 2.5;
        conifer.push({ x: t.x, y: t.y + t.th * 0.35 + sy, z: t.z, sx: R, sy, sz: R, rot: rnd() * 6.28, pal: CONIFERS });
      } else {
        const pal = t.type === 's' ? PINKS : GREENS;
        const sx2 = t.r * (0.92 + rnd() * 0.2), sy2 = t.r * (0.80 + rnd() * 0.45);
        round.push({ x: t.x, y: t.y + t.th + t.r * 0.5, z: t.z, sx: sx2, sy: sy2, sz: sx2, rot: rnd() * 6.28, pal });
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
    return { round, conifer };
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
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0x7c5334 }), list.length);
    list.forEach((t, i) => {
      const isC = t.type === 'c';
      const h = isC ? t.th * 0.5 + 1.4 : t.th + t.r * 0.62;
      const rad = isC ? t.r * 0.13 : t.r * 0.15;
      dummy.position.set(t.x, t.y - 0.4, t.z);
      dummy.scale.set(rad, h, rad);
      dummy.rotation.set(0, rnd() * 6.28, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.frustumCulled = !!cull;
    if (cull) mesh.computeBoundingSphere();
    return mesh;
  }

  const eNear = expand(near);
  group.add(
    buildInst(eNear.round, canopyGeometry(4), canopyMat, true),
    buildInst(eNear.conifer, coniferGeometry(10), coniferMat, true),
    buildTrunk(near),
  );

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
    const e = expand(arr);
    group.add(buildInst(e.round, farRoundGeo, canopyMat, false, true));
    group.add(buildInst(e.conifer, farConiferGeo, coniferMat, false, true));
    group.add(buildTrunk(arr, true));
  }
  group.name = 'trees';
  return { group, count: trees.length, nearCount: near.length, farCount: far.length };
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
