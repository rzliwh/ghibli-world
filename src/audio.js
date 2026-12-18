// 音频：WebAudio 环境与动作音效 + 留声机本地歌曲
import {
  LAKE, GL, PIER, HALF, N, CELL, glacierCx, glacierHalfW, glacierSurf, glacierSurfAt, lakeD, clamp,
} from './world.js';

const STEP = {
  grass: { type: 'bandpass', f: 1900, q: 0.9, gain: 0.20, atk: 0.012, dur: 0.13, thump: 0.45 },
  path: { type: 'lowpass', f: 900, q: 0.7, gain: 0.28, atk: 0.006, dur: 0.09, thump: 0.8 },
  wood: { type: 'bandpass', f: 240, q: 7.0, gain: 0.50, atk: 0.004, dur: 0.16, thump: 0.9 },
  rock: { type: 'bandpass', f: 1400, q: 1.5, gain: 0.24, atk: 0.003, dur: 0.05, thump: 0.6 },
  snow: { type: 'bandpass', f: 3200, q: 0.6, gain: 0.20, atk: 0.020, dur: 0.20, thump: 0.3 },
  ice: { type: 'bandpass', f: 2600, q: 0.6, gain: 0.10, atk: 0.022, dur: 0.22, thump: 0.3 }, // 冰川上：踩雪的咯吱声，音量减半
  sand: { type: 'lowpass', f: 650, q: 0.6, gain: 0.22, atk: 0.015, dur: 0.15, thump: 0.4 },
};

export const MUSIC_TRACKS = [
  { title: 'Hey Jude', artist: 'The Beatles', src: '046嘿朱迪Hey Jude 甲克虫.mp3' },
  { title: 'Yesterday Once More', artist: 'Carpenters', src: '13昨日重现(卡本特).mp3' },
];

export function createAudio(world, controls) {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master = null, sfx = null, amb = null, revSend = null;
  let noiseBuf = null, muted = false, vol = 0.8, started = false;
  let stride = 0, foot = 0, crackT = 3, birdT = 2, clickT = 1;
  let fireOn = false, fireT = 0;
  let musicIndex = -1, musicPlaying = false, musicListener = null;
  const layers = {};
  const musicEls = MUSIC_TRACKS.map((track, i) => {
    const el = new Audio();
    el.preload = 'metadata';
    el.src = encodeURI(track.src);
    el.addEventListener('ended', () => {
      if (musicIndex !== i) return;
      musicPlaying = false; musicIndex = -1; el.currentTime = 0;
      notifyMusic();
    });
    return el;
  });
  syncMusicOutput();

  function notifyMusic() {
    if (musicListener) musicListener(musicState());
  }

  function syncMusicOutput() {
    const level = muted ? 0 : vol;
    musicEls.forEach((el) => { el.volume = level; });
  }

  function noise(sec) {
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function impulse(sec, decay) {
    const b = ctx.createBuffer(2, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, decay);
    }
    return b;
  }
  const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filt = (type, f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const loop = () => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(0, Math.random() * (noiseBuf.duration - 0.1)); return s; };
  const panner = () => { const p = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1); return p; };

  function init() {
    ctx = new AC();
    noiseBuf = noise(4);
    master = gain(vol);
    master.connect(ctx.destination);
    sfx = gain(1); amb = gain(0.9);
    sfx.connect(master); amb.connect(master);
    const conv = ctx.createConvolver();
    conv.buffer = impulse(2.4, 2.6);
    revSend = gain(1);
    revSend.connect(conv);
    const wet = gain(0.55);
    conv.connect(wet); wet.connect(master);

    // 连续声层
    const mk = (type, f, q, bus) => {
      const src = loop(), fl = filt(type, f, q), g = gain(0);
      src.connect(fl); fl.connect(g); g.connect(bus);
      return { fl, g };
    };
    layers.wind = mk('lowpass', 500, 0.6, amb);
    layers.rustle = mk('bandpass', 4200, 0.7, sfx);
    layers.ice = mk('bandpass', 1700, 0.7, amb);
    layers.icePan = panner();
    layers.ice.g.disconnect(); layers.ice.g.connect(layers.icePan); layers.icePan.connect(amb);
    layers.fire = mk('lowpass', 360, 0.7, amb);
  }

  // ---------- 一次性音效 ----------
  function burst(P, strength, bus, dest) {
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = filt(P.type, P.f * (0.9 + Math.random() * 0.2), P.q);
    const dur = P.dur * 2; // 动作音效长度 ×2
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(P.gain * strength, t + P.atk * 1.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + P.atk * 1.5 + dur);
    s.connect(f); f.connect(g); g.connect(dest || bus);
    s.start(t, Math.random() * (noiseBuf.duration - dur - 0.4), P.atk * 1.5 + dur + 0.05);
    if (P.thump) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.07);
      const og = gain(0);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.16 * P.thump * strength, t + 0.006);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(og); og.connect(dest || bus); o.start(t); o.stop(t + 0.12);
    }
  }

  function step(surface, strength) {
    if (surface === 'water') splash(strength);
    else burst(STEP[surface] || STEP.grass, strength, sfx);
  }

  // 拍水：短促水花（带通扫频）+ 落水"噗" + 细碎尾音；整体音量已减半
  function splash(strength) {
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = filt('bandpass', 2000, 0.7);
    f.frequency.setValueAtTime(2100 + Math.random() * 500, t);
    f.frequency.exponentialRampToValueAtTime(650, t + 0.17);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13 * strength, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.60);
    s.connect(f); f.connect(g); g.connect(sfx);
    s.start(t, Math.random() * (noiseBuf.duration - 0.8), 0.65);

    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.09);
    const og = gain(0);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.06 * strength, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(og); og.connect(sfx); o.start(t); o.stop(t + 0.15);

    const s2 = ctx.createBufferSource(); s2.buffer = noiseBuf;
    const f2 = filt('bandpass', 2600, 0.8);
    const g2 = gain(0);
    g2.gain.setValueAtTime(0.0001, t + 0.06);
    g2.gain.linearRampToValueAtTime(0.05 * strength, t + 0.11);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.88);
    s2.connect(f2); f2.connect(g2); g2.connect(sfx);
    s2.start(t + 0.06, Math.random() * 3, 0.86);
  }

  function iceCrack(strength) {
    const t = ctx.currentTime;
    // 低频"轰"
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.7);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11 * strength, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g); g.connect(amb); const r = gain(0.9); g.connect(r); r.connect(revSend);
    o.start(t); o.stop(t + 1);
    // 低沉的闷响（不再有高频脆响）
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = filt('lowpass', 700 + Math.random() * 300, 0.8);
    const sg = gain(0);
    sg.gain.setValueAtTime(0.0001, t + 0.03);
    sg.gain.linearRampToValueAtTime(0.05 * strength, t + 0.06);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    s.connect(f); f.connect(sg); sg.connect(amb); const r2 = gain(0.8); sg.connect(r2); r2.connect(revSend);
    s.start(t + 0.03, Math.random() * 3, 0.5);
  }

  function chirp() {
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2300 + Math.random() * 1900;
    const pn = panner(); pn.pan ? (pn.pan.value = Math.random() * 1.6 - 0.8) : 0;
    pn.connect(amb);
    const r = gain(0.35); pn.connect(r); r.connect(revSend);
    const g0 = 0.018 + Math.random() * 0.028;
    let t0 = ctx.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(); o.type = 'sine';
      const f0 = base * (0.9 + Math.random() * 0.3);
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(f0 * (1.12 + Math.random() * 0.35), t0 + 0.05);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(g0, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
      o.connect(g); g.connect(pn); o.start(t0); o.stop(t0 + 0.12);
      t0 += 0.09 + Math.random() * 0.07;
    }
  }

  // ---------- 房间：炉火 / 翻页 / 提示音 ----------
  function setFire(on) {
    fireOn = on;
    if (ctx && layers.fire) layers.fire.g.gain.setTargetAtTime(on ? 0.07 : 0, ctx.currentTime, 0.3);
  }
  function pageTurn() {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = filt('bandpass', 900, 0.8);
    f.frequency.setValueAtTime(700, t);
    f.frequency.exponentialRampToValueAtTime(3200, t + 0.16);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    s.connect(f); f.connect(g); g.connect(sfx);
    s.start(t, Math.random() * 3, 0.3);
  }
  function chime(soft) {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, base = soft ? 660 : 880;
    for (const [mul, lv] of [[1, 0.05], [1.5, 0.03], [2, 0.015]]) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.value = base * mul;
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(lv, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g); g.connect(sfx);
      const r = gain(0.6); g.connect(r); r.connect(revSend);
      o.start(t); o.stop(t + 1.5);
    }
  }

  // ---------- 地面材质判定 ----------
  function surfaceAt(x, z, y) {
    const h = world.height(x, z);
    if (Math.abs(x - PIER.x) < PIER.w / 2 + 0.4 && z < PIER.z0 + 1.5 && z > PIER.z1 - 0.6 && Math.abs(y - (PIER.y + 1.7)) < 1.6) return 'wood';
    if (glacierSurfAt(x, z) > h + 1.5 && y > h + 1.5) return 'ice';
    if (h < -0.15) return 'water';
    if (h > 235) return 'snow';
    if (h > 150 || world.slope(x, z) > 0.9) return 'rock';
    const i = clamp(Math.round((x + HALF) / CELL), 0, N - 1), j = clamp(Math.round((z + HALF) / CELL), 0, N - 1);
    const o = (j * N + i) * 4;
    if (world.tMask.image.data[o] / 255 > 0.62) return 'path';
    if (h < 1.3 && lakeD(x, z) < 1.35) return 'sand';
    if (world.tColor.image.data[o + 3] / 255 < 0.25) return 'rock';
    return 'grass';
  }
  function grassAt(x, z) {
    const i = clamp(Math.round((x + HALF) / CELL), 0, N - 1), j = clamp(Math.round((z + HALF) / CELL), 0, N - 1);
    return world.tColor.image.data[(j * N + i) * 4 + 3] / 255;
  }
  function update(dt) {
    if (!ctx) return;
    if (ctx.state !== 'running') {
      if (started) { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
      return;
    }
    const t = ctx.currentTime, s = controls.st;
    // 留声机播放时暂停整套环境音；脚步、翻书和交互反馈仍走 sfx 总线
    amb.gain.setTargetAtTime(musicPlaying ? 0 : 0.9, t, musicPlaying ? 0.065 : 0.12);
    sfx.gain.setTargetAtTime(1, t, 0.12);
    const speed = Math.hypot(s.vel.x, s.vel.z);
    const flying = s.mode === 'fly';
    const ground = world.groundAt(s.pos.x, s.pos.z);
    const airborne = flying && s.pos.y - ground > 2.5;
    const surf = surfaceAt(s.pos.x, s.pos.z, s.pos.y);
    const alt = Math.max(0, s.pos.y - 15);
    const px = (x, z) => {
      const dx = x - s.pos.x, dz = z - s.pos.z, d = Math.hypot(dx, dz) || 1;
      return clamp((dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)) / d, -1, 1) * 0.8;
    };

    // 风：行走时轻微，飞行/高处时明显
    let wg = 0.03 + Math.min(0.09, alt * 0.0007), wf = 420 + Math.min(800, alt * 4);
    if (flying) { const sp = s.vel.length(); wg = 0.09 + Math.min(0.40, sp * 0.008); wf = 500 + Math.min(2600, sp * 42); }
    layers.wind.g.gain.setTargetAtTime(wg, t, 0.25);
    layers.wind.fl.frequency.setTargetAtTime(wf, t, 0.25);

    // 草丛沙沙
    const rg = !airborne && surf === 'grass' ? Math.min(0.075, speed * 0.01) * grassAt(s.pos.x, s.pos.z) : 0;
    layers.rustle.g.gain.setTargetAtTime(rg, t, 0.08);

    // 脚步
    if (!airborne && speed > 0.6) {
      stride += speed * dt;
      const len = speed > 12 ? 3.1 : 1.56;
      if (stride > len) { stride = 0; foot = 1 - foot; step(surf, (foot ? 1 : 0.85) * (speed > 12 ? 1.15 : 1)); }
    }

    // 冰裂（站在冰上或靠近冰川时偶尔响）
    const gd = Math.hypot(s.pos.x - GL.x0, s.pos.z - GL.zEnd);
    if (!musicPlaying) {
      crackT -= dt;
      if (crackT <= 0) {
        crackT = 4 + Math.random() * 9;
        if (surf === 'ice') iceCrack(0.9);
        else if (gd < 260) iceCrack(0.55 * (1 - gd / 260) + 0.15);
      }
    }
    // 冰前碎冰的细碎"咔咔"声
    if (!musicPlaying) {
      clickT -= dt;
      if (clickT <= 0 && gd < 320) {
        clickT = 0.25 + Math.random() * 1.4;
        const P = { type: 'bandpass', f: 1500 + Math.random() * 1100, q: 0.9, gain: 0.03, atk: 0.005, dur: 0.06 };
        const pn = panner(); pn.pan ? (pn.pan.value = px(GL.x0, GL.zEnd)) : 0;
        pn.connect(amb);
        burst(P, 1 - gd / 320, amb, pn);
      }
    }

    // 冰前低沉的冰水声
    const ig = Math.pow(clamp(1 - gd / 380, 0, 1), 1.5) * 0.035;
    layers.ice.g.gain.setTargetAtTime(ig, t, 0.3);
    if (layers.icePan.pan) layers.icePan.pan.setTargetAtTime(px(GL.x0, GL.zEnd), t, 0.2);

    // 炉火噼啪
    if (fireOn && !musicPlaying) {
      fireT -= dt;
      if (fireT <= 0) {
        fireT = 0.05 + Math.random() * 0.55;
        burst({ type: 'bandpass', f: 1200 + Math.random() * 2200, q: 1.4, gain: 0.03 + Math.random() * 0.05, atk: 0.002, dur: 0.03 + Math.random() * 0.03 }, 1, amb);
      }
    }

    // 鸟鸣（草原/树林里，飞起来或上冰川后安静）
    if (!musicPlaying) {
      birdT -= dt;
      if (birdT <= 0) {
        birdT = 2.2 + Math.random() * 6;
        if (!airborne && s.pos.y < 210 && surf !== 'ice' && gd > 180) chirp();
      }
    }

  }

  function unlock() {
    if (!AC) return false;
    if (!ctx) init();
    if (ctx.state !== 'running') {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
      // iOS / 微信内置浏览器：播放一个静音片段强制启动音频管线
      try {
        const b = ctx.createBuffer(1, 1, 22050);
        const s = ctx.createBufferSource();
        s.buffer = b; s.connect(ctx.destination); s.start(0);
      } catch (e) {}
    }
    started = true;
    return true;
  }
  function setMuted(m) {
    muted = m;
    if (master) master.gain.setTargetAtTime(muted ? 0 : vol, ctx.currentTime, 0.05);
    syncMusicOutput();
  }
  function setVolume(v) {
    vol = clamp(v, 0, 1);
    if (master && !muted) master.gain.setTargetAtTime(vol, ctx.currentTime, 0.05);
    syncMusicOutput();
  }

  function musicState() {
    const el = musicIndex >= 0 ? musicEls[musicIndex] : null;
    return {
      index: musicIndex,
      playing: musicPlaying,
      paused: el ? el.paused : true,
      volume: el ? el.volume : 0,
      readyState: el ? el.readyState : 0,
      error: el && el.error ? el.error.code : 0,
      currentTime: el ? el.currentTime || 0 : 0,
      duration: el && Number.isFinite(el.duration) ? el.duration : 0,
    };
  }

  function toggleTrack(i) {
    if (i < 0 || i >= musicEls.length) return;
    unlock();
    syncMusicOutput();
    const el = musicEls[i];
    if (musicIndex === i && musicPlaying) {
      el.pause();
      musicPlaying = false;
      notifyMusic();
      return;
    }
    if (musicIndex !== i) {
      musicEls.forEach((m) => { m.pause(); m.currentTime = 0; });
      musicIndex = i;
    } else if (el.ended) {
      el.currentTime = 0;
    }
    musicPlaying = true;
    notifyMusic();
    const p = el.play();
    if (p && p.catch) p.catch(() => {
      if (musicIndex === i) { musicPlaying = false; notifyMusic(); }
    });
  }

  function stopMusic() {
    musicEls.forEach((el) => { el.pause(); el.currentTime = 0; });
    musicIndex = -1; musicPlaying = false;
    notifyMusic();
  }

  let dbgAn = null;
  function debugLevel() {
    if (!ctx) return null;
    if (!dbgAn) { dbgAn = ctx.createAnalyser(); dbgAn.fftSize = 1024; master.connect(dbgAn); }
    const d = new Float32Array(dbgAn.fftSize);
    dbgAn.getFloatTimeDomainData(d);
    let acc = 0;
    for (let i = 0; i < d.length; i++) acc += d[i] * d[i];
    return { state: ctx.state, rms: Math.sqrt(acc / d.length) };
  }

  return {
    update, unlock, setMuted, setVolume, debugLevel, setFire, pageTurn, chime,
    MUSIC_TRACKS, toggleTrack, stopMusic, musicState,
    setMusicListener(fn) { musicListener = fn; notifyMusic(); },
    get started() { return started; },
    get muted() { return muted; },
    get volume() { return vol; },
    surfaceAt,
  };
}
