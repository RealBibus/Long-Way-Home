// Трафик: локальный (через ту же детерминированную TrafficSim, что и сервер)
// и онлайн-режим, где список машин приходит снапшотами с сервера.
import * as THREE from 'three';
import { buildCar, TRAFFIC_COLORS } from '../game/carModel.js';
import { TrafficSim } from './trafficSim.js';

const fT = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };

export class Traffic {
  constructor(scene, road) {
    this.road = road;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.cars = [];
    this.max = 14;
    this.online = false;
    this.netById = new Map();
    this.localById = new Map();
    this.sim = new TrafficSim(0x51a7c0de, this.max, road.plan);
  }

  resetLocalSim() {
    const seed = ((Math.random() * 0xffffffff) >>> 0) || 1;
    this.sim = new TrafficSim(seed, this.max, this.road.plan);
    this.localById.clear();
  }

  setMax(n) {
    this.max = Math.max(0, n | 0);
    if (this.online) {
      while (this.cars.length > this.max) this.removeAt(this.cars.length - 1);
    } else {
      this.sim.setMax(this.max);
    }
  }

  place(c) {
    const f = this.road.frameAtS(c.s, fT);
    const lat = Number.isFinite(c.lat) ? c.lat : c.lane;
    const heading = c.headingOffset || 0;
    c.group.position.set(f.cx + f.rx * lat, f.cy, f.cz + f.rz * lat);
    if (c.dir === 1) {
      c.group.rotation.y = -f.a - heading;
      c.group.rotation.x = Math.atan(f.slope);
    } else {
      c.group.rotation.y = Math.PI - f.a + heading;
      c.group.rotation.x = -Math.atan(f.slope);
    }
  }

  styleColor(idx) {
    return TRAFFIC_COLORS[((idx | 0) % TRAFFIC_COLORS.length + TRAFFIC_COLORS.length) % TRAFFIC_COLORS.length];
  }

  addSimCar(sc) {
    const group = buildCar(this.styleColor(sc.colorIdx), false, sc.style | 0);
    group.scale.setScalar(sc.scale || 1);
    const car = {
      id: sc.id, group, dir: sc.dir, lat: sc.lat, lane: sc.lat, s: sc.s,
      speed: sc.speed, wheelSpin: (sc.id * 1.37) % 6,
      headingOffset: sc.headingOffset || 0,
      style: sc.style | 0
    };
    this.group.add(group);
    this.cars.push(car);
    this.localById.set(car.id, car);
    this.place(car);
    return car;
  }

  syncLocal(dt) {
    const sim = this.sim;
    const seen = new Set();
    for (const sc of sim.cars) {
      seen.add(sc.id);
      let c = this.localById.get(sc.id);
      if (!c) c = this.addSimCar(sc);
      c.dir = sc.dir;
      c.lat = sc.lat;
      c.lane = sc.lat;
      c.headingOffset = sc.headingOffset || 0;
      c.s = sc.s;
      c.speed = sc.speed;
      this.place(c);
      c.wheelSpin -= sc.speed * dt / 0.36;
      const ud = c.group.userData;
      for (const w of ud.wheels) w.rotation.x = c.wheelSpin;
    }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      if (!seen.has(c.id)) {
        this.localById.delete(c.id);
        this.group.remove(c.group);
        this.cars.splice(i, 1);
      }
    }
  }

  // Наполняем трассу машинами (старт заезда, выход в меню)
  fill(focusS, want = 6) {
    if (this.online) return;
    const lastS = this.road.nodes[this.road.nodes.length - 1].s;
    this.sim.setMax(this.max);
    this.sim.fill(focusS, want, lastS);
    this.syncLocal(0);
  }

  removeAt(i) {
    const c = this.cars[i];
    if (c.id !== undefined) this.netById.delete(c.id);
    this.group.remove(c.group);
    this.cars.splice(i, 1);
  }

  clearNear(s, radius) {
    if (this.online) {
      for (let i = this.cars.length - 1; i >= 0; i--) {
        if (Math.abs(this.cars[i].s - s) < radius) {
          this.netById.delete(this.cars[i].id);
          this.group.remove(this.cars[i].group);
          this.cars.splice(i, 1);
        }
      }
      return;
    }
    this.sim.clearNear(s, radius);
    this.syncLocal(0);
  }

  clear() {
    for (let i = this.cars.length - 1; i >= 0; i--) this.removeAt(i);
    this.netById.clear();
    this.localById.clear();
    this.sim.clear();
  }

  /* ================== онлайн-режим ================== */
  setOnline(on) {
    if (this.online === on) return;
    this.online = on;
    this.clear();
    if (!on) this.resetLocalSim();
  }

  addNetCar(item) {
    const style = item.style | 0;
    const group = buildCar(this.styleColor(item.colorIdx), false, style);
    const sc = item.scale || 1;
    group.scale.setScalar(sc);
    const car = {
      id: item.id,
      group, dir: item.dir, lat: item.lane, lane: item.lane, s: item.s,
      speed: item.speed, wheelSpin: (item.id * 1.37) % 6, style,
      headingOffset: item.heading || 0,
      targetHeadingOffset: item.heading || 0,
      targetSpeed: item.speed,
      netTargetS: item.s,
      netTargetLat: item.lane
    };
    this.group.add(group);
    this.cars.push(car);
    this.netById.set(car.id, car);
    this.place(car);
    return car;
  }

  // Снапшот с сервера: полный список машин лобби.
  applySnapshot(list) {
    if (!this.online) return;
    const seen = new Set();
    for (const item of list) {
      seen.add(item.id);
      let c = this.netById.get(item.id);
      if (!c) c = this.addNetCar(item);
      c.dir = item.dir;
      c.targetHeadingOffset = item.heading || 0;
      c.netTargetS = item.s;
      c.netTargetLat = item.lane;
      c.targetSpeed = item.speed;
      if (!Number.isFinite(c.headingOffset)) c.headingOffset = c.targetHeadingOffset;
      this.place(c);
      for (const w of c.group.userData.front) w.rotation.y = 0;
    }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      if (!seen.has(this.cars[i].id)) this.removeAt(i);
    }
  }

  // Между снапшотами экстраполируем движение, чтобы машины ехали плавно.
  updateOnline(dt) {
    for (const c of this.cars) {
      const targetSpeed = Number.isFinite(c.targetSpeed) ? c.targetSpeed : c.speed;
      c.speed += (targetSpeed - c.speed) * Math.min(1, dt * 5);
      c.s += c.dir * c.speed * dt;
      if (Number.isFinite(c.netTargetS)) c.s += (c.netTargetS - c.s) * Math.min(1, dt * 7);
      if (Number.isFinite(c.netTargetLat)) {
        c.lat += (c.netTargetLat - c.lat) * Math.min(1, dt * 7);
        c.lane = c.lat;
      }
      const targetHeading = c.targetHeadingOffset || 0;
      c.headingOffset = (c.headingOffset || 0) + (targetHeading - (c.headingOffset || 0)) * Math.min(1, dt * 8);
      this.place(c);
      c.wheelSpin -= c.speed * dt / 0.36;
      const ud = c.group.userData;
      for (const w of ud.wheels) w.rotation.x = c.wheelSpin;
    }
  }

  update(dt, focusS) {
    if (this.online) { this.updateOnline(dt); return; }
    this.sim.setMax(this.max);
    const lastS = this.road.nodes[this.road.nodes.length - 1].s;
    this.sim.step(dt, focusS, lastS);
    this.syncLocal(dt);
  }

  // Машина, пересекающаяся с боксом игрока (в системе координат игрока)
  findCollision(px, pz, fx, fz, rx, rz) {
    for (const c of this.cars) {
      const gp = c.group.position;
      const dx = px - gp.x, dz = pz - gp.z;
      if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
      const dl = Math.abs(dx * rx + dz * rz);
      const df = Math.abs(dx * fx + dz * fz);
      if (dl < 1.95 && df < 4.25) return c;
    }
    return null;
  }
}
