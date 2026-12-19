// Осевая линия бесконечной трассы: случайные повороты и плавные подъёмы/спуски.
import { ROAD } from '../config.js';
import { clamp, mulberry32 } from '../core/utils.js';
import { RoadPlan } from './roadPlan.js';

export class RoadPath {
  constructor(seed = 0) {
    this.nodes = [];
    this.seed = (seed >>> 0) || 0;
    this.plan = new RoadPlan(this.seed || 1);
    this.rng = mulberry32(this.seed || 0x9e3779b9);
    this.cur = 0;
    this.targetCur = 0;
    this.turnLeft = 100;
    this.slope = 0;
    this.targetSlope = 0;
    this.slopeLeft = 80;
  }

  // seed делает генерацию дороги детерминированной (нужно для онлайна)
  init(seed) {
    if (seed !== undefined) {
      this.seed = (Number(seed) >>> 0) || 1;
    } else if (!this.seed) {
      this.seed = (Math.random() * 0xffffffff) >>> 0 || 1;
    }
    this.rng = mulberry32(this.seed);
    this.plan = new RoadPlan(this.seed);
    this.nodes.length = 0;
    this.nodes.push({ x: 0, y: 0, z: 0, a: 0, s: 0, slope: 0 });
    this.cur = 0;
    this.targetCur = 0;
    this.turnLeft = 100;
    this.slope = 0;
    this.targetSlope = 0;
    this.slopeLeft = 80;
  }

  pickTurn() {
    const rng = this.rng;
    const last = this.nodes[this.nodes.length - 1];
    const type = this.plan.sectionAt(last.s).type;
    const curveScale = type.id === 'highway' ? 0.72 : type.id === 'mountain' ? 1.28 : type.id === 'narrow' ? 1.16 : type.id === 'gravel' ? 1.08 : 1;
    let target;
    if (rng() < (type.id === 'highway' ? 0.34 : 0.22)) {
      target = 0; // прямой участок, на шоссе они встречаются чаще
    } else {
      const mag = (0.0016 + rng() * 0.0070) * curveScale;
      target = (rng() < 0.5 ? -1 : 1) * mag;
    }
    // если трасса уже сильно завёрнута — тянем обратно
    const over = Math.abs(last.a) - 0.42;
    if (over > 0) target -= Math.sign(last.a) * Math.min(0.008, over * 0.03);
    this.targetCur = clamp(target, -ROAD.MAX_CURV, ROAD.MAX_CURV);
    this.turnLeft = 110 + rng() * 190;
  }

  pickSlope() {
    const rng = this.rng;
    const last = this.nodes[this.nodes.length - 1];
    const type = this.plan.sectionAt(last.s).type;
    const slopeScale = type.id === 'highway' ? 0.82 : type.id === 'mountain' ? 1.18 : type.id === 'narrow' ? 1.08 : 1;
    let target;
    if (rng() < 0.3) {
      target = 0; // ровный участок
    } else {
      target = (rng() < 0.5 ? -1 : 1) * (0.012 + rng() * (ROAD.MAX_SLOPE - 0.012)) * slopeScale;
    }
    // не забираемся слишком высоко и не спускаемся слишком низко
    if (last.y > 20) target -= 0.03;
    if (last.y < -20) target += 0.03;
    this.targetSlope = clamp(target, -ROAD.MAX_SLOPE, ROAD.MAX_SLOPE);
    this.slopeLeft = 150 + rng() * 220;
  }

  appendNode() {
    const STEP = ROAD.STEP;
    const prev = this.nodes[this.nodes.length - 1];

    const maxDeltaC = 0.00024 * STEP;
    this.cur += clamp(this.targetCur - this.cur, -maxDeltaC, maxDeltaC);
    const maxDeltaS = 0.00022 * STEP;
    this.slope += clamp(this.targetSlope - this.slope, -maxDeltaS, maxDeltaS);

    const a = prev.a + this.cur * STEP;
    const am = prev.a + this.cur * STEP * 0.5;
    const node = {
      x: prev.x + Math.sin(am) * STEP,
      y: prev.y + this.slope * STEP,
      z: prev.z - Math.cos(am) * STEP,
      a,
      s: prev.s + STEP,
      slope: this.slope
    };
    this.nodes.push(node);

    // не даём трассе закрутиться в петлю
    if (a > 0.72) this.targetCur = Math.max(-ROAD.MAX_CURV, this.targetCur - 0.0035);
    else if (a < -0.72) this.targetCur = Math.min(ROAD.MAX_CURV, this.targetCur + 0.0035);

    this.turnLeft -= STEP;
    if (this.turnLeft <= 0) this.pickTurn();
    this.slopeLeft -= STEP;
    if (this.slopeLeft <= 0) this.pickSlope();
  }

  ensureNodes(targetS) {
    let guard = 0;
    while (this.nodes[this.nodes.length - 1].s < targetS && guard++ < 4000) {
      this.appendNode();
    }
  }

  // Положение и направление дороги на продольной координате s
  frameAtS(s, out) {
    const STEP = ROAD.STEP;
    const nodes = this.nodes;
    const lastIdx = nodes.length - 1;
    let i = Math.floor(s / STEP);
    if (i < 0) i = 0;
    if (i > lastIdx - 1) i = Math.max(0, lastIdx - 1);
    const n0 = nodes[i], n1 = nodes[i + 1];
    const t = clamp((s - n0.s) / STEP, 0, 1);
    out.cx = n0.x + (n1.x - n0.x) * t;
    out.cy = n0.y + (n1.y - n0.y) * t;
    out.cz = n0.z + (n1.z - n0.z) * t;
    out.a = n0.a + (n1.a - n0.a) * t;
    out.slope = n0.slope + (n1.slope - n0.slope) * t;
    out.rx = Math.cos(out.a);
    out.rz = Math.sin(out.a);
    return out;
  }

  // Ближайшая точка дороги к (x, z); hint — индекс узла, рядом с которым ищем
  locateOnRoad(x, z, hint) {
    const nodes = this.nodes;
    const last = nodes.length - 1;
    const lo = Math.max(0, hint - 10);
    const hi = Math.min(last, hint + 44);
    let bi = lo, bd = Infinity;
    for (let i = lo; i <= hi; i++) {
      const dx = x - nodes[i].x, dz = z - nodes[i].z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; bi = i; }
    }
    let best = null;
    for (const i0 of [bi - 1, bi]) {
      if (i0 < 0 || i0 + 1 > last) continue;
      const n0 = nodes[i0], n1 = nodes[i0 + 1];
      const sx = n1.x - n0.x, sz = n1.z - n0.z;
      const len2 = sx * sx + sz * sz;
      let t = ((x - n0.x) * sx + (z - n0.z) * sz) / len2;
      t = clamp(t, 0, 1);
      const px = n0.x + sx * t, pz = n0.z + sz * t;
      const dx = x - px, dz = z - pz;
      const d = dx * dx + dz * dz;
      if (!best || d < best.d) {
        const a = n0.a + (n1.a - n0.a) * t;
        const rx = Math.cos(a), rz = Math.sin(a);
        best = {
          d, idx: i0, s: n0.s + ROAD.STEP * t, a,
          cy: n0.y + (n1.y - n0.y) * t,
          slope: n0.slope + (n1.slope - n0.slope) * t,
          lat: dx * rx + dz * rz,
          cx: px, cz: pz, rx, rz
        };
      }
    }
    return best;
  }
}
