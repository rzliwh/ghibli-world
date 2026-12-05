// 漫游控制：WASD 移动 + 鼠标拖拽 360° 环视，行走 / 飞行双模式
import * as THREE from 'three';
import { HALF, HOUSE } from './world.js';

export function createControls(camera, dom, world, teleports) {
  const st = {
    mode: 'walk', yaw: 0, pitch: 0, speedMul: 1,
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), groundY: 0,
  };
  const keys = {};
  const joy = { x: 0, y: 0, id: -1, sx: 0, sy: 0 };
  const look = { id: -1, x: 0, y: 0 };
  const EYE = 1.7;

  function onKey(e, down) {
    keys[e.code] = down;
    if (!down) return;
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
    dom.setPointerCapture?.(e.pointerId);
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
    }
  });
  const end = (e) => {
    if (e.pointerId === look.id) look.id = -1;
    if (e.pointerId === joy.id) { joy.id = -1; joy.x = 0; joy.y = 0; }
  };
  dom.addEventListener('pointerup', end);
  dom.addEventListener('pointercancel', end);
  dom.addEventListener('wheel', (e) => {
    e.preventDefault();
    st.speedMul = Math.max(0.2, Math.min(8, st.speedMul * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
  }, { passive: false });
  dom.addEventListener('contextmenu', (e) => e.preventDefault());

  function teleport(t) {
    st.pos.set(t.x, 0, t.z);
    st.yaw = t.yaw; st.pitch = t.pitch || 0;
    st.mode = t.fly ? 'fly' : 'walk';
    const g = world.groundAt(t.x, t.z);
    st.pos.y = t.fly ? Math.max(t.y || 0, g + 1.5) : g + EYE;
    st.vel.set(0, 0, 0);
  }

  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), wish = new THREE.Vector3();
  function update(dt) {
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + joy.y;
    const r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
    const up = (keys.Space || keys.KeyE ? 1 : 0) - (keys.KeyC || keys.KeyQ || keys.ControlLeft ? 1 : 0);
    const fast = keys.ShiftLeft || keys.ShiftRight;

    const sy = Math.sin(st.yaw), cy = Math.cos(st.yaw), sp = Math.sin(st.pitch), cp = Math.cos(st.pitch);
    if (st.mode === 'fly') {
      fwd.set(-sy * cp, sp, -cy * cp);
      right.set(cy, 0, -sy);
      const sp2 = 26 * st.speedMul * (fast ? 3.2 : 1);
      wish.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, r);
      wish.y += up;
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(sp2);
    } else {
      fwd.set(-sy, 0, -cy);
      right.set(cy, 0, -sy);
      const sp2 = 7.5 * st.speedMul * (fast ? 2.8 : 1);
      wish.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, r);
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(sp2);
    }
    const k = Math.min(1, dt * 9);
    st.vel.x += (wish.x - st.vel.x) * k;
    st.vel.y += (wish.y - st.vel.y) * k;
    st.vel.z += (wish.z - st.vel.z) * k;
    st.pos.addScaledVector(st.vel, dt);

    const lim = HALF - 40;
    st.pos.x = Math.max(-lim, Math.min(lim, st.pos.x));
    st.pos.z = Math.max(-lim, Math.min(lim, st.pos.z));

    // 小屋碰撞（圆形推出）
    const hx = st.pos.x - HOUSE.x, hz = st.pos.z - HOUSE.z, hd = Math.hypot(hx, hz);
    if (hd < 7.6 && st.pos.y < HOUSE.y + 8) {
      const s = 7.6 / (hd || 1);
      st.pos.x = HOUSE.x + hx * s; st.pos.z = HOUSE.z + hz * s;
    }

    const g = world.groundAt(st.pos.x, st.pos.z);
    if (st.mode === 'walk') {
      const target = g + EYE;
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
