// Процедурные canvas-текстуры
import * as THREE from 'three';

export function makeGlowTexture(size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeFlakeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Асфальт. snowAmount: 1 — заснеженная ночная трасса, 0 — чистый асфальт.
// broken: разбитое покрытие — трещины, заплатки, ямы, рваные края.
export function makeRoadTexture(snowAmount = 1, broken = false, anisotropy = 4) {
  const W = 512, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const snow = Math.max(0, Math.min(1, snowAmount));
  const night = snow > 0.5;

  ctx.fillStyle = broken ? (night ? '#191b1f' : '#1f1e1d') : (night ? '#1b1f25' : '#222224');
  ctx.fillRect(0, 0, W, H);

  // зернистость асфальта
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * W, y = Math.random() * H;
    const v = 20 + Math.floor(Math.random() * 46);
    ctx.fillStyle = `rgba(${v + (night ? 0 : 4)},${v + (night ? 3 : 1)},${v + (night ? 9 : 0)},${0.16 + Math.random() * 0.3})`;
    const s = 1 + Math.random() * 2.2;
    ctx.fillRect(x, y, s, s + Math.random() * 2);
  }

  // продольные полосы и швы
  for (let i = 0; i < 9; i++) {
    const x = Math.random() * W;
    ctx.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.07})`;
    ctx.fillRect(x, 0, 1 + Math.random() * 4, H);
  }

  if (broken) {
    // заплатки (более светлый/тёмный асфальт)
    for (let i = 0; i < 11; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      const w = 36 + Math.random() * 120, h = 26 + Math.random() * 90;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((Math.random() - 0.5) * 0.25);
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(58,57,54,0.5)' : 'rgba(8,8,9,0.55)';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 2 + Math.random() * 2;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    // трещины-разломы
    const crack = (x, y, len, ang, width) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      let px = x, py = y, a = ang;
      for (let k = 0; k < len; k++) {
        a += (Math.random() - 0.5) * 0.9;
        px += Math.cos(a) * (6 + Math.random() * 12);
        py += Math.sin(a) * (6 + Math.random() * 12);
        ctx.lineTo(px, py);
      }
      ctx.strokeStyle = `rgba(3,4,5,${0.8 + Math.random() * 0.18})`;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(150,148,138,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
    };
    for (let i = 0; i < 30; i++) {
      const alongRoad = Math.random() < 0.55;
      const ang = alongRoad ? (Math.random() < 0.5 ? 0 : Math.PI) : (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
      crack(Math.random() * W, Math.random() * H, 4 + Math.random() * 9, ang + (Math.random() - 0.5) * 0.7, 1.5 + Math.random() * 2.2);
    }
    // ямы
    for (let i = 0; i < 9; i++) {
      const x = 34 + Math.random() * (W - 68), y = Math.random() * H;
      const rx = 12 + Math.random() * 28, ry = 14 + Math.random() * 42;
      const blob = (scale, fill) => {
        ctx.beginPath();
        const n = 10;
        for (let k = 0; k <= n; k++) {
          const a = k / n * Math.PI * 2;
          const r = 0.72 + Math.sin(a * 3 + i) * 0.14 + Math.random() * 0.14;
          const bx = x + Math.cos(a) * rx * r * scale;
          const by = y + Math.sin(a) * ry * r * scale;
          if (k === 0) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      };
      blob(1.18, 'rgba(52,46,38,0.7)');   // рваный край
      blob(1.0, 'rgba(7,8,9,0.96)');      // тёмная яма
      blob(0.55, 'rgba(0,0,0,0.9)');
    }
  }

  // лёгкие продольные потёртости асфальта (без привязки к числу полос:
  // дорога разной ширины, поэтому разметка и полосы рисуются геометрией)
  for (const u of [0.16, 0.3, 0.7, 0.84]) {
    const cx = u * W;
    const g = ctx.createLinearGradient(cx - 14, 0, cx + 14, 0);
    if (night) {
      g.addColorStop(0, 'rgba(210,220,235,0)');
      g.addColorStop(0.5, broken ? 'rgba(150,160,175,0.035)' : 'rgba(210,220,235,0.065)');
      g.addColorStop(1, 'rgba(210,220,235,0)');
    } else {
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(cx - 14, 0, 28, H);
  }

  // пыльные/грязные обочины
  for (const side of [0, 1]) {
    const grd = ctx.createLinearGradient(side === 0 ? 0 : W, 0, side === 0 ? W * 0.15 : W * 0.85, 0);
    grd.addColorStop(0, broken ? 'rgba(62,52,38,0.55)' : 'rgba(120,100,72,0.32)');
    grd.addColorStop(1, 'rgba(120,100,72,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);
  }

  if (broken) {
    // рваные края дороги
    for (const side of [0, 1]) {
      ctx.fillStyle = night ? 'rgba(90,98,112,0.85)' : 'rgba(54,46,36,0.9)';
      ctx.beginPath();
      const x0 = side === 0 ? 0 : W;
      ctx.moveTo(x0, 0);
      let y = 0;
      while (y < H) {
        const step = 14 + Math.random() * 38;
        const jag = side === 0 ? 3 + Math.random() * 16 : W - 3 - Math.random() * 16;
        ctx.lineTo(jag, y + step * 0.5);
        y += step;
      }
      ctx.lineTo(x0, H);
      ctx.closePath();
      ctx.fill();
    }
  }

  // снежные разводы и наледь
  if (snow > 0.02) {
    const blobs = Math.round((broken ? 48 : 70) * snow);
    for (let i = 0; i < blobs; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const rx = 5 + Math.random() * 24;
      const ry = 14 + Math.random() * 78;
      const a = (0.035 + Math.random() * 0.085) * snow;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx / 20, ry / 20);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 20);
      g.addColorStop(0, `rgba(205,216,232,${a})`);
      g.addColorStop(1, 'rgba(205,216,232,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // снег, наметённый к обочинам
    for (const side of [0, 1]) {
      const grd = ctx.createLinearGradient(side === 0 ? 0 : W, 0, side === 0 ? W * 0.2 : W * 0.8, 0);
      grd.addColorStop(0, `rgba(196,209,226,${0.52 * snow})`);
      grd.addColorStop(0.45, `rgba(190,203,222,${0.16 * snow})`);
      grd.addColorStop(1, 'rgba(190,203,222,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, W, H);
    }
  }
  if (broken && night) {
    // снег, забившийся в ямы и трещины
    for (let i = 0; i < 24; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      ctx.fillStyle = `rgba(196,208,224,${0.04 + Math.random() * 0.09})`;
      ctx.beginPath(); ctx.ellipse(x, y, 6 + Math.random() * 16, 10 + Math.random() * 26, Math.random() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  // мелкая снежная крупа
  const flakes = Math.round(500 + 1900 * snow);
  for (let i = 0; i < flakes; i++) {
    const x = Math.random() * W, y = Math.random() * H;
    ctx.fillStyle = `rgba(220,230,245,${(0.03 + Math.random() * 0.2) * (night ? 1 : 0.5)})`;
    ctx.fillRect(x, y, 1, 1);
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

/* ================== Приборная панель (живая) ================== */
export function makeClusterCanvas() {
  const W = 1200, H = 400;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const draw = (state = {}) => {
    const kmh = Math.max(0, state.kmh || 0);
    const rpm = Math.max(0.8, state.rpm || 0.9);
    const gear = state.gear || 'N';
    const dist = state.dist || 0;
    const clock = state.time || '00:00';

    // фон
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0c1118');
    bg.addColorStop(0.5, '#080b11');
    bg.addColorStop(1, '#05070a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.42, H * 0.55, 20, W * 0.42, H * 0.55, 320);
    glow.addColorStop(0, 'rgba(224,168,88,0.12)');
    glow.addColorStop(1, 'rgba(224,168,88,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(210,170,105,0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(7, 7, W - 14, H - 14);

    const arc = (cx, cy, r, a0, a1, col, lw) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a1);
      ctx.stroke();
    };

    /* ---- левая дуга скорости ---- */
    const sx = 210, sy = 205, sr = 148;
    const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
    arc(sx, sy, sr, a0, a0 + sweep, 'rgba(255,255,255,0.09)', 12);
    const spdN = Math.min(1, kmh / 220);
    if (spdN > 0.005) {
      const gr = ctx.createLinearGradient(sx - sr, sy, sx + sr, sy);
      gr.addColorStop(0, '#d9a35c');
      gr.addColorStop(1, '#ffcf7d');
      ctx.strokeStyle = gr;
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, a0, a0 + sweep * spdN);
      ctx.stroke();
    }
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const a = a0 + sweep * t;
      const major = i % 2 === 0;
      const r1 = sr - 24, r2 = sr - (major ? 42 : 33);
      ctx.strokeStyle = major ? 'rgba(240,228,206,0.85)' : 'rgba(190,178,155,0.4)';
      ctx.lineWidth = major ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1);
      ctx.lineTo(sx + Math.cos(a) * r2, sy + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.fillStyle = '#f6ead4';
    ctx.font = '700 108px "Courier New", monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.round(kmh)), sx, sy + 4);
    ctx.fillStyle = '#b99b6e';
    ctx.font = '700 23px "Courier New", monospace';
    ctx.fillText('КМ/Ч', sx, sy + 76);

    /* ---- центр: передачи, дистанция, время ---- */
    const cx = 575;
    ctx.fillStyle = 'rgba(210,170,105,0.25)';
    ctx.fillRect(cx - 120, 58, 240, 2);
    ctx.font = '700 24px "Courier New", monospace';
    ctx.fillStyle = '#9d8b6e';
    ctx.fillText('LONG WAY HOME', cx, 92);
    const gears = ['P', 'R', 'N', 'D'];
    for (let i = 0; i < gears.length; i++) {
      const gx = cx - 84 + i * 56;
      const active = gears[i] === gear;
      ctx.fillStyle = active ? '#e8b05e' : 'rgba(160,150,132,0.38)';
      ctx.font = `${active ? '700 58px' : '700 44px'} "Courier New", monospace`;
      ctx.fillText(gears[i], gx, 172);
    }
    ctx.fillStyle = '#cdbb98';
    ctx.font = '700 28px "Courier New", monospace';
    ctx.fillText('ПРОЙДЕНО ' + (Math.round(dist * 10) / 10).toFixed(1) + ' КМ', cx, 262);
    ctx.fillStyle = '#8b7c63';
    ctx.font = '700 24px "Courier New", monospace';
    ctx.fillText('В ПУТИ ' + clock, cx, 304);
    // тонкая полоса-индикатор
    ctx.fillStyle = 'rgba(210,170,105,0.2)';
    ctx.fillRect(cx - 120, 336, 240, 4);
    ctx.fillStyle = '#d9a35c';
    ctx.fillRect(cx - 120, 336, 240 * Math.min(1, (dist % 10) / 10), 4);

    /* ---- правая дуга тахометра ---- */
    const rx = 990, ry = 205, rr = 148;
    arc(rx, ry, rr, a0, a0 + sweep, 'rgba(255,255,255,0.09)', 12);
    const rpmN = Math.min(1, (rpm - 0) / 8);
    if (rpmN > 0.01) {
      ctx.strokeStyle = rpmN > 0.8 ? '#d85a3c' : '#d9a35c';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(rx, ry, rr, a0, a0 + sweep * rpmN);
      ctx.stroke();
    }
    arc(rx, ry, rr, a0 + sweep * 0.82, a0 + sweep, 'rgba(200,70,45,0.55)', 4);
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const a = a0 + sweep * t;
      const major = i % 2 === 0;
      const r1 = rr - 24, r2 = rr - (major ? 42 : 33);
      ctx.strokeStyle = t > 0.82 ? 'rgba(230,110,80,0.9)' : (major ? 'rgba(240,228,206,0.85)' : 'rgba(190,178,155,0.4)');
      ctx.lineWidth = major ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(rx + Math.cos(a) * r1, ry + Math.sin(a) * r1);
      ctx.lineTo(rx + Math.cos(a) * r2, ry + Math.sin(a) * r2);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = '#c9b592';
        ctx.font = '700 22px "Courier New", monospace';
        ctx.fillText(String(i / 2), rx + Math.cos(a) * (rr - 66), ry + Math.sin(a) * (rr - 66));
      }
    }
    ctx.fillStyle = '#f1e2c6';
    ctx.font = '700 54px "Courier New", monospace';
    ctx.fillText('×1000', rx, ry - 8);
    ctx.fillStyle = '#b99b6e';
    ctx.font = '700 20px "Courier New", monospace';
    ctx.fillText('ОБ/МИН', rx, ry + 36);
    ctx.fillStyle = '#8b7c63';
    ctx.font = '700 20px "Courier New", monospace';
    ctx.fillText('ТОПЛИВО', rx, 362);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(rx - 80, 376, 160, 5);
    ctx.fillStyle = '#d9a35c';
    ctx.fillRect(rx - 80, 376, 160 * 0.68, 5);
  };

  draw({});
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { canvas: c, texture, draw };
}

// Живая текстура приборной панели: рисуем на canvas и обновляем по требованию.
let clusterLive = null;
export function makeClusterTexture() {
  clusterLive = makeClusterCanvas();
  return clusterLive.texture;
}

export function updateClusterDisplay(state = {}) {
  if (!clusterLive) return;
  clusterLive.draw(state);
  clusterLive.texture.needsUpdate = true;
}

/* ================== Экран мультимедиа ================== */
export function makeMediaTexture() {
  const W = 512, H = 320;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0c161f');
  bg.addColorStop(1, '#05080d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // левая часть — стилизованная карта с маршрутом
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, 232, H); ctx.clip();
  ctx.fillStyle = '#0a1118';
  ctx.fillRect(0, 0, 232, H);
  ctx.strokeStyle = 'rgba(120,150,170,0.14)';
  ctx.lineWidth = 1;
  for (let i = -H; i < 260; i += 26) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H * 0.7, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i + 100, 0); ctx.lineTo(i + 100 - H * 0.7, H); ctx.stroke();
  }
  ctx.strokeStyle = '#d9a35c';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(38, 276);
  ctx.bezierCurveTo(80, 220, 54, 170, 108, 138);
  ctx.bezierCurveTo(160, 106, 138, 60, 190, 36);
  ctx.stroke();
  ctx.fillStyle = '#fff1d6';
  ctx.beginPath(); ctx.arc(108, 138, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9a35c';
  ctx.beginPath(); ctx.arc(190, 36, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(220,200,170,0.75)';
  ctx.font = '700 15px "Courier New", monospace';
  ctx.fillText('ДОМОЙ', 24, 30);
  ctx.restore();

  ctx.fillStyle = 'rgba(210,170,105,0.3)';
  ctx.fillRect(232, 0, 2, H);

  // правая часть — плеер
  const px = 258;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#d9a35c';
  ctx.font = '700 15px "Courier New", monospace';
  ctx.fillText('СЕЙЧАС В ЭФИРЕ', px, 42);
  ctx.fillStyle = '#f3e7d2';
  ctx.font = '700 34px "Courier New", monospace';
  ctx.fillText('FM 101.5', px, 86);
  ctx.fillStyle = '#a99d87';
  ctx.font = '700 20px "Courier New", monospace';
  ctx.fillText('NIGHT DRIVE', px, 118);

  // эквалайзер
  const bars = 14;
  for (let i = 0; i < bars; i++) {
    const h = 12 + Math.abs(Math.sin(i * 1.7) * 38 + Math.cos(i * 0.6) * 14);
    ctx.fillStyle = i % 3 === 0 ? '#e0a84f' : 'rgba(190,160,110,0.55)';
    ctx.fillRect(px + i * 16, 226 - h, 9, h);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(px, 250, 222, 4);
  ctx.fillStyle = '#d9a35c';
  ctx.fillRect(px, 250, 96, 4);
  ctx.fillStyle = '#8b7c63';
  ctx.font = '700 15px "Courier New", monospace';
  ctx.fillText('LONG WAY HOME · 01:18', px, 280);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Общие текстуры-спрайты (создаются один раз)
export const glowTex = makeGlowTexture(64);
export const flakeTex = makeFlakeTexture();

export class RoadTextureCache {
  constructor(anisotropy = 4) {
    this.anisotropy = anisotropy;
    this.cache = new Map();
  }
  get(snowAmount, broken = false) {
    const key = `${snowAmount > 0.5 ? 'snow' : 'clean'}-${broken ? 'broken' : 'ok'}`;
    if (!this.cache.has(key)) {
      this.cache.set(key, makeRoadTexture(snowAmount, broken, this.anisotropy));
    }
    return this.cache.get(key);
  }
}
