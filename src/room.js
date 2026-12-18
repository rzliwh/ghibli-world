// 房间：壁炉（烧着木头）、书桌与四本书、墙面投影原文、进出与点击交互
import * as THREE from 'three';
import { BOOKS } from './texts.js';
import { GLSL_NOISE } from './glsl.js';
import { HOUSE } from './world.js';

export const ROOM = { x: 6000, z: 6000, w: 6.4, d: 5.2, h: 3.0 };
const FONT = '"Songti SC","STSong","SimSun","Noto Serif CJK SC","Source Han Serif SC","PingFang SC","Microsoft YaHei",serif';
const W = ROOM.w, D = ROOM.d, H = ROOM.h;
const DOOR_OUT = new THREE.Vector3(0, 0, 4.4), DOOR_EXIT = new THREE.Vector3(0, 0, 6.2);

const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
function box(w, h, d, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createRoom(shared, audio) {
  const g = new THREE.Group();
  g.position.set(ROOM.x, 0, ROOM.z);
  g.name = 'room';
  g.visible = false;

  // ---------- 地面 / 墙 / 顶 ----------
  const floorTex = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#9a6b42'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      c.fillStyle = ['#8f6238', '#a37548', '#96683d'][i % 3];
      c.fillRect(0, i * 64, w, 62);
      c.fillStyle = 'rgba(60,35,15,0.35)';
      c.fillRect(0, i * 64 + 62, w, 2);
      for (let k = 0; k < 3; k++) c.fillRect(((i * 173 + k * 211) % w), i * 64, 2, 62);
    }
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(2, 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: floorTex }));
  g.add(floor);

  const wallMat = lam(0xf3e6c8);
  // 天花板：Lambert 朝下只吃半球光的地面色，容易发暗，直接补一点自发光
  const ceilMat = new THREE.MeshLambertMaterial({ color: 0xe6d7b6, emissive: 0xfff4e2, emissiveIntensity: 0.3 });
  g.add(box(W + 0.2, H, 0.1, 0, H / 2, -D / 2 - 0.05, wallMat));
  g.add(box(W + 0.2, H, 0.1, 0, H / 2, D / 2 + 0.05, wallMat));
  g.add(box(0.1, H, D, -W / 2 - 0.05, H / 2, 0, wallMat));
  g.add(box(0.1, H, D, W / 2 + 0.05, H / 2, 0, wallMat));
  g.add(box(W + 0.2, 0.1, D + 0.2, 0, H + 0.05, 0, ceilMat));
  // 踢脚线
  const baseMat = lam(0x8a5a36);
  g.add(box(W, 0.12, 0.04, 0, 0.06, -D / 2 + 0.02, baseMat));
  g.add(box(W, 0.12, 0.04, 0, 0.06, D / 2 - 0.02, baseMat));
  g.add(box(0.04, 0.12, D, -W / 2 + 0.02, 0.06, 0, baseMat));
  g.add(box(0.04, 0.12, D, W / 2 - 0.02, 0.06, 0, baseMat));

  // 地毯
  const rugTex = canvasTex(256, 256, (c, w) => {
    c.clearRect(0, 0, w, w);
    const rings = [['#a8483a', 1.0], ['#d9b98a', 0.86], ['#8f3b30', 0.74], ['#c9a26a', 0.42], ['#7c2f28', 0.3]];
    for (const [col, r] of rings) { c.fillStyle = col; c.beginPath(); c.arc(w / 2, w / 2, (w / 2) * r, 0, 6.2832); c.fill(); }
  });
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.5, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: rugTex, transparent: true }));
  rug.position.set(0.2, 0.012, 0.2);
  g.add(rug);

  // 门（南墙，进来后看到的门在身后）
  const doorMat = lam(0x6e4a2e);
  g.add(box(1.0, 2.1, 0.06, 0, 1.05, D / 2 - 0.03, doorMat));
  g.add(box(1.14, 2.2, 0.04, 0, 1.1, D / 2 - 0.015, lam(0x8a5a36)));
  g.add(box(0.07, 0.07, 0.07, 0.36, 1.02, D / 2 - 0.08, lam(0xd9b04a)));

  // 假窗（东墙）：发光的亮面 + 窗框
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd6ecff }));
  win.position.set(W / 2 - 0.02, 1.62, 0.2);
  g.add(win);
  const frameMat = lam(0xf4ead4);
  g.add(box(0.06, 1.4, 0.08, W / 2 - 0.03, 1.62, 0.2 - 0.66, frameMat));
  g.add(box(0.06, 1.4, 0.08, W / 2 - 0.03, 1.62, 0.2 + 0.66, frameMat));
  g.add(box(0.06, 0.08, 1.4, W / 2 - 0.03, 1.62 + 0.66, 0.2, frameMat));
  g.add(box(0.06, 0.08, 1.4, W / 2 - 0.03, 1.62 - 0.66, 0.2, frameMat));
  g.add(box(0.05, 1.25, 0.04, W / 2 - 0.035, 1.62, 0.2, frameMat));
  g.add(box(0.05, 0.04, 1.25, W / 2 - 0.035, 1.62, 0.2, frameMat));
  // 窗光洒在地上
  const spillTex = canvasTex(128, 128, (c, w) => {
    const gr = c.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, w, w);
  });
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: spillTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  spill.position.set(W / 2 - 1.2, 0.02, 0.2);
  g.add(spill);

  // ---------- 欧式石砌壁炉（北墙） ----------
  const fz = -D / 2;
  let _sd = 20240607;
  const rnd = () => { _sd = (_sd * 1664525 + 1013904223) >>> 0; return _sd / 4294967296; };

  // 石块贴图：粗犷不规则石砌（圆角块 + 鼓起明暗 + 灰缝 + 暗斑）
  const stoneTex = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#3d352e'; c.fillRect(0, 0, w, h);
    const cols = ['#b3a691', '#a2957f', '#bfb29c', '#958a78', '#aa9d88', '#b9ac95', '#8d8372'];
    const rowsH = []; let tot = 0;
    while (tot < h) { let rh = 44 + Math.floor(rnd() * 62); if (h - tot - rh < 34) rh = h - tot; rowsH.push(rh); tot += rh; }
    let y = 0;
    rowsH.forEach((rh, row) => {
      let x = -(row % 2) * 50 - Math.floor(rnd() * 60);
      while (x < w) {
        let bw = 62 + Math.floor(rnd() * 150);
        if (x + bw > w - 40) bw = w - x;
        const g = 3 + Math.floor(rnd() * 3);
        const col = cols[Math.floor(rnd() * cols.length)];
        const rr = Math.min(16, 5 + Math.floor(rnd() * 10));
        c.save();
        c.beginPath();
        if (c.roundRect) c.roundRect(x + g, y + g, bw - 2 * g, rh - 2 * g, rr);
        else c.rect(x + g, y + g, bw - 2 * g, rh - 2 * g);
        c.clip();
        c.fillStyle = col; c.fillRect(x, y, bw, rh);
        // 鼓起：上亮下暗
        const lg = c.createLinearGradient(0, y + g, 0, y + rh - g);
        lg.addColorStop(0, 'rgba(255,250,238,0.20)');
        lg.addColorStop(0.35, 'rgba(255,250,238,0.02)');
        lg.addColorStop(1, 'rgba(0,0,0,0.26)');
        c.fillStyle = lg; c.fillRect(x, y, bw, rh);
        // 侧边暗角
        const sg = c.createLinearGradient(x + g, 0, x + bw - g, 0);
        sg.addColorStop(0, 'rgba(0,0,0,0.16)'); sg.addColorStop(0.14, 'rgba(0,0,0,0)');
        sg.addColorStop(0.86, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,0.2)');
        c.fillStyle = sg; c.fillRect(x, y, bw, rh);
        // 石面暗斑 / 裂纹
        for (let k = 0; k < 5; k++) {
          c.fillStyle = `rgba(40,32,24,${0.05 + rnd() * 0.1})`;
          c.beginPath();
          c.ellipse(x + rnd() * bw, y + rnd() * rh, 6 + rnd() * 20, 3 + rnd() * 10, rnd() * 3.1, 0, 6.2832);
          c.fill();
        }
        c.restore();
        x += bw;
      }
      y += rh;
    });
    for (let i = 0; i < 3000; i++) {
      c.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,248,235'},${0.03 + rnd() * 0.07})`;
      c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3);
    }
  });
  stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
  stoneTex.repeat.set(1 / 1.3, 1 / 1.3);
  const stoneTexB = stoneTex.clone(); stoneTexB.repeat.set(1.8, 1.0); stoneTexB.needsUpdate = true;

  // 炉膛人字砖
  const hbTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#2a1810'; c.fillRect(0, 0, w, h);
    const CS = 32, n = w / CS;
    const cols = ['#8c4a2b', '#7d4226', '#965531', '#6f3a22', '#87492c'];
    for (let i = -2; i < n + 2; i++) for (let j = -2; j < n + 2; j++) {
      const m = (((i + j) % 4) + 4) % 4;
      if (m !== 0 && m !== 2) continue;
      c.fillStyle = cols[Math.floor(rnd() * cols.length)];
      if (m === 0) c.fillRect(i * CS + 1.5, j * CS + 1.5, CS * 2 - 3, CS - 3);
      else c.fillRect(i * CS + 1.5, j * CS + 1.5, CS - 3, CS * 2 - 3);
    }
  });
  hbTex.wrapS = hbTex.wrapT = THREE.RepeatWrapping;
  hbTex.repeat.set(2, 1.5);

  // 托梁木纹
  const mantelTex = canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = '#5c3b22'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      c.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,215,165'},${0.05 + rnd() * 0.09})`;
      c.fillRect(0, rnd() * h, w, 1 + rnd() * 2);
    }
  });
  mantelTex.wrapS = mantelTex.wrapT = THREE.RepeatWrapping;
  mantelTex.repeat.set(2, 1);

  const stoneMat = new THREE.MeshLambertMaterial({ map: stoneTex });
  const breastMat = new THREE.MeshLambertMaterial({ map: stoneTexB });
  const slabMat = lam(0xbdb19d), slabEdge = lam(0xa39681);
  const ironMat = lam(0x1e1b1a);
  const mantelMat = new THREE.MeshLambertMaterial({ map: mantelTex });

  // 外框：带拱形炉口的整块石砌体（挤出成型）
  const SW = 1.28, SH = 1.62, OW = 0.76, SPRING = 0.74, RISE = 0.36;
  const shape = new THREE.Shape();
  shape.moveTo(-SW, 0); shape.lineTo(-OW, 0); shape.lineTo(-OW, SPRING);
  const AR = (OW * OW + RISE * RISE) / (2 * RISE), acy = SPRING - AR + RISE;
  const a0 = Math.atan2(AR - RISE, -OW), a1 = Math.atan2(AR - RISE, OW);
  for (let i = 1; i < 24; i++) { const a = a0 + (a1 - a0) * (i / 24); shape.lineTo(Math.cos(a) * AR, acy + Math.sin(a) * AR); }
  shape.lineTo(OW, SPRING); shape.lineTo(OW, 0); shape.lineTo(SW, 0);
  shape.lineTo(SW, SH); shape.lineTo(-SW, SH); shape.lineTo(-SW, 0);
  const surround = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false }), stoneMat);
  surround.position.set(0, 0, fz);
  g.add(surround);
  // 炉膛背墙（人字砖）
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(OW * 2 + 0.12, SPRING + RISE + 0.12), new THREE.MeshLambertMaterial({ map: hbTex }));
  backWall.position.set(0, (SPRING + RISE) / 2 + 0.02, fz + 0.03);
  g.add(backWall);
  // 炉前石板
  g.add(box(3.0, 0.09, 0.98, 0, 0.045, fz + 0.49, slabMat));
  g.add(box(3.06, 0.05, 0.04, 0, 0.025, fz + 0.99, slabEdge));
  // 木托梁 + 托架
  const mTop = SH + 0.17;
  g.add(box(3.1, 0.17, 0.68, 0, SH + 0.085, fz + 0.34, mantelMat));
  for (const sx of [-1.05, 1.05]) {
    g.add(box(0.27, 0.14, 0.19, sx, SH - 0.07, fz + 0.595, mantelMat));
    g.add(box(0.21, 0.17, 0.11, sx, SH - 0.225, fz + 0.555, mantelMat));
  }
  // 烟囱（石砌）
  g.add(box(2.3, H - mTop, 0.46, 0, mTop + (H - mTop) / 2, fz + 0.23, breastMat));
  // 铁炉篦
  const gz0 = fz + 0.24;
  for (const zz of [0, 0.2]) g.add(box(0.92, 0.026, 0.026, 0, 0.2, gz0 + zz, ironMat));
  for (let i = 0; i < 6; i++) g.add(box(0.022, 0.022, 0.22, -0.42 + i * 0.168, 0.2, gz0 + 0.1, ironMat));
  for (const sx of [-0.41, 0.41]) for (const zz of [0, 0.2]) g.add(box(0.032, 0.2, 0.032, sx, 0.1, gz0 + zz, ironMat));
  // 木头
  const logMat = lam(0x4a2f1c), logEnd = lam(0x9a6a3c);
  const logGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.8, 8).rotateZ(Math.PI / 2);
  const logCap = new THREE.CircleGeometry(0.072, 10).rotateY(Math.PI / 2);
  [[-0.04, 0.29, 0.06, 0.22], [0.05, 0.29, 0.15, -0.25], [0, 0.41, 0.1, 0.05]].forEach(([x, y, z, ry]) => {
    const m = new THREE.Mesh(logGeo, logMat);
    m.position.set(x, y, gz0 + z);
    m.rotation.y = ry;
    g.add(m);
    const cap = new THREE.Mesh(logCap, logEnd);
    cap.position.set(0.401, 0, 0);
    m.add(cap);
  });
  // 火
  const fireMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: shared.uTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv;
      ${GLSL_NOISE}
      void main(){
        vec2 p = vUv;
        float t = uTime;
        float tongues = vnoise(vec2(p.x*11.0 + 2.0, t*1.3));
        float hgt = 0.62 + 0.38*tongues;
        float top = 1.0 - smoothstep(0.0, hgt, p.y);
        float wob = (vnoise(vec2(p.x*5.0, p.y*3.0 - t*2.4)) - 0.5) * 0.10 * p.y;
        float halfw = 0.50 * pow(top, 0.55);
        float shape = 1.0 - smoothstep(halfw*0.4, halfw, abs(p.x - 0.5 + wob));
        float flick = vnoise(vec2(p.x*6.0, p.y*5.0 - t*3.2));
        float f = clamp(shape * (0.75 + 0.35*flick) * smoothstep(0.0, 0.08, p.y), 0.0, 1.0);
        vec3 col = mix(vec3(1.0,0.30,0.03), vec3(1.0,0.78,0.25), smoothstep(0.2, 0.7, f*top));
        col = mix(col, vec3(1.0,0.96,0.80), smoothstep(0.75, 1.0, f*top));
        gl_FragColor = vec4(col*f*1.6, f);
      }`,
  });
  const fireA = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.0), fireMat);
  fireA.position.set(0, 0.68, fz + 0.3);
  const fireB = fireA.clone();
  fireB.rotation.y = Math.PI / 2;
  fireB.scale.set(0.55, 1, 1);
  const fireC = fireA.clone();
  fireC.rotation.y = Math.PI / 4;
  fireC.scale.set(0.78, 0.9, 1);
  g.add(fireA, fireB, fireC);
  // 炉膛里的火光
  const fireGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.3), new THREE.MeshBasicMaterial({ map: spillTex, color: 0xff7a2a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.34 }));
  fireGlow.position.set(0, 0.62, fz + 0.08);
  g.add(fireGlow);
  // 炉火余烬
  const ember = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: spillTex, color: 0xff7a2a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  ember.position.set(0, 0.1, fz + 0.36);
  g.add(ember);
  const fireLight = new THREE.PointLight(0xff9a4a, 3.4, 12, 1.3);
  fireLight.position.set(0, 0.7, fz + 0.85);
  g.add(fireLight);
  // 托梁上的蜡烛
  const candleMat = lam(0xf6eeda);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffdc90, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const haloMat = () => new THREE.MeshBasicMaterial({ map: spillTex, color: 0xffb055, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 });
  [[-1.36, 0.2], [-1.2, 0.12], [-0.62, 0.16], [0.42, 0.22], [0.6, 0.12], [1.34, 0.18]].forEach(([x, h]) => {
    g.add(box(0.05, h, 0.05, x, mTop + h / 2, fz + 0.58, candleMat));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 0.075), flameMat);
    f.position.set(x, mTop + h + 0.042, fz + 0.585);
    g.add(f);
    const hl = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), haloMat());
    hl.position.set(x, mTop + h + 0.05, fz + 0.59);
    g.add(hl);
  });
  // 炉前石板上的提灯
  {
    const lx = 1.2, lz = fz + 0.8;
    for (const sx of [-0.07, 0.07]) for (const sz of [-0.07, 0.07]) g.add(box(0.016, 0.28, 0.016, lx + sx, 0.23, lz + sz, ironMat));
    g.add(box(0.19, 0.022, 0.19, lx, 0.101, lz, ironMat));
    g.add(box(0.19, 0.022, 0.19, lx, 0.37, lz, ironMat));
    g.add(box(0.1, 0.03, 0.1, lx, 0.395, lz, ironMat));
    g.add(box(0.045, 0.11, 0.045, lx, 0.167, lz, candleMat));
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.23), new THREE.MeshBasicMaterial({ color: 0xffb65a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    gl.position.set(lx, 0.24, lz + 0.02);
    g.add(gl);
    const hl = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), haloMat());
    hl.position.set(lx, 0.25, lz + 0.03);
    g.add(hl);
  }
  // 壁炉工具架
  {
    const tx = -1.2, tz = fz + 0.8;
    g.add(box(0.2, 0.02, 0.2, tx, 0.1, tz, ironMat));
    g.add(box(0.022, 0.72, 0.022, tx, 0.46, tz, ironMat));
    g.add(box(0.2, 0.02, 0.02, tx, 0.8, tz, ironMat));
    for (const sx of [-0.07, 0, 0.07]) g.add(box(0.014, 0.62, 0.014, tx + sx, 0.48, tz + 0.03, ironMat));
  }
  // 顶灯（让屋子更亮）
  const ceilLight = new THREE.PointLight(0xffe9cc, 2.4, 11, 1.1);
  ceilLight.position.set(0, 2.6, 0.5);
  g.add(ceilLight);

  // ---------- 留声机（壁炉右侧） ----------
  const cabTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#64331f'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      c.fillStyle = `rgba(${rnd() < 0.55 ? '35,14,6' : '238,174,105'},${0.05 + rnd() * 0.11})`;
      c.fillRect(rnd() * w, 0, 1 + rnd() * 3, h);
    }
    c.fillStyle = 'rgba(42,16,7,0.24)';
    for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(rnd() * w, rnd() * h, 18 + rnd() * 32, 4 + rnd() * 7, 0, 0, 6.283); c.fill(); }
  });
  cabTex.wrapS = cabTex.wrapT = THREE.RepeatWrapping;
  cabTex.repeat.set(1.5, 1.5);
  const cabMat = new THREE.MeshLambertMaterial({ map: cabTex });
  const cabDark = lam(0x3d1e13), cabTrim = lam(0x8b5330), brassMat = lam(0xb88645);
  const hornMat = new THREE.MeshLambertMaterial({ color: 0x603923, emissive: 0x120906, emissiveIntensity: 0.1, side: THREE.DoubleSide });
  const blackMetal = lam(0x1e1b19);
  const gramophone = new THREE.Group();
  gramophone.name = 'gramophone';
  gramophone.position.set(2.02, 0, -2.17);
  gramophone.rotation.y = -0.38;

  for (const sx of [-0.32, 0.32]) for (const sz of [-0.18, 0.18]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.058, 0.2, 8), cabDark);
    foot.position.set(sx, 0.1, sz);
    gramophone.add(foot);
  }
  gramophone.add(
    box(0.82, 0.54, 0.48, 0, 0.45, 0, cabMat),
    box(0.84, 0.48, 0.50, 0, 0.97, 0, cabMat),
    box(0.91, 0.055, 0.56, 0, 0.73, 0, cabTrim),
    box(0.91, 0.065, 0.56, 0, 1.23, 0, cabTrim),
    box(0.86, 0.04, 0.52, 0, 0.19, 0, cabDark),
  );
  for (const sx of [-0.2, 0.2]) {
    gramophone.add(box(0.27, 0.36, 0.026, sx, 0.45, 0.252, cabDark));
    gramophone.add(box(0.21, 0.30, 0.032, sx, 0.45, 0.265, cabMat));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 6), brassMat);
    knob.position.set(sx + (sx < 0 ? 0.085 : -0.085), 0.45, 0.295);
    gramophone.add(knob);
  }
  gramophone.add(box(0.58, 0.15, 0.028, 0, 1.035, 0.264, cabDark));
  gramophone.add(box(0.61, 0.025, 0.04, 0, 1.11, 0.282, brassMat));
  gramophone.add(box(0.48, 0.13, 0.03, 0, 0.86, 0.266, blackMetal));
  for (let i = -3; i <= 3; i++) gramophone.add(box(0.018, 0.11, 0.018, i * 0.065, 0.86, 0.287, brassMat));

  // 唱盘与唱片
  const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.035, 28), blackMetal);
  platter.position.set(-0.06, 1.285, -0.015);
  gramophone.add(platter);
  const record = new THREE.Group();
  record.position.set(-0.06, 1.312, -0.015);
  const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.016, 32), new THREE.MeshLambertMaterial({ color: 0x151515 }));
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.021, 20), new THREE.MeshLambertMaterial({ color: 0xc69646, emissive: 0x3b270b, emissiveIntensity: 0.2 }));
  const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8), brassMat);
  spindle.position.y = 0.025;
  record.add(vinyl, label, spindle);
  gramophone.add(record);

  // 唱臂：播放时从外侧落入唱片
  const armPivot = new THREE.Group();
  armPivot.position.set(0.28, 1.34, 0.055);
  armPivot.rotation.y = 0.42;
  armPivot.add(
    box(0.026, 0.024, 0.35, 0, 0, -0.17, brassMat),
    box(0.056, 0.032, 0.075, 0, -0.006, -0.35, blackMetal),
    box(0.022, 0.018, 0.11, 0, 0, 0.075, brassMat),
  );
  const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.07, 12), brassMat);
  armBase.position.set(0.28, 1.32, 0.055);
  gramophone.add(armBase, armPivot);

  // 大喇叭：带折褶的喇叭口与弯曲铜管
  const hornGeo = new THREE.CylinderGeometry(0.53, 0.11, 0.5, 32, 4, true);
  const hp = hornGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const hx = hp.getX(i), hz = hp.getZ(i);
    const fold = 1 + 0.045 * Math.cos(Math.atan2(hz, hx) * 12);
    hp.setX(i, hx * fold); hp.setZ(i, hz * fold);
  }
  hornGeo.computeVertexNormals();
  hornGeo.rotateX(Math.PI / 2);
  const horn = new THREE.Mesh(hornGeo, hornMat);
  horn.position.set(-0.05, 1.88, 0.12);
  gramophone.add(horn);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.545, 0.032, 8, 32), brassMat);
  rim.position.set(-0.05, 1.88, 0.378);
  gramophone.add(rim);
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.245, -0.075), new THREE.Vector3(0.07, 1.43, -0.12),
    new THREE.Vector3(0.02, 1.64, -0.18), new THREE.Vector3(-0.05, 1.84, -0.12),
  ]);
  gramophone.add(new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 18, 0.034, 7, false), brassMat));
  const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 8).rotateZ(Math.PI / 2), brassMat);
  crank.position.set(0.47, 0.72, 0.0);
  gramophone.add(crank);
  const crankGrip = box(0.025, 0.13, 0.025, 0.56, 0.72, 0, cabDark);
  gramophone.add(crankGrip);

  const hornImprint = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 1.35),
    new THREE.MeshBasicMaterial({ map: spillTex, color: 0xffc66b, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }),
  );
  hornImprint.position.set(-0.05, 1.88, 0.405);
  hornImprint.raycast = () => {};
  gramophone.add(hornImprint);
  const gramoLight = new THREE.PointLight(0xffd09a, 0, 4.2, 1.7);
  gramoLight.position.set(-0.05, 1.86, 0.48);
  gramophone.add(gramoLight);
  g.add(gramophone);

  // ---------- 窗边沙发（东墙） ----------
  const sofa = new THREE.Group();
  sofa.name = 'sofa';
  sofa.position.set(2.72, 0, 0.56);
  sofa.rotation.y = -Math.PI / 2;
  const sofaBaseMat = lam(0x8c7358), sofaMat = lam(0xc7d9dc), sofaBackMat = lam(0xb4cdd3);
  const sofaDark = lam(0x9eb9c0), tealMat = lam(0x4e858d), amberMat = lam(0xd3a05e);
  sofa.add(box(1.98, 0.27, 0.74, 0, 0.29, 0, sofaMat));
  for (const sx of [-0.86, 0.86]) for (const sz of [-0.27, 0.27]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.17, 7), sofaBaseMat);
    leg.position.set(sx, 0.085, sz);
    sofa.add(leg);
  }
  const softGeo = (r, len, sx, sy, sz, axis) => {
    const geo = new THREE.CapsuleGeometry(r, len, 4, 10);
    if (axis === 'x') geo.rotateZ(Math.PI / 2);
    if (axis === 'z') geo.rotateX(Math.PI / 2);
    geo.scale(sx, sy, sz);
    return geo;
  };
  for (const sx of [-0.49, 0.49]) {
    const seat = new THREE.Mesh(softGeo(0.13, 0.68, 1.04, 1.0, 2.35, 'x'), sofaMat);
    seat.position.set(sx, 0.48, 0.07);
    sofa.add(seat);
    const back = new THREE.Mesh(softGeo(0.16, 0.50, 1.08, 1.15, 1.25, 'x'), sofaBackMat);
    back.position.set(sx, 0.74, -0.29);
    sofa.add(back);
  }
  for (const sx of [-1.08, 1.08]) {
    const arm = new THREE.Mesh(softGeo(0.15, 0.44, 1.28, 1.55, 1, 'z'), sofaDark);
    arm.position.set(sx, 0.58, 0.02);
    sofa.add(arm);
  }
  const pillowA = new THREE.Mesh(softGeo(0.12, 0.30, 1.0, 1.22, 0.58, 'x'), tealMat);
  pillowA.position.set(0.73, 0.76, -0.03); pillowA.rotation.z = -0.16;
  const pillowB = new THREE.Mesh(softGeo(0.12, 0.30, 1.0, 1.15, 0.58, 'x'), amberMat);
  pillowB.position.set(-0.72, 0.75, -0.06); pillowB.rotation.z = 0.14;
  sofa.add(pillowA, pillowB);
  g.add(sofa);

  // ---------- 书桌（西墙） ----------
  const woodMat = lam(0x7a5230);
  const dx = -W / 2 + 0.42;
  g.add(box(0.8, 0.06, 2.1, dx, 0.78, 0, woodMat));
  for (const sx of [-0.33, 0.33]) for (const sz of [-0.95, 0.95]) g.add(box(0.07, 0.75, 0.07, dx + sx, 0.375, sz, woodMat));
  g.add(box(0.72, 0.1, 0.04, dx, 0.68, 1.0, woodMat));

  // ---------- 四本书 ----------
  const BOOK_COLORS = { daodejing: 0x24466b, lunyu: 0x8a2f2a, sunzi: 0x2f5a3a, daxue: 0x9a6a22 };
  const books = BOOKS.map((b, i) => {
    const grp = new THREE.Group();
    grp.position.set(dx + 0.02, 0.81 + 0.018, -0.66 + i * 0.44);
    const pages = box(0.26, 0.034, 0.19, 0, 0, 0, lam(0xf3ead6));
    const coverTex = canvasTex(192, 256, (c, w, h) => {
      c.fillStyle = '#' + BOOK_COLORS[b.id].toString(16).padStart(6, '0');
      c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(255,225,160,0.75)'; c.lineWidth = 5; c.strokeRect(12, 12, w - 24, h - 24);
      c.fillStyle = '#f6e3b0'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `600 50px ${FONT}`;
      const chars = b.title.split('');
      const step = 60, y0 = h / 2 - ((chars.length - 1) * step) / 2;
      chars.forEach((ch, k) => c.fillText(ch, w / 2, y0 + k * step));
    });
    const coverMat = new THREE.MeshLambertMaterial({ map: coverTex, emissive: 0xffc94a, emissiveIntensity: 0, side: THREE.DoubleSide });
    const cover = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.2).rotateX(-Math.PI / 2), coverMat);
    cover.rotation.y = Math.PI / 2;
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.018, -0.095);
    cover.position.set(0, 0, 0.095);
    pivot.add(cover);
    const back = box(0.27, 0.006, 0.2, 0, -0.018, 0, lam(BOOK_COLORS[b.id]));
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: spillTex, color: 0xffd36a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    halo.position.set(0, 0.05, 0);
    grp.add(pages, back, pivot, halo);
    g.add(grp);
    return { book: b, grp, cover, coverMat, pivot, halo, baseY: grp.position.y, glow: 0 };
  });
  const goldLight = new THREE.PointLight(0xffc860, 0, 3.2, 1.6);
  g.add(goldLight);

  // ---------- 墙面投影 ----------
  const PW = 1024, PH = 768;
  const pageCanvas = document.createElement('canvas');
  pageCanvas.width = PW; pageCanvas.height = PH;
  const pctx = pageCanvas.getContext('2d');
  const pageTex = new THREE.CanvasTexture(pageCanvas);
  pageTex.colorSpace = THREE.SRGBColorSpace;
  pageTex.anisotropy = 4;
  const projMat = new THREE.MeshBasicMaterial({ map: pageTex, transparent: true, depthWrite: false, opacity: 0 });
  const proj = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.875).rotateY(Math.PI / 2), projMat);
  proj.position.set(-W / 2 + 0.015, 1.92, 0);
  proj.renderOrder = 5;
  g.add(proj);
  // 光束：书 → 墙面
  const beamGeo = new THREE.BufferGeometry();
  const bw = 1.25, bh = 0.94, py = 1.92;
  const apex = new THREE.Vector3(dx + 0.02, 1.0, 0);
  const corners = [[-bw, py + bh], [bw, py + bh], [bw, py - bh], [-bw, py - bh]].map(([cz, cy]) => new THREE.Vector3(-W / 2 + 0.02, cy, cz));
  const bp = [];
  for (let i = 0; i < 4; i++) bp.push(apex.x, apex.y, apex.z, corners[i].x, corners[i].y, corners[i].z, corners[(i + 1) % 4].x, corners[(i + 1) % 4].y, corners[(i + 1) % 4].z);
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }));
  beam.renderOrder = 4;
  g.add(beam);

  // ---------- 竖排文字绘制 ----------
  const VERT = { '“': '﹁', '”': '﹂', '‘': '﹃', '’': '﹄' };
  const PUNCT = '，。、；：！？';
  function drawPage(b, idx) {
    const page = b.pages[idx];
    pctx.clearRect(0, 0, PW, PH);
    // 深色幕底 + 暖色光斑，让文字更清楚
    pctx.fillStyle = 'rgba(22,15,9,0.72)';
    pctx.fillRect(0, 0, PW, PH);
    const gr = pctx.createRadialGradient(PW / 2, PH / 2, 40, PW / 2, PH / 2, PW * 0.62);
    gr.addColorStop(0, 'rgba(255,214,150,0.13)'); gr.addColorStop(1, 'rgba(255,214,150,0)');
    pctx.fillStyle = gr; pctx.fillRect(0, 0, PW, PH);
    pctx.textAlign = 'center'; pctx.textBaseline = 'middle';
    pctx.shadowColor = 'rgba(255,214,140,0.55)'; pctx.shadowBlur = 10;
    // 版式：先按默认字号排，列数超出画布时整体等比缩小，保证整页不被裁掉
    const head = (b.title + ' · ' + page.h).split('');
    const rightX = PW - 46, top = 58;
    const availW = PW - 46 - 26 - 44;
    let colW = 44, rowH = 40, fs = 34;
    const rowsOf = () => Math.max(4, Math.floor((PH - 108) / rowH));
    let rows = rowsOf();
    let cols = Math.ceil(page.t.length / rows);
    for (let it = 0; it < 6 && cols * colW > availW; it++) {
      const k = availW / (cols * colW);
      colW *= k; rowH *= k; fs *= k;
      rows = rowsOf();
      cols = Math.ceil(page.t.length / rows);
    }
    // 标题（最右一列）
    pctx.fillStyle = 'rgba(255,236,190,0.95)';
    pctx.font = `500 ${Math.max(15, fs * 0.76).toFixed(1)}px ${FONT}`;
    let row = 0;
    head.forEach((ch) => {
      const y = top + row * rowH + rowH / 2;
      pctx.fillText(VERT[ch] || ch, rightX, y);
      row++;
      if (row >= rows) return;
    });
    // 正文：自右向左换列
    pctx.fillStyle = 'rgba(255,248,226,0.98)';
    pctx.font = `500 ${fs.toFixed(1)}px ${FONT}`;
    let col = 1, r = 0;
    for (const ch of page.t) {
      const x = rightX - col * colW;
      const y = top + r * rowH + rowH / 2;
      if (PUNCT.includes(ch)) {
        pctx.font = `500 ${(fs * 0.88).toFixed(1)}px ${FONT}`;
        pctx.fillText(ch, x + colW * 0.27, y - rowH * 0.27);
        pctx.font = `500 ${fs.toFixed(1)}px ${FONT}`;
      } else {
        pctx.fillText(VERT[ch] || ch, x, y);
      }
      r++;
      if (r >= rows) { r = 0; col++; }
    }
    // 页码
    pctx.shadowBlur = 0;
    pctx.fillStyle = 'rgba(255,236,190,0.75)';
    pctx.font = `400 22px ${FONT}`;
    pctx.textAlign = 'left';
    pctx.fillText(`${idx + 1} / ${b.pages.length}`, 36, PH - 30);
    pageTex.needsUpdate = true;
  }

  // ---------- 状态与交互 ----------
  const st = { inside: false, open: -1, page: 0, openT: 0, flash: 0, cool: 0, music: false, recordSpeed: 0, armT: 0, sit: 'stand', sitCooldown: 0, standPos: null };
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const v3 = new THREE.Vector3();
  const musicPanel = document.getElementById('musicPanel');
  const musicClose = document.getElementById('musicClose');
  const musicStatus = document.getElementById('musicStatus');
  const musicTime = document.getElementById('musicTime');
  const musicProgress = document.getElementById('musicProgress');
  const trackBtns = Array.from(document.querySelectorAll('.track'));
  let uiSecond = -1, uiTrack = -2, uiPlaying = null, uiDuration = -1;

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function syncMusicUI(ms = audio.musicState()) {
    if (!musicPanel) return;
    trackBtns.forEach((btn, i) => {
      const active = ms.index === i;
      btn.classList.toggle('active', active);
      btn.classList.toggle('playing', active && ms.playing);
      const state = btn.querySelector('.track-state');
      if (state) state.textContent = active ? (ms.playing ? '暂停' : '继续') : '播放';
    });
    const title = ms.index >= 0 ? audio.MUSIC_TRACKS[ms.index].title : '';
    musicStatus.textContent = ms.index < 0 ? '选择一张唱片' : (ms.playing ? `${title} · 播放中` : `${title} · 已暂停`);
    musicProgress.style.width = `${ms.duration > 0 ? Math.min(100, ms.currentTime / ms.duration * 100) : 0}%`;
    musicTime.textContent = `${formatTime(ms.currentTime)} / ${formatTime(ms.duration)}`;
    uiSecond = Math.floor(ms.currentTime);
    uiTrack = ms.index; uiPlaying = ms.playing; uiDuration = ms.duration;
  }

  function setMusicPanel(open) {
    st.music = !!open;
    if (musicPanel) {
      musicPanel.classList.toggle('show', st.music);
      musicPanel.setAttribute('aria-hidden', st.music ? 'false' : 'true');
    }
    document.body.classList.toggle('music-open', st.music);
    if (st.music) {
      if (st.open >= 0) closeBook();
      syncMusicUI();
    }
  }

  trackBtns.forEach((btn) => btn.addEventListener('click', () => {
    audio.toggleTrack(parseInt(btn.dataset.track, 10));
  }));
  if (musicClose) musicClose.addEventListener('click', () => setMusicPanel(false));
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && st.music) setMusicPanel(false);
  });
  audio.setMusicListener(syncMusicUI);

  function setPage(i) {
    const b = books[st.open];
    if (!b) return;
    const n = b.book.pages.length;
    st.page = ((i % n) + n) % n;
    drawPage(b.book, st.page);
    st.flash = 1;
    audio.pageTurn();
  }
  function openBook(i) {
    if (st.music) setMusicPanel(false);
    if (st.open === i) return;
    st.open = i; st.page = 0;
    drawPage(books[i].book, 0);
    audio.chime();
  }
  function closeBook() {
    if (st.open < 0) return;
    st.open = -1;
    audio.chime(true);
  }

  function click(nx, ny, camera, isTouch) {
    if (!st.inside) return false;
    ndc.set(nx, ny);
    ray.setFromCamera(ndc, camera);
    if (ray.intersectObject(gramophone, true).length) {
      setMusicPanel(!st.music);
      audio.chime(!st.music);
      return true;
    }
    if (st.music) { setMusicPanel(false); return true; }
    const hits = ray.intersectObjects(books.map((b) => b.grp), true);
    if (hits.length) {
      let o = hits[0].object;
      while (o && !books.some((b) => b.grp === o)) o = o.parent;
      const i = books.findIndex((b) => b.grp === o);
      if (i >= 0) { if (st.open === i) closeBook(); else openBook(i); return true; }
    }
    if (st.open >= 0) {
      if (isTouch) setPage(st.page + (nx > 0 ? 1 : -1));
      else if (ray.intersectObject(proj, false).length) setPage(st.page + 1);
      return true;
    }
    return false;
  }

  const roomHintEl = document.getElementById('roomhint');
  const DEFAULT_ROOM_HINT = '点击书打开 · 点击墙面或 ← → 翻页 · 点击留声机点歌 · 走到门口离开';
  let hintHideTimer = 0;
  function showRoomHint(text, hideAfter = 0) {
    if (!roomHintEl) return;
    clearTimeout(hintHideTimer);
    roomHintEl.textContent = text;
    roomHintEl.classList.add('show');
    if (hideAfter > 0) hintHideTimer = setTimeout(() => {
      if (st.sit === 'stand' && !st.music) roomHintEl.classList.remove('show');
    }, hideAfter);
  }
  function startSit(ctrl, lz) {
    st.standPos = { x: ctrl.pos.x, y: ctrl.pos.y, z: ctrl.pos.z };
    const toYaw = Math.PI / 2;
    ctrl.pose = {
      t: 0, duration: 1.0,
      fromX: ctrl.pos.x, fromY: ctrl.pos.y, fromZ: ctrl.pos.z,
      toX: ROOM.x + 2.64, toY: 1.12, toZ: ROOM.z + (lz > 0.56 ? 1.05 : 0.07),
      fromYaw: ctrl.yaw, dyaw: Math.atan2(Math.sin(toYaw - ctrl.yaw), Math.cos(toYaw - ctrl.yaw)),
      fromPitch: ctrl.pitch, toPitch: -0.035, eyeTo: 1.12, lockAfter: true,
    };
    st.sit = 'sitting';
    showRoomHint('正在坐下…');
  }
  function startStand(ctrl) {
    if (!st.standPos) return;
    ctrl.pose = {
      t: 0, duration: 0.65,
      fromX: ctrl.pos.x, fromY: ctrl.pos.y, fromZ: ctrl.pos.z,
      toX: st.standPos.x, toY: st.standPos.y, toZ: st.standPos.z,
      fromYaw: ctrl.yaw, dyaw: 0, fromPitch: ctrl.pitch, toPitch: ctrl.pitch,
      eyeTo: 1.7, lockAfter: false,
    };
    st.sit = 'standing';
    showRoomHint(DEFAULT_ROOM_HINT, 1300);
  }
  function updateSitting(dt, playerPos, ctrl) {
    if (!ctrl) return;
    st.sitCooldown = Math.max(0, st.sitCooldown - dt);
    if (st.sit === 'sitting') {
      if (!ctrl.pose) { st.sit = 'seated'; showRoomHint('已坐下 · 移动键起身'); }
      return;
    }
    if (st.sit === 'standing') {
      if (!ctrl.pose) { st.sit = 'stand'; st.sitCooldown = 0.9; }
      return;
    }
    if (st.sit === 'seated') {
      // 只接受坐下后的新按键/新摇杆输入，避免一路按着 W 走近时刚坐下就立刻起身
      if (ctrl.inputEdge) startStand(ctrl);
      return;
    }
    if (st.sitCooldown > 0 || st.open >= 0 || st.music || ctrl.mode !== 'walk') return;
    const lx = playerPos.x - ROOM.x, lz = playerPos.z - ROOM.z;
    const inFront = lx > 1.45 && lx < 2.18 && lz > -0.42 && lz < 1.54;
    const facingSofa = -Math.sin(ctrl.yaw) > 0.52;
    if (inFront && facingSofa) startSit(ctrl, lz);
  }

  function update(dt, playerPos, ctrl = null) {
    if (!st.inside) return;
    st.cool -= dt;
    updateSitting(dt, playerPos, ctrl);
    // 书的金光：走近 1.7m
    let best = -1, bestD = 1e9;
    books.forEach((b, i) => {
      const d = v3.copy(b.grp.position).add(g.position).distanceTo(playerPos);
      const want = (d < 2.0 || st.open === i) && (st.open < 0 || st.open === i) ? 1 : 0;
      b.glow += (want - b.glow) * Math.min(1, dt * 6);
      b.coverMat.emissiveIntensity = b.glow * 0.32 + (st.open === i ? st.openT * 0.25 : 0);
      b.halo.material.opacity = b.glow * 0.32;
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) goldLight.position.copy(books[best].grp.position).add(v3.set(0.1, 0.35, 0));
    goldLight.intensity = Math.max(...books.map((b) => b.glow)) * 0.4;

    // 打开动画
    const wantOpen = st.open >= 0 ? 1 : 0;
    st.openT += (wantOpen - st.openT) * Math.min(1, dt * 5);
    books.forEach((b, i) => {
      const t = st.open === i ? st.openT : 0;
      b.grp.position.y = b.baseY + t * 0.2;
      b.grp.rotation.z = -t * 0.35;
      b.pivot.rotation.x = -t * 2.5;
    });
    st.flash = Math.max(0, st.flash - dt * 4);
    projMat.opacity = st.openT * (0.95 - st.flash * 0.5);
    beam.material.opacity = st.openT * 0.022;
    proj.visible = beam.visible = st.openT > 0.01;

    // 留声机：播放时唱片转动、唱臂落下，暂停后逐渐停住
    const t = shared.uTime.value;
    const ms = audio.musicState();
    st.armT += ((ms.playing ? 1 : 0) - st.armT) * Math.min(1, dt * 5);
    armPivot.rotation.y = 0.42 + st.armT * 0.96;
    armPivot.position.y = 1.34 + Math.sin(st.armT * Math.PI) * 0.05;
    st.recordSpeed += ((ms.playing ? 3.2 : 0) - st.recordSpeed) * Math.min(1, dt * 3.8);
    record.rotation.y += st.recordSpeed * dt;
    hornImprint.material.opacity = st.armT * (0.17 + 0.035 * Math.sin(t * 5.2));
    const gramoDist = Math.hypot(playerPos.x - (ROOM.x + 2.02), playerPos.z - (ROOM.z - 2.17));
    const gramoNear = Math.max(0, Math.min(1, 1 - (gramoDist - 1.25) / 1.7));
    gramoLight.intensity = st.armT * (0.46 + 0.09 * Math.sin(t * 5.2)) + gramoNear * 0.09;
    if (st.music && (uiTrack !== ms.index || uiPlaying !== ms.playing || uiSecond !== Math.floor(ms.currentTime) || uiDuration !== ms.duration)) syncMusicUI(ms);

    // 炉火闪烁
    fireLight.intensity = (3.3 + Math.sin(t * 9.1) * 0.22 + Math.sin(t * 23.7) * 0.14 + Math.sin(t * 3.3) * 0.25) * (1 - 0.35 * st.openT);
    ember.material.opacity = 0.75 + Math.sin(t * 6.0) * 0.15;
    ceilLight.intensity = 2.4 * (1 - 0.5 * st.openT);
    ceilMat.emissiveIntensity = 0.3 * (1 - 0.45 * st.openT);
  }

  // 室外门口位置（世界坐标）
  const houseM = new THREE.Matrix4().compose(
    new THREE.Vector3(HOUSE.x, HOUSE.y, HOUSE.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, HOUSE.rot, 0)),
    new THREE.Vector3(1, 1, 1));
  const doorOut = DOOR_OUT.clone().applyMatrix4(houseM);
  const exitPos = DOOR_EXIT.clone().applyMatrix4(houseM);
  const exitYaw = HOUSE.rot + Math.PI;
  const enterPos = new THREE.Vector3(ROOM.x, 0, ROOM.z + D / 2 - 1.75);
  const doorIn = new THREE.Vector3(ROOM.x, 0, ROOM.z + D / 2 - 0.35);

  return {
    group: g, st, books, gramophone, sofa, update, click, openBook, closeBook, setPage,
    openPlaylist: () => setMusicPanel(true), closePlaylist: () => setMusicPanel(false),
    doorOut, exitPos, exitYaw, enterPos, doorIn,
    bounds: { minX: ROOM.x - W / 2 + 0.95, maxX: ROOM.x + W / 2 - 0.35, minZ: ROOM.z - D / 2 + 0.85, maxZ: ROOM.z + D / 2 - 0.35 },
    blockers: [
      { minX: ROOM.x + 2.18, maxX: ROOM.x + 3.2, minZ: ROOM.z - 0.76, maxZ: ROOM.z + 1.88 },
      { minX: ROOM.x + 1.46, maxX: ROOM.x + 2.58, minZ: ROOM.z - 2.72, maxZ: ROOM.z - 1.62 },
    ],
    floorY: 0,
    proj: { halfW: 1.25, halfH: 0.9375, cx: ROOM.x - W / 2 + 0.015, cy: 1.92, cz: ROOM.z },
    readSpot(dist, eyeY) {
      const wallX = ROOM.x - W / 2 + 0.015;
      const x = Math.min(wallX + dist, ROOM.x + W / 2 - 0.45);
      return { x, z: ROOM.z, yaw: Math.PI / 2, pitch: Math.atan2(1.92 - eyeY, Math.max(0.5, x - wallX)) };
    },
    next: () => setPage(st.page + 1),
    prev: () => setPage(st.page - 1),
    setInside(v) {
      st.inside = v; g.visible = v; st.cool = 1.2;
      if (!v) {
        st.open = -1; st.openT = 0; st.sit = 'stand'; st.sitCooldown = 0; st.standPos = null;
        setMusicPanel(false);
        if (roomHintEl) { clearTimeout(hintHideTimer); roomHintEl.textContent = DEFAULT_ROOM_HINT; roomHintEl.classList.remove('show'); }
      }
    },
  };
}
