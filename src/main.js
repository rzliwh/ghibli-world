// 入口：组装世界、渲染循环、画质自适应
import * as THREE from 'three';
import { buildWorld, PIER, ISLAND, HOUSE, GL, glacierCx, glacierSurf, pathX } from './world.js';
import { createWater } from './water.js';
import { createGrass, createFlowers, createTrees, createSunflowers, createPetals } from './flora.js';
import { createGlacier } from './glacier.js';
import { createSky, createClouds, createLights } from './sky.js';
import { createHouse, createPier, createBoat, createSmoke } from './props.js';
import { createPost } from './post.js';
import { createControls } from './controls.js';
import { createAudio } from './audio.js';
import { createRoom } from './room.js';

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

async function main() {
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 8000);

  const sunDir = new THREE.Vector3(-0.6, 0.68, -0.2).normalize();
  const shared = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir },
    uSunCol: { value: new THREE.Vector3(1.0, 0.86, 0.52) },
    uFogCol: { value: new THREE.Color().setRGB(0.8, 0.91, 0.98, THREE.SRGBColorSpace) },
    uFogDensity: { value: 0.00062 },
    uCamXZ: { value: new THREE.Vector2() },
    uPointScale: { value: 600 },
  };
  scene.fog = new THREE.FogExp2(shared.uFogCol.value, shared.uFogDensity.value);

  $('loading').querySelector('span').textContent = '正在生成地形与植被…';
  await new Promise((r) => setTimeout(r, 60));

  const world = buildWorld();
  scene.add(world.terrain, world.terrainLow);

  const sky = createSky(shared); scene.add(sky);
  const clouds = createClouds(shared); scene.add(clouds);
  const lights = createLights(scene, shared);

  const water = createWater(world, shared); scene.add(water.mesh);
  const glacier = createGlacier(world, shared); scene.add(glacier.group);

  const grassNear = createGrass(world, shared, { count: 90000, tile: 40, hMin: 0.45, hMax: 0.95, wMin: 0.07, wMax: 0.13, near: -1, far: 0, key: 'grassNear', seed: 3 });
  const grassFar = createGrass(world, shared, { count: 80000, tile: 150, hMin: 0.6, hMax: 1.1, wMin: 0.28, wMax: 0.5, near: 12, far: 22, key: 'grassFar', seed: 4 });
  const flNear5 = createFlowers(world, shared, { count: 8000, tile: 64, sizeMin: 0.11, sizeMax: 0.17, near: -1, far: 0, key: 'flowerNear5', seed: 5, petals: 5 });
  const flNear6 = createFlowers(world, shared, { count: 8000, tile: 64, sizeMin: 0.11, sizeMax: 0.17, near: -1, far: 0, key: 'flowerNear6', seed: 6, petals: 6 });
  const flFar5 = createFlowers(world, shared, { count: 4500, tile: 230, sizeMin: 0.22, sizeMax: 0.36, near: 30, far: 55, key: 'flowerFar5', seed: 7, petals: 5 });
  const flFar6 = createFlowers(world, shared, { count: 4500, tile: 230, sizeMin: 0.22, sizeMax: 0.36, near: 30, far: 55, key: 'flowerFar6', seed: 8, petals: 6 });
  scene.add(grassNear, grassFar, flNear5, flNear6, flFar5, flFar6);

  const petals = createPetals(world, shared); scene.add(petals);
  const trees = createTrees(world, shared); scene.add(trees.group);
  const sunflowers = createSunflowers(world, shared, trees.records); scene.add(sunflowers.group);
  const house = createHouse(); scene.add(house.group);
  const pier = createPier(); scene.add(pier);
  const boat = createBoat(); scene.add(boat);
  const smoke = createSmoke(house.chimney, shared); scene.add(smoke);

  const post = createPost(renderer);

  // 触屏设备：隐藏漫游指南面板（左半屏移动 / 右半屏环视，自己摸索）+ 启用省电配置
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  let mobile = !!coarse;
  const applyMobile = () => {
    document.body.classList.add('touch');
    world.setLowDetail(true);
  };
  if (mobile) applyMobile();
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && !mobile) { mobile = true; applyMobile(); resize(); applyQuality(); }
  }, { passive: true });


  // 传送点
  const hp = { x: HOUSE.x + Math.sin(HOUSE.rot) * 17, z: HOUSE.z + Math.cos(HOUSE.rot) * 17 };
  const teleports = [
    { name: '草原小径', x: pathX(140), z: 140, yaw: 0, pitch: 0.04 },
    { name: '木栈桥', x: PIER.x, z: PIER.z1 + 5, yaw: 0, pitch: 0.04 },
    { name: '湖心岛', x: ISLAND.x - 12, z: ISLAND.z + 14, yaw: Math.atan2(-(GL.x0 - ISLAND.x + 12), -(-420 - ISLAND.z - 14)), pitch: 0.06 },
    { name: '红瓦小屋', x: hp.x, z: hp.z, yaw: Math.atan2(-(HOUSE.x - hp.x), -(HOUSE.z - hp.z)), pitch: 0.08 },
    { name: '冰川顶部', x: glacierCx(-700), z: -700, y: glacierSurf(-700) + 14, yaw: Math.PI, pitch: -0.22, fly: true },
    { name: '高空全景', x: 0, z: 430, y: 250, yaw: 0, pitch: -0.24, fly: true },
  ];
  const controls = createControls(camera, canvas, world, teleports);
  controls.teleport(teleports[0]);

  // 调试 / 截图用参数
  if (params.get('cam')) {
    const v = params.get('cam').split(',').map(Number);
    controls.st.pos.set(v[0], v[1], v[2]);
    controls.st.yaw = THREE.MathUtils.degToRad(v[3] || 0);
    controls.st.pitch = THREE.MathUtils.degToRad(v[4] || 0);
    controls.st.mode = 'fly';
  }
  if (params.get('tp')) controls.teleport(teleports[parseInt(params.get('tp'), 10) - 1] || teleports[0]);
  const frozen = params.get('still') === '1';
  if (params.get('t')) shared.uTime.value = parseFloat(params.get('t'));
  if (params.get('hud') === '0') document.body.classList.add('nohud');

  // 画质档位
  const Q_PC = [
    { pr: 2.0, g: 1.0, paint: 1.0 },
    { pr: 1.5, g: 0.7, paint: 1.0 },
    { pr: 1.0, g: 0.45, paint: 0.9 },
    { pr: 0.75, g: 0.28, paint: 0.7 },
  ];
  const Q_MOBILE = [
    { pr: 1.5, g: 0.7, paint: 1.0 },
    { pr: 1.25, g: 0.55, paint: 1.0 },
    { pr: 1.0, g: 0.4, paint: 0.9 },
    { pr: 0.8, g: 0.28, paint: 0.75 },
  ];
  const Q = mobile ? Q_MOBILE : Q_PC;
  let qi = params.get('q') ? parseInt(params.get('q'), 10) : 0;
  const size = new THREE.Vector2();
  function applyQuality() {
    const q = Q[qi];
    grassNear.geometry.instanceCount = Math.floor(grassNear.userData.fullCount * q.g);
    grassFar.geometry.instanceCount = Math.floor(grassFar.userData.fullCount * q.g);
    world.setLowDetail(mobile);
    for (const f of [flNear5, flNear6]) f.geometry.instanceCount = Math.floor(f.userData.fullCount * Math.max(q.g, 0.5));
    post.finalMat.uniforms.uPaint.value = q.paint * (paintOn ? 1 : 0.25);
  }
  let paintOn = true;
  function resize() {
    const q = Q[qi];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(size);
    post.setSize(size.x, size.y);
    shared.uPointScale.value = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  }
  window.addEventListener('resize', resize);
  resize();
  applyQuality();

  // 音频：首次交互后解锁（浏览器自动播放策略）。触屏要在 touchend / click / pointerup 才算用户激活
  const audio = createAudio(world, controls);
  const room = createRoom(shared, audio);
  scene.add(room.group);

  // ---------- 进出房间 ----------
  const outsideObjs = [grassNear, grassFar, flNear5, flNear6, flFar5, flFar6, petals, trees.group, sunflowers.group, water.mesh, sky, clouds, world.terrain, world.terrainLow];
  const lightSave = {
    sun: lights.sun.intensity, hemi: lights.hemi.intensity, fill: lights.fill.intensity,
    sky: lights.hemi.color.getHex(), ground: lights.hemi.groundColor.getHex(),
  };
  let transitioning = false, transCool = 0, wasOpen = false;
  const $fade = $('fade'), $hint = $('roomhint');
  function fade(to, done) {
    $fade.style.opacity = to;
    setTimeout(done, 380);
  }
  function setOutsideVisible(v) {
    for (const o of outsideObjs) o.visible = v;
    if (v) { world.setLowDetail(mobile); }
    lights.sun.intensity = v ? lightSave.sun : 0.45;
    lights.hemi.intensity = v ? lightSave.hemi : 0.95;
    lights.fill.intensity = v ? lightSave.fill : 0.3;
    lights.hemi.color.setHex(v ? lightSave.sky : 0xfff2dc);
    lights.hemi.groundColor.setHex(v ? lightSave.ground : 0xf0dcbc);
  }
  function enterRoom() {
    if (transitioning) return;
    transitioning = true;
    fade(1, () => {
      room.setInside(true);
      setOutsideVisible(false);
      const s = controls.st;
      s.mode = 'walk'; s.noFly = true; s.bounds = room.bounds; s.blockers = room.blockers; s.groundFn = () => room.floorY; s.walkSpeed = 0.42; s.glide = null;
      s.pose = null; s.moveLocked = false; s.eyeHeight = 1.7; s.inputActive = false; s.inputLatch = false;
      s.pos.set(room.enterPos.x, room.floorY + 1.7, room.enterPos.z);
      s.yaw = 0; s.pitch = 0; s.vel.set(0, 0, 0);
      audio.setFire(true);
      $hint.classList.add('show');
      setTimeout(() => { if (room.st.sit === 'stand' && !room.st.music) $hint.classList.remove('show'); }, 9000);
      transCool = 1.5;
      fade(0, () => { transitioning = false; });
    });
  }
  function exitRoom() {
    if (transitioning) return;
    transitioning = true;
    fade(1, () => {
      room.setInside(false);
      setOutsideVisible(true);
      const s = controls.st;
      s.noFly = false; s.bounds = null; s.blockers = null; s.groundFn = null; s.walkSpeed = 1; s.glide = null;
      s.pose = null; s.moveLocked = false; s.eyeHeight = 1.7; s.inputActive = false; s.inputLatch = false;
      s.pos.set(room.exitPos.x, 0, room.exitPos.z);
      s.yaw = room.exitYaw; s.pitch = 0; s.vel.set(0, 0, 0);
      audio.setFire(false);
      transCool = 1.5;
      fade(0, () => { transitioning = false; });
    });
  }

  // 点击：书 / 墙面
  let pdX = 0, pdY = 0, pdT = 0, pdType = 'mouse';
  canvas.addEventListener('pointerdown', (e) => { pdX = e.clientX; pdY = e.clientY; pdT = performance.now(); pdType = e.pointerType; });
  canvas.addEventListener('pointerup', (e) => {
    if (!room.st.inside || transitioning) return;
    if (Math.hypot(e.clientX - pdX, e.clientY - pdY) > 8 || performance.now() - pdT > 650) return;
    const nx = (e.clientX / window.innerWidth) * 2 - 1, ny = -(e.clientY / window.innerHeight) * 2 + 1;
    room.click(nx, ny, camera, pdType === 'touch');
  });
  const unlock = () => {
    if (audio.unlock()) {
      const el = $('snd');
      if (el) el.textContent = audio.muted ? 'M 开启声音' : 'M 静音';
    }
  };
  for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown']) {
    window.addEventListener(ev, unlock, { passive: true });
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP') { paintOn = !paintOn; applyQuality(); }
    if (e.code === 'KeyH') document.body.classList.toggle('nohud');
    if (room.st.inside && room.st.open >= 0) {
      if (e.code === 'ArrowLeft') room.next();
      if (e.code === 'ArrowRight') room.prev();
    }
    if (e.code === 'KeyM') {
      audio.setMuted(!audio.muted);
      const el = $('snd');
      if (el) el.textContent = audio.muted ? 'M 开启声音' : 'M 静音';
    }
    if (e.code === 'Minus' || e.code === 'NumpadSubtract') audio.setVolume(audio.volume - 0.1);
    if (e.code === 'Equal' || e.code === 'NumpadAdd') audio.setVolume(audio.volume + 0.1);
  });

  const hideList = [grassNear, grassFar, flNear5, flNear6, flFar5, flFar6, smoke, petals, sunflowers.group];
  const boatY = boat.position.y;
  let last = performance.now(), acc = 0, n = 0, warm = 0, frameNo = 0;
  let lastRender = 0, lastMove = 0;
  const lastPos = new THREE.Vector3(1e9, 0, 0), lastQuat = new THREE.Quaternion(), lastFocus = new THREE.Vector3(1e9, 0, 0);

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!frozen) shared.uTime.value += dt;
    const t = shared.uTime.value;

    controls.update(dt);
    audio.update(dt);
    camera.updateMatrixWorld();

    // 房间：进出触发 + 室内更新
    transCool -= dt;
    if (!transitioning && transCool <= 0) {
      const hd = (p) => Math.hypot(camera.position.x - p.x, camera.position.z - p.z);
      if (!room.st.inside) {
        if (controls.st.mode === 'walk' && hd(room.doorOut) < 1.5) enterRoom();
      } else if (hd(room.doorIn) < 0.75) {
        exitRoom();
      }
    }
    controls.st.lockArrows = room.st.inside && room.st.open >= 0;
    if (room.st.inside && room.st.open >= 0 && !wasOpen) {
      // 按屏幕宽高比算"整页刚好铺满"的距离，退到那里并正对墙面
      const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const asp = window.innerWidth / window.innerHeight;
      const dist = Math.min(5.4, Math.max(room.proj.halfH * 1.16 / tv, room.proj.halfW * 1.12 / (tv * asp)));
      controls.st.glide = Object.assign(room.readSpot(dist, 1.7), { t: 0 });
    }
    wasOpen = room.st.inside && room.st.open >= 0;
    room.update(dt, camera.position, controls.st);
    if (room.st.inside) lights.hemi.intensity = 0.95 * (1 - 0.35 * room.st.openT);

    // 相机有没有动：决定要不要重画倒影/阴影，也决定是否算"空闲"
    const moved = camera.position.distanceToSquared(lastPos) > 1e-4
      || Math.abs(camera.quaternion.dot(lastQuat)) < 0.999999;
    if (moved) lastMove = now;

    // 手机：30 FPS 上限；站着不动超过 1 秒降到 20 FPS（画面几乎静止，省电不省体验）
    if (mobile) {
      const gap = now - lastMove > 1000 ? 50 : 33;
      if (now - lastRender < gap - 1) return;
    }
    const rdt = (now - lastRender) / 1000;
    lastRender = now;
    lastPos.copy(camera.position); lastQuat.copy(camera.quaternion);

    shared.uCamXZ.value.set(camera.position.x, camera.position.z);
    sky.position.copy(camera.position);
    clouds.rotation.y = t * 0.0012;
    boat.position.y = boatY + Math.sin(t * 1.1) * 0.05;
    boat.rotation.z = Math.sin(t * 0.9) * 0.035;
    boat.rotation.x = Math.sin(t * 0.7 + 1) * 0.02;

    // 阴影只在焦点移动时重画；倒影只在相机移动时重画（画面无差别）
    if (room.st.inside) {
      renderer.shadowMap.needsUpdate = false;
      frameNo++;
      post.render(scene, camera);
      $('mode').textContent = '室内';
      return;
    }
    const focus = lights.update(camera);
    if (focus.distanceToSquared(lastFocus) > 0.01 || frameNo % 90 === 0) {
      renderer.shadowMap.needsUpdate = true;
      lastFocus.copy(focus);
    }
    if (moved || frameNo % 8 === 0) water.updateReflection(renderer, scene, camera, hideList, size, 0.6);
    frameNo++;
    post.render(scene, camera);

    // FPS 与自适应降档
    warm += rdt; acc += rdt; n++;
    if (n >= 30) {
      const avg = acc / n; acc = 0; n = 0;
      $('fps').textContent = Math.round(1 / avg) + ' FPS';
      if (warm > 4 && avg > 0.045 && qi < Q.length - 1 && !params.get('q')) { qi++; resize(); applyQuality(); warm = 2; }
    }
    $('mode').textContent = controls.st.mode === 'fly' ? '飞行' : '行走';
  }

  $('loading').querySelector('span').textContent = '正在编译着色器…';
  await new Promise((r) => setTimeout(r, 30));
  requestAnimationFrame((t0) => { last = t0; frame(t0); });
  setTimeout(() => $('loading').classList.add('hide'), 400);

  window.__wb = { scene, camera, renderer, controls, world, teleports, trees, sunflowers, shared, post, audio, room, enterRoom, exitRoom };
}

main().catch((e) => {
  console.error(e);
  const l = document.getElementById('loading');
  if (l) { l.classList.remove('hide'); l.querySelector('span').textContent = '出错了：' + e.message; }
});
