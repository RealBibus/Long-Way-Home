// Рельеф вокруг дороги: высота и шум, общие для мешей и игровых объектов.
import { ROAD } from '../config.js';
import { clamp, smoothstep } from '../core/utils.js';

// Детерминированный «холмистый» шум без таблиц: сумма синусов, -1..1
export function terrainNoise(s, side, d) {
  return Math.sin(s * 0.021 + side * 1.7 + d * 0.013) * 0.55
       + Math.sin(s * 0.047 + side * 0.6 + d * 0.031 + 1.3) * 0.30
       + Math.sin(s * 0.11 + side * 2.3 + d * 0.017 + 0.7) * 0.15;
}

function profileHeight(profile, d) {
  const last = profile.length - 1;
  if (d >= profile[last][0]) return profile[last][1];
  for (let i = 0; i < last; i++) {
    const a = profile[i], b = profile[i + 1];
    if (d >= a[0] && d <= b[0]) {
      const t = (d - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return profile[0][1];
}

// Высота земли относительно высоты дороги в точке s; d — расстояние от кромки дороги
export function terrainRel(theme, s, side, d) {
  const t = theme.terrain;
  const base = profileHeight(t.profile, d);
  const ramp = smoothstep(t.hillStart, t.hillEnd, d);
  const hills = terrainNoise(s, side, d) * t.hillAmp * ramp;
  const ripple = Math.sin(s * 0.31 + side * 1.1) * 0.04 * Math.min(1, d / 3);
  return base + hills + ripple;
}

const tmp = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };

// Абсолютная высота земли в точке (s, lat) — lat со знаком (право = +)
export function groundHeight(road, theme, s, lat) {
  const f = road.frameAtS(s, tmp);
  const latAbs = Math.abs(lat);
  const half = road.plan ? road.plan.halfAt(s) : ROAD.HALF;
  if (latAbs <= half) return f.cy + 0.02;
  return f.cy + terrainRel(theme, s, Math.sign(lat), latAbs - half);
}

// Приблизительная высота для быстрых проверок (без обращения к дороге)
export function terrainHeightAbs(roadY, theme, s, side, d) {
  return roadY + terrainRel(theme, s, side, clamp(d, 0, ROAD.SHOULDER));
}
