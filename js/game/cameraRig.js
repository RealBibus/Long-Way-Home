// Камеры: погоня за игроком (фиксированная дистанция, без «отъезда» на скорости),
// вид из салона (первое лицо) и кинематографичная камера для меню.
//
// Важно: позиция камеры погони считается ОТ позиции машины в её системе координат,
// поэтому дистанция не зависит от скорости. Сглаживается только угол поворота
// камеры (camYaw) и боковое смещение от руля — они не меняют дальность.
// Зажатая ЛКМ (mouseLook) добавляет обзор по кругу, не меняя дистанцию.
import * as THREE from 'three';
import { angleDiff } from '../core/utils.js';

const fA = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };
const fB = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };
const _eye = new THREE.Vector3();
const _target = new THREE.Vector3();

export class CameraRig {
  constructor(camera) {
    this.camera = camera;

    // фиксированные параметры погони — не зависят от скорости
    this.chaseDist = 8.4;
    this.chaseHeight = 3.05;
    this.lookAhead = 13;
    this.lookHeight = 1.55;
    this.chaseFov = 62;
    this.attractFov = 57;
    this.yawFollow = 4.2;

    // вид из салона: место водителя (локальные координаты машины)
    // и небольшой наклон взгляда вниз, чтобы крыша не съедала пол-экрана
    this.firstPos = { x: -0.36, y: 1.4, z: 0.42 };
    this.firstFov = 66;
    this.firstPitchBias = -0.05;

    this.init = false;
    this.camYaw = 0;
    this.side = 0;
    this.roll = 0;
    this.attractS = 130;
  }

  resetAttract(s) {
    this.attractS = Math.max(20, s);
    this.init = false;
    this.roll = 0;
  }

  setFov(fov) {
    if (Math.abs(this.camera.fov - fov) > 0.001) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  updateChase(dt, player, settings, snap = false, look = null) {
    const p = player;
    const speedN = Math.min(1, Math.abs(p.speed) / 52);

    if (snap || !this.init) {
      this.camYaw = p.a;
      this.side = p.steer * 0.3;
      this.roll = 0;
      this.init = true;
    } else {
      // плавно доворачиваем камеру за машиной; дистанция при этом не меняется
      this.camYaw += angleDiff(p.a, this.camYaw) * (1 - Math.exp(-dt * this.yawFollow));
      this.side += (p.steer * 0.3 - this.side) * (1 - Math.exp(-dt * 6));
    }
    // обзор зажатой ЛКМ: камера вращается вокруг машины на той же дистанции
    const lookYaw = look ? look.yaw : 0;
    const lookPitch = look ? look.pitch : 0;
    const yaw = this.camYaw + lookYaw;
    const fx = Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = Math.cos(yaw), rz = Math.sin(yaw);

    const cam = this.camera;
    const lat = this.side;
    cam.position.set(
      p.x - fx * this.chaseDist + rx * lat,
      p.y + this.chaseHeight + lookPitch * 4.2,
      p.z - fz * this.chaseDist + rz * lat
    );

    const lx = p.x + fx * this.lookAhead;
    const ly = p.y + this.lookHeight - lookPitch * 1.5;
    const lz = p.z + fz * this.lookAhead;
    cam.lookAt(lx, ly, lz);

    this.roll += ((-p.steer * 0.024 * speedN) - this.roll) * Math.min(1, dt * 4);
    cam.rotateZ(this.roll);

    this.setFov(this.chaseFov);
  }

  // Вид от первого лица: камера сидит в салоне машины игрока.
  updateFirst(dt, player, settings, look = null) {
    const p = player;
    const speedN = Math.min(1, Math.abs(p.speed) / 52);
    p.group.updateMatrixWorld(true);

    _eye.set(this.firstPos.x, this.firstPos.y, this.firstPos.z);
    p.group.localToWorld(_eye);

    const rp = p.roadPoint;
    const slopeAlong = rp ? rp.slope * Math.cos(angleDiff(p.a, rp.a)) : 0;
    const basePitch = Math.atan(slopeAlong) + this.firstPitchBias;
    const yaw = p.a + (look ? look.yaw : 0);
    const pitch = basePitch + (look ? look.pitch : 0);
    const cp = Math.cos(pitch);
    const dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;

    const cam = this.camera;
    cam.position.set(_eye.x, _eye.y, _eye.z);
    _target.set(_eye.x + dx * 12, _eye.y + dy * 12, _eye.z + dz * 12);
    cam.lookAt(_target);

    // лёгкий крен вместе с кузовом
    const targetRoll = p.roll || 0;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 8);
    cam.rotateZ(this.roll);

    this.setFov(this.firstFov);
    this.init = true;
    this.camYaw = p.a;
  }

  updateAttract(dt, time, road) {
    this.attractS += dt * 6.5;
    const f = road.frameAtS(this.attractS, fA);
    const sway = Math.sin(time * 0.21) * 0.45;
    const cam = this.camera;
    cam.position.set(
      f.cx + f.rx * sway,
      f.cy + 2.65 + Math.sin(time * 0.33) * 0.12,
      f.cz + f.rz * sway
    );
    const f2 = road.frameAtS(this.attractS + 36, fB);
    const lookLat = Math.sin(time * 0.17) * 1.6;
    cam.lookAt(
      f2.cx + f2.rx * lookLat,
      f2.cy + 1.3 + Math.sin(time * 0.27) * 0.2,
      f2.cz + f2.rz * lookLat
    );

    this.roll += ((Math.sin(time * 0.22) * 0.014) - this.roll) * Math.min(1, dt * 2);
    cam.rotateZ(this.roll);
    this.setFov(this.attractFov);
    this.init = false;
  }
}
