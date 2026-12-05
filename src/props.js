// 建筑与道具：红瓦小屋（冒烟）、木栈桥、小船
import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { HOUSE, PIER, WATER_Y } from './world.js';

// 把许多带颜色的盒子合并成一个几何体（一次 draw call）
class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; }
  addGeo(g, color) {
    const p = g.attributes.position, n = g.attributes.normal, base = this.pos.length / 3;
    const c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(c.r, c.g, c.b);
    }
    const ix = g.index;
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose();
  }
  box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)));
    this.addGeo(g, color);
  }
  tri(a, b, c, color) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
    g.computeVertexNormals();
    this.addGeo(g, color);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const vmat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

export function createHouse() {
  const b = new Builder();
  const CREAM = 0xf5e5b6, WHITE = 0xfdf7e6, WOOD = 0x8b5a34, GLASS = 0x86b6d8, GREEN = 0x4f8a5b, STONE = 0x9c968c;
  const TILE_A = 0xc2452f, TILE_B = 0xb53c2a, TILE_C = 0xcc4c34;

  b.box(9.7, 0.6, 7.7, 0, 0.3, 0, STONE);
  b.box(9.0, 3.6, 7.0, 0, 2.4, 0, CREAM);
  b.box(9.06, 0.28, 7.06, 0, 4.1, 0, 0xe9d6a4); // 檐下腰线
  b.box(2.2, 0.26, 0.9, 0, 0.28, 4.25, STONE); // 门前台阶

  // 屋顶
  const pitch = 0.698, ridgeY = 4.2 + 3.5 * Math.tan(pitch), eaveD = 4.25;
  const slabLen = eaveD / Math.cos(pitch), slabC = eaveD / 2, slabY = ridgeY - (eaveD / 2) * Math.tan(pitch);
  for (const sgn of [1, -1]) {
    b.box(10.5, 0.26, slabLen, 0, slabY + 0.13, sgn * slabC, TILE_B, sgn * pitch, 0, 0);
    const dy = -Math.sin(pitch), dz = Math.cos(pitch), ny = Math.cos(pitch), nz = Math.sin(pitch);
    for (let r = 0; r < 9; r++) {
      const s = -slabLen / 2 + 0.35 + r * (slabLen - 0.6) / 8;
      b.box(10.56, 0.11, 0.52, 0, slabY + 0.30 + dy * s + ny * 0.06, sgn * (slabC + dz * s + nz * 0.06),
        [TILE_A, TILE_C, TILE_B][r % 3], sgn * pitch, 0, 0);
    }
  }
  b.box(10.6, 0.22, 0.5, 0, ridgeY + 0.22, 0, TILE_B); // 屋脊
  for (const sx of [1, -1]) {
    b.tri([sx * 4.5, 4.2, -3.5], [sx * 4.5, 4.2, 3.5], [sx * 4.5, ridgeY, 0], CREAM);
  }

  // 烟囱
  b.box(1.0, 3.0, 1.0, 2.4, ridgeY + 0.2, -1.1, 0xb86a4a);
  b.box(1.25, 0.22, 1.25, 2.4, ridgeY + 1.8, -1.1, 0x8a4a34);

  // 门
  b.box(1.6, 2.5, 0.12, 0, 1.85, 3.52, WHITE);
  b.box(1.2, 2.2, 0.16, 0, 1.7, 3.54, WOOD);
  b.box(0.12, 0.12, 0.12, 0.38, 1.7, 3.64, 0xe2b04a);

  // 正面窗
  for (const wx of [-2.75, 2.75]) {
    b.box(1.65, 1.55, 0.12, wx, 2.65, 3.52, WHITE);
    b.box(1.3, 1.2, 0.16, wx, 2.65, 3.54, GLASS);
    b.box(0.07, 1.2, 0.18, wx, 2.65, 3.55, WHITE);
    b.box(1.3, 0.07, 0.18, wx, 2.65, 3.55, WHITE);
    b.box(0.46, 1.45, 0.08, wx - 1.06, 2.65, 3.55, GREEN);
    b.box(0.46, 1.45, 0.08, wx + 1.06, 2.65, 3.55, GREEN);
    b.box(1.55, 0.28, 0.36, wx, 1.72, 3.7, WOOD);
    for (let i = 0; i < 6; i++) b.box(0.2, 0.2, 0.2, wx - 0.6 + i * 0.24, 1.95, 3.72, [0xf2a0b8, 0xf7c948, 0xfdfdf5][i % 3]);
  }
  // 侧面窗
  b.box(0.12, 1.5, 1.6, 4.52, 2.65, 0, WHITE);
  b.box(0.16, 1.2, 1.3, 4.54, 2.65, 0, GLASS);
  b.box(0.18, 1.2, 0.07, 4.55, 2.65, 0, WHITE);
  b.box(0.18, 0.07, 1.3, 4.55, 2.65, 0, WHITE);
  b.box(0.12, 1.5, 1.6, -4.52, 2.65, 0, WHITE);
  b.box(0.16, 1.2, 1.3, -4.54, 2.65, 0, GLASS);
  b.box(0.18, 1.2, 0.07, -4.55, 2.65, 0, WHITE);
  b.box(0.18, 0.07, 1.3, -4.55, 2.65, 0, WHITE);

  const mesh = new THREE.Mesh(b.build(), vmat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  g.position.set(HOUSE.x, HOUSE.y, HOUSE.z);
  g.rotation.y = HOUSE.rot;
  g.name = 'house';
  const chimney = g.localToWorld(new THREE.Vector3(2.4, ridgeY + 2.0, -1.1));
  g.updateMatrixWorld(true);
  const chimneyWorld = new THREE.Vector3(2.4, ridgeY + 2.0, -1.1).applyMatrix4(g.matrixWorld);
  return { group: g, chimney: chimneyWorld };
}

export function createPier() {
  const b = new Builder();
  const rnd = mulberry32(31);
  const WOODS = [0xa87a4e, 0x9c6f45, 0xb38655, 0x94673f];
  const len = PIER.z0 - PIER.z1;
  for (let z = PIER.z0; z > PIER.z1; z -= 0.56) {
    const w = PIER.w + (rnd() - 0.5) * 0.12;
    b.box(w, 0.12, 0.5, PIER.x + (rnd() - 0.5) * 0.08, PIER.y + (rnd() - 0.5) * 0.02, z, WOODS[Math.floor(rnd() * 4)], 0, (rnd() - 0.5) * 0.03, 0);
  }
  for (let z = PIER.z0 - 1; z > PIER.z1 - 0.5; z -= 4.6) {
    for (const sx of [1, -1]) {
      const tall = z < PIER.z1 + 3 ? 1.25 : 0.55;
      b.box(0.26, 3.2 + tall, 0.26, PIER.x + sx * (PIER.w / 2 - 0.13), PIER.y - 1.6 + tall / 2, z, 0x7c5334);
    }
  }
  // 末端系船柱
  b.box(0.3, 1.6, 0.3, PIER.x + PIER.w / 2 + 0.5, PIER.y + 0.1, PIER.z1 + 1.5, 0x6e4a2e);
  b.box(0.3, 1.4, 0.3, PIER.x - PIER.w / 2 - 0.5, PIER.y + 0.0, PIER.z1 + 4.0, 0x6e4a2e);
  const mesh = new THREE.Mesh(b.build(), vmat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.name = 'pier';
  return mesh;
}

export function createBoat() {
  const L = 4.9, W = 1.65, D = 0.62, NU = 18, NV = 10;
  const pos = [], col = [], idx = [];
  const cHull = new THREE.Color(0xb06d3c), cRim = new THREE.Color(0x8a4f2a), cIn = new THREE.Color(0xc8935a);
  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const halfW = (W / 2) * Math.pow(Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, u))), 0.5);
    const sheer = 0.3 * Math.pow(Math.abs(2 * u - 1), 2.2);
    for (let j = 0; j <= NV; j++) {
      const v = -1 + (2 * j) / NV;
      pos.push(v * halfW, sheer - D * (1 - Math.pow(Math.abs(v), 2.0)), (u - 0.5) * L);
      const c = Math.abs(v) > 0.85 ? cRim : (v * v < 0.5 ? cIn : cHull);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j, b2 = a + 1, c = a + NV + 1, d = c + 1;
      idx.push(a, c, b2, b2, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const hull = new THREE.Mesh(g, vmat);
  hull.castShadow = true; hull.receiveShadow = true;

  const b = new Builder();
  b.box(1.35, 0.06, 0.34, 0, -0.02, 0.95, 0xc4925c);
  b.box(1.35, 0.06, 0.34, 0, -0.02, -0.95, 0xc4925c);
  b.box(0.9, 0.05, 0.3, 0, 0.02, 0, 0xc4925c);
  b.box(0.07, 0.07, 3.0, 0.42, 0.12, 0.2, 0x8a5a34, 0.06, 0.12, 0);
  b.box(0.07, 0.07, 3.0, -0.42, 0.12, -0.2, 0x8a5a34, 0.06, -0.12, 0);
  b.box(0.2, 0.05, 0.6, 0.56, 0.12, 1.5, 0xa8703f);
  b.box(0.2, 0.05, 0.6, -0.56, 0.12, -1.5, 0xa8703f);
  const parts = new THREE.Mesh(b.build(), vmat);
  parts.castShadow = true;

  const grp = new THREE.Group();
  grp.add(hull, parts);
  grp.position.set(PIER.x + PIER.w / 2 + 1.6, WATER_Y + 0.2, PIER.z1 + 9);
  grp.rotation.y = 0.22;
  grp.name = 'boat';
  return grp;
}

export function createSmoke(origin, shared) {
  const N = 26;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  const seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = i / N + Math.random() * 0.02;
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.boundingSphere = new THREE.Sphere(origin.clone(), 40);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: shared.uTime, uOrigin: { value: origin }, uScale: shared.uPointScale },
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime, uScale; uniform vec3 uOrigin;
      varying float vA;
      void main(){
        float life = fract(uTime*0.085 + aSeed);
        vec3 p = uOrigin + vec3(life*life*7.0 + sin(life*8.0 + aSeed*30.0)*0.55, life*12.5, life*life*3.0);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.9 + life*4.2) * uScale / max(-mv.z, 0.1);
        vA = smoothstep(0.0, 0.10, life) * pow(1.0 - life, 1.3);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.12, d) * vA * 0.62;
        gl_FragColor = vec4(vec3(0.93, 0.94, 0.96), a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  pts.name = 'smoke';
  return pts;
}
