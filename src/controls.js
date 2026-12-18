// 漫游控制：WASD 移动 + 鼠标拖拽 360° 环视，行走 / 飞行双模式
import * as THREE from 'three';
import { HALF, HOUSE } from './world.js';

export function createControls(camera, dom, world, teleports) {
  const st = {
    mode: 'walk', yaw: 0, pitch: 0,
    bounds: null, blockers: null, groundFn: null, noFly: false, lockArrows: false, glide: null, walkSpeed: 1,
    pose: null, moveLocked: false, eyeHeight: 1.7, inputActive: false, inputEdge: false, inputLatch: false,
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), groundY: 0,
  };
  const keys = {};
  const joy = { x: 0, y: 0, id: -1, sx: 0, sy: 0 };
  const look = { id: -1, x: 0, y: 0 };
  const EYE = 1.7;

  function onKey(e, down) {
    keys[e.code] = down;
    if (!down) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE'].includes(e.code)) st.inputLatch = true;
    if (st.noFly) return;
    if (e.code === 'KeyF') st.mode = st.mode === 'walk' ? 'fly' : 'walk';
    if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyC' || e.code === 'KeyQ' || e.code === 'ControlLeft') {
      if (st.mode === 'walk') st.mode = 'fly';
    }
    if (e.code.startsWith('Digit')) {
      const i = parseInt(e.code.slice(5), 10) - 1;
      if (teleports[i]) teleport(teleports[i]);
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  }
  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  dom.addEventListener('pointerdown', (e) => {
    try { dom.setPointerCapture(e.pointerId); } catch (err) {}
    if (e.pointerType === 'touch' && e.clientX < window.innerWidth * 0.4 && joy.id < 0) {
      joy.id = e.pointerId; joy.sx = e.clientX; joy.sy = e.clientY; joy.x = 0; joy.y = 0;
    } else if (look.id < 0) {
      look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY;
    }
  });
  dom.addEventListener('pointermove', (e) => {
    if (e.pointerId === look.id) {
      st.yaw -= (e.clientX - look.x) * 0.0026;
      st.pitch = Math.max(-1.5, Math.min(1.5, st.pitch - (e.clientY - look.y) * 0.0026));
      look.x = e.clientX; look.y = e.clientY;
    } else if (e.pointerId === joy.id) {
      joy.x = Math.max(-1, Math.min(1, (e.clientX - joy.sx) / 60));
      joy.y = Math.max(-1, Math.min(1, -(e.clientY - joy.sy) / 60));
      if (Math.hypot(joy.x, joy.y) > 0.15) st.inputLatch = true;
    }
  });
  const end = (e) => {
    if (e.pointerId === look.id) look.id = -1;
    if (e.pointerId === joy.id) { joy.id = -1; joy.x = 0; joy.y = 0; }
  };
  dom.addEventListener('pointerup', end);
  dom.addEventListener('pointercancel', end);
  dom.addEventListener('contextmenu', (e) => e.preventDefault());

  function teleport(t) {
    st.pose = null; st.moveLocked = false; st.eyeHeight = EYE; st.inputActive = false; st.inputLatch = false;
    st.pos.set(t.x, 0, t.z);
    st.yaw = t.yaw; st.pitch = t.pitch || 0;
    st.mode = t.fly ? 'fly' : 'walk';
    const g = world.groundAt(t.x, t.z);
    st.pos.y = t.fly ? Math.max(t.y || 0, g + 1.5) : g + EYE;
    st.vel.set(0, 0, 0);
  }

  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), wish = new THREE.Vector3();
  function update(dt) {
    // 打开书时 ←/→ 用作翻页，上下方向键与 WASD 始终可以移动
    const AL = st.lockArrows ? 0 : 1;
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + joy.y;
    const r = (keys.KeyD || (AL && keys.ArrowRight) ? 1 : 0) - (keys.KeyA || (AL && keys.ArrowLeft) ? 1 : 0) + joy.x;
    const up = (keys.Space || keys.KeyE ? 1 : 0) - (keys.KeyC || keys.KeyQ || keys.ControlLeft ? 1 : 0);
    const fast = keys.ShiftLeft || keys.ShiftRight;
    st.inputEdge = st.inputLatch;
    st.inputActive = st.inputEdge || Math.abs(f) + Math.abs(r) + Math.abs(up) > 0.02;
    st.inputLatch = false;

    // 坐下 / 起身的镜头整体位移：期间锁定普通移动与碰撞，只做缓入缓出的姿态过渡
    if (st.pose) {
      const p = st.pose;
      p.t += dt;
      const raw = Math.min(1, p.t / p.duration);
      const k = raw * raw * (3 - 2 * raw);
      st.pos.set(p.fromX + (p.toX - p.fromX) * k, p.fromY + (p.toY - p.fromY) * k, p.fromZ + (p.toZ - p.fromZ) * k);
      st.yaw = p.fromYaw + p.dyaw * k;
      st.pitch = p.fromPitch + (p.toPitch - p.fromPitch) * k;
      st.vel.set(0, 0, 0);
      if (raw >= 1) {
        st.eyeHeight = p.eyeTo; st.moveLocked = p.lockAfter; st.pose = null;
      }
      camera.position.copy(st.pos);
      camera.rotation.set(st.pitch, st.yaw, 0, 'YXZ');
      return;
    }

    // 坐姿：禁用行走和家具碰撞，仍允许鼠标/触屏环顾
    if (st.moveLocked) {
      st.vel.set(0, 0, 0);
      const g = st.groundFn ? st.groundFn() : world.groundAt(st.pos.x, st.pos.z);
      st.pos.y += (g + st.eyeHeight - st.pos.y) * Math.min(1, dt * 12);
      camera.position.copy(st.pos);
      camera.rotation.set(st.pitch, st.yaw, 0, 'YXZ');
      return;
    }

    const sy = Math.sin(st.yaw), cy = Math.cos(st.yaw), sp = Math.sin(st.pitch), cp = Math.cos(st.pitch);
    if (st.mode === 'fly') {
      fwd.set(-sy * cp, sp, -cy * cp);
      right.set(cy, 0, -sy);
      const sp2 = 26 * (fast ? 3.2 : 1);
      wish.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, r);
      wish.y += up;
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(sp2);
    } else {
      fwd.set(-sy, 0, -cy);
      right.set(cy, 0, -sy);
      const sp2 = 7.5 * (fast ? 2.8 : 1) * st.walkSpeed;
      wish.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, r);
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(sp2);
    }
    // 自动滑行（打开书时退到阅读距离）：期间忽略按键输入
    if (st.glide) {
      const gl = st.glide;
      gl.t += dt;
      const kk = 1 - Math.exp(-dt * 5.5);
      st.pos.x += (gl.x - st.pos.x) * kk;
      st.pos.z += (gl.z - st.pos.z) * kk;
      let dy = gl.yaw - st.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      st.yaw += dy * kk;
      st.pitch += (gl.pitch - st.pitch) * kk;
      st.vel.set(0, 0, 0);
      if (gl.t > 1.0 || (Math.abs(gl.x - st.pos.x) < 0.03 && Math.abs(gl.z - st.pos.z) < 0.03 && Math.abs(dy) < 0.02)) st.glide = null;
    }
    const k = Math.min(1, dt * 9);
    st.vel.x += (wish.x - st.vel.x) * k;
    st.vel.y += (wish.y - st.vel.y) * k;
    st.vel.z += (wish.z - st.vel.z) * k;
    if (!st.glide) st.pos.addScaledVector(st.vel, dt);

    const lim = HALF - 40;
    if (!st.bounds) {
      st.pos.x = Math.max(-lim, Math.min(lim, st.pos.x));
      st.pos.z = Math.max(-lim, Math.min(lim, st.pos.z));
    }

    if (st.bounds) {
      st.pos.x = Math.max(st.bounds.minX, Math.min(st.bounds.maxX, st.pos.x));
      st.pos.z = Math.max(st.bounds.minZ, Math.min(st.bounds.maxZ, st.pos.z));
    }
    if (st.blockers) {
      const r = 0.24;
      for (const b of st.blockers) {
        if (st.pos.x <= b.minX - r || st.pos.x >= b.maxX + r || st.pos.z <= b.minZ - r || st.pos.z >= b.maxZ + r) continue;
        const edges = [st.pos.x - (b.minX - r), (b.maxX + r) - st.pos.x, st.pos.z - (b.minZ - r), (b.maxZ + r) - st.pos.z];
        const k = edges.indexOf(Math.min(...edges));
        if (k === 0) st.pos.x = b.minX - r;
        else if (k === 1) st.pos.x = b.maxX + r;
        else if (k === 2) st.pos.z = b.minZ - r;
        else st.pos.z = b.maxZ + r;
      }
    }

    // 小屋碰撞（按屋子朝向的矩形推出，留出门口）
    if (!st.bounds && st.pos.y < HOUSE.y + 8) {
      const hx = st.pos.x - HOUSE.x, hz = st.pos.z - HOUSE.z;
      const c = Math.cos(HOUSE.rot), sn = Math.sin(HOUSE.rot);
      let lx = hx * c - hz * sn, lz = hx * sn + hz * c;
      const hw = 4.95, hd = 3.95;
      if (Math.abs(lx) < hw && Math.abs(lz) < hd) {
        if (hw - Math.abs(lx) < hd - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * hw;
        else lz = (lz < 0 ? -1 : 1) * hd;
        st.pos.x = HOUSE.x + lx * c + lz * sn;
        st.pos.z = HOUSE.z - lx * sn + lz * c;
      }
    }

    const g = st.groundFn ? st.groundFn() : world.groundAt(st.pos.x, st.pos.z);
    if (st.mode === 'walk') {
      const target = g + st.eyeHeight;
      st.pos.y += (target - st.pos.y) * Math.min(1, dt * 10);
    } else {
      st.pos.y = Math.max(st.pos.y, g + 1.2);
      st.pos.y = Math.min(st.pos.y, 1600);
    }

    camera.position.copy(st.pos);
    camera.rotation.set(st.pitch, st.yaw, 0, 'YXZ');
  }

  return { st, update, teleport };
}
