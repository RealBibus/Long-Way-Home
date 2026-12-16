// Менеджер чанков: строит дорогу впереди, убирает позади, переживает смену сцены.
import { ROAD, CHUNK_LEN } from '../config.js';
import { buildChunk } from './chunkBuilder.js';

export class World {
  constructor(scene, road, mats) {
    this.scene = scene;
    this.road = road;
    this.mats = mats;
    this.chunks = new Map(); // индекс чанка -> чанк
    this.theme = null;
    this.treeGeo = null;
  }

  setTheme(theme, treeGeo) {
    this.theme = theme;
    this.treeGeo = treeGeo;
  }

  ensure(focusS) {
    const road = this.road;
    road.ensureNodes(focusS + ROAD.VIEW_AHEAD + 100);

    const first = Math.max(0, Math.floor((focusS - ROAD.VIEW_BEHIND) / CHUNK_LEN));
    const last = Math.floor((focusS + ROAD.VIEW_AHEAD) / CHUNK_LEN);

    for (const ci of [...this.chunks.keys()]) {
      if (ci < first || ci > last) this.removeChunk(ci);
    }
    for (let ci = first; ci <= last; ci++) {
      if (this.chunks.has(ci)) continue;
      const ch = buildChunk(ci, road, this.theme, this.mats, this.treeGeo);
      if (!ch) continue;
      this.chunks.set(ci, ch);
      this.scene.add(ch.group);
    }
  }

  removeChunk(ci) {
    const ch = this.chunks.get(ci);
    if (!ch) return;
    this.scene.remove(ch.group);
    // инстансы держат собственные буферы (матрицы) — освобождаем их,
    // общие геометрии материалов не трогаем
    ch.group.traverse(o => {
      if (o.isInstancedMesh && typeof o.dispose === 'function') o.dispose();
    });
    for (const g of ch.geos) g.dispose();
    this.chunks.delete(ci);
  }

  rebuild(focusS) {
    for (const ci of [...this.chunks.keys()]) this.removeChunk(ci);
    this.ensure(focusS);
  }

  clear() {
    for (const ci of [...this.chunks.keys()]) this.removeChunk(ci);
  }

  forEachLamp(cb) {
    for (const ch of this.chunks.values()) {
      for (const lp of ch.lamps) cb(lp);
    }
  }
}
