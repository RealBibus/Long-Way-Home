// Чистая (без Three.js) симуляция трафика: используется и локально в браузере,
// и на сервере для онлайн-лобби. Детерминирована по seed.
// Умеет: полосы по типу дороги (шоссе 2+2 / две полосы / разбитая),
// обгон медленных машин (на шоссе — по соседней полосе, на двухполосной — по встречной),
// соблюдение дистанции и разрешение столкновений между машинами.
import { mulberry32, clamp } from '../core/utils.js';
import { RoadPlan, nearestLane } from './roadPlan.js';

export const TRAFFIC_PALETTE_SIZE = 12;
export const TRAFFIC_STYLE_COUNT = 3;

const CAR_LEN = 4.5;
const CAR_W = 1.9;
const LANE_STEP = 3.2;      // скорость перестроения, м/с
const LOOK_AHEAD = 44;
const SAFE_GAP = 13;
const ONCOMING_CLEAR = 135; // запас по встречной полосе для обгона, м

export class TrafficSim {
  constructor(seed = 1, max = 14, roadPlan = null) {
    this.max = max;
    this.plan = roadPlan || new RoadPlan((seed >>> 0) || 1);
    this.reset(seed);
  }

  reset(seed = 1, roadPlan = null) {
    if (roadPlan) this.plan = roadPlan;
    this.rng = mulberry32((seed >>> 0) || 1);
    this.cars = [];
    this.nextId = 1;
    this.spawnTimer = 0.4;
  }

  setMax(n) {
    this.max = n;
    while (this.cars.length > n) {
      // убираем самую дальнюю машину
      let far = 0;
      for (let i = 1; i < this.cars.length; i++) if (this.cars[i].s > this.cars[far].s) far = i;
      this.cars.splice(far, 1);
    }
  }

  addCar(dir, lane, s, opts = {}) {
    const rng = this.rng;
    const baseSpeed = opts.speed !== undefined ? opts.speed : 17 + rng() * 12;
    const car = {
      id: this.nextId++,
      dir,
      lane,                 // целевая полоса (смещение от оси, м)
      lat: lane,            // текущее боковое смещение (плавно едет к lane)
      s,
      speed: baseSpeed,
      baseSpeed,
      targetSpeed: baseSpeed,
      colorIdx: opts.colorIdx !== undefined ? opts.colorIdx : Math.floor(rng() * TRAFFIC_PALETTE_SIZE) % TRAFFIC_PALETTE_SIZE,
      style: Math.floor(rng() * TRAFFIC_STYLE_COUNT),
      scale: 0.95 + rng() * 0.09,
      overtaking: false,
      overtakeFrom: lane,
      overtakeTimer: 0,
      cooldown: rng() * 1.2,
      hit: 0,
      latVelocity: 0,
      headingOffset: 0
    };
    this.cars.push(car);
    return car;
  }

  spawn(focusS, lastS = Infinity) {
    if (this.cars.length >= this.max) return;
    const rng = this.rng;
    const dir = rng() < 0.52 ? -1 : 1;
    const s = focusS + 205 + rng() * 175;
    if (s > lastS - 24 || s < 40) return;
    const lane = this.plan.spawnLane(dir, s, rng);
    if (!this.placeFree(dir, lane, s, 28, 44)) return;
    this.addCar(dir, lane, s);
  }

  placeFree(dir, lane, s, gapAny, gapSame) {
    for (const c of this.cars) {
      if (Math.abs(c.s - s) < gapAny) return false;
      if (c.dir === dir && Math.abs(c.lat - lane) < 2.5 && Math.abs(c.s - s) < gapSame) return false;
    }
    return true;
  }

  fill(focusS, want = 6, lastS = Infinity) {
    want = Math.min(this.max, want);
    let guard = 0;
    const rng = this.rng;
    while (this.cars.length < want && guard++ < 160) {
      const dir = rng() < 0.55 ? -1 : 1;
      const s = focusS + 95 + rng() * 335;
      if (s > lastS - 30 || s < 40) continue;
      const lane = this.plan.spawnLane(dir, s, rng);
      if (!this.placeFree(dir, lane, s, 30, 46)) continue;
      this.addCar(dir, lane, s);
    }
  }

  clearNear(s, radius) {
    for (let i = this.cars.length - 1; i >= 0; i--) {
      if (Math.abs(this.cars[i].s - s) < radius) this.cars.splice(i, 1);
    }
  }

  clear() {
    this.cars.length = 0;
  }

  // Свободна ли полоса lane для перестроения/обгона
  laneClear(c, lane, opposite) {
    for (const o of this.cars) {
      if (o === c) continue;
      const oLane = Math.abs(o.lat - lane) < 2.1 || Math.abs(o.lane - lane) < 1.6;
      if (o.dir === c.dir) {
        if (!oLane) continue;
        const ahead = (o.s - c.s) * c.dir;
        const closing = Math.max(0, c.speed - o.speed);
        const safeAhead = 25 + closing * 1.4;
        if (ahead > -20 && ahead < safeAhead) return false;
      } else if (opposite) {
        const ahead = (o.s - c.s) * c.dir;
        if (ahead > -35 && ahead < ONCOMING_CLEAR) return false;
      }
    }
    return true;
  }

  // Можно ли вернуться в свою полосу после обгона
  returnSafe(c, lane) {
    for (const o of this.cars) {
      if (o === c || o.dir !== c.dir) continue;
      if (Math.abs(o.lat - lane) > 2.1 && Math.abs(o.lane - lane) > 1.6) continue;
      const ahead = (o.s - c.s) * c.dir;
      if (ahead > -20 && ahead < 22) return false;
    }
    return true;
  }

  step(dt, focusS, lastS = Infinity) {
    const rng = this.rng;
    const cars = this.cars;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 0.3 + rng() * 0.36;
      this.spawn(focusS, lastS);
    }

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const lanes = this.plan.lanesFor(c.dir, c.s);
      const surface = this.plan.surfaceAt ? this.plan.surfaceAt(c.s) : this.plan.sectionAt(c.s).type;
      const surfaceFactor = surface.speedFactor || 1;
      if (c.cooldown > 0) c.cooldown -= dt;
      if (c.hit > 0) c.hit -= dt;

      // полоса изменилась вместе с типом дороги — плавно перестраиваемся
      if (c.overtaking && lanes.length > 1 && !lanes.includes(c.lane)) {
        // полоса обгона закончилась (сужение дороги) — возвращаемся
        c.overtaking = false;
        c.lane = nearestLane(lanes, c.lat);
      } else if (!c.overtaking && !lanes.includes(c.lane)) {
        c.lane = nearestLane(lanes, c.lat);
      }

      // дистанция до впереди идущих в своей полосе
      let target = c.baseSpeed * surfaceFactor;
      let blockGap = Infinity, blockLead = null;
      for (let j = 0; j < cars.length; j++) {
        const o = cars[j];
        if (o === c || o.dir !== c.dir) continue;
        const sameLane = Math.abs(o.lat - c.lat) < 2.05 || Math.abs(o.lat - c.lane) < 2.05;
        if (!sameLane) continue;
        const ahead = (o.s - c.s) * c.dir;
        if (ahead <= 0 || ahead > LOOK_AHEAD) continue;
        const gap = ahead - CAR_LEN;
        const desired = o.speed + (gap - SAFE_GAP) * 0.85;
        if (desired < target) target = desired;
        if (gap < blockGap && Math.abs(o.lat - c.lat) < 2.05) {
          blockGap = gap;
          blockLead = o;
        }
      }

      // обгон, если впереди мешает более медленная машина
      if (!c.overtaking && c.cooldown <= 0 && blockLead && blockGap < 25 && blockLead.speed < c.baseSpeed - 1.2) {
        let cand = null;
        if (lanes.length > 1) {
          const others = lanes.filter(l => Math.abs(l - c.lane) > 1.5);
          for (const l of others) {
            if (this.laneClear(c, l, false)) { cand = l; break; }
          }
        } else {
          const opp = -c.lane;
          if (this.laneClear(c, opp, true)) cand = opp;
        }
        if (cand !== null) {
          c.overtaking = true;
          c.overtakeFrom = c.lane;
          c.lane = cand;
          c.overtakeTimer = 0;
          c.cooldown = 6.5;
          target = c.baseSpeed * surfaceFactor;
        }
      }

      if (c.overtaking) {
        c.overtakeTimer += dt;
        // на узкой дороге обгон идёт по встречной: следим за встречными
        let danger = false;
        if (lanes.length === 1) {
          for (const o of cars) {
            if (o === c || o.dir === c.dir) continue;
            if (Math.abs(o.lat - c.lat) > 2.2) continue;
            const ahead = (o.s - c.s) * c.dir;
            if (ahead > -8 && ahead < 52) { danger = true; break; }
          }
        }
        if (danger) target = Math.min(target, 13);
        const canReturn = this.returnSafe(c, c.overtakeFrom) && c.overtakeTimer > 1.3;
        if (canReturn || (danger && this.returnSafe(c, c.overtakeFrom))) {
          c.overtaking = false;
          c.lane = c.overtakeFrom;
          c.cooldown = 3.5 + rng() * 2.5;
          c.overtakeTimer = 0;
        }
      }

      const desiredTarget = clamp(target, 4, c.baseSpeed * surfaceFactor + 2.5);
      c.targetSpeed += (desiredTarget - c.targetSpeed) * Math.min(1, dt * 3.5);
      c.speed += clamp(c.targetSpeed - c.speed, -9 * dt, 3.8 * dt);
      if (c.speed < 3.5) c.speed = 3.5;

      // Инерционное перестроение: скорость поперечного смещения и угол
      // корпуса меняются плавно, поэтому машина не дёргается на смене полосы.
      const dl = c.lane - c.lat;
      const desiredLat = clamp(dl * 2.2, -LANE_STEP, LANE_STEP);
      c.latVelocity += clamp(desiredLat - c.latVelocity, -7 * dt, 7 * dt);
      const maxStep = Math.abs(dl);
      c.lat += clamp(c.latVelocity * dt, -maxStep, maxStep);
      if (Math.abs(dl) < 0.03) c.latVelocity *= Math.exp(-dt * 8);
      const targetHeading = clamp(Math.atan2(c.latVelocity, Math.max(5, c.speed)), -0.42, 0.42);
      c.headingOffset += (targetHeading - c.headingOffset) * Math.min(1, dt * 7);
      c.s += c.dir * c.speed * dt;
    }

    // столкновения между машинами (страховка от наложений)
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        if (Math.abs(a.lat - b.lat) >= CAR_W) continue;
        const ds = b.s - a.s;
        if (Math.abs(ds) >= CAR_LEN) continue;
        const overlapS = CAR_LEN - Math.abs(ds);
        if (a.dir === b.dir) {
          // Мягкая коррекция проникновения вместо телепортации машин.
          const ahead = ds * a.dir >= 0 ? b : a;
          const rear = ahead === a ? b : a;
          const correction = Math.min(overlapS * 0.12, 0.06);
          rear.s -= rear.dir * correction;
          ahead.s += ahead.dir * correction;
          rear.speed += (ahead.speed - rear.speed) * Math.min(1, dt * 5);
          rear.latVelocity *= 0.85;
          rear.hit = 0.6;
        } else {
          // Встречное касание гасит скорость и мягко разводит машины.
          const side = Math.min(overlapS * 0.08, 0.04);
          a.s -= a.dir * side;
          b.s -= b.dir * side;
          a.lat += a.dir * side * 0.35;
          b.lat += b.dir * side * 0.35;
          a.speed *= 1 - Math.min(0.35, dt * 2);
          b.speed *= 1 - Math.min(0.35, dt * 2);
          a.latVelocity *= 0.7; b.latVelocity *= 0.7;
          a.hit = 0.8; b.hit = 0.8;
        }
      }
    }

    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      const rel = c.s - focusS;
      if (rel > 720 || rel < -240 || c.s < 4) cars.splice(i, 1);
    }
  }

  snapshot() {
    return this.cars.map(c => ({
      id: c.id, dir: c.dir,
      lane: Math.round(c.lat * 100) / 100,
      s: Math.round(c.s * 100) / 100,
      speed: Math.round(c.speed * 100) / 100,
      heading: Math.round(c.headingOffset * 1000) / 1000,
      colorIdx: c.colorIdx,
      style: c.style,
      scale: Math.round(c.scale * 100) / 100
    }));
  }
}
