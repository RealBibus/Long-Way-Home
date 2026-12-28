// Игрок: аркадная физика, склоны, снежная обочина, столкновения, визуал кузова.
import * as THREE from 'three';
import { PLAYER, ROAD } from '../config.js';
import { buildCar, PLAYER_COLOR, setCarPaintColor } from './carModel.js';
import { clamp, moveToward, angleDiff, smoothstep } from '../core/utils.js';
import { terrainRel } from '../world/terrain.js';

const BODY_PIVOT_Y = 0.45; // высота центра крена кузова (ось подвески)
const AXLE_HALF = 1.4;     // половина колёсной базы для замера рельефа

export class Player {
  constructor(scene, carModel = 'auto') {
    this.scene = scene;
    this.carModel = carModel;
    this.group = buildCar(PLAYER_COLOR, true, 0, carModel);
    this.group.visible = false;
    scene.add(this.group);

    // настоящий прожектор фар
    const spot = new THREE.SpotLight(0xffe2b0, 620, 95, 0.46, 0.7, 1.6);
    spot.position.set(0, 1.0, -1.6);
    spot.target.position.set(0, 0.1, -26);
    this.group.add(spot);
    this.group.add(spot.target);

    this.x = 0; this.y = 0; this.z = 0; this.a = 0;
    this.speed = 0; this.steer = 0; this.wheelSpin = 0;
    this.roadPoint = null; this.hintIdx = 0;
    this.invuln = 0; this.wobble = 0;
    this.startS = 0; this.dist = 0; this.time = 0;
    this.offroad = false;
    this.roadShake = 0; this.lastHazardId = null; this.surface = null;
    this.roll = 0; this.pitch = 0; this.heave = 0;
    this.groundPitch = 0;
    this.color = PLAYER_COLOR;
  }

  // Пересоздаёт машину с новой моделью (при смене настройки).
  rebuildCar(carModel) {
    this.carModel = carModel;
    const oldGroup = this.group;
    const wasVisible = oldGroup.visible;
    const oldPos = oldGroup.position.clone();
    const oldRot = oldGroup.rotation.clone();

    this.scene.remove(oldGroup);

    this.group = buildCar(this.color, true, 0, carModel);
    this.group.position.copy(oldPos);
    this.group.rotation.copy(oldRot);
    this.group.visible = wasVisible;
    this.scene.add(this.group);

    // Прожектор фар
    const spot = new THREE.SpotLight(0xffe2b0, 620, 95, 0.46, 0.7, 1.6);
    spot.position.set(0, 1.0, -1.6);
    spot.target.position.set(0, 0.1, -26);
    this.group.add(spot);
    this.group.add(spot.target);
  }

  setColor(color) {
    this.color = color;
    setCarPaintColor(this.group, color);
  }

  // Высота земли в точке (асфальт или рельеф поля)
  groundHeightAt(road, theme, px, pz, hintIdx) {
    const rp = road.locateOnRoad(px, pz, hintIdx);
    const half = road.plan ? road.plan.halfAt(rp.s) : ROAD.HALF;
    const latAbs = Math.abs(rp.lat);
    if (latAbs > half) {
      return rp.cy + terrainRel(theme, rp.s, Math.sign(rp.lat) || 1, latAbs - half);
    }
    const hazard = road.plan && road.plan.hazardAt ? road.plan.hazardAt(rp.s, rp.lat) : null;
    let dip = 0;
    if (hazard) {
      const ds = (rp.s - hazard.s) / hazard.rLong;
      const dl = (rp.lat - hazard.lat) / hazard.rLat;
      const distance = Math.sqrt(ds * ds + dl * dl);
      dip = hazard.strength * 0.08 * (1 - smoothstep(0.35, 1, distance));
    }
    return rp.cy + 0.02 - dip;
  }

  spawn(road, baseS) {
    baseS = Math.max(40, baseS);
    road.ensureNodes(baseS + 80);
    const f = road.frameAtS(baseS, {});
    const lane = road.plan ? road.plan.playerLane(baseS) : 0;
    this.x = f.cx + f.rx * lane;
    this.z = f.cz + f.rz * lane;
    this.y = f.cy + 0.02;
    this.a = f.a;
    this.speed = PLAYER.START_SPEED;
    this.steer = 0;
    this.wheelSpin = 0;
    this.invuln = 0;
    this.wobble = 0;
    this.roll = 0;
    this.pitch = 0;
    this.heave = 0;
    this.groundPitch = 0;
    // сразу ставим наклон по дороге, чтобы не было рывка на первом кадре
    const fF = road.frameAtS(baseS + AXLE_HALF, {});
    const fR = road.frameAtS(baseS - AXLE_HALF, {});
    this.groundPitch = Math.atan2(fF.cy - fR.cy, AXLE_HALF * 2);
    this.hintIdx = Math.max(0, Math.floor(baseS / ROAD.STEP));
    this.startS = baseS;
    this.dist = 0;
    this.time = 0;
    this.offroad = false;
    this.roadShake = 0;
    this.lastHazardId = null;
    this.surface = null;
    this.roadPoint = road.locateOnRoad(this.x, this.z, this.hintIdx);
    this.group.visible = true;
    this.updateMesh(0.016, 0);
  }

  hide() {
    this.group.visible = false;
  }

  recover(road) {
    if (!this.roadPoint) return;
    const f = road.frameAtS(this.roadPoint.s, {});
    const lane = road.plan ? road.plan.playerLane(this.roadPoint.s) : 0;
    this.x = f.cx + f.rx * lane;
    this.z = f.cz + f.rz * lane;
    this.y = f.cy + 0.02;
    this.a = f.a;
    this.steer = 0;
    this.wobble = 0;
    this.roadShake = 0;
    this.lastHazardId = null;
    this.speed = clamp(this.speed, 8, 14);
    this.invuln = 1.2;
    this.roadPoint = road.locateOnRoad(this.x, this.z, this.hintIdx);
  }

  crash(car, onCrash) {
    const headOn = car.dir === -1;
    const fx = Math.sin(this.a), fz = -Math.cos(this.a);
    const rx = Math.cos(this.a), rz = Math.sin(this.a);
    const gp = car.group.position;
    const dx = this.x - gp.x, dz = this.z - gp.z;

    // выталкиваем по оси с минимальным проникновением (адекватный отскок без телепорта)
    const dl = dx * rx + dz * rz;
    const df = dx * fx + dz * fz;
    const penL = 1.95 - Math.abs(dl);
    const penF = 4.25 - Math.abs(df);
    if (penL > 0 && penF > 0) {
      if (penL < penF) {
        const sx = (Math.sign(dl) || 1) * (penL + 0.12);
        this.x += rx * sx;
        this.z += rz * sx;
      } else {
        const sf = (Math.sign(df) || 1) * (penF + 0.12);
        this.x += fx * sf;
        this.z += fz * sf;
      }
    }

    const speedAbs = Math.abs(this.speed);
    this.speed *= headOn ? 0.22 : 0.5;
    if (car && typeof car.speed === 'number') {
      car.speed *= headOn ? 0.25 : 0.7;
      car.hit = 0.6;
    }
    this.invuln = 1.2;
    this.wobble = (Math.random() < 0.5 ? -1 : 1) * (headOn ? 0.35 : (speedAbs > 10 ? 0.22 : 0.12));
    if (onCrash) onCrash();
  }

  update(dt, ctx) {
    const { input, road, theme, traffic, settings, onCrash } = ctx;
    const keys = input.keys || input;
    const p = this;
    const prevSpeed = p.speed;

    const throttle = keys.up, brake = keys.down, hand = keys.hand;
    const steerIn = typeof input.steer === 'number'
      ? clamp(input.steer, -1, 1)
      : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const absSpeed = Math.abs(p.speed);
    const surface = p.roadPoint && road.plan && road.plan.surfaceAt ? road.plan.surfaceAt(p.roadPoint.s) : null;
    const surfaceActive = !!(surface && !p.offroad);
    const roughness = surfaceActive ? (surface.roughness || 0) : 0;
    p.surface = surface;
    const shakeTarget = roughness * clamp(absSpeed / 15, 0, 1);
    p.roadShake = (p.roadShake || 0) + (shakeTarget - (p.roadShake || 0)) * Math.min(1, dt * 5);

    p.steer += (steerIn - p.steer) * Math.min(1, dt * (steerIn !== 0 ? 6.5 : 8.5));

    let accel = 0;
    if (throttle) accel += 15 - 9 * clamp(p.speed / PLAYER.MAX_SPEED, 0, 1);
    if (brake) {
      if (p.speed > 0.4) accel -= 27;
      else if (p.speed > -PLAYER.REVERSE_SPEED) accel -= 8;
    }
    if (!throttle && !brake) accel -= Math.sign(p.speed) * (0.7 + absSpeed * 0.5);
    // по полю/снегу едем чуть тяжелее, но машину не останавливаем и не ограничиваем стеной
    if (p.offroad) accel -= Math.sign(p.speed) * (0.55 + absSpeed * 0.16);
    if (surfaceActive && roughness > 0) {
      accel -= Math.sign(p.speed) * (1.2 + absSpeed * 0.11) * roughness;
    }

    // уклон вдоль курса машины
    const rp0 = p.roadPoint;
    const slopeAlong = rp0.slope * Math.cos(angleDiff(p.a, rp0.a));
    accel -= 9.8 * 0.5 * slopeAlong;

    p.speed += accel * dt;
    if (hand) p.speed = moveToward(p.speed, 0, 26 * dt);
    const speedLimit = PLAYER.MAX_SPEED * (surfaceActive && surface.speedFactor ? surface.speedFactor : 1);
    if (p.speed > speedLimit) p.speed = moveToward(p.speed, speedLimit, 12 * dt);
    p.speed = clamp(p.speed, -PLAYER.REVERSE_SPEED, PLAYER.MAX_SPEED);

    // руль: чем выше скорость — тем плавнее поворот
    const dirSign = p.speed >= 0 ? 1 : -1;
    const grip = Math.min(1, Math.abs(p.speed) / 3.5) * (surfaceActive && surface.grip ? surface.grip : 1);
    let yaw = p.steer * (0.95 / (1 + Math.abs(p.speed) * 0.042)) * grip * settings.sensitivity * dirSign;
    if (hand && Math.abs(p.speed) > 5) yaw *= 1.5;
    p.a += yaw * dt;
    if (surfaceActive && roughness > 0) {
      const vibration = Math.sin(p.time * 41 + p.roadPoint.s * 0.73)
        * roughness * clamp(Math.abs(p.speed) / 18, 0, 1) * 0.035;
      p.a += vibration * dt;
    }
    if (Math.abs(p.wobble) > 0.01) {
      p.a += p.wobble * dt * 1.8;
      p.wobble *= Math.exp(-dt * 3.0);
    }

    p.x += Math.sin(p.a) * p.speed * dt;
    p.z -= Math.cos(p.a) * p.speed * dt;

    // положение относительно дороги
    const rp = road.locateOnRoad(p.x, p.z, p.hintIdx);
    p.roadPoint = rp;
    p.hintIdx = rp.idx;
    const half = road.plan ? road.plan.halfAt(rp.s) : ROAD.HALF;
    p.offroad = Math.abs(rp.lat) > half - 0.45;
    p.surface = road.plan && road.plan.surfaceAt ? road.plan.surfaceAt(rp.s) : null;
    if (rp.s < 1.5 && p.speed < 0) p.speed = 0;

    const hazard = !p.offroad && road.plan && road.plan.hazardAt
      ? road.plan.hazardAt(rp.s, rp.lat)
      : null;
    if (hazard && p.lastHazardId !== hazard.id) {
      p.lastHazardId = hazard.id;
      const impact = clamp(Math.abs(p.speed) / 24, 0.15, 1) * hazard.strength;
      if (p.speed > 0) p.speed = Math.max(0, p.speed - (1.2 + impact * 3.4));
      p.wobble += (hazard.lat > rp.lat ? -1 : 1) * impact * 0.16;
      p.roadShake = Math.max(p.roadShake || 0, impact);
    } else if (!hazard) {
      p.lastHazardId = null;
    }

    // --- Опора: жёсткий замер высоты под центром и под передней/задней осью ---
    // Раньше было p.y += (groundY - p.y) * dt*9 — лаг ~0.11 с, машина
    // «всплывала» на уклонах/буграх как на подушке. Теперь ставим сразу.
    const fxh = Math.sin(p.a), fzh = -Math.cos(p.a);
    const hC = this.groundHeightAt(road, theme, p.x, p.z, p.hintIdx);
    const hF = this.groundHeightAt(road, theme, p.x + fxh * AXLE_HALF, p.z + fzh * AXLE_HALF, p.hintIdx);
    const hR = this.groundHeightAt(road, theme, p.x - fxh * AXLE_HALF, p.z - fzh * AXLE_HALF, p.hintIdx);
    p.y = hC;
    p.groundPitch = Math.atan2(hF - hR, AXLE_HALF * 2);

    // столкновения с транспортом: всегда включены, с отскоком и короткой неуязвимостью
    if (p.invuln <= 0) {
      const fx = Math.sin(p.a), fz = -Math.cos(p.a);
      const rx = Math.cos(p.a), rz = Math.sin(p.a);
      const hit = traffic.findCollision(p.x, p.z, fx, fz, rx, rz);
      if (hit) p.crash(hit, onCrash);
    }

    p.invuln = Math.max(0, p.invuln - dt);
    p.dist = Math.max(p.dist, rp.s - p.startS);
    p.time += dt;

    const accelReal = clamp((p.speed - prevSpeed) / Math.max(dt, 0.001), -30, 20);
    p.updateMesh(dt, accelReal, !!ctx.firstPerson);
  }

  updateMesh(dt, accelReal, firstPerson = false) {
    const p = this;

    p.group.position.set(p.x, p.y - 0.02, p.z);
    p.group.rotation.y = -p.a;
    // наклон всей машины по рельефу под осями (а не только по уклону оси дороги)
    p.group.rotation.x = p.groundPitch;

    // в виде из салона кузов не мигает при неуязвимости (иначе пропадает руль)
    const blink = p.invuln > 0 && (Math.floor(p.invuln * 14) % 2 === 0);
    p.group.visible = firstPerson ? true : !blink;

    const speedN = Math.min(1, Math.abs(p.speed) / PLAYER.MAX_SPEED);

    // Крен наружу поворота: руль вправо (steer>0) → правый борт вверх.
    const rollTarget = p.steer * 0.075 * speedN * speedN;
    p.roll += (rollTarget - p.roll) * Math.min(1, dt * 6);

    // Тангаж: разгон → нос вверх, торможение → нос вниз
    const pitchTarget = clamp(accelReal * 0.0032, -0.055, 0.055);
    p.pitch += (pitchTarget - p.pitch) * Math.min(1, dt * 5);

    // Лёгкая просадка кузова (heave) на резких разгонах/торможениях
    const heaveTarget = clamp(-accelReal * 0.0008, -0.02, 0.018)
      + Math.sin(p.time * 47) * (p.roadShake || 0) * 0.012;
    p.heave += (heaveTarget - p.heave) * Math.min(1, dt * 6);

    const ud = p.group.userData;
    ud.body.rotation.z = p.roll;
    ud.body.rotation.x = p.pitch;
    // Крен/тангаж — вокруг центра крена (0.45 м), а не вокруг точки на асфальте:
    // компенсируем смещение, чтобы кузов не «сползал» с колёс
    ud.body.position.set(
      BODY_PIVOT_Y * Math.sin(p.roll),
      p.heave,
      -BODY_PIVOT_Y * Math.sin(p.pitch)
    );

    p.wheelSpin -= p.speed * dt / 0.36;
    for (const w of ud.wheels) w.rotation.x = p.wheelSpin;
    // ИСПРАВЛЕНО: локальный «перед» = -Z, +rotation.y уводит -Z влево,
    // а steer>0 = «руль вправо» → нужен минус.
    for (const w of ud.front) w.rotation.y = -p.steer * 0.42;
    if (ud.steeringWheel) ud.steeringWheel.rotation.z = -p.steer * 2.25;
  }
}