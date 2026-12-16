// Машины других игроков в онлайн-заезде: плавно догоняют присланные позиции.
import * as THREE from 'three';
import { buildCar } from './carModel.js';
import { ONLINE } from '../config.js';
import { angleDiff } from '../core/utils.js';

const fTmp = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };

export class RemotePlayers {
  constructor(scene, road) {
    this.road = road;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.map = new Map();
    this.active = false;
  }

  setActive(on) {
    this.active = on;
    this.group.visible = on;
  }

  syncMembers(members, selfId) {
    const wanted = new Set();
    for (const m of members || []) {
      if (m.id === selfId) continue;
      wanted.add(m.id);
      if (this.map.has(m.id)) continue;
      const color = ONLINE.COLORS[(m.colorIdx | 0) % ONLINE.COLORS.length];
      const group = buildCar(color, false);
      group.visible = false;
      this.group.add(group);
      const ud = group.userData;
      this.map.set(m.id, {
        id: m.id, group,
        wheels: ud.wheels, front: ud.front,
        cur: null, target: null,
        speed: 0, steer: 0, wheelSpin: 0
      });
    }
    for (const [id, r] of [...this.map]) {
      if (!wanted.has(id)) {
        this.group.remove(r.group);
        this.map.delete(id);
      }
    }
  }

  applyStates(players, selfId) {
    for (const p of players || []) {
      if (p.id === selfId) continue;
      const r = this.map.get(p.id);
      if (!r) continue;
      if (!r.cur) {
        r.cur = { x: p.x, y: p.y, z: p.z, a: p.a, s: p.s };
        r.group.position.set(p.x, p.y - 0.02, p.z);
        r.group.rotation.y = -p.a;
        r.group.visible = true;
      } else {
        // телепорт (рестарт/возврат на дорогу) — без плавного переезда через полкарты
        const dx = p.x - r.cur.x, dz = p.z - r.cur.z;
        if (dx * dx + dz * dz > 30 * 30) {
          r.cur.x = p.x; r.cur.y = p.y; r.cur.z = p.z; r.cur.a = p.a;
        }
      }
      r.target = { x: p.x, y: p.y, z: p.z, a: p.a, s: p.s };
      r.speed = p.speed || 0;
      r.steer = p.steer || 0;
    }
  }

  update(dt) {
    if (!this.active) return;
    const alpha = dt > 0 ? 1 - Math.exp(-dt * 14) : 0;
    for (const r of this.map.values()) {
      const t = r.target;
      if (!t || !r.cur) { r.group.visible = false; continue; }
      r.group.visible = true;
      const c = r.cur;
      c.x += (t.x - c.x) * alpha;
      c.y += (t.y - c.y) * alpha;
      c.z += (t.z - c.z) * alpha;
      c.a += angleDiff(t.a, c.a) * alpha;
      c.s += (t.s - c.s) * alpha;

      r.group.position.set(c.x, c.y - 0.02, c.z);
      r.group.rotation.y = -c.a;
      const f = this.road.frameAtS(t.s, fTmp);
      r.group.rotation.x = Math.atan(f.slope);

      r.wheelSpin -= r.speed * dt / 0.36;
      for (const w of r.wheels) w.rotation.x = r.wheelSpin;
      for (const w of r.front) w.rotation.y = r.steer * 0.42;
    }
  }

  clear() {
    for (const r of this.map.values()) this.group.remove(r.group);
    this.map.clear();
  }
}
