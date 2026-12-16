// Сцены (биомы). Каждая сцена — чистые данные: небо, туман, свет,
// палитра земли, стиль деревьев, фонари и частицы.

export const THEMES = {
  /* ---------------- Зима · Ночь ---------------- */
  winter: {
    id: 'winter',
    name: 'Зима · Ночь',
    radio: 'FM 101.5 · NIGHT DRIVE',
    menuNote: 'ночь · снег · бесконечная дорога · трафик',
    night: 1,
    sky: { top: 0x03060c, mid: 0x0c1526, bottom: 0x0b0f18 },
    fog: { color: 0x0b0f18, density: 0.0072 },
    exposure: 1.12,
    hemi: { sky: 0x2d3f5e, ground: 0x0b0d12, intensity: 1.15 },
    ambient: { color: 0x243349, intensity: 0.35 },
    sun: { color: 0x9db6e0, intensity: 1.5, offset: [-60, 55, -90] },
    celestial: {
      core: 0xe9f1ff, glow: 0x8fa8d0,
      coreSize: 42, glowSize: 210, coreOpacity: 0.95, glowOpacity: 0.4
    },
    stars: 0.8,
    road: { snow: 1, roughness: 0.72, metalness: 0.08 },
    terrain: {
      palette: [[0.50, 0.59, 0.74], [0.68, 0.75, 0.86]],
      // [расстояние от кромки дороги, высота]
      profile: [[0, 0.02], [2.2, 0.5], [7, 0.95], [16, 0.82], [34, 1.05], [66, 1.9], [120, 3.8], [220, 8.5], [420, 14], [750, 19], [1100, 24], [1600, 32]],
      hillAmp: 2.2, hillStart: 14, hillEnd: 70, shadeAmp: 0.14
    },
    tree: 'snowy',
    treeCount: 12,
    marksOpacity: 0.62,
    lamps: {
      on: true, bulb: 0xffdca8, glow: 0xffc27a, glowOpacity: 0.85,
      light: 0xffb45e, intensity: 95, distance: 38
    },
    particles: {
      kind: 'snow', count: 1000, color: 0xdbe6f5, size: 0.26, opacity: 0.8,
      additive: true, box: 58, top: 46, fall: [2.2, 4.8], drift: 1.2, lateral: 0.6
    }
  },

  /* ---------------- Закат · Поля ---------------- */
  sunset: {
    id: 'sunset',
    name: 'Закат · Поля',
    radio: 'FM 98.4 · GOLDEN HOUR',
    menuNote: 'закат · поля · бесконечная дорога · трафик',
    night: 0.25,
    sky: { top: 0x22346a, mid: 0xf0a35c, bottom: 0xdd9164 },
    fog: { color: 0xdd9164, density: 0.0062 },
    exposure: 1.0,
    hemi: { sky: 0xffc48a, ground: 0x3a2a20, intensity: 1.0 },
    ambient: { color: 0x4a3550, intensity: 0.25 },
    sun: { color: 0xffc27a, intensity: 2.6, offset: [-95, 30, -150] },
    celestial: {
      core: 0xfff1c9, glow: 0xff9a4a,
      coreSize: 95, glowSize: 520, coreOpacity: 0.95, glowOpacity: 0.7
    },
    stars: 0.18,
    road: { snow: 0, roughness: 0.62, metalness: 0.1 },
    terrain: {
      palette: [[0.18, 0.26, 0.09], [0.46, 0.37, 0.13]],
      profile: [[0, 0.02], [2.2, 0.10], [7, 0.26], [16, 0.5], [34, 0.95], [66, 1.7], [120, 3.4], [220, 8.0], [420, 13], [750, 18], [1100, 23], [1600, 30]],
      hillAmp: 4.5, hillStart: 10, hillEnd: 60, shadeAmp: 0.16
    },
    tree: 'autumn',
    treeCount: 16,
    marksOpacity: 0.72,
    lamps: {
      on: false, bulb: 0xffdca8, glow: 0xffc27a, glowOpacity: 0.25,
      light: 0xffb45e, intensity: 0, distance: 30
    },
    particles: {
      kind: 'motes', count: 360, color: 0xffd9a0, size: 0.22, opacity: 0.7,
      additive: true, box: 46, top: 24, fall: [0.2, 0.7], drift: 0.8, lateral: 0.5
    }
  },

  /* ---------------- Туман · Утро ---------------- */
  mist: {
    id: 'mist',
    name: 'Туман · Утро',
    radio: 'FM 103.7 · MORNING FOG',
    menuNote: 'туман · утро · бесконечная дорога · трафик',
    night: 0.15,
    sky: { top: 0x5d7486, mid: 0xd6d6c8, bottom: 0xb4bdbc },
    fog: { color: 0xb4bdbc, density: 0.0105 },
    exposure: 1.02,
    hemi: { sky: 0xd2dde2, ground: 0x2a2e26, intensity: 1.35 },
    ambient: { color: 0x566260, intensity: 0.3 },
    sun: { color: 0xfff0d8, intensity: 1.2, offset: [45, 60, -95] },
    celestial: {
      core: 0xfff6e0, glow: 0xd8dcd0,
      coreSize: 55, glowSize: 300, coreOpacity: 0.4, glowOpacity: 0.3
    },
    stars: 0,
    road: { snow: 0, roughness: 0.5, metalness: 0.12 },
    terrain: {
      palette: [[0.13, 0.20, 0.10], [0.27, 0.30, 0.16]],
      profile: [[0, 0.02], [2.2, 0.10], [7, 0.26], [16, 0.5], [34, 0.95], [66, 1.7], [120, 3.4], [220, 8.0], [420, 13], [750, 18], [1100, 23], [1600, 30]],
      hillAmp: 3.8, hillStart: 10, hillEnd: 60, shadeAmp: 0.12
    },
    tree: 'green',
    treeCount: 16,
    marksOpacity: 0.7,
    lamps: {
      on: false, bulb: 0xffdca8, glow: 0xffc27a, glowOpacity: 0.15,
      light: 0xffb45e, intensity: 0, distance: 30
    },
    particles: {
      kind: 'drizzle', count: 700, color: 0xc8d4de, size: 0.11, opacity: 0.5,
      additive: false, box: 46, top: 34, fall: [10, 15], drift: 1.6, lateral: 0.4
    }
  }
};

export const THEME_ORDER = ['winter', 'sunset', 'mist'];
