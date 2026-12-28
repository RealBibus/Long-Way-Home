// Процедурные модели машин: три типа кузова (седан, хэтчбек, универсал),
// статичная геометрия кузова слита по материалам (быстро рисуется и для трафика),
// колёса — отдельные группы с общим материалом, детализированный салон для игрока.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowTex, makeClusterTexture, makeMediaTexture } from '../core/textures.js';
import { clamp } from '../core/utils.js';
import { buildFromPrototype, hasPrototype, loadCarModels } from './carLoader.js';

export const PLAYER_COLOR = 0xc75c2c;
export const TRAFFIC_COLORS = [
  0x47525e, 0x6f747b, 0x2f4a5b, 0x6d6150, 0x39463d,
  0x8a8d90, 0x5a3636, 0x46546e, 0x9a8f74, 0x7d2f2a,
  0x8c5a2e, 0x3e6b6b
];

/* ================== геометрия: кэш и слияние ================== */
const boxCache = new Map();
function boxGeo(w, h, d) {
  const key = `${w}|${h}|${d}`;
  if (!boxCache.has(key)) boxCache.set(key, new THREE.BoxGeometry(w, h, d));
  return boxCache.get(key);
}

// Четырёхугольная призма с трапециевидными боковинами (форма кузова/стекла).
// Низ: y=0, z от zBotF (перед, -Z) до zBotR (зад); верх: y=h, z от zTopF до zTopR.
function prismGeo(wBot, wTop, zBotF, zBotR, zTopF, zTopR, h) {
  const v = [
    [-wBot, 0, zBotF], [wBot, 0, zBotF], [wBot, 0, zBotR], [-wBot, 0, zBotR],
    [-wTop, h, zTopF], [wTop, h, zTopF], [wTop, h, zTopR], [-wTop, h, zTopR]
  ];
  const tris = [
    // перед (наклонное лобовое/капотная грань)
    0, 5, 1, 0, 4, 5,
    // зад
    3, 2, 6, 3, 6, 7,
    // правый борт
    1, 6, 2, 1, 5, 6,
    // левый борт
    0, 3, 7, 0, 7, 4,
    // крыша
    4, 6, 5, 4, 7, 6,
    // днище
    0, 2, 3, 0, 1, 2
  ];
  const pos = new Float32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    const p = v[tris[i]];
    pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

// Копия геометрии с запечённым положением/поворотом/масштабом, без uv.
function part(baseGeo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _v.set(x, y, z);
  _s.set(sx, sy, sz);
  _m4.compose(_v, _q, _s);
  g.applyMatrix4(_m4);
  return g;
}

function mergeList(list) {
  if (!list || !list.length) return null;
  const clean = [];
  for (const g of list) {
    if (!g.attributes.normal) g.computeVertexNormals();
    clean.push(g);
  }
  const merged = clean.length === 1 ? clean[0] : mergeGeometries(clean, false);
  if (clean.length > 1) for (const g of clean) g.dispose();
  return merged;
}

function coloredPart(baseGeo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = part(baseGeo, x, y, z, rx, ry, rz);
  const col = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/* ================== материалы ================== */
const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.35 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.58, metalness: 0.35 });
const glassMat = new THREE.MeshStandardMaterial({
  color: 0x0a1017, roughness: 0.08, metalness: 0.92,
  emissive: 0x05090e, emissiveIntensity: 0.45
});
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc4ccd6, roughness: 0.16, metalness: 0.96 });
const headLampMat = new THREE.MeshBasicMaterial({ color: 0xfff4dd });
const tailLampMat = new THREE.MeshBasicMaterial({ color: 0xff2d1f });

const headGlowMat = new THREE.SpriteMaterial({
  map: glowTex, color: 0xffd9a6, transparent: true, opacity: 0.85,
  blending: THREE.AdditiveBlending, depthWrite: false
});
const tailGlowMat = new THREE.SpriteMaterial({
  map: glowTex, color: 0xff3a1e, transparent: true, opacity: 0.65,
  blending: THREE.AdditiveBlending, depthWrite: false
});
const lightPoolGeo = new THREE.PlaneGeometry(5.6, 13);
const lightPoolMat = new THREE.MeshBasicMaterial({
  map: glowTex, color: 0xffd49a, transparent: true, opacity: 0.34,
  blending: THREE.AdditiveBlending, depthWrite: false
});

const paintCache = new Map();
let nightFactor = 1;
function paintMat(color) {
  if (!paintCache.has(color)) {
    const c = new THREE.Color(color);
    paintCache.set(color, new THREE.MeshStandardMaterial({
      color, roughness: 0.3, metalness: 0.55,
      emissive: c.clone().multiplyScalar(0.3), emissiveIntensity: 0.55 * nightFactor
    }));
  }
  return paintCache.get(color);
}

/* ================== формы кузовов ================== */
// bodyY + bodyH держим = 1.0 (верх кузова), но низ кузова опущен с 0.52 до 0.40,
// чтобы колёса (R=0.34) нормально сидели в арках, а не торчали под коробкой.
const STYLES = [
  { // 0 — седан
    W: 1.84, wheelR: 0.34, wheelZ: [-1.42, 1.38],
    bodyY: 0.40, bodyH: 0.60, zFrontBot: -2.22, zRearBot: 2.2, zFrontTop: -2.11, zRearTop: 2.11,
    cab: { botF: -0.92, botR: 1.4, topF: -0.36, topR: 0.9, wBot: 0.80, wTop: 0.65, y: 1.0, h: 0.56 }
  },
  { // 1 — хэтчбек
    W: 1.78, wheelR: 0.33, wheelZ: [-1.24, 1.26],
    bodyY: 0.40, bodyH: 0.60, zFrontBot: -1.98, zRearBot: 1.9, zFrontTop: -1.9, zRearTop: 1.84,
    cab: { botF: -0.84, botR: 1.72, topF: -0.3, topR: 1.56, wBot: 0.78, wTop: 0.64, y: 1.0, h: 0.58 }
  },
  { // 2 — универсал
    W: 1.9, wheelR: 0.36, wheelZ: [-1.48, 1.5],
    bodyY: 0.42, bodyH: 0.62, zFrontBot: -2.36, zRearBot: 2.26, zFrontTop: -2.24, zRearTop: 2.2,
    cab: { botF: -0.98, botR: 2.14, topF: -0.56, topR: 2.08, wBot: 0.84, wTop: 0.72, y: 1.04, h: 0.62 }
  }
];

const stylePartsCache = new Map();

function buildStyleParts(styleIdx) {
  const s = STYLES[styleIdx];
  const P = { paint: [], dark: [], glass: [], chrome: [], head: [], tail: [] };
  const add = (key, ...args) => P[key].push(part(...args));

  const topY = s.bodyY + s.bodyH;
  const midZ = (s.zFrontBot + s.zRearBot) / 2;
  const len = s.zRearBot - s.zFrontBot;
  const wBot = s.W / 2 - 0.025;
  const wTop = s.W / 2;
  const c = s.cab;

  // несущий кузов (трапециевидная призма с сужением к низу) — низ опущен до 0.40
  add('paint', prismGeo(wBot, wTop, s.zFrontBot, s.zRearBot, s.zFrontTop, s.zRearTop, s.bodyH), 0, s.bodyY, 0);

  // тёмный низ и пороги — реальный клиренс ~0.16 м (было 0.38 — «коробка под кузовом»)
  const clearance = 0.16;
  const darkH = 0.22;
  add('dark', boxGeo(s.W - 0.16, darkH, len - 0.5), 0, clearance + darkH / 2, midZ);
  for (const sx of [-1, 1]) {
    add('dark', boxGeo(0.055, 0.18, len * 0.52), sx * (wTop - 0.045), clearance + 0.09, midZ);
  }

  // капот и крышка багажника
  const hoodF = s.zFrontTop + 0.05;
  const hoodR = c.botF - 0.04;
  if (hoodR - hoodF > 0.2) {
    add('paint', boxGeo(wTop * 2 - 0.12, 0.075, hoodR - hoodF), 0, topY + 0.012, (hoodF + hoodR) / 2, -0.045);
  }
  const deckF = c.botR + 0.04;
  const deckR = s.zRearTop - 0.04;
  if (deckR - deckF > 0.35) {
    add('paint', boxGeo(wTop * 2 - 0.12, 0.07, deckR - deckF), 0, topY + 0.012, (deckF + deckR) / 2, 0.055);
  }

  // остекление салона (наклонные лобовое и заднее стекло + боковины)
  add('glass', prismGeo(c.wBot, c.wTop, c.botF, c.botR, c.topF, c.topR, c.h), 0, c.y, 0);

  // крыша
  const roofF = c.topF;
  const roofR = c.topR;
  const roofLen = roofR - roofF;
  add('paint', boxGeo(c.wTop * 2 + 0.07, 0.07, roofLen + 0.07), 0, c.y + c.h + 0.004, (roofF + roofR) / 2);
  if (styleIdx === 2) {
    // рейлинги универсала
    for (const sx of [-1, 1]) {
      add('chrome', boxGeo(0.04, 0.035, roofLen * 0.78), sx * (c.wTop - 0.06), c.y + c.h + 0.055, (roofF + roofR) / 2);
    }
  }

  // стойки кузова
  const y0 = c.y, y1 = c.y + c.h, ch = y1 - y0;
  const aLen = Math.hypot(c.topF - c.botF, ch);
  const aAng = Math.atan2(c.topF - c.botF, ch);
  const cPilLen = Math.hypot(c.topR - c.botR, ch);
  const cPilAng = Math.atan2(c.topR - c.botR, ch);
  for (const sx of [-1, 1]) {
    add('paint', boxGeo(0.07, aLen, 0.085), sx * ((c.wBot + c.wTop) / 2 - 0.005), (y0 + y1) / 2, (c.botF + c.topF) / 2, aAng);
    add('paint', boxGeo(0.085, cPilLen, 0.09), sx * ((c.wBot + c.wTop) / 2 - 0.002), (y0 + y1) / 2, (c.botR + c.topR) / 2, cPilAng);
  }
  // центральная стойка (B)
  const bZ = (c.botF + c.botR) / 2;
  for (const sx of [-1, 1]) {
    add('dark', boxGeo(0.055, ch, 0.11), sx * ((c.wBot + c.wTop) / 2 - 0.004), (y0 + y1) / 2, bZ);
  }
  // хромированная окантовка стёкол
  for (const sx of [-1, 1]) {
    add('chrome', boxGeo(0.022, 0.028, c.botR - c.botF), sx * (c.wBot + 0.004), c.y + 0.006, (c.botF + c.botR) / 2);
  }

  // зеркала
  for (const sx of [-1, 1]) {
    add('paint', boxGeo(0.17, 0.085, 0.105), sx * (wTop + 0.095), topY + 0.095, c.botF + 0.16);
    add('dark', boxGeo(0.09, 0.04, 0.06), sx * (wTop + 0.02), topY + 0.075, c.botF + 0.17);
  }

  // ручки дверей и швы — опущены ниже (было 0.9, теперь 0.80)
  const seamW = (y) => wBot + (wTop - wBot) * clamp((y - s.bodyY) / s.bodyH, 0, 1) + 0.004;
  for (const sx of [-1, 1]) {
    add('chrome', boxGeo(0.02, 0.032, 0.145), sx * (wTop + 0.006), 0.80, bZ - 0.42);
    add('chrome', boxGeo(0.02, 0.032, 0.145), sx * (wTop + 0.006), 0.80, bZ + 0.38);
    // шов двери
    add('dark', boxGeo(0.008, 0.40, 0.018), sx * seamW(0.76), 0.76, bZ);
    add('dark', boxGeo(0.008, 0.40, 0.018), sx * seamW(0.76), 0.76, c.botR - 0.12);
  }

  // передний бампер, решётка, фары — опущены к низу кузова
  const zF = s.zFrontBot;
  add('dark', boxGeo(s.W + 0.02, 0.26, 0.22), 0, 0.50, zF - 0.07);
  add('paint', boxGeo(s.W + 0.03, 0.14, 0.15), 0, 0.68, zF - 0.025);
  add('dark', boxGeo(0.86, 0.13, 0.06), 0, 0.52, zF - 0.19);
  add('chrome', boxGeo(0.9, 0.026, 0.05), 0, 0.60, zF - 0.195);
  add('chrome', boxGeo(0.9, 0.02, 0.045), 0, 0.47, zF - 0.195);
  for (const sx of [-1, 1]) add('dark', boxGeo(0.3, 0.12, 0.05), sx * (s.W / 2 - 0.27), 0.50, zF - 0.185);
  const lampX = wTop - 0.27;
  for (const sx of [-1, 1]) {
    add('head', boxGeo(0.39, 0.11, 0.06), sx * lampX, 0.70, zF - 0.135);
    add('dark', boxGeo(0.42, 0.02, 0.07), sx * lampX, 0.765, zF - 0.11);
  }

  // задний бампер, фонари, номерная рамка, выхлоп — опущены
  const zR = s.zRearBot;
  add('dark', boxGeo(s.W + 0.02, 0.26, 0.2), 0, 0.50, zR + 0.065);
  add('paint', boxGeo(s.W + 0.03, 0.14, 0.14), 0, 0.68, zR + 0.012);
  for (const sx of [-1, 1]) {
    add('tail', boxGeo(0.42, 0.11, 0.06), sx * lampX, 0.70, zR + 0.095);
  }
  add('chrome', boxGeo(0.44, 0.11, 0.025), 0, 0.50, zR + 0.168);
  add('dark', boxGeo(0.36, 0.07, 0.03), 0, 0.50, zR + 0.165);
  add('chrome', boxGeo(0.07, 0.05, 0.16), s.W / 2 - 0.32, 0.34, zR + 0.15);

  // колёсные арки (тёмный пластик) — тоньше и вровень с колесом
  const archR = s.wheelR + 0.105;
  const archGeoCache = new THREE.TorusGeometry(archR, 0.036, 6, 16, Math.PI);
  for (const sx of [-1, 1]) {
    for (const wz of s.wheelZ) {
      P.dark.push(part(archGeoCache, sx * (wTop + 0.005), s.wheelR, wz, 0, Math.PI / 2, 0));
    }
  }
  archGeoCache.dispose();

  const out = {
    paint: mergeList(P.paint),
    dark: mergeList(P.dark),
    glass: mergeList(P.glass),
    chrome: mergeList(P.chrome),
    head: mergeList(P.head),
    tail: mergeList(P.tail)
  };

  // колесо: шина + диск + ступица, один материал с цветами вершин
  const r = s.wheelR;
  const tire = new THREE.CylinderGeometry(r, r, 0.26, 18);
  tire.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(r * 0.63, r * 0.63, 0.272, 10);
  rimG.rotateZ(Math.PI / 2);
  const hubG = new THREE.CylinderGeometry(r * 0.22, r * 0.22, 0.285, 8);
  hubG.rotateZ(Math.PI / 2);
  const wheel = mergeGeometries([
    coloredPart(tire, 0x0b0c0e),
    coloredPart(rimG, 0xa7b0bb),
    coloredPart(hubG, 0x1d2025)
  ], false);
  tire.dispose(); rimG.dispose(); hubG.dispose();
  out.wheel = wheel;
  return out;
}

function getStyleParts(styleIdx) {
  if (!stylePartsCache.has(styleIdx)) stylePartsCache.set(styleIdx, buildStyleParts(styleIdx));
  return stylePartsCache.get(styleIdx);
}

/* ================== салон (только машина игрока) ================== */
let interiorCache = null;
function interiorAssets() {
  if (interiorCache) return interiorCache;
  interiorCache = {
    dashMat: new THREE.MeshStandardMaterial({
      color: 0x181a1f, roughness: 0.8, metalness: 0.08,
      emissive: 0x0b0d11, emissiveIntensity: 0.5
    }),
    softMat: new THREE.MeshStandardMaterial({
      color: 0x0f1014, roughness: 0.92, metalness: 0.03,
      emissive: 0x07080b, emissiveIntensity: 0.5
    }),
    headlinerMat: new THREE.MeshStandardMaterial({
      color: 0x24262b, roughness: 0.95, metalness: 0.0,
      emissive: 0x090a0c, emissiveIntensity: 0.45
    }),
    leatherMat: new THREE.MeshStandardMaterial({
      color: 0x17181c, roughness: 0.55, metalness: 0.1,
      emissive: 0x070708, emissiveIntensity: 0.4
    }),
    trimMat: new THREE.MeshStandardMaterial({ color: 0x9299a4, roughness: 0.22, metalness: 0.92 }),
    amberMat: new THREE.MeshBasicMaterial({ color: 0xf0b25c, toneMapped: false }),
    mirrorMat: new THREE.MeshStandardMaterial({ color: 0xa8b7c8, roughness: 0.06, metalness: 0.95 }),
    glassInMat: new THREE.MeshBasicMaterial({
      color: 0x8fb2d8, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide
    }),
    clusterMat: new THREE.MeshBasicMaterial({ map: makeClusterTexture(), toneMapped: false }),
    mediaMat: new THREE.MeshBasicMaterial({ map: makeMediaTexture(), toneMapped: false })
  };
  return interiorCache;
}

function buildInterior(body) {
  const A = interiorAssets();
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };
  const groupAt = (x, y, z, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.set(rx, ry, rz);
    body.add(g);
    return g;
  };

  /* ---- торпедо: мягкий верх, кожаный низ, хром и янтарная подсветка ---- */
  add(boxGeo(1.5, 0.11, 0.46), A.dashMat, 0, 1.055, -0.68);
  add(boxGeo(1.46, 0.045, 0.38), A.leatherMat, 0, 1.118, -0.665);
  add(boxGeo(1.46, 0.22, 0.14), A.dashMat, 0, 0.89, -0.5);
  add(boxGeo(1.48, 0.3, 0.3), A.softMat, 0, 0.7, -0.77);
  add(boxGeo(1.34, 0.012, 0.014), A.trimMat, 0, 1.075, -0.437);
  add(boxGeo(1.28, 0.014, 0.01), A.amberMat, 0, 1.045, -0.438);
  add(boxGeo(1.72, 0.03, 0.1), darkMat, 0, 1.12, -0.9);

  // перчаточный ящик справа
  add(boxGeo(0.44, 0.014, 0.012), A.softMat, 0.38, 0.96, -0.428);
  add(boxGeo(0.1, 0.022, 0.02), A.trimMat, 0.38, 1.01, -0.43);

  // дефлекторы обдува
  const ventRing = new THREE.TorusGeometry(0.042, 0.011, 6, 16);
  for (const vx of [-0.66, 0.58]) {
    add(ventRing, A.trimMat, vx, 1.075, -0.436);
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 14), A.softMat, vx, 1.075, -0.442, Math.PI / 2);
    add(boxGeo(0.07, 0.008, 0.012), A.trimMat, vx, 1.075, -0.43);
    add(boxGeo(0.008, 0.062, 0.012), A.trimMat, vx, 1.075, -0.43);
  }

  /* ---- комбинация приборов ---- */
  add(boxGeo(0.49, 0.17, 0.15), A.softMat, -0.36, 1.2, -0.535);
  add(boxGeo(0.51, 0.028, 0.2), A.softMat, -0.36, 1.29, -0.5, -0.12);
  add(boxGeo(0.46, 0.012, 0.014), A.trimMat, -0.36, 1.112, -0.47);
  const cluster = add(new THREE.PlaneGeometry(0.4, 0.133), A.clusterMat, -0.36, 1.2, -0.457, -0.12);
  cluster.renderOrder = 3;

  /* ---- центральный экран мультимедиа ---- */
  {
    const g = groupAt(0.08, 1.17, -0.485, -0.08, -0.1, 0);
    add(boxGeo(0.33, 0.205, 0.035), A.softMat, 0, 0, 0, 0, 0, 0, g);
    add(boxGeo(0.335, 0.012, 0.04), A.trimMat, 0, -0.108, 0, 0, 0, 0, g);
    const media = add(new THREE.PlaneGeometry(0.285, 0.168), A.mediaMat, 0, 0, 0.019, 0, 0, 0, g);
    media.renderOrder = 3;
  }

  /* ---- центральная консоль с селектором и подстаканниками ---- */
  add(boxGeo(0.24, 0.34, 1.12), A.softMat, 0.05, 0.68, -0.06);
  add(boxGeo(0.22, 0.055, 0.56), A.leatherMat, 0.05, 0.885, -0.3);
  add(boxGeo(0.2, 0.012, 0.5), A.trimMat, 0.05, 0.916, -0.31);
  add(new THREE.CylinderGeometry(0.034, 0.04, 0.085, 14), A.leatherMat, 0.05, 0.95, -0.21);
  add(new THREE.CylinderGeometry(0.042, 0.042, 0.035, 14), A.trimMat, 0.05, 0.995, -0.21);
  add(new THREE.CylinderGeometry(0.036, 0.036, 0.012, 14), A.softMat, 0.05, 0.918, 0.02);
  add(new THREE.CylinderGeometry(0.036, 0.036, 0.012, 14), A.softMat, 0.05, 0.918, 0.115);
  add(boxGeo(0.26, 0.085, 0.4), A.leatherMat, 0.05, 0.96, 0.27);
  add(boxGeo(0.09, 0.012, 0.03), A.amberMat, 0.05, 0.94, -0.47);

  /* ---- передние сиденья ---- */
  for (const sx of [-0.37, 0.38]) {
    add(boxGeo(0.46, 0.16, 0.52), A.leatherMat, sx, 0.68, 0.34);
    add(boxGeo(0.44, 0.66, 0.15), A.leatherMat, sx, 1.08, 0.62, 0.14);
    add(boxGeo(0.09, 0.5, 0.155), A.dashMat, sx, 1.09, 0.615, 0.14);
    add(boxGeo(0.24, 0.16, 0.12), A.leatherMat, sx, 1.46, 0.69);
    add(boxGeo(0.07, 0.035, 0.13), A.trimMat, sx - 0.17, 0.77, 0.34);
  }

  /* ---- потолок, козырьки, плафон, стойки ---- */
  add(boxGeo(1.46, 0.028, 1.62), A.headlinerMat, 0, 1.522, 0.3);
  add(boxGeo(1.42, 0.06, 0.11), A.headlinerMat, 0, 1.492, -0.49);
  for (const sx of [-1, 1]) {
    add(boxGeo(0.44, 0.028, 0.17), A.headlinerMat, sx * 0.39, 1.48, -0.41, 0.08);
    add(boxGeo(0.065, 0.64, 0.075), A.headlinerMat, sx * 0.675, 1.275, -0.66, 0.684, 0, sx * 0.11);
  }
  add(boxGeo(0.11, 0.014, 0.055), A.amberMat, 0, 1.505, -0.08);
  add(boxGeo(0.13, 0.02, 0.07), A.headlinerMat, 0, 1.515, -0.08);

  /* ---- салонное зеркало ---- */
  add(boxGeo(0.03, 0.1, 0.03), A.softMat, 0, 1.485, -0.3);
  add(boxGeo(0.25, 0.078, 0.036), A.softMat, 0, 1.44, -0.3);
  add(boxGeo(0.238, 0.064, 0.02), A.trimMat, 0, 1.44, -0.278);
  add(new THREE.PlaneGeometry(0.218, 0.052), A.mirrorMat, 0, 1.44, -0.266);

  /* ---- двери ---- */
  for (const sx of [-1, 1]) {
    add(boxGeo(0.055, 0.5, 1.74), A.dashMat, sx * 0.79, 1.05, 0.17);
    add(boxGeo(0.075, 0.075, 0.72), A.leatherMat, sx * 0.745, 1.085, 0.12);
    add(boxGeo(0.022, 0.03, 0.16), A.trimMat, sx * 0.752, 1.14, -0.24);
    add(boxGeo(0.015, 0.018, 1.3), A.trimMat, sx * 0.752, 1.295, 0.16);
    add(boxGeo(0.012, 0.012, 1.18), A.amberMat, sx * 0.748, 1.262, 0.16);
    // динамик
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 14), A.softMat, sx * 0.755, 0.87, -0.34, 0, 0, Math.PI / 2);
    add(new THREE.TorusGeometry(0.078, 0.011, 6, 16), A.trimMat, sx * 0.752, 0.87, -0.34, 0, Math.PI / 2);
    // боковое стекло с лёгким бликом
    add(new THREE.PlaneGeometry(1.52, 0.4), A.glassInMat, sx * 0.776, 1.33, 0.24, 0, -sx * Math.PI / 2, 0);
  }

  /* ---- руль ---- */
  const steer = new THREE.Group();
  steer.position.set(-0.36, 1.075, -0.3);
  steer.rotation.order = 'YXZ';
  steer.rotation.x = -0.34;
  body.add(steer);

  const wheel = new THREE.Group();
  steer.add(wheel);
  add(new THREE.TorusGeometry(0.172, 0.02, 12, 40), A.leatherMat, 0, 0, 0, 0, 0, 0, wheel);
  // утолщения хвата
  add(new THREE.TorusGeometry(0.172, 0.024, 8, 12, Math.PI * 0.38), A.leatherMat, 0, 0, 0, 0, 0, Math.PI * 0.31, wheel);
  add(new THREE.TorusGeometry(0.172, 0.024, 8, 12, Math.PI * 0.38), A.leatherMat, 0, 0, 0, 0, 0, Math.PI * 1.31, wheel);
  // спицы
  add(boxGeo(0.3, 0.034, 0.022), A.softMat, 0, -0.005, 0, 0, 0, 0, wheel);
  add(boxGeo(0.022, 0.034, 0.02), A.trimMat, 0.095, -0.005, 0.014, 0, 0, 0, wheel);
  add(boxGeo(0.022, 0.034, 0.02), A.trimMat, -0.095, -0.005, 0.014, 0, 0, 0, wheel);
  add(boxGeo(0.036, 0.13, 0.022), A.softMat, 0, -0.09, 0, 0, 0, 0, wheel);
  add(boxGeo(0.018, 0.09, 0.018), A.trimMat, 0, -0.09, 0.014, 0, 0, 0, wheel);
  // ступица
  add(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 20), A.softMat, 0, 0, 0.006, Math.PI / 2, 0, 0, wheel);
  add(new THREE.CylinderGeometry(0.021, 0.021, 0.046, 16), A.trimMat, 0, 0, 0.008, Math.PI / 2, 0, 0, wheel);
  // янтарная метка «верх руля»
  add(boxGeo(0.034, 0.01, 0.014), A.amberMat, 0, 0.172, 0.022, 0, 0, 0, wheel);
  // кожух колонки и подрулевые переключатели
  add(boxGeo(0.11, 0.08, 0.22), A.softMat, 0, 0.0, -0.13, 0, 0, 0, steer);
  add(boxGeo(0.2, 0.024, 0.024), A.softMat, -0.15, 0.012, -0.05, 0, 0, 0.2, steer);
  add(boxGeo(0.2, 0.024, 0.024), A.softMat, 0.15, 0.012, -0.05, 0, 0, -0.2, steer);
  add(boxGeo(0.04, 0.018, 0.02), A.trimMat, -0.245, 0.032, -0.05, 0, 0, 0.2, steer);
  add(boxGeo(0.04, 0.018, 0.02), A.trimMat, 0.245, 0.032, -0.05, 0, 0, -0.2, steer);

  // мягкая подсветка салона
  const lamp = new THREE.PointLight(0xffcf9a, 0.95, 2.3, 2);
  lamp.position.set(0.03, 1.3, 0.06);
  body.add(lamp);

  return wheel;
}

/* ================== сборка машины ================== */
/*
 * Машина: «перед» — в сторону -Z локальных координат.
 * userData: { body, wheels, front, paintMeshes, steeringWheel, suspension }.
 * style: 0 — седан, 1 — хэтчбек, 2 — универсал.
 * Если для style загружена внешняя модель — используется она,
 * иначе строится процедурная модель.
 */
export function buildCar(color, isPlayer = false, style = 0, preferredModel = 'auto') {
  const styleIdx = ((style % STYLES.length) + STYLES.length) % STYLES.length;

  // Явный выбор модели переопределяет style
  if (preferredModel === 'car1' && hasPrototype(0)) {
    try {
      const external = buildFromPrototype(0, color, isPlayer);
      if (external) { addLightEffects(external, color, isPlayer, 0); return external; }
    } catch (e) { console.warn('[carModel] car1 failed:', e.message); }
  }
  if (preferredModel === 'car2' && hasPrototype(1)) {
    try {
      const external = buildFromPrototype(1, color, isPlayer);
      if (external) { addLightEffects(external, color, isPlayer, 1); return external; }
    } catch (e) { console.warn('[carModel] car2 failed:', e.message); }
  }
  if (preferredModel === 'procedural') {
    return buildProceduralCar(color, isPlayer, styleIdx);
  }

  // Auto: внешняя модель для style 0/1, процедурная для style 2
  if (styleIdx < 2 && hasPrototype(styleIdx)) {
    try {
      const external = buildFromPrototype(styleIdx, color, isPlayer);
      if (external) {
        addLightEffects(external, color, isPlayer, styleIdx);
        return external;
      }
    } catch (e) {
      console.warn('[carModel] External model failed, using procedural:', e.message);
    }
  }

  // Fallback: процедурная модель
  return buildProceduralCar(color, isPlayer, styleIdx);
}

// Добавляет sprite-свечение фар/фонарей и пятно света на дорогу.
function addLightEffects(g, color, isPlayer, styleIdx) {
  const S = STYLES[styleIdx];
  const body = g.userData.body;

  const zF = S.zFrontBot - 0.17;
  const zR = S.zRearBot + 0.16;
  const hg = new THREE.Sprite(headGlowMat);
  hg.position.set(0, 0.70, zF - 0.04);
  hg.scale.set(isPlayer ? 2.2 : 1.7, 0.62, 1);
  body.add(hg);
  const tg = new THREE.Sprite(tailGlowMat);
  tg.position.set(0, 0.70, zR + 0.05);
  tg.scale.set(isPlayer ? 1.5 : 1.15, 0.48, 1);
  body.add(tg);

  const pool = new THREE.Mesh(lightPoolGeo, lightPoolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.05, -8.6);
  g.add(pool);
}

function buildProceduralCar(color, isPlayer = false, styleIdx = 0) {
  const S = STYLES[styleIdx];
  const parts = getStyleParts(styleIdx);

  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const body = new THREE.Group();
  g.add(body);

  const paint = paintMat(color);
  const mk = (geo, mat, cast = false) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = isPlayer && cast;
    m.receiveShadow = false;
    body.add(m);
    return m;
  };

  const paintMesh = parts.paint ? mk(parts.paint, paint, true) : null;
  if (parts.dark) mk(parts.dark, darkMat, true);
  if (parts.glass) mk(parts.glass, glassMat, false);
  if (parts.chrome) mk(parts.chrome, chromeMat, false);
  if (parts.head) mk(parts.head, headLampMat, false);
  if (parts.tail) mk(parts.tail, tailLampMat, false);

  // световые пятна фар/фонарей — на новых уровнях фар (0.70)
  const zF = S.zFrontBot - 0.17;
  const zR = S.zRearBot + 0.16;
  const hg = new THREE.Sprite(headGlowMat);
  hg.position.set(0, 0.70, zF - 0.04);
  hg.scale.set(isPlayer ? 2.2 : 1.7, 0.62, 1);
  body.add(hg);
  const tg = new THREE.Sprite(tailGlowMat);
  tg.position.set(0, 0.70, zR + 0.05);
  tg.scale.set(isPlayer ? 1.5 : 1.15, 0.48, 1);
  body.add(tg);

  // «пятно» света фар на дороге
  const pool = new THREE.Mesh(lightPoolGeo, lightPoolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.05, -8.6);
  g.add(pool);

  let steeringWheel = null;
  if (isPlayer) steeringWheel = buildInterior(body);

  const wheels = [], front = [];
  for (const [sx, zi] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
    const pivot = new THREE.Group();
    // колесо чуть шире наружу (-0.09), чтобы стояло вровень с аркой/кузовом
    pivot.position.set(sx * (S.W / 2 - 0.09), S.wheelR, S.wheelZ[zi]);
    pivot.rotation.order = 'YXZ';
    const w = new THREE.Mesh(parts.wheel, wheelMat);
    w.castShadow = isPlayer;
    pivot.add(w);
    g.add(pivot);
    wheels.push(pivot);
    if (zi === 0) front.push(pivot);
  }

  g.userData = {
    body, wheels, front,
    paintMeshes: paintMesh ? [paintMesh] : [],
    steeringWheel,
    suspension: { roll: 0, pitch: 0, heave: 0 }
  };
  return g;
}

// Меняем цвет кузова уже собранной машины (онлайн-цвета игроков).
export function setCarPaintColor(group, color) {
  const ud = group.userData;
  if (!ud || !ud.paintMeshes) return;
  const c = new THREE.Color(color);
  for (const m of ud.paintMeshes) {
    if (!m.material) continue;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (mat && mat.color && !mat.transparent) {
        mat.color.copy(c);
        if (mat.emissive) mat.emissive.copy(c).multiplyScalar(0.15);
      }
    }
  }
}

// night: 1 — глубокая ночь, 0 — день. Гасит «свечение» кузова и фар.
export function setCarNightFactor(night) {
  nightFactor = clamp(night, 0, 1);
  for (const m of paintCache.values()) m.emissiveIntensity = 0.55 * nightFactor;
  headGlowMat.opacity = 0.85 * Math.max(0.24, nightFactor);
  tailGlowMat.opacity = 0.65 * Math.max(0.32, nightFactor);
  lightPoolMat.opacity = 0.34 * Math.max(0.22, nightFactor);
}

/* ================== Визуальная подвеска ================== */
export function applySuspension(group, roll, pitch, heave, dt = 0.016) {
  const ud = group && group.userData;
  if (!ud || !ud.body) return;
  const s = ud.suspension || (ud.suspension = { roll: 0, pitch: 0, heave: 0 });

  if (dt > 0) {
    const k = 1 - Math.exp(-dt * 14);
    s.roll  += (roll  - s.roll)  * k;
    s.pitch += (pitch - s.pitch) * k;
    s.heave += (heave - s.heave) * k;
  } else {
    s.roll = roll; s.pitch = pitch; s.heave = heave;
  }

  ud.body.rotation.z = -s.roll;
  ud.body.rotation.x = s.pitch;
  ud.body.position.y = s.heave;
}

export function resetSuspension(group) {
  const ud = group && group.userData;
  if (!ud) return;
  if (ud.suspension) { ud.suspension.roll = 0; ud.suspension.pitch = 0; ud.suspension.heave = 0; }
  if (ud.body) { ud.body.rotation.x = 0; ud.body.rotation.z = 0; ud.body.position.y = 0; }
}