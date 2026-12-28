// Загрузка внешних моделей машин (FBX/OBJ).
// Модели загружаются асинхронно; если загрузка не удалась —
// используются процедурные модели из carModel.js.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/FBXLoader.js';
import { OBJLoader } from 'three/addons/OBJLoader.js';
import { MTLLoader } from 'three/addons/MTLLoader.js';

const prototypes = new Map();
let loadPromise = null;

// Поправка front direction (0 или PI) после авто-выравнивания длины на Z.
// Игра ожидает: перед машины = -Z.
const MODEL_FRONT_FLIP = {
  0: 0,       // car1.fbx — 0 или Math.PI
  1: 0        // car2.obj — 0 или Math.PI
};

// Нормализует модель: центрирует по X/Z, ставит низ на y=0,
// масштабирует (longest side → 4.4 м), выравнивает длину на Z.
function normalizeModel(root, modelIndex) {
  let box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // 1. Масштаб: longest side → 4.4 м
  const maxDim = Math.max(size.x, size.y, size.z);
  const targetLen = 4.4;
  const scale = maxDim > 0.001 ? targetLen / maxDim : 1;
  root.scale.setScalar(scale);

  // 2. Если длина вдоль X (а не Z) — поворачиваем на 90° около Y,
  //    чтобы длина легла на Z (как у процедурных машин).
  box.setFromObject(root);
  box.getSize(size);
  if (size.x > size.z * 1.2) {
    root.rotation.y += Math.PI / 2;
  }

  // 3. Front flip: если перед смотрит в +Z, разворачиваем на 180°.
  root.rotation.y += MODEL_FRONT_FLIP[modelIndex] || 0;

  // 4. Центрируем по X/Z, низ кладём на y=0
  box.setFromObject(root);
  box.getCenter(center);
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;

  return { size, scale };
}

// Находит meshes, которые должны краситься (кузов).
function findPaintMeshes(root) {
  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && m.color && !m.transparent) {
          const c = m.color;
          const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
          if (lum > 0.08 && lum < 0.85) {
            meshes.push(obj);
            break;
          }
        }
      }
    }
  });
  if (meshes.length === 0) {
    root.traverse((obj) => { if (obj.isMesh) meshes.push(obj); });
  }
  return meshes;
}

// Адаптирует прототип к интерфейсу игры.
function adaptPrototype(proto) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';

  const body = new THREE.Group();
  const modelClone = proto.clone(true);
  body.add(modelClone);
  g.add(body);

  // Фиктивные колёса — пустые pivot-группы.
  const wheels = [];
  const front = [];
  const wheelR = 0.34;
  const positions = [
    [-0.85, wheelR, -1.4], [0.85, wheelR, -1.4],
    [-0.85, wheelR, 1.4], [0.85, wheelR, 1.4]
  ];
  for (let i = 0; i < positions.length; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.set(...positions[i]);
    g.add(pivot);
    wheels.push(pivot);
    if (i < 2) front.push(pivot);
  }

  const paintMeshes = findPaintMeshes(modelClone);

  g.userData = {
    body,
    wheels,
    front,
    paintMeshes,
    steeringWheel: null,
    suspension: { roll: 0, pitch: 0, heave: 0 }
  };

  return g;
}

export function loadCarModels() {
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const basePath = './assets/models/';
    let loaded = 0;

    // FBX model (car1) → index 0
    try {
      const fbxLoader = new FBXLoader();
      const fbxGroup = await fbxLoader.loadAsync(basePath + 'car1.fbx');
      normalizeModel(fbxGroup, 0);
      prototypes.set(0, fbxGroup);
      loaded++;
      console.log('[carLoader] car1.fbx loaded');
    } catch (e) {
      console.warn('[carLoader] car1.fbx failed:', e.message);
    }

    // OBJ model (car2) → index 1
    try {
      const mtlLoader = new MTLLoader();
      const materials = await mtlLoader.loadAsync(basePath + 'car2.mtl');
      materials.preload();
      const objLoader = new OBJLoader();
      objLoader.setMaterials(materials);
      const objGroup = await objLoader.loadAsync(basePath + 'car2.obj');
      normalizeModel(objGroup, 1);
      prototypes.set(1, objGroup);
      loaded++;
      console.log('[carLoader] car2.obj loaded');
    } catch (e) {
      console.warn('[carLoader] car2.obj failed:', e.message);
    }

    console.log(`[carLoader] Loaded ${loaded}/2 models`);
    return loaded > 0;
  })();

  return loadPromise;
}

export function hasPrototype(index) {
  return prototypes.has(index);
}

export function buildFromPrototype(index, color = 0xffffff, isPlayer = false) {
  const proto = prototypes.get(index);
  if (!proto) return null;

  try {
    const g = adaptPrototype(proto);

    if (color !== 0xffffff && g.userData.paintMeshes.length > 0) {
      const c = new THREE.Color(color);
      for (const mesh of g.userData.paintMeshes) {
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m && m.color && !m.transparent) {
              m.color.copy(c);
              if (m.emissive) m.emissive.copy(c).multiplyScalar(0.15);
            }
          }
        }
      }
    }

    return g;
  } catch (e) {
    console.warn('[carLoader] adaptPrototype failed:', e.message);
    return null;
  }
}
