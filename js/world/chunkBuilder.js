// Сборка одного чанка мира: асфальт, обочина, рельеф, разметка-ленты,
// ямы/трещины разбитой дороги, фонари (инстансы + один Points для ореолов), ели.
// Все координаты — мировые; типы дорог и ширина берутся из road.plan.
import * as THREE from 'three';
import { ROAD } from '../config.js';
import { mulberry32, lerp, clamp } from '../core/utils.js';
import { terrainRel, terrainNoise } from './terrain.js';

const fA = { cx: 0, cy: 0, cz: 0, a: 0, slope: 0, rx: 1, rz: 0 };

const MARK_Y = 0.055;
const WHITE = [0.82, 0.84, 0.86];
const AMBER = [0.92, 0.62, 0.18];
const CRACK = [0.025, 0.027, 0.032];
const POT = [0.012, 0.014, 0.018];
const POT_RIM = [0.16, 0.13, 0.09];

// общие геометрии фонарей (не освобождаются при выгрузке чанков)
const lampPoleGeo = new THREE.CylinderGeometry(0.085, 0.13, 6.4, 8).translate(0, 3.2, 0);
const lampArmGeo = new THREE.BoxGeometry(3.4, 0.08, 0.08);
const lampHeadGeo = new THREE.BoxGeometry(0.52, 0.1, 0.24);
const LAMP_ARM_DROP = 3.25; // на сколько кронштейн выносит плафон к дороге

// Дорожные столбики по обочинам (инстансы на чанк)
const postGeo = new THREE.CylinderGeometry(0.055, 0.075, 0.95, 6).translate(0, 0.475, 0);
const postCapGeo = new THREE.BoxGeometry(0.13, 0.11, 0.045);
const postMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.8, metalness: 0.05 });
const postCapMat = new THREE.MeshBasicMaterial({ color: 0xe8a24a });

// Общие геометрии случайных дорожных объектов. Они не освобождаются
// при выгрузке чанка, как и геометрии фонарей и столбиков.
const guardRailGeo = new THREE.BoxGeometry(0.12, 0.28, 4.6);
const guardPostGeo = new THREE.BoxGeometry(0.12, 0.85, 0.12).translate(0, 0.425, 0);
const guardMat = new THREE.MeshStandardMaterial({ color: 0x8b9294, roughness: 0.55, metalness: 0.65 });
const coneGeo = new THREE.ConeGeometry(0.23, 0.68, 8).translate(0, 0.34, 0);
const coneStripeGeo = new THREE.CylinderGeometry(0.145, 0.18, 0.12, 8).translate(0, 0.36, 0);
const coneMat = new THREE.MeshStandardMaterial({ color: 0xe56f28, roughness: 0.75 });
const coneStripeMat = new THREE.MeshBasicMaterial({ color: 0xf2e5c9 });
const signPoleGeo = new THREE.CylinderGeometry(0.045, 0.06, 2.5, 6).translate(0, 1.25, 0);
const signBoardGeo = new THREE.BoxGeometry(1.25, 0.68, 0.08);
const signPoleMat = new THREE.MeshStandardMaterial({ color: 0x555b5c, roughness: 0.7, metalness: 0.4 });
const signBoardMat = new THREE.MeshStandardMaterial({ color: 0xd99a45, roughness: 0.65, emissive: 0x2b1605, emissiveIntensity: 0.25 });

function hash01Raw(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function scaled(col, k) {
  return [col[0] * k, col[1] * k, col[2] * k];
}

export function buildChunk(ci, road, theme, mats, treeGeo) {
  const { CHUNK_NODES } = ROAD;
  const nodes = road.nodes;
  const plan = road.plan;
  const seed = road.seed || 1;
  // Все элементы обочины зависят от сида трассы, а не только от номера чанка.
  const hash01 = n => hash01Raw(n + (seed % 100000) * 0.731);
  const startIdx = ci * CHUNK_NODES;
  const endIdx = startIdx + CHUNK_NODES;
  if (endIdx >= nodes.length) return null;

  const startS = nodes[startIdx].s;
  const endS = nodes[endIdx].s;
  const rows = CHUNK_NODES + 1;
  const group = new THREE.Group();
  const geos = [];
  const lamps = [];

  const halfAt = s => plan.halfAt(s);
  const typeAt = s => plan.sectionAt(s).type;
  const kindAt = s => (typeAt(s).broken ? 1 : 0);

  /* ---------- асфальт (отдельно обычный и разбитый) ---------- */
  for (const kind of [0, 1]) {
    const p = [], uv = [], idx = [];
    for (let j = 0; j < CHUNK_NODES; j++) {
      const sA = nodes[startIdx + j].s;
      const sB = nodes[startIdx + j + 1].s;
      if (sB <= startS || sA >= endS) continue;
      if (kindAt((sA + sB) * 0.5) !== kind) continue;
      const base = p.length / 3;
      for (let k = 0; k < 2; k++) {
        const n = nodes[startIdx + j + k];
        const s = clamp(n.s, startS, endS);
        const half = halfAt(s);
        const rx = Math.cos(n.a), rz = Math.sin(n.a);
        for (const side of [-1, 1]) {
          const lat = side * half;
          // UV тянется ровно по фактической ширине асфальта:
          // край текстуры всегда совпадает с краем дороги.
          p.push(n.x + rx * lat, n.y + 0.02, n.z + rz * lat);
          uv.push((lat + half) / (2 * half), s / 18);
        }
      }
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    if (!idx.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, kind === 0 ? mats.roadMat : mats.roadBrokenMat);
    mesh.receiveShadow = true;
    group.add(mesh);
    geos.push(geo);
  }

  /* ---------- обочина: узкая полоса гравия/снега между асфальтом и полем ---------- */
  {
    const p = [], c = [], idx = [];
    const pal = theme.terrain.palette;
    const baseCol = pal[0];
    for (let j = 0; j < CHUNK_NODES; j++) {
      const sA = nodes[startIdx + j].s;
      const sB = nodes[startIdx + j + 1].s;
      if (sB <= startS || sA >= endS) continue;
      const type = typeAt((sA + sB) * 0.5);
      const outer = type.broken ? 0.68 : (type.id === 'highway' ? 0.55 : 0.48);
      const inner = -0.08;
      const base = p.length / 3;
      for (let k = 0; k < 2; k++) {
        const n = nodes[startIdx + j + k];
        const s = clamp(n.s, startS, endS);
        const half = halfAt(s);
        const rx = Math.cos(n.a), rz = Math.sin(n.a);
        for (const side of [-1, 1]) {
          for (const d of [inner, outer]) {
            const lat = side * (half + d);
            p.push(n.x + rx * lat, n.y + 0.026, n.z + rz * lat);
            const mix = d < 0 ? 0.18 : 0.62;
            const shade = 0.78 + 0.22 * hash01(s * 0.17 + side * 3.1);
            c.push(
              baseCol[0] * mix * shade,
              baseCol[1] * mix * shade,
              baseCol[2] * mix * shade
            );
          }
        }
      }
      // стороны: для каждой стороны отдельный квад
      for (let side = 0; side < 2; side++) {
        const a = base + side * 4;
        if (side === 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    if (idx.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mats.shoulderMat);
      mesh.receiveShadow = true;
      group.add(mesh);
      geos.push(geo);
    }
  }

  /* ---------- рельеф по обе стороны ---------- */
  {
    const profile = theme.terrain.profile;
    const pal = theme.terrain.palette;
    const A = pal[0], B = pal[1];
    const C = profile.length;
    const p = [], col = [], idx = [];

    for (const side of [-1, 1]) {
      const base = p.length / 3;
      for (let j = 0; j < rows; j++) {
        const n = nodes[startIdx + j];
        const rx = Math.cos(n.a), rz = Math.sin(n.a);
        const half = halfAt(n.s);
        for (let k = 0; k < C; k++) {
          const d = profile[k][0];
          const h = terrainRel(theme, n.s, side, d);
          const lat = side * (half + d);
          p.push(n.x + rx * lat, n.y + h, n.z + rz * lat);

          const tn = terrainNoise(n.s, side, d);
          const mix = clamp(0.5 + 0.5 * tn, 0, 1);
          const shade = 1 - theme.terrain.shadeAmp * 0.5
            + theme.terrain.shadeAmp * (0.5 + 0.5 * Math.sin(n.s * 0.05 + side * 1.9 + k * 0.7));
          col.push(lerp(A[0], B[0], mix) * shade, lerp(A[1], B[1], mix) * shade, lerp(A[2], B[2], mix) * shade);
        }
      }
      for (let j = 0; j < CHUNK_NODES; j++) {
        for (let k = 0; k < C - 1; k++) {
          const i0 = base + j * C + k;
          const i1 = i0 + 1;
          const i2 = base + (j + 1) * C + k;
          const i3 = i2 + 1;
          if (side > 0) idx.push(i0, i1, i2, i1, i3, i2);
          else idx.push(i0, i2, i1, i1, i2, i3);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats.terrainMat);
    mesh.receiveShadow = true;
    group.add(mesh);
    geos.push(geo);
  }

  /* ---------- разметка: ленты, повторяющие изгибы дороги ---------- */
  {
    const p = [], c = [], idx = [];

    const ribbon = (s0, s1, latA, latB, col, step = 2) => {
      s0 = Math.max(startS, s0); s1 = Math.min(endS, s1);
      if (s1 - s0 < 0.06) return;
      const n = Math.max(1, Math.ceil((s1 - s0) / step));
      const base = p.length / 3;
      for (let i = 0; i <= n; i++) {
        const s = s0 + (s1 - s0) * i / n;
        road.frameAtS(s, fA);
        let la = typeof latA === 'function' ? latA(s) : latA;
        let lb = typeof latB === 'function' ? latB(s) : latB;
        if (la > lb) { const t = la; la = lb; lb = t; }
        p.push(fA.cx + fA.rx * la, fA.cy + MARK_Y, fA.cz + fA.rz * la);
        p.push(fA.cx + fA.rx * lb, fA.cy + MARK_Y, fA.cz + fA.rz * lb);
        c.push(col[0], col[1], col[2], col[0], col[1], col[2]);
      }
      for (let i = 0; i < n; i++) {
        const a = base + i * 2, b = a + 1, cc = a + 2, d = a + 3;
        idx.push(a, b, cc, b, d, cc);
      }
    };

    const edgeLat = (side, off = 0) => s => side * (halfAt(s) - 0.32 + off);
    const edgeW = 0.075;

    // Сплошные/краевые линии по участкам. Режем по узлам, но внутри узла
    // шаг 2 м — лента плавно следует за поворотом и не «слезает» с асфальта.
    for (let j = 0; j < CHUNK_NODES; j++) {
      const s0 = nodes[startIdx + j].s;
      const s1 = nodes[startIdx + j + 1].s;
      if (s1 <= startS || s0 >= endS) continue;
      const type = typeAt(s0 + 0.01);
      const a0 = Math.max(startS, s0), a1 = Math.min(endS, s1);
      if (a1 - a0 < 0.1) continue;

      if (type.center === 'double') {
        // двойная сплошная жёлтая по центру шоссе
        ribbon(a0, a1, 0.075, 0.195, AMBER, 2);
        ribbon(a0, a1, -0.195, -0.075, AMBER, 2);
      }

      for (const side of [-1, 1]) {
        if (!type.broken && !type.narrow) {
          ribbon(a0, a1, edgeLat(side, -edgeW), edgeLat(side, edgeW), WHITE, 2);
        } else {
          // разбитая/узкая дорога: краевая разметка стёрта клочьями
          const h = hash01(startIdx * 1.31 + j * 7.17 + side * 3.9 + 5.1);
          if (h < (type.narrow ? 0.42 : 0.3)) continue;
          const br = (type.narrow ? 0.36 : 0.46) + 0.34 * hash01(j * 2.33 + side * 1.7 + ci * 5.3);
          const frac = 0.35 + 0.5 * hash01(j * 4.71 + side * 2.1);
          const a = a0 + (a1 - a0) * (1 - frac) * 0.5;
          const b = a1 - (a1 - a0) * (1 - frac) * 0.5;
          ribbon(a, b, edgeLat(side, -0.06), edgeLat(side, 0.06), scaled(WHITE, br), 2);
        }
      }
    }

    // прерывистые линии: осевая на двухполосной, делители полос на шоссе
    const period = ROAD.DASH_PERIOD;
    const dashLen = ROAD.DASH_LEN;
    const k0 = Math.floor(startS / period) - 1;
    const k1 = Math.floor(endS / period) + 1;
    for (let k = k0; k <= k1; k++) {
      const d0 = k * period;
      const d1 = d0 + dashLen;
      if (d1 <= startS || d0 >= endS) continue;
      const sm = (d0 + d1) * 0.5;
      const type = typeAt(sm);
      const a0 = Math.max(startS, d0), a1 = Math.min(endS, d1);
      if (a1 - a0 < 0.25) continue;

      if (type.center === 'double') {
        // делители полос на шоссе (появляются, когда дорога достаточно широка)
        if (halfAt(a0) >= 5.55 && halfAt(a1) >= 5.55) {
          for (const side of [-1, 1]) {
            const lat = side * 4;
            ribbon(a0, a1, lat - 0.07, lat + 0.07, WHITE, 1);
          }
        }
      } else if (type.center === 'dash') {
        ribbon(a0, a1, -0.07, 0.07, WHITE, 1);
      } else if (type.center === 'worn') {
        // разбитая: редкие, короткие, выцветшие штрихи
        if (hash01(k * 3.73 + 11.4) < 0.38) continue;
        const len = Math.min(a1 - a0, 2.0);
        const st = a0 + hash01(k * 1.17 + 2.9) * Math.max(0, (a1 - a0) - len);
        const br = 0.3 + 0.3 * hash01(k * 5.31 + 1.2);
        ribbon(st, st + len, -0.06, 0.06, scaled(WHITE, br), 1);
      }
    }

    // трещины на разбитых участках — тонкие тёмные ленты
    for (let j = 0; j < CHUNK_NODES; j++) {
      const s0 = nodes[startIdx + j].s, s1 = nodes[startIdx + j + 1].s;
      if (s1 <= startS || s0 >= endS) continue;
      const type = typeAt((s0 + s1) * 0.5);
      if (!type.broken) continue;
      const r = hash01(startIdx * 2.77 + j * 4.13);
      if (r > 0.62) continue;
      const a0 = Math.max(startS, s0 + 0.3), a1 = Math.min(endS, s1 - 0.2);
      if (a1 - a0 < 0.8) continue;
      const baseLat = (hash01(j * 2.1 + ci) - 0.5) * halfAt(s0) * 1.2;
      const drift = (hash01(j * 5.7 + 2.2) - 0.5) * 1.4;
      const lat = s => baseLat + drift * ((s - a0) / Math.max(0.1, a1 - a0));
      ribbon(a0, a1, s => lat(s) - 0.025, s => lat(s) + 0.025, CRACK, 1);
    }

    if (idx.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, mats.markingMat);
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      group.add(mesh);
      geos.push(geo);
    }
  }

  /* ---------- ямы и заплатки на разбитой дороге ---------- */
  {
    const p = [], c = [], idx = [];
    const addDisc = (s, lat, rLat, rLong, col, yOff = 0.035) => {
      const N = 12;
      const base = p.length / 3;
      road.frameAtS(s, fA);
      p.push(fA.cx + fA.rx * lat, fA.cy + yOff, fA.cz + fA.rz * lat);
      c.push(col[0], col[1], col[2]);
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const sl = s + Math.sin(a) * rLong;
        const ll = lat + Math.cos(a) * rLat * (0.82 + 0.18 * Math.sin(a * 3 + s));
        road.frameAtS(sl, fA);
        p.push(fA.cx + fA.rx * ll, fA.cy + yOff, fA.cz + fA.rz * ll);
        c.push(col[0], col[1], col[2]);
      }
      for (let i = 0; i < N; i++) idx.push(base, base + 1 + i, base + 2 + i);
    };

    for (let j = 0; j < CHUNK_NODES; j++) {
      const s0 = nodes[startIdx + j].s, s1 = nodes[startIdx + j + 1].s;
      if (s1 <= startS || s0 >= endS) continue;
      const type = typeAt((s0 + s1) * 0.5);
      if (!type.broken) continue;
      const h = hash01(startIdx * 3.91 + j * 6.37 + 2.4);
      if (h < 0.34) continue;
      const s = s0 + (s1 - s0) * (0.18 + 0.64 * hash01(j * 1.7 + ci));
      const half = halfAt(s);
      const lat = (hash01(j * 8.13 + ci * 2.7) - 0.5) * (half * 1.35);
      const rLat = 0.18 + 0.3 * hash01(j * 2.9 + 4.1);
      const rLong = 0.22 + 0.42 * hash01(j * 5.3 + 1.8);
      addDisc(s, lat, rLat * 1.2, rLong * 1.2, POT_RIM, 0.032);
      addDisc(s, lat, rLat, rLong, POT, 0.036);
    }

    if (idx.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, mats.potholeMat);
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      group.add(mesh);
      geos.push(geo);
    }
  }

  /* ---------- фонари (инстансы: столб, кронштейн, плафон + общий Points ореолов) ---------- */
  {
    const S = ROAD.LAMP_SPACING;
    const k0 = Math.ceil(startS / S);
    const k1 = Math.floor((endS - 0.001) / S);
    const items = [];
    for (let k = k0; k <= k1; k++) {
      const sK = k * S;
      if (sK < startS || sK >= endS) continue;
      const side = hash01(k * 4.17 + seed) < 0.5 ? -1 : 1;
      const d = 2.6;
      const lat = side * (halfAt(sK) + d);
      road.frameAtS(sK, fA);
      const baseY = fA.cy + terrainRel(theme, sK, side, d) - 0.06;
      const wx = fA.cx + fA.rx * lat;
      const wz = fA.cz + fA.rz * lat;
      items.push({
        side, wx, wz, baseY,
        a: fA.a, rx: fA.rx, rz: fA.rz,
        headX: wx + fA.rx * (-side * LAMP_ARM_DROP),
        headZ: wz + fA.rz * (-side * LAMP_ARM_DROP)
      });
    }

    if (items.length) {
      const dummy = new THREE.Object3D();
      dummy.rotation.order = 'YXZ';
      const poleInst = new THREE.InstancedMesh(lampPoleGeo, mats.lampPoleMat, items.length);
      const armInst = new THREE.InstancedMesh(lampArmGeo, mats.lampPoleMat, items.length);
      const headInst = new THREE.InstancedMesh(lampHeadGeo, mats.lampBulbMat, items.length);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        dummy.position.set(it.wx, it.baseY, it.wz);
        dummy.rotation.set(0, -it.a, 0);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(
          it.wx + it.rx * (-it.side * 1.7),
          it.baseY + 6.3,
          it.wz + it.rz * (-it.side * 1.7)
        );
        dummy.updateMatrix();
        armInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(it.headX, it.baseY + 6.2, it.headZ);
        dummy.updateMatrix();
        headInst.setMatrixAt(i, dummy.matrix);
      }
      poleInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      poleInst.frustumCulled = false;
      armInst.frustumCulled = false;
      headInst.frustumCulled = false;
      group.add(poleInst, armInst, headInst);

      // все ореолы чанка — один draw call
      const gp = [];
      for (const it of items) {
        gp.push(it.headX, it.baseY + 6.08, it.headZ);
        lamps.push(new THREE.Vector3(it.headX, it.baseY + 5.95, it.headZ));
      }
      const glowGeo = new THREE.BufferGeometry();
      glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
      const glow = new THREE.Points(glowGeo, mats.lampGlowPointsMat);
      glow.frustumCulled = false;
      glow.renderOrder = 3;
      group.add(glow);
      geos.push(glowGeo);
    }
  }

  /* ---------- дорожные столбики на узких дорогах ---------- */
  {
    let need = false;
    for (let j = 0; j < CHUNK_NODES; j++) {
      const type = typeAt(nodes[startIdx + j].s + 0.01);
      if (type.id !== 'highway') { need = true; break; }
    }
    if (need) {
      const items = [];
      const S = 26;
      const k0 = Math.ceil(startS / S);
      const k1 = Math.floor((endS - 0.001) / S);
      for (let k = k0; k <= k1; k++) {
        const sK = k * S;
        if (sK < startS || sK >= endS) continue;
        const type = typeAt(sK);
        if (type.id === 'highway') continue;
        const side = hash01(k * 4.17 + seed) < 0.5 ? -1 : 1;
        const d = 0.8;
        const lat = side * (halfAt(sK) + d);
        road.frameAtS(sK, fA);
        const y = fA.cy + terrainRel(theme, sK, side, d) - 0.03;
        items.push({ x: fA.cx + fA.rx * lat, y, z: fA.cz + fA.rz * lat, a: fA.a });
      }
      if (items.length) {
        const dummy = new THREE.Object3D();
        const postInst = new THREE.InstancedMesh(postGeo, postMat, items.length);
        const capInst = new THREE.InstancedMesh(postCapGeo, postCapMat, items.length * 2);
        let ciCap = 0;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          dummy.position.set(it.x, it.y, it.z);
          dummy.rotation.set(0, -it.a, 0);
          dummy.updateMatrix();
          postInst.setMatrixAt(i, dummy.matrix);
          for (const dy of [0.66, 0.78]) {
            dummy.position.set(it.x, it.y + dy, it.z);
            dummy.updateMatrix();
            capInst.setMatrixAt(ciCap++, dummy.matrix);
          }
        }
        postInst.instanceMatrix.needsUpdate = true;
        capInst.instanceMatrix.needsUpdate = true;
        postInst.frustumCulled = false;
        capInst.frustumCulled = false;
        group.add(postInst, capInst);
      }
    }
  }

  /* ---------- случайные дорожные объекты ---------- */
  {
    const dummy = new THREE.Object3D();
    const addInstances = (geo, mat, items, matrixAt) => {
      if (!items.length) return;
      const inst = new THREE.InstancedMesh(geo, mat, items.length);
      for (let i = 0; i < items.length; i++) {
        matrixAt(dummy, items[i]);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      group.add(inst);
    };
    const roadsideItem = (s, side, d) => {
      road.frameAtS(s, fA);
      const lat = side * (halfAt(s) + d);
      return {
        x: fA.cx + fA.rx * lat,
        y: fA.cy + terrainRel(theme, s, side, d) - 0.03,
        z: fA.cz + fA.rz * lat,
        a: fA.a,
        side
      };
    };

    // Барьеры чаще встречаются на узких и разбитых участках, но иногда
    // появляются и на шоссе — трасса выглядит менее однообразной.
    const rails = [];
    const railSpacing = 18;
    const railK0 = Math.ceil(startS / railSpacing);
    const railK1 = Math.floor((endS - 0.001) / railSpacing);
    for (let k = railK0; k <= railK1; k++) {
      const s = k * railSpacing;
      if (s < startS || s >= endS) continue;
      const type = typeAt(s);
      const chance = type.id === 'narrow' ? 0.95 : type.id === 'broken' ? 0.66 : type.id === 'roadworks' ? 0.38 : 0.13;
      for (const side of [-1, 1]) {
        if (hash01(k * 7.13 + side * 4.7 + seed) > chance) continue;
        rails.push(roadsideItem(s, side, 0.78));
      }
    }
    addInstances(guardRailGeo, guardMat, rails, (d, it) => {
      d.position.set(it.x, it.y + 0.72, it.z);
      d.rotation.set(0, -it.a, 0);
    });
    addInstances(guardPostGeo, guardMat, rails, (d, it) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, -it.a, 0);
    });

    // Конусы и временная разметка на участках roadworks.
    const cones = [];
    const coneSpacing = 11;
    const coneK0 = Math.ceil(startS / coneSpacing);
    const coneK1 = Math.floor((endS - 0.001) / coneSpacing);
    for (let k = coneK0; k <= coneK1; k++) {
      const s = k * coneSpacing;
      if (s < startS || s >= endS || !typeAt(s).roadworks) continue;
      if (hash01(k * 8.71 + seed) < 0.22) continue;
      // Конус стоит уже на рельефе за плечом, поэтому используется его высота.
      cones.push(roadsideItem(s, 1, 0.62));
    }
    addInstances(coneGeo, coneMat, cones, (d, it) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, -it.a, 0);
    });
    addInstances(coneStripeGeo, coneStripeMat, cones, (d, it) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, -it.a, 0);
    });

    // Редкие дорожные знаки с детерминированным шагом и боком.
    const signs = [];
    const signSpacing = 149;
    const signK0 = Math.ceil(startS / signSpacing);
    const signK1 = Math.floor((endS - 0.001) / signSpacing);
    for (let k = signK0; k <= signK1; k++) {
      if (hash01(k * 5.37 + seed * 0.17) < 0.43) continue;
      const s = k * signSpacing + hash01(k * 9.11 + seed) * 72;
      if (s < startS || s >= endS) continue;
      const side = hash01(k * 3.91 + seed) < 0.5 ? -1 : 1;
      signs.push(roadsideItem(s, side, 1.18));
    }
    addInstances(signPoleGeo, signPoleMat, signs, (d, it) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, -it.a, 0);
    });
    addInstances(signBoardGeo, signBoardMat, signs, (d, it) => {
      d.position.set(it.x, it.y + 2.18, it.z);
      d.rotation.set(0, -it.a + (it.side > 0 ? Math.PI : 0), 0);
    });
  }

  /* ---------- ели (инстансы на чанк) ---------- */
  {
    const rng = mulberry32((ci * 9176 + seed * 31 + 137) >>> 0);
    const matsList = [];
    const dummy = new THREE.Object3D();
    const count = theme.treeCount;
    for (let t = 0; t < count; t++) {
      const s = startS + rng() * (endS - startS);
      const side = rng() < 0.5 ? -1 : 1;
      let d = 6 + rng() * 48;
      const nearestLamp = Math.round(s / ROAD.LAMP_SPACING) * ROAD.LAMP_SPACING;
      if (Math.abs(s - nearestLamp) < 5 && d < 9) d += 7;
      if (d > 56) d = 56;

      road.frameAtS(s, fA);
      const h = fA.cy + terrainRel(theme, s, side, d);
      const lat = side * (halfAt(s) + d);
      const sc = 0.62 + rng() * 0.62;

      dummy.position.set(fA.cx + fA.rx * lat, h - 0.14, fA.cz + fA.rz * lat);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.9 + rng() * 0.3), sc);
      dummy.updateMatrix();
      matsList.push(dummy.matrix.clone());
    }
    if (matsList.length) {
      const inst = new THREE.InstancedMesh(treeGeo, mats.treeMat, matsList.length);
      for (let i = 0; i < matsList.length; i++) inst.setMatrixAt(i, matsList[i]);
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      group.add(inst);
    }
  }

  return { ci, startS, endS, group, lamps, geos };
}
