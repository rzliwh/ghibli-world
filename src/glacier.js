// 冰川：宽冰舌 + 高耸青蓝冰崖（竖向冰柱）+ 块状冰塔纹理 + 浮冰
import * as THREE from 'three';
import { fbm } from './noise.js';
import { GLSL_NOISE, patch } from './glsl.js';
import { GL, glacierCx, glacierHalfW, glacierSurf, glacierU, nB, nC } from './world.js';

export function createGlacier(world, shared) {
  const NS = 240, NC = 36, CLIFF = 7;
  const rows = NS + 1 + CLIFF, cols = NC + 1;
  const pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2);
  const uu = new Float32Array(rows * cols), ff = new Float32Array(rows * cols);

  // 冰崖的竖向冰柱：每列一个固定的进退量
  const flute = new Float32Array(cols);
  for (let j = 0; j < cols; j++) {
    const s = -1 + (2 * j) / NC;
    flute[j] = 2.6 * fbm(nB, s * 5.0 + 3.3, 1.7, 2) + 1.0 * Math.sin(j * 1.9) + 0.6 * Math.sin(j * 4.3);
  }

  // 冰崖顶缘的锯齿（冰塔顶）
  const jag = new Float32Array(cols);
  for (let j = 0; j < cols; j++) {
    const s = -1 + (2 * j) / NC;
    jag[j] = 2.6 * fbm(nC, s * 9.0 + 1.7, 4.2, 2) + 0.9 * Math.sin(j * 2.7);
  }

  let k = 0;
  for (let i = 0; i < rows; i++) {
    const ii = Math.min(i, NS);
    const z = GL.zTop + (GL.zEnd - GL.zTop) * (ii / NS);
    const cx = glacierCx(z), hw = glacierHalfW(z), surf = glacierSurf(z), u = glacierU(z);
    const front = Math.max(0, i - NS);
    const f = front / CLIFF;
    for (let j = 0; j < cols; j++) {
      const s = -1 + (2 * j) / NC;
      const x = cx + s * hw * 0.96;
      let y = surf + 6 * (1 - s * s) - 30 * Math.pow(Math.abs(s), 3)
        + 2.6 * Math.sin(z * 0.085 + 2.5 * fbm(nB, x * 0.015, z * 0.015, 2)) * (1 - 0.5 * Math.abs(s))
        + 1.1 * Math.sin(z * 0.31 + 3.0 * fbm(nC, x * 0.02, z * 0.02, 2))
        + 2.2 * fbm(nC, x * 0.03, z * 0.03, 2);
      let zz = z;
      const nf = Math.max(0, (i - (NS - 9)) / 9);
      y += jag[j] * nf * nf;
      if (front > 0) {
        y = y - f * (y + 9);
        zz = z + flute[j] * (0.45 + 0.55 * f) + f * 1.4;
      }
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = zz;
      uv[k * 2] = s * 0.5 + 0.5; uv[k * 2 + 1] = (z - GL.zTop) + front * 2.5;
      uu[k] = u; ff[k] = front > 0 ? Math.min(1, front / 2) : 0;
      k++;
    }
  }
  const idx = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < NC; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aU', new THREE.BufferAttribute(uu, 1));
  geo.setAttribute('aF', new THREE.BufferAttribute(ff, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), {
    key: 'glacier',
    vpars: 'attribute float aU; attribute float aF; varying vec2 vIceUv; varying float vIceU; varying float vIceF; varying vec3 vIceW;',
    vbegin: 'vec3 transformed = vec3(position); vIceUv = uv; vIceU = aU; vIceF = aF; vIceW = position;',
    fpars: 'varying vec2 vIceUv; varying float vIceU; varying float vIceF; varying vec3 vIceW; vec3 vIceGlow;\n' + GLSL_NOISE,
    fcolor: /* glsl */ `
      float s = vIceUv.x*2.0 - 1.0;
      float d = vIceUv.y;
      float wq = vnoise(vec2(s*2.5, d*0.010));
      float wq2 = vnoise(vec2(s*7.0, d*0.035));
      // 横向冰裂（顺流向弯曲、间距不均、时断时续）
      float arc = d + 55.0*(1.0 - s*s) + wq*42.0 + wq2*11.0;
      float c1 = abs(fract(arc/13.0) - 0.5)*2.0;
      float cw = 0.12 + 0.18*vnoise(vec2(s*5.0, d*0.02));
      float crack = smoothstep(cw, 0.01, c1) * smoothstep(0.25, 0.6, vnoise(vec2(s*6.0 + 3.0, d*0.03)) + 0.32);
      // 纵向裂隙（稀疏断续）
      float c2 = abs(fract(s*3.2 + vnoise(vec2(d*0.008, s*2.0))*2.2) - 0.5)*2.0;
      crack = max(crack, smoothstep(0.07, 0.0, c2) * smoothstep(0.45, 0.75, vnoise(vec2(d*0.02, s*4.0))) * 0.7);
      crack *= (1.0 - vIceF);

      // 块状冰塔（seracs）：细胞噪声，块间为蓝色碎冰
      vec3 wl = worley(vec2(s*12.0 + 3.0, d*0.15));
      float cellEdge = smoothstep(0.17, 0.02, wl.y - wl.x) * (1.0 - vIceF);
      float fine = vnoise(vec2(s*34.0, d*0.35));
      float fine2 = vnoise(vec2(s*90.0, d*1.1));
      vec3 ice = mix(lin(vec3(0.72,0.90,0.97)), lin(vec3(0.96,0.985,1.0)), fine*0.7 + fine2*0.3);
      ice *= 0.88 + 0.16*wl.z;
      ice = mix(ice, lin(vec3(0.60,0.83,0.96)), cellEdge*0.8);
      float icePatch = vnoise(vec2(s*2.2 + 4.0, d*0.007));
      ice = mix(ice, lin(vec3(0.64,0.86,0.97)), icePatch*0.45);
      float nearC = smoothstep(cw*3.4, cw, c1) * (1.0 - vIceF);
      ice = mix(ice, lin(vec3(0.52,0.77,0.94)), nearC*0.35);

      vec3 blue = lin(vec3(0.13,0.52,0.85));
      ice = mix(ice, blue, crack*0.95);
      ice = mix(ice, lin(vec3(0.06,0.34,0.66)), smoothstep(0.5, 1.0, crack)*0.55);
      // 上游雪盖
      float snow = smoothstep(0.35, 0.85, vIceU);
      ice = mix(ice, lin(vec3(0.97,0.985,1.0)), snow*0.5*(1.0 - crack)*(1.0 - cellEdge*0.6));
      // 两侧冰碛
      float edge = smoothstep(0.72, 1.0, abs(s));
      ice = mix(ice, lin(vec3(0.48,0.50,0.52))*(0.8 + 0.4*fine), edge*0.45*vnoise(vec2(s*6.0, d*0.03)));

      // 冰崖：青蓝色竖向冰柱
      float colA = vnoise(vec2(s*58.0, 0.0));
      float colB = vnoise(vec2(s*150.0, 0.0));
      float gap = smoothstep(0.52, 0.72, vnoise(vec2(s*40.0 + 7.0, 0.0)));
      float hz = vnoise(vec2(s*9.0, vIceW.y*0.55));
      vec3 cliff = mix(lin(vec3(0.20,0.68,0.86)), lin(vec3(0.90,0.98,1.0)), smoothstep(0.30, 0.80, colA*0.65 + colB*0.35));
      cliff = mix(cliff, lin(vec3(0.05,0.36,0.66)), gap*0.75);
      cliff = mix(cliff, lin(vec3(0.10,0.48,0.76)), smoothstep(0.62, 0.80, hz)*0.35);
      cliff = mix(cliff, lin(vec3(0.06,0.38,0.68)), smoothstep(7.0, -2.0, vIceW.y)*0.5);
      ice = mix(ice, cliff, vIceF);

      diffuseColor.rgb = ice;
      vIceGlow = blue*crack*0.30 + lin(vec3(0.20,0.62,0.86))*vIceF*0.28;`,
    femis: 'totalEmissiveRadiance += vIceGlow;',
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'glacier';

  // 浮冰
  const group = new THREE.Group();
  group.add(mesh);
  const iceMat = new THREE.MeshLambertMaterial({ color: 0xe2f2fb });
  const rnd = (() => { let s = 4242; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const hwEnd = glacierHalfW(GL.zEnd);
  let made = 0, tries = 0;
  while (made < 18 && tries++ < 500) {
    const x = GL.x0 + (rnd() - 0.5) * hwEnd * 2.0, z = GL.zEnd + 8 + rnd() * 60;
    if (world.height(x, z) > -2.5) continue;
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const kk = 1 + 0.25 * fbm(nB, px * 2 + made, pz * 2 - py, 2);
      p.setXYZ(i, px * kk, py * kk, pz * kk);
      const l = 1 / Math.hypot(px, py, pz);
      n.setXYZ(i, px * l, py * l, pz * l);
    }
    const m = new THREE.Mesh(g, iceMat);
    const sc = 2.2 + rnd() * 6.0;
    m.scale.set(sc, sc * (0.4 + rnd() * 0.35), sc * (0.7 + rnd() * 0.5));
    m.position.set(x, 0.3, z);
    m.rotation.y = rnd() * 6.28;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    made++;
  }
  group.name = 'glacierGroup';
  return { group, mesh };
}
