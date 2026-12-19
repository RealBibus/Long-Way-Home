// Автопилот: следует за осевой дорогой, выбирает свободную полосу и
// заранее снижает скорость перед поворотами и медленным транспортом.
// Модуль не зависит от Three.js и получает только состояние игрока и трафика.
import { clamp, angleDiff } from '../core/utils.js';

const fA = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };
const fB = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };

function nearest(values, value) {
  let best = values[0];
  for (const item of values) {
    if (Math.abs(item - value) < Math.abs(best - value)) best = item;
  }
  return best;
}

export class Autopilot {
  constructor() {
    this.enabled = false;
    this.lane = null;
    this.targetSpeed = 0;
    this.clearance = Infinity;
  }

  reset() {
    this.enabled = false;
    this.lane = null;
    this.targetSpeed = 0;
    this.clearance = Infinity;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) this.lane = null;
    return this.enabled;
  }

  // Насколько далеко впереди свободна полоса. Встречные машины учитываем
  // только когда они реально оказались в нашей полосе (например, при обгоне).
  laneClearance(traffic, s, lane) {
    let clearance = 100;
    const cars = traffic && Array.isArray(traffic.cars) ? traffic.cars : [];
    for (const car of cars) {
      const ds = car.s - s;
      const sameLane = Math.abs(car.lane - lane) < 2.25;
      if (!sameLane) continue;
      if (car.dir === 1) {
        if (ds < -8 || ds > 90) continue;
        clearance = Math.min(clearance, Math.max(0, ds - 5));
      } else if (Math.abs(ds) < 42) {
        clearance = Math.min(clearance, Math.max(0, Math.abs(ds) - 9));
      }
    }
    return clearance;
  }

  update(player, road, traffic, dt) {
    const rp = player.roadPoint || road.locateOnRoad(player.x, player.z, player.hintIdx);
    if (!rp) {
      return { up: false, down: true, left: false, right: false, hand: false, steer: 0 };
    }

    const speed = Math.max(0, player.speed);
    const lookAhead = clamp(18 + speed * 1.1, 20, 72);
    road.ensureNodes(rp.s + lookAhead + 100);

    const currentLanes = road.plan ? road.plan.lanesFor(1, rp.s) : [1.95];
    const aheadLanes = road.plan ? road.plan.lanesFor(1, rp.s + lookAhead) : currentLanes;
    const currentSection = road.plan ? road.plan.sectionAt(rp.s) : null;
    const aheadSection = road.plan ? road.plan.sectionAt(rp.s + lookAhead) : null;
    const changingSection = !!(currentSection && aheadSection && currentSection.index !== aheadSection.index);
    const candidates = [...new Set([...currentLanes, ...aheadLanes])].filter(lane => lane > 0);
    if (!candidates.length) candidates.push(1.95);

    if (this.lane === null || Math.abs(this.lane - rp.lat) > 14) {
      this.lane = nearest(candidates, rp.lat);
    }

    // Выбираем полосу с большим запасом, слегка поощряя текущую, чтобы
    // автопилот не дёргал руль без необходимости.
    let targetLane = candidates[0];
    let bestScore = -Infinity;
    let bestClearance = Infinity;
    for (const lane of candidates) {
      const clearance = this.laneClearance(traffic, rp.s, lane);
      const score = clearance - Math.abs(lane - rp.lat) * 0.35
        + (Math.abs(lane - this.lane) < 0.2 && !changingSection ? 7 : 0)
        - (changingSection && !aheadLanes.includes(lane) ? 25 : 0);
      if (score > bestScore) {
        bestScore = score;
        targetLane = lane;
        bestClearance = clearance;
      }
    }
    this.clearance = bestClearance;
    const laneStep = Math.max(0.01, dt * 2.8);
    this.lane += clamp(targetLane - this.lane, -laneStep, laneStep);
    const laneError = this.lane - rp.lat;

    // Скорость ограничивается curvature впереди, а не только текущим поворотом.
    const f0 = road.frameAtS(rp.s + 10, fA);
    const f1 = road.frameAtS(rp.s + 45, fB);
    const curvature = Math.abs(angleDiff(f1.a, f0.a)) / 35;
    let targetSpeed = clamp(39 - curvature * 2300, 15, 39);
    const section = road.plan ? road.plan.sectionAt(rp.s).type : null;
    if (section && section.broken) targetSpeed = Math.min(targetSpeed, section.gravel ? 20 : 24);
    else if (section && section.mountain) targetSpeed = Math.min(targetSpeed, 28);
    if (player.offroad) targetSpeed = Math.min(targetSpeed, 12);
    if (changingSection || Math.abs(laneError) > 0.65) targetSpeed = Math.min(targetSpeed, 18);
    if (bestClearance < 42) targetSpeed = Math.min(targetSpeed, Math.max(4, bestClearance * 0.65));
    if (bestClearance < 10) targetSpeed = 4;
    this.targetSpeed = targetSpeed;

    // Целью является точка на выбранной полосе впереди; аналоговый руль
    // даёт плавное движение, а не переключение между крайними положениями.
    const steerAhead = clamp(14 + speed * 0.65, 16, 48);
    const target = road.frameAtS(rp.s + steerAhead, fA);
    const tx = target.cx + target.rx * this.lane;
    const tz = target.cz + target.rz * this.lane;
    const desired = Math.atan2(tx - player.x, -(tz - player.z));
    const error = angleDiff(desired, player.a);
    const steer = clamp(error * 3.1 + clamp(laneError * 0.16, -0.35, 0.35), -1, 1);

    return {
      up: player.speed < targetSpeed - 0.45,
      down: player.speed > targetSpeed + 1.4 || bestClearance < 7,
      left: steer < -0.06,
      right: steer > 0.06,
      hand: false,
      steer
    };
  }
}
