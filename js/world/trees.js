// Геометрия елей для инстансинга. Стили: snowy (зима), green (лето), autumn (осень).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function colored(geo, hex) {
  const col = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function trunk(h, r0, r1, hex) {
  return colored(new THREE.CylinderGeometry(r0, r1, h, 5).translate(0, h / 2, 0), hex);
}

function cone(radius, height, y, hex, segments = 7) {
  return colored(new THREE.ConeGeometry(radius, height, segments).translate(0, y, 0), hex);
}

const STYLES = {
  snowy: () => [
    trunk(1.3, 0.11, 0.2, 0x2a2119),
    cone(1.55, 2.6, 2.25, 0x11241f),
    cone(1.18, 1.55, 3.3, 0xa9bbd0),
    cone(0.95, 2.1, 4.15, 0x152d27),
    cone(0.6, 1.15, 4.75, 0xc6d5e6)
  ],
  green: () => [
    trunk(1.6, 0.12, 0.22, 0x3a2a1c),
    cone(1.6, 2.8, 2.3, 0x1e3a22),
    cone(1.3, 2.2, 3.5, 0x27492b),
    cone(0.95, 1.9, 4.5, 0x315a33),
    cone(0.55, 1.2, 5.25, 0x3d6b3c)
  ],
  autumn: () => [
    trunk(1.6, 0.12, 0.22, 0x3a2a1c),
    cone(1.6, 2.8, 2.3, 0x4d4a1f),
    cone(1.3, 2.2, 3.5, 0x8a641f),
    cone(0.95, 1.9, 4.5, 0xb05f1f),
    cone(0.55, 1.2, 5.25, 0xc98a2e)
  ]
};

export function buildTreeGeometry(styleId) {
  const make = STYLES[styleId] || STYLES.snowy;
  return mergeGeometries(make(), false);
}
