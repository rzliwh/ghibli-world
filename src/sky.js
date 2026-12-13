// 天空穹顶、体积感云朵、阳光与雾
import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { GLSL_NOISE } from './glsl.js';

export function createSky(shared) {
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
    uniforms: { uSun: shared.uSunDir, uTime: shared.uTime },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform float uTime;
      varying vec3 vDir;
      ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 zen = vec3(0.17,0.44,0.88), mid = vec3(0.44,0.70,0.96), hor = vec3(0.80,0.91,0.98);
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.20, h));
        c = mix(c, zen, smoothstep(0.12, 0.80, h));
        c = mix(c, hor, smoothstep(0.02, -0.10, h));
        float sd = max(dot(d, uSun), 0.0);
        c += vec3(1.0,0.90,0.68)*pow(sd, 8.0)*0.16;
        c += vec3(1.0,0.94,0.78)*pow(sd, 90.0)*0.30;
        c += vec3(1.0,0.97,0.88)*smoothstep(0.9990, 0.9996, sd)*3.0;
        c *= 0.975 + 0.05*vnoise(d.xz*7.0 + d.y*3.0);
        gl_FragColor = vec4(lin(c), 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 32, 20), skyMat);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  sky.name = 'sky';
  return sky;
}

export function createClouds(shared) {
  const rnd = mulberry32(2024);
  const tpl = new THREE.IcosahedronGeometry(1, 2);
  const tp = tpl.attributes.position.array, tn = tpl.attributes.normal.array, vc = tpl.attributes.position.count;
  const pos = [], nor = [], info = [];

  function cloud(cx, cy, cz, sc, n) {
    const seed = rnd() * 100;
    for (let i = 0; i < n; i++) {
      const px = (rnd() - 0.5) * 460 * sc, pz = (rnd() - 0.5) * 230 * sc;
      const py = Math.pow(rnd(), 1.25) * 125 * sc;
      const rad = (58 + rnd() * 82) * sc * (1 - 0.45 * (py / (125 * sc)));
      const ht = py / (125 * sc);
      for (let v = 0; v < vc; v++) {
        const x = tp[v * 3], y = tp[v * 3 + 1], z = tp[v * 3 + 2];
        pos.push(cx + px + x * rad, cy + py + y * rad * 0.8, cz + pz + z * rad);
        let nx = tn[v * 3] * 0.55, ny = tn[v * 3 + 1] * 0.55, nz = tn[v * 3 + 2] * 0.55;
        let mx = px + x * rad, my = py + y * rad * 0.8 - 45 * sc, mz = pz + z * rad;
        const ml = 0.45 / (Math.hypot(mx, my, mz) || 1);
        nx += mx * ml; ny += my * ml; nz += mz * ml;
        const l = 1 / (Math.hypot(nx, ny, nz) || 1);
        nor.push(nx * l, ny * l, nz * l);
        info.push(ht, seed, 0);
      }
    }
  }

  // 雪山背后的大块积云
  cloud(-520, 1050, -2300, 2.4, 20);
  cloud(680, 1180, -2500, 2.7, 22);
  cloud(60, 1320, -2700, 2.2, 18);
  cloud(-1500, 1000, -1500, 2.0, 16);
  cloud(1500, 1100, -1300, 2.1, 16);
  // 四周散云
  for (let c = 0; c < 16; c++) {
    const ang = rnd() * Math.PI * 2, dist = 1100 + rnd() * 1900;
    cloud(Math.cos(ang) * dist, 560 + rnd() * 420, Math.sin(ang) * dist - 250, 0.7 + rnd() * 1.3, 9 + Math.floor(rnd() * 9));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6000);

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uSun: shared.uSunDir, uTime: shared.uTime },
    vertexShader: /* glsl */ `
      attribute vec3 aInfo;
      varying vec3 vN; varying vec3 vW; varying vec3 vInfo;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vInfo = aInfo;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform float uTime;
      varying vec3 vN; varying vec3 vW; varying vec3 vInfo;
      ${GLSL_NOISE}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN);
        float ndl = dot(N, uSun);
        float light = smoothstep(-0.6, 0.8, ndl);
        float ht = smoothstep(0.0, 1.0, vInfo.x);
        float shade = clamp(light*0.72 + ht*0.50 - 0.12, 0.0, 1.0);
        float n = vnoise3(vW*0.011 + vInfo.y);
        float n2 = vnoise3(vW*0.035 + vInfo.y*2.0);
        shade = clamp(shade + (n - 0.5)*0.22 + (n2 - 0.5)*0.10, 0.0, 1.0);
        vec3 shadeCol = vec3(0.60,0.71,0.87);
        vec3 litCol = vec3(1.0,0.992,0.965);
        vec3 col = mix(shadeCol, litCol, shade);
        col += vec3(1.0,0.93,0.78)*pow(max(ndl, 0.0), 6.0)*0.10;
        float fres = 1.0 - abs(dot(N, V));
        float edge = fres + (n - 0.5)*0.80 + (n2 - 0.5)*0.38;
        float alpha = smoothstep(1.0, 0.26, edge);
        alpha *= mix(0.40, 1.0, smoothstep(0.08, 0.55, shade));
        gl_FragColor = vec4(lin(col), alpha*0.96);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -50;
  mesh.frustumCulled = false;
  mesh.name = 'clouds';
  return mesh;
}

export function createLights(scene, shared) {
  const sunDir = shared.uSunDir.value;
  const sun = new THREE.DirectionalLight(0xfff0d2, 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -150; sc.right = 150; sc.top = 150; sc.bottom = -150; sc.near = 1; sc.far = 900;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.7;
  const hemi = new THREE.HemisphereLight(0xd4ecff, 0x9cc470, 2.25);
  const fill = new THREE.DirectionalLight(0xfff4e2, 0.95);
  fill.position.set(-sunDir.x, 0.35, -sunDir.z);
  scene.add(sun, sun.target, hemi, fill);

  const focus = new THREE.Vector3();
  function update(camera) {
    camera.getWorldDirection(focus);
    focus.multiplyScalar(70).add(camera.position);
    focus.x = Math.round(focus.x / 4) * 4; focus.z = Math.round(focus.z / 4) * 4;
    focus.y = Math.round(focus.y / 4) * 4;
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(sunDir, 420);
    sun.target.updateMatrixWorld();
    return focus;
  }
  return { sun, hemi, fill, update };
}
