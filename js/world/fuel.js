// Заправочные пункты и локальный расход топлива.
// Позиции генерируются по сиду трассы, поэтому онлайн-клиенты видят одну трассу.
import * as THREE from 'three';
import { ROAD } from '../config.js';
import { clamp, mulberry32 } from '../core/utils.js';
import { terrainRel } from './terrain.js';

const fA = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };

const canopyGeo = new THREE.BoxGeometry(5.2, 0.18, 3.4);
const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 3.0, 6).translate(0, 1.5, 0);
const pumpGeo = new THREE.BoxGeometry(1.0, 1.35, 0.65);
const screenGeo = new THREE.PlaneGeometry(0.58, 0.34);
const beaconGeo = new THREE.SphereGeometry(0.18, 8, 6);
const canopyMat = new THREE.MeshStandardMaterial({ color: 0x30383c, roughness: 0.65, metalness: 0.35 });
const poleMat = new THREE.MeshStandardMaterial({ color: 0x737b7d, roughness: 0.55, metalness: 0.6 });
const pumpMat = new THREE.MeshStandardMaterial({ color: 0xb8b9ae, roughness: 0.7 });
const screenMat = new THREE.MeshBasicMaterial({ color: 0xffc56f, side: THREE.DoubleSide });
const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffc56f, transparent: true, opacity: 0.85 });

function mesh(geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

export class FuelSystem {
  constructor(scene, road, onEvent = null) {
    this.scene = scene;
    this.road = road;
    this.onEvent = onEvent;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.theme = null;
    this.stations = [];
    this.collected = new Set();
    this.seed = null;
    this.fuel = 100;
    this.maxFuel = 100;
    this.emptyNotified = false;
    this.reset(road.seed);
  }

  reset(seed = this.road.seed) {
    for (const station of this.stations) {
      if (station.group) this.group.remove(station.group);
    }
    this.stations.length = 0;
    this.collected.clear();
    this.seed = seed >>> 0;
    this.rng = mulberry32((this.seed ^ 0x6a09e667) >>> 0);
    this.nextId = 1;
    this.nextStationS = 520 + this.rng() * 360;
    this.fuel = this.maxFuel;
    this.emptyNotified = false;
    this.time = 0;
  }

  setTheme(theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    // высота обочины зависит от биома — пересобираем видимые заправки
    for (const station of this.stations) {
      if (station.group) this.group.remove(station.group);
      station.group = null;
    }
  }

  ensure(focusS) {
    if (this.seed !== (this.road.seed >>> 0)) this.reset(this.road.seed);
    const horizon = focusS + ROAD.VIEW_AHEAD + 300;
    while (this.nextStationS < horizon) {
      const s = this.nextStationS;
      const side = this.rng() < 0.5 ? -1 : 1;
      this.stations.push({ id: this.nextId++, s, side, group: null });
      this.nextStationS += 980 + this.rng() * 620;
    }

    // Позади трассы визуал выгружается, но описание заправки сохраняется:
    // при движении назад она может снова появиться, как и обычный чанк.
    for (const station of this.stations) {
      if (station.s >= focusS - 320 || !station.group) continue;
      this.group.remove(station.group);
      station.group = null;
      station.beacon = null;
      station.world = null;
    }

    if (!this.theme) return;
    for (const station of this.stations) {
      if (station.group || this.collected.has(station.id)) continue;
      if (station.s < focusS - 300 || station.s > horizon) continue;
      this.buildStation(station);
    }
  }

  buildStation(station) {
    const road = this.road;
    road.ensureNodes(station.s + 30);
    road.frameAtS(station.s, fA);
    const half = road.plan ? road.plan.halfAt(station.s) : ROAD.HALF;
    const d = 1.0;
    const lat = station.side * (half + d);
    const x = fA.cx + fA.rx * lat;
    const z = fA.cz + fA.rz * lat;
    const y = fA.cy + terrainRel(this.theme, station.s, station.side, d);

    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = -fA.a;
    group.add(mesh(canopyGeo, canopyMat, 0, 3.05, 0));
    for (const px of [-2.1, 2.1]) {
      for (const pz of [-1.25, 1.25]) group.add(mesh(poleGeo, poleMat, px, 0, pz));
    }
    group.add(mesh(pumpGeo, pumpMat, 0, 0.68, 0));
    group.add(mesh(screenGeo, screenMat, 0, 0.92, -0.34));
    const beacon = mesh(beaconGeo, beaconMat, 0, 3.42, 0);
    group.add(beacon);
    station.group = group;
    station.beacon = beacon;
    station.world = { x, y, z };
    this.group.add(group);
  }

  // active=false используется в онлайн-заезде: заправки остаются декорацией,
  // но расход и заправка не влияют на локальный прогресс игрока.
  update(dt, player, focusS, active = true) {
    this.ensure(focusS);
    this.time += dt;
    let near = false;
    for (const station of this.stations) {
      if (!station.group || !station.world) continue;
      const dx = player.x - station.world.x;
      const dz = player.z - station.world.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 28) near = true;
      if (station.beacon) {
        const pulse = 1 + Math.sin(this.time * 2.2 + station.id) * 0.16;
        station.beacon.scale.setScalar(pulse);
      }
      if (!active || this.collected.has(station.id) || distance > 12 || this.fuel >= this.maxFuel) continue;
      this.collected.add(station.id);
      station.group.visible = false;
      this.fuel = Math.min(this.maxFuel, this.fuel + 38);
      this.emptyNotified = false;
      if (this.onEvent) this.onEvent('refuel', { station: station.id, fuel: this.fuel });
    }

    if (active) {
      const burn = (0.055 + Math.abs(player.speed) * 0.0045) * dt;
      this.fuel = Math.max(0, this.fuel - burn);
      if (this.fuel <= 0 && !this.emptyNotified) {
        this.emptyNotified = true;
        if (this.onEvent) this.onEvent('empty', { fuel: 0 });
      }
    }
    return { fuel: this.fuel, empty: this.fuel <= 0, near };
  }

  // R при пустом баке вызывает эвакуатор: короткий запас, чтобы заезд не
  // заканчивался тупиком, а игрок мог добраться до следующей заправки.
  rescue() {
    this.fuel = Math.max(this.fuel, 25);
    this.emptyNotified = false;
    return this.fuel;
  }

  get percent() {
    return clamp(this.fuel / this.maxFuel * 100, 0, 100);
  }
}
