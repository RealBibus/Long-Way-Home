// План дороги: детерминированная (по сиду) последовательность участков разного типа.
// Используется и клиентом (геометрия, разметка, игрок), и сервером (симуляция трафика).
// Чистый модуль без Three.js и DOM.
import { clamp, lerp, smoothstep, mulberry32 } from '../core/utils.js';

/*
 * Типы дорог. Ширина (half) — половина асфальта в метрах.
 * Полосы заданы смещением от осевой линии: для попутных — положительные,
 * для встречных — отрицательные. На узких дорогах по одной полосе в каждую
 * сторону, поэтому встречающиеся машины идут вплотную, а обгон — по встречной.
 */
export const SECTION_TYPES = {
  // шоссе: по две полосы в каждую сторону, двойная сплошная по центру
  highway: {
    id: 'highway', half: 8.0,
    lanesF: [2, 6], lanesB: [-6, -2],
    broken: false, center: 'double', divider: true
  },
  // обычная двухполосная дорога: по одной полосе в каждую сторону
  twoLane: {
    id: 'twoLane', half: 3.9,
    lanesF: [1.95], lanesB: [-1.95],
    broken: false, center: 'dash', divider: false
  },
  // разбитая двухполосная дорога: трещины, заплатки, ямы, стёртая разметка
  broken: {
    id: 'broken', half: 3.7,
    lanesF: [1.85], lanesB: [-1.85],
    broken: true, center: 'worn', divider: false,
    grip: 0.72, roughness: 1, speedFactor: 0.80
  },
  // совсем узкая, почти деревенская дорога: по одной полосе, без осевой
  narrow: {
    id: 'narrow', half: 3.3,
    lanesF: [1.65], lanesB: [-1.65],
    broken: false, center: 'none', divider: false, narrow: true
  },
  // временные работы: более узкая дорога, конусы и оранжевые знаки
  roadworks: {
    id: 'roadworks', half: 4.2,
    lanesF: [2.1], lanesB: [-2.1],
    broken: false, center: 'dash', divider: false, roadworks: true,
    grip: 0.90, roughness: 0.25, speedFactor: 0.94
  },
  // горный серпантин: узко, извилисто и с частыми барьерами
  mountain: {
    id: 'mountain', half: 3.6,
    lanesF: [1.8], lanesB: [-1.8],
    broken: false, center: 'dash', divider: false, narrow: true, mountain: true,
    grip: 0.94, roughness: 0.12, speedFactor: 0.94
  },
  // грунтовая дорога: рыхлое покрытие, низкое сцепление и сильная тряска
  gravel: {
    id: 'gravel', half: 4.0,
    lanesF: [2.0], lanesB: [-2.0],
    broken: true, center: 'worn', divider: false, gravel: true,
    grip: 0.66, roughness: 0.85, speedFactor: 0.76
  }
};

export const SECTION_IDS = ['highway', 'twoLane', 'broken', 'narrow', 'roadworks', 'mountain', 'gravel'];
const HALF_BLEND = 38; // длительность сужения/расширения после стыка участков, м

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function nearestLane(lanes, lat) {
  let best = lanes[0], bd = Infinity;
  for (const l of lanes) {
    const d = Math.abs(l - lat);
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}

export class RoadPlan {
  constructor(seed = 1) {
    this.seed = (seed >>> 0) || 1;
    this.rng = mulberry32((this.seed ^ 0x9e3779b1) >>> 0);
    this.sections = [];
    this.bag = [];
  }

  _pushSection() {
    const rng = this.rng;
    const prev = this.sections[this.sections.length - 1];
    const start = prev ? prev.end : 0;
    let typeId;
    if (!prev) {
      typeId = 'twoLane'; // старт всегда на обычной двухполосной дороге
      this.bag = shuffle(['highway', 'broken', 'narrow', 'roadworks', 'mountain', 'gravel'], rng);
    } else {
      if (!this.bag.length) {
        this.bag = shuffle(['highway', 'twoLane', 'broken', 'narrow', 'roadworks', 'mountain', 'gravel'], rng);
        // не ставим два одинаковых участка подряд
        if (this.bag[this.bag.length - 1] === prev.typeId) {
          const last = this.bag.length - 1;
          const other = Math.floor(rng() * last);
          const t = this.bag[last]; this.bag[last] = this.bag[other]; this.bag[other] = t;
        }
      }
      typeId = this.bag.pop();
    }
    const type = SECTION_TYPES[typeId];
    let len;
    if (!prev) len = 250;
    else if (typeId === 'broken') len = 170 + rng() * 130;
    else if (typeId === 'narrow') len = 190 + rng() * 150;
    else if (typeId === 'roadworks') len = 140 + rng() * 100;
    else if (typeId === 'mountain') len = 220 + rng() * 180;
    else if (typeId === 'gravel') len = 180 + rng() * 140;
    else if (typeId === 'highway') len = 270 + rng() * 180;
    else len = 220 + rng() * 170;
    len = Math.max(130, Math.round(len / 4) * 4);
    this.sections.push({
      index: this.sections.length,
      start, end: start + len,
      typeId, type,
      half: type.half,
      prevHalf: prev ? prev.half : type.half
    });
  }

  _ensure(s) {
    while (!this.sections.length || this.sections[this.sections.length - 1].end <= s) {
      this._pushSection();
    }
  }

  sectionIndexAt(s) {
    if (s < 0) s = 0;
    this._ensure(s);
    const secs = this.sections;
    let lo = 0, hi = secs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (secs[mid].start <= s) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  sectionAt(s) {
    return this.sections[this.sectionIndexAt(s)];
  }

  // Половина ширины асфальта в точке s (плавно меняется на стыке участков)
  halfAt(s) {
    if (s < 0) s = 0;
    const idx = this.sectionIndexAt(s);
    const sec = this.sections[idx];
    if (idx === 0) return sec.half;
    const t = clamp((s - sec.start) / HALF_BLEND, 0, 1);
    if (t >= 1 || sec.prevHalf === sec.half) return sec.half;
    return lerp(sec.prevHalf, sec.half, smoothstep(0, 1, t));
  }

  isBroken(s) {
    return this.sectionAt(s).type.broken;
  }

  isNarrow(s) {
    return !!this.sectionAt(s).type.narrow;
  }

  surfaceAt(s) {
    return this.sectionAt(s).type;
  }

  // Ямы генерируются отдельным детерминированным потоком: визуал в чанке
  // и физика игрока используют одни и те же координаты.
  _hazardForCell(cell) {
    const h = hash01(this.seed * 0.013 + cell * 17.17);
    if (h < 0.48) return null;
    const s = cell * 9 + 1.2 + hash01(this.seed * 0.021 + cell * 31.7) * 6.6;
    const type = this.sectionAt(s).type;
    if (!type.broken) return null;
    const half = this.halfAt(s);
    return {
      id: cell, s,
      lat: (hash01(this.seed * 0.037 + cell * 47.3) - 0.5) * half * 1.15,
      rLat: 0.28 + hash01(this.seed * 0.041 + cell * 59.1) * 0.38,
      rLong: 0.65 + hash01(this.seed * 0.053 + cell * 71.9) * 0.8,
      strength: 0.45 + hash01(this.seed * 0.067 + cell * 83.7) * 0.55
    };
  }

  hazardsInRange(startS, endS) {
    const result = [];
    const first = Math.floor(startS / 9) - 1;
    const last = Math.floor(endS / 9) + 1;
    for (let cell = first; cell <= last; cell++) {
      const hazard = this._hazardForCell(cell);
      if (hazard && hazard.s >= startS && hazard.s < endS) result.push(hazard);
    }
    return result;
  }

  hazardAt(s, lat) {
    const cell = Math.floor(s / 9);
    for (let c = cell - 1; c <= cell + 1; c++) {
      const hazard = this._hazardForCell(c);
      if (!hazard) continue;
      const ds = (s - hazard.s) / hazard.rLong;
      const dl = (lat - hazard.lat) / hazard.rLat;
      if (ds * ds + dl * dl <= 1) return hazard;
    }
    return null;
  }

  lanesFor(dir, s) {
    if (s < 0) s = 0;
    if (dir === 1) this._ensure(s + 48);
    const secs = this.sections;
    const idx = this.sectionIndexAt(s);
    const sec = secs[idx];
    const base = dir === 1 ? sec.type.lanesF : sec.type.lanesB;
    // Заблаговременно убираем полосу, которой не будет на следующем участке,
    // чтобы машины успевали перестроиться до сужения.
    const next = dir === 1 ? secs[idx + 1] : secs[idx - 1];
    let lanes = base;
    if (next) {
      const dist = dir === 1 ? sec.end - s : s - sec.start;
      if (dist < 48) {
        const nextLanes = dir === 1 ? next.type.lanesF : next.type.lanesB;
        const kept = base.filter(l => nextLanes.includes(l));
        if (kept.length) lanes = kept;
      }
    }
    // не предлагаем полосу, которая не помещается в текущую ширину асфальта
    const half = this.halfAt(s);
    const fits = lanes.filter(l => Math.abs(l) + 0.95 <= half + 0.05);
    return fits.length ? fits : lanes;
  }

  // Полоса для спавна: для попутных — правая (крайняя положительная),
  // для встречных — их правая (крайняя отрицательная). Иногда внутренняя.
  spawnLane(dir, s, rng) {
    const lanes = this.lanesFor(dir, s).slice();
    if (lanes.length > 1 && rng() < 0.42) {
      lanes.sort((a, b) => Math.abs(a) - Math.abs(b));
      return lanes[0];
    }
    return dir === 1 ? Math.max(...lanes) : Math.min(...lanes);
  }

  // Крайняя правая полоса для игрока (по направлению +s)
  playerLane(s) {
    const lanes = this.lanesFor(1, s);
    return Math.max(...lanes);
  }
}
