// 世界定义：高度场、湖、岛、雪山、冰川谷、土路 + 烘焙贴图 + 地形网格
import * as THREE from 'three';
import { makePerlin, fbm, ridged } from './noise.js';
import { GLSL_NOISE, patch } from './glsl.js';

export const WORLD = 2400, HALF = WORLD / 2, SEG = 768, CELL = WORLD / SEG, N = SEG + 1;
export const WATER_Y = 0;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const nA = makePerlin(101), nB = makePerlin(202), nC = makePerlin(303);
const gauss = (dx, dz, s) => Math.exp(-(dx * dx + dz * dz) / (s * s));

// ---------- 布局 ----------
export const LAKE = { x: 0, z: -150, rx: 290, rz: 215 };
export const ISLAND = { x: -35, z: -150, r: 46 };
export const HOUSE = { x: 104, z: 88, rot: -1.25, y: 3.3 };
export const GL = { zTop: -1180, zEnd: -300, x0: 42 };
export const PIER = { x: 30, w: 3.4, y: 1.25, z0: 0, z1: 0 };

export function glacierU(z) { return clamp((GL.zEnd - z) / (GL.zEnd - GL.zTop), 0, 1); }
export function glacierCx(z) { const u = glacierU(z); return GL.x0 + 135 * Math.sin(u * 2.7) * smoothstep(0, 0.4, u); }
export function glacierHalfW(z) { const u = glacierU(z); return 72 + 40 * Math.sin(Math.PI * Math.min(1, u * 1.1)) + 50 * Math.pow(1 - u, 2.2); }
export function glacierSurf(z) { const u = glacierU(z); return 16 + 420 * Math.pow(u, 1.35); }
// 冰川表面高度（与冰川网格一致），用于在冰面上行走
export function glacierSurfAt(x, z) {
  if (z > GL.zEnd + 1 || z < GL.zTop) return -1e9;
  const cx = glacierCx(z), hw = glacierHalfW(z);
  const s = (x - cx) / (hw * 0.96);
  if (Math.abs(s) > 1) return -1e9;
  const a = Math.abs(s);
  return glacierSurf(z) + 6 * (1 - s * s) - 30 * a * a * a
    + 2.6 * Math.sin(z * 0.085 + 2.5 * fbm(nB, x * 0.015, z * 0.015, 2)) * (1 - 0.5 * a)
    + 1.1 * Math.sin(z * 0.31 + 3.0 * fbm(nC, x * 0.02, z * 0.02, 2))
    + 2.2 * fbm(nC, x * 0.03, z * 0.03, 2);
}

export function pathX(z) {
  const zz = Math.min(z, 1150);
  return 30 + smoothstep(40, 170, zz) * (62 * Math.sin((zz - 40) / 150) + 34 * Math.sin(zz / 57 + 1.3));
}

// 主路左侧的向日葵花田支路：x 从左向右单调，z 做一条平缓 S 弯
export const SIDE_PATH = { x0: pathX(258), x1: -56, z0: 258, z1: 252, halfWidth: 1.05 };
const SIDE_ZP1 = SIDE_PATH.z0 + 24, SIDE_ZP2 = SIDE_PATH.z1 - 28;
export function sidePathT(x) {
  return clamp((SIDE_PATH.x0 - x) / (SIDE_PATH.x0 - SIDE_PATH.x1), 0, 1);
}
export function sidePathZ(x) {
  const t = sidePathT(x), u = 1 - t;
  return u * u * u * SIDE_PATH.z0 + 3 * u * u * t * SIDE_ZP1
    + 3 * u * t * t * SIDE_ZP2 + t * t * t * SIDE_PATH.z1;
}
export function sidePathDist(x, z) {
  if (x < SIDE_PATH.x1) return Math.hypot(x - SIDE_PATH.x1, z - SIDE_PATH.z1);
  if (x > SIDE_PATH.x0) return Math.hypot(x - SIDE_PATH.x0, z - SIDE_PATH.z0);
  const t = sidePathT(x), u = 1 - t;
  const dzdt = 3 * u * u * (SIDE_ZP1 - SIDE_PATH.z0) + 6 * u * t * (SIDE_ZP2 - SIDE_ZP1) + 3 * t * t * (SIDE_PATH.z1 - SIDE_ZP2);
  const slope = dzdt / (SIDE_PATH.x1 - SIDE_PATH.x0);
  return Math.abs(z - sidePathZ(x)) / Math.sqrt(1 + slope * slope);
}
export function pathRamp(x, z) {
  const main = (z < 34 || z > 1160) ? 0 : clamp(1 - (Math.abs(x - pathX(z)) - 1.0) / 5.0, 0, 1);
  const side = clamp(1 - (sidePathDist(x, z) - SIDE_PATH.halfWidth) / 4.2, 0, 1);
  return Math.max(main, side);
}
export function lakeD(x, z) {
  const lx = (x - LAKE.x) / LAKE.rx, lz = (z - LAKE.z) / LAKE.rz;
  return Math.sqrt(lx * lx + lz * lz) + 0.15 * fbm(nB, x * 0.0052 + 7, z * 0.0052 - 3, 3);
}

// ---------- 高度场 ----------
export function heightAt(x, z) {
  const lowN = fbm(nA, x * 0.003, z * 0.003, 3);
  let hLow = 11 + 19 * lowN;
  if (hLow < 3) hLow = 3 + (hLow - 3) * 0.3;
  const det = 2.8 * fbm(nB, x * 0.013, z * 0.013, 3) + 0.5 * fbm(nC, x * 0.05, z * 0.05, 2);
  let hS = hLow;

  // 四周丘陵
  const edge = Math.max(smoothstep(540, 1080, Math.abs(x)), smoothstep(640, 1120, z));
  if (edge > 0) hS += edge * edge * (75 + 55 * fbm(nC, x * 0.0024, z * 0.0024, 3));

  // 北方雪山
  const m = smoothstep(-250, -640, z);
  if (m > 0) {
    const r = ridged(nA, x * 0.0021 + 3.1, z * 0.0021 - 1.7, 5);
    const b = fbm(nC, x * 0.0011 + 9, z * 0.0011 + 4, 3) * 0.5 + 0.5;
    let mh = 70 + 400 * r * (0.4 + 0.8 * b) + 110 * b + 160 * smoothstep(-700, -1180, z);
    mh += 300 * gauss(x + 340, z + 900, 230) + 330 * gauss(x - 450, z + 920, 250)
        + 220 * gauss(x + 40, z + 1230, 240) + 180 * gauss(x - 900, z + 700, 260) + 180 * gauss(x + 950, z + 760, 260);
    hS += (mh - hS) * m;
  }

  // 冰川谷地
  if (z < -230) {
    const cx = glacierCx(z), hw = glacierHalfW(z), u = glacierU(z);
    const vm = (1 - smoothstep(hw * 0.9, hw * 2.7, Math.abs(x - cx))) * smoothstep(-230, -340, z);
    if (vm > 0) {
      const fl = glacierSurf(z) - (15 + 9 * Math.sin(Math.PI * u)) + 4 * fbm(nB, x * 0.02, z * 0.02, 2);
      hS += (fl - hS) * vm;
    }
  }

  let h = hS + det;

  // 土路：压平 + 微微下陷
  if (z > 34) {
    const pd = Math.abs(x - pathX(z));
    if (pd < 9) {
      const pm = 1 - smoothstep(2.4, 6.5, pd);
      h += (hS - 0.12 - h) * pm * 0.9;
    }
  }
  // 花田支路：同样压平并略微下陷，分叉口自然融入主路
  const sideD = sidePathDist(x, z);
  if (sideD < 5.9) {
    const sm = 1 - smoothstep(SIDE_PATH.halfWidth + 0.65, 5.6, sideD);
    h += (hS - 0.12 - h) * sm * 0.9;
  }

  // 湖盆
  const ld = lakeD(x, z);
  if (ld < 1.75) {
    const flat = smoothstep(1.5, 1.04, ld);
    const cap = Math.min(h, 1.7 + 0.4 * det);
    h += (cap - h) * flat;
    const inner = smoothstep(1.02, 0.58, ld);
    if (inner > 0) h += (-17 - h) * inner;
  }

  // 湖心岛
  const di = Math.hypot(x - ISLAND.x, z - ISLAND.z) / ISLAND.r;
  if (di < 1.5) {
    const im = 1 - smoothstep(0.6, 1.3, di);
    h += (6.2 + 2.2 * fbm(nB, x * 0.03, z * 0.03, 2) - h) * im;
  }

  // 小屋地基
  const hd = Math.hypot(x - HOUSE.x, z - HOUSE.z);
  if (hd < 30) h += (HOUSE.y - h) * (1 - smoothstep(13, 30, hd));

  return h;
}

// ---------- 颜色 ----------
const C = {
  grassDeep: [58, 132, 62], grassMid: [98, 172, 70], grassLight: [152, 206, 84], grassDry: [176, 196, 98],
  sand: [228, 212, 166], sandWet: [196, 186, 150], bedShallow: [112, 176, 166], bedDeep: [42, 104, 122],
  path: [208, 174, 124], pathDark: [168, 134, 94],
  rock: [152, 142, 130], rockDark: [112, 104, 98],
  snow: [250, 252, 255], snowShade: [204, 224, 248], ice: [198, 228, 244],
};
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- 构建 ----------
export function buildWorld() {
  const heights = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    const z = -HALF + j * CELL;
    for (let i = 0; i < N; i++) heights[j * N + i] = heightAt(-HALF + i * CELL, z);
  }

  function height(x, z) {
    let fx = clamp((x + HALF) / CELL, 0, SEG - 1e-4), fz = clamp((z + HALF) / CELL, 0, SEG - 1e-4);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = heights[j * N + i], b = heights[j * N + i + 1], c = heights[(j + 1) * N + i], d = heights[(j + 1) * N + i + 1];
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  function slope(x, z) {
    const e = 2;
    return Math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e);
  }

  // 找栈桥起点（x=30 处由南向北找岸线）
  {
    let zs = 120;
    while (zs > -100 && height(PIER.x, zs) > 0.05) zs -= 0.5;
    PIER.z0 = zs + 5; PIER.z1 = zs - 60;
  }

  function groundAt(x, z) {
    let g = Math.max(height(x, z), WATER_Y - 0.5);
    const ice = glacierSurfAt(x, z);
    if (ice > g) g = ice;
    if (Math.abs(x - PIER.x) < PIER.w / 2 + 0.3 && z < PIER.z0 + 1.5 && z > PIER.z1 - 0.6) g = Math.max(g, PIER.y);
    return g;
  }

  // ---- 烘焙颜色 / 遮罩 ----
  const col = new Uint8Array(N * N * 4), msk = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    const z = -HALF + j * CELL;
    for (let i = 0; i < N; i++) {
      const x = -HALF + i * CELL, hh = heights[j * N + i], o = (j * N + i) * 4;
      const hx = (heights[j * N + Math.min(i + 1, N - 1)] - heights[j * N + Math.max(i - 1, 0)]) / (2 * CELL);
      const hz = (heights[Math.min(j + 1, N - 1) * N + i] - heights[Math.max(j - 1, 0) * N + i]) / (2 * CELL);
      const sl = Math.hypot(hx, hz);

      const g1 = fbm(nA, x * 0.0075 + 11, z * 0.0075 - 5, 3) * 0.5 + 0.5;
      const g2 = fbm(nC, x * 0.028, z * 0.028, 2) * 0.5 + 0.5;
      const tall = fbm(nB, x * 0.019 + 31, z * 0.019 + 17, 2) * 0.5 + 0.5;

      let c = mix3(C.grassDeep, C.grassMid, smoothstep(0.25, 0.7, g1));
      c = mix3(c, C.grassLight, smoothstep(0.5, 0.85, g2) * 0.75);
      c = mix3(c, C.grassDry, smoothstep(110, 200, hh) * 0.5);

      const g3 = fbm(nB, x * 0.0026 + 77, z * 0.0026 - 41, 2) * 0.5 + 0.5;
      c = mix3(c, C.grassDry, smoothstep(0.55, 0.85, g3) * 0.35);
      const rockMix = Math.max(smoothstep(0.85, 1.35, sl + 0.25 * (g2 - 0.5)), smoothstep(120, 220, hh) * 0.7);
      c = mix3(c, mix3(C.rock, C.rockDark, g1), rockMix);

      let iceWide = 0;
      if (z < -230) {
        const hw = glacierHalfW(z);
        iceWide = (1 - smoothstep(hw * 0.9, hw * 3.0, Math.abs(x - glacierCx(z)))) * smoothstep(-230, -340, z);
      }
      const snowLine = 205 + 50 * fbm(nB, x * 0.004, z * 0.004, 2) - 95 * iceWide;
      const snowAmt = smoothstep(snowLine, snowLine + 90, hh) * (1 - smoothstep(1.7, 2.8, sl) * 0.5);
      c = mix3(c, mix3(C.snow, C.snowShade, g2 * 0.6), snowAmt);

      // 冰川两侧的冰碛 / 冰色过渡
      let iceAmt = 0;
      if (z < -230) {
        const hw = glacierHalfW(z);
        iceAmt = (1 - smoothstep(hw * 0.85, hw * 1.9, Math.abs(x - glacierCx(z)))) * smoothstep(-230, -340, z);
        c = mix3(c, C.ice, iceAmt * 0.6);
      }

      // 小屋周围的土地
      const hd = Math.hypot(x - HOUSE.x, z - HOUSE.z);
      const yard = 1 - smoothstep(8, 15, hd);
      const pr = Math.max(pathRamp(x, z), yard * 0.8);
      const pm = smoothstep(0.55, 0.75, pr);
      if (hh > 0.4) c = mix3(c, mix3(C.path, C.pathDark, g2), pm);

      // 岸边沙地与湖床
      const sandAmt = 1 - smoothstep(0.9, 2.6, hh);
      c = mix3(c, C.sand, sandAmt);
      if (hh < 0) {
        const dpt = smoothstep(0, -9, hh);
        c = mix3(C.sandWet, mix3(C.bedShallow, C.bedDeep, dpt), smoothstep(0, -1.2, hh));
      }

      col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2];

      // 草密度
      let grass = (1 - pm) * (1 - sandAmt) * (1 - rockMix) * (1 - snowAmt) * (1 - iceAmt)
        * smoothstep(0.6, 2.0, hh) * (1 - smoothstep(140, 210, hh)) * (1 - smoothstep(0.45, 0.8, sl));
      grass = clamp(grass, 0, 1);
      col[o + 3] = Math.round(grass * 255);

      // 花密度
      const fl = fbm(nC, x * 0.012 + 40, z * 0.012 - 20, 2) * 0.5 + 0.5;
      const flower = grass * (0.18 + 0.82 * smoothstep(0.4, 0.72, fl)) * (1 - smoothstep(50, 110, hh));
      msk[o] = Math.round(pr * 255);
      msk[o + 1] = Math.round(clamp(flower, 0, 1) * 255);
      msk[o + 2] = Math.round(clamp(tall, 0, 1) * 255);
      msk[o + 3] = Math.round(clamp(rockMix, 0, 1) * 255);
    }
  }

  const tColor = new THREE.DataTexture(col, N, N, THREE.RGBAFormat);
  tColor.colorSpace = THREE.SRGBColorSpace;
  tColor.magFilter = THREE.LinearFilter; tColor.minFilter = THREE.LinearMipmapLinearFilter;
  tColor.generateMipmaps = true; tColor.needsUpdate = true;

  const tMask = new THREE.DataTexture(msk, N, N, THREE.RGBAFormat);
  tMask.magFilter = THREE.LinearFilter; tMask.minFilter = THREE.LinearMipmapLinearFilter;
  tMask.generateMipmaps = true; tMask.needsUpdate = true;

  const hdata = new Uint16Array(N * N);
  for (let i = 0; i < N * N; i++) hdata[i] = THREE.DataUtils.toHalfFloat(heights[i]);
  const tHeight = new THREE.DataTexture(hdata, N, N, THREE.RedFormat, THREE.HalfFloatType);
  tHeight.magFilter = THREE.LinearFilter; tHeight.minFilter = THREE.LinearFilter; tHeight.needsUpdate = true;

  const uvScale = 1 / (CELL * N), uvOffset = (HALF / CELL + 0.5) / N;

  // ---- 地形网格 ----
  const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      pos[k * 3] = -HALF + i * CELL; pos[k * 3 + 1] = heights[k]; pos[k * 3 + 2] = -HALF + j * CELL;
      const hx = (heights[j * N + Math.min(i + 1, N - 1)] - heights[j * N + Math.max(i - 1, 0)]) / (2 * CELL);
      const hz = (heights[Math.min(j + 1, N - 1) * N + i] - heights[Math.max(j - 1, 0) * N + i]) / (2 * CELL);
      const l = 1 / Math.hypot(hx, 1, hz);
      nor[k * 3] = -hx * l; nor[k * 3 + 1] = l; nor[k * 3 + 2] = -hz * l;
      uv[k * 2] = (i + 0.5) / N; uv[k * 2 + 1] = (j + 0.5) / N;
    }
  }
  const tMaskU = { value: tMask };
  const terrainMat = patch(new THREE.MeshLambertMaterial({ map: tColor }), {
    key: 'terrain',
    uniforms: { tMask: tMaskU },
    vpars: 'varying vec3 vWPos;',
    vbegin: 'vec3 transformed = vec3(position); vWPos = transformed;',
    fpars: 'uniform sampler2D tMask; varying vec3 vWPos;\n' + GLSL_NOISE,
    fmap: /* glsl */ `
      vec4 mk = texture2D(tMask, vMapUv);
      float d1 = vnoise(vWPos.xz*0.33);
      float d2 = vnoise(vWPos.xz*1.9);
      float d3 = vnoise(vWPos.xz*7.0);
      float pathAmt = smoothstep(0.56, 0.74, mk.r + (d1-0.5)*0.22 + (d2-0.5)*0.10);
      vec3 pathCol = mix(vec3(0.40,0.27,0.15), vec3(0.62,0.46,0.27), d2*0.65 + d3*0.35);
      pathCol *= 0.92 + 0.16*d1;
      diffuseColor.rgb = mix(diffuseColor.rgb, pathCol, pathAmt);
      diffuseColor.rgb *= 0.90 + 0.20*d1 + 0.10*(d2-0.5) + 0.07*(d3-0.5);
      // 岩层：按高度的水平条带 + 竖向裂隙
      float rk = mk.a;
      if (rk > 0.02) {
        float warp = vnoise(vWPos.xz*0.018)*22.0 + d1*3.0;
        float st1 = vnoise(vec2((vWPos.y + warp)*0.15, (vWPos.x + vWPos.z)*0.008));
        float st2 = vnoise(vec2((vWPos.y + warp*0.6)*0.55, (vWPos.x - vWPos.z)*0.03));
        float cr = vnoise(vec2((vWPos.x + vWPos.z)*0.35, vWPos.y*0.06));
        float rockTone = 0.84 + 0.20*st1 + 0.10*st2 + 0.08*(cr - 0.5);
        diffuseColor.rgb *= mix(1.0, rockTone, rk);
      }
    `,
  });

  // ---- 地形分块：每块共用同一份顶点缓冲，只用自己的索引，便于视锥剔除 ----
  const CH = 96, NCX = SEG / CH, half = (CH * CELL) / 2;
  const attrs = {
    position: new THREE.BufferAttribute(pos, 3),
    normal: new THREE.BufferAttribute(nor, 3),
    uv: new THREE.BufferAttribute(uv, 2),
  };
  const cmin = new Float32Array(NCX * NCX), cmax = new Float32Array(NCX * NCX);
  for (let cj = 0; cj < NCX; cj++) {
    for (let ci = 0; ci < NCX; ci++) {
      let mn = 1e9, mx = -1e9;
      for (let j = cj * CH; j <= (cj + 1) * CH; j++) {
        for (let i = ci * CH; i <= (ci + 1) * CH; i++) {
          const h = heights[j * N + i];
          if (h < mn) mn = h;
          if (h > mx) mx = h;
        }
      }
      cmin[cj * NCX + ci] = mn; cmax[cj * NCX + ci] = mx;
    }
  }
  function chunkMesh(ci, cj, step) {
    const n = CH / step;
    const ci2 = new Uint32Array(n * n * 6);
    let qq = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a2 = ((cj * CH + j * step) * N) + (ci * CH + i * step), b2 = a2 + step, c2 = a2 + N * step, d2 = c2 + step;
        ci2[qq++] = a2; ci2[qq++] = c2; ci2[qq++] = b2;
        ci2[qq++] = b2; ci2[qq++] = c2; ci2[qq++] = d2;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', attrs.position);
    g.setAttribute('normal', attrs.normal);
    g.setAttribute('uv', attrs.uv);
    g.setIndex(new THREE.BufferAttribute(ci2, 1));
    const mn = cmin[cj * NCX + ci], mx = cmax[cj * NCX + ci];
    g.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(-HALF + ci * CH * CELL + half, (mn + mx) / 2, -HALF + cj * CH * CELL + half),
      Math.hypot(half, half, (mx - mn) / 2));
    const m = new THREE.Mesh(g, terrainMat);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  }
  // 高精度（电脑端）与低精度（手机端，三角形降到 1/4）两套
  const terrain = new THREE.Group(); terrain.name = 'terrain';
  const terrainLow = new THREE.Group(); terrainLow.name = 'terrainLow'; terrainLow.visible = false;
  for (let cj = 0; cj < NCX; cj++) {
    for (let ci = 0; ci < NCX; ci++) {
      terrain.add(chunkMesh(ci, cj, 1));
      terrainLow.add(chunkMesh(ci, cj, 2));
    }
  }
  function setLowDetail(low) { terrain.visible = !low; terrainLow.visible = low; }

  return { heights, height, slope, groundAt, tColor, tMask, tHeight, uvScale, uvOffset, terrain, terrainLow, setLowDetail };
}
