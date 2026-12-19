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

// Дополнительные погодные пресеты. вложенные палитры наследуются от базовых
// сцен, поэтому все новые темы поддерживают существующий рендерер.
Object.assign(THEMES, {
  rain: {
    ...THEMES.winter,
    id: 'rain', name: 'Дождь · Ночь', radio: 'FM 102.2 · RAIN DRIVE',
    menuNote: 'дождь · мокрый асфальт · ночная дорога', night: 0.65,
    sky: { top: 0x101923, mid: 0x26394a, bottom: 0x33434e },
    fog: { color: 0x33434e, density: 0.009 },
    exposure: 0.95,
    hemi: { sky: 0x6d8297, ground: 0x171d22, intensity: 0.9 },
    ambient: { color: 0x354656, intensity: 0.28 },
    sun: { color: 0x9fb4c8, intensity: 0.65, offset: [-60, 70, -90] },
    celestial: { ...THEMES.winter.celestial, core: 0xb8c9d8, glow: 0x637b96 },
    stars: 0.1,
    road: { snow: 0, roughness: 0.38, metalness: 0.22 },
    terrain: { ...THEMES.mist.terrain, palette: [[0.12, 0.18, 0.15], [0.25, 0.31, 0.25]] },
    tree: 'green', treeCount: 14, marksOpacity: 0.65,
    lamps: { ...THEMES.winter.lamps, on: true, intensity: 70, glowOpacity: 0.65 },
    particles: {
      kind: 'rain', count: 1500, color: 0xaebfd0, size: 0.10, opacity: 0.65,
      additive: false, box: 52, top: 42, fall: [16, 24], drift: 2.8, lateral: 1.0
    }
  },

  storm: {
    ...THEMES.winter,
    id: 'storm', name: 'Гроза · Ночь', radio: 'FM 104.4 · STORM WATCH',
    menuNote: 'гроза · ливень · плохая видимость', night: 0.9,
    sky: { top: 0x080b12, mid: 0x171d2c, bottom: 0x252b38 },
    fog: { color: 0x252b38, density: 0.014 },
    exposure: 0.82,
    hemi: { sky: 0x45536b, ground: 0x0c1016, intensity: 0.55 },
    ambient: { color: 0x26313f, intensity: 0.20 },
    sun: { color: 0x718099, intensity: 0.25, offset: [-60, 70, -90] },
    celestial: { ...THEMES.winter.celestial, core: 0x71819a, glow: 0x35435c, coreOpacity: 0.35, glowOpacity: 0.15 },
    stars: 0,
    road: { snow: 0, roughness: 0.32, metalness: 0.25 },
    terrain: { ...THEMES.mist.terrain, palette: [[0.07, 0.11, 0.10], [0.16, 0.20, 0.17]] },
    tree: 'green', treeCount: 12, marksOpacity: 0.55,
    lamps: { ...THEMES.winter.lamps, on: true, intensity: 110, glowOpacity: 0.9 },
    lightning: true,
    particles: {
      kind: 'rain', count: 2200, color: 0x91a5ba, size: 0.13, opacity: 0.8,
      additive: false, box: 58, top: 48, fall: [22, 32], drift: 5.0, lateral: 1.8
    }
  },

  clear: {
    ...THEMES.sunset,
    id: 'clear', name: 'Ясно · День', radio: 'FM 99.1 · CLEAR ROAD',
    menuNote: 'ясно · сухая дорога · дневной свет', night: 0,
    sky: { top: 0x4f83b8, mid: 0xa9d4e8, bottom: 0xe7d6a0 },
    fog: { color: 0xc5d9df, density: 0.0028 },
    exposure: 1.1,
    hemi: { sky: 0xc4e2ff, ground: 0x53613a, intensity: 1.4 },
    ambient: { color: 0x6c7d68, intensity: 0.25 },
    sun: { color: 0xfff0c4, intensity: 3.0, offset: [-80, 100, -120] },
    celestial: { core: 0xfff7d6, glow: 0xffc56f, coreSize: 80, glowSize: 420, coreOpacity: 1, glowOpacity: 0.55 },
    stars: 0,
    road: { snow: 0, roughness: 0.58, metalness: 0.08 },
    terrain: { ...THEMES.sunset.terrain, palette: [[0.20, 0.34, 0.12], [0.48, 0.52, 0.20]] },
    tree: 'green', treeCount: 18, marksOpacity: 0.78,
    lamps: { ...THEMES.sunset.lamps, on: false, intensity: 0 },
    particles: {
      kind: 'motes', count: 160, color: 0xfff0c0, size: 0.16, opacity: 0.35,
      additive: true, box: 42, top: 22, fall: [0.1, 0.4], drift: 0.4, lateral: 0.2
    }
  },

  snowDay: {
    ...THEMES.winter,
    id: 'snowDay', name: 'Снег · День', radio: 'FM 105.0 · SNOW DAY',
    menuNote: 'снег · день · заснеженные поля', night: 0.05,
    sky: { top: 0x7897b5, mid: 0xd5e2ea, bottom: 0xe8e4d8 },
    fog: { color: 0xd5e0e5, density: 0.006 },
    exposure: 1.08,
    hemi: { sky: 0xe3efff, ground: 0x69717a, intensity: 1.5 },
    ambient: { color: 0x7c8790, intensity: 0.3 },
    sun: { color: 0xfff4df, intensity: 2.2, offset: [-50, 80, -100] },
    celestial: { core: 0xffffff, glow: 0xd7e5f2, coreSize: 65, glowSize: 300, coreOpacity: 1, glowOpacity: 0.45 },
    stars: 0,
    road: { snow: 1, roughness: 0.78, metalness: 0.04 },
    terrain: { ...THEMES.winter.terrain, palette: [[0.62, 0.70, 0.80], [0.82, 0.86, 0.90]] },
    tree: 'snowy', treeCount: 14, marksOpacity: 0.68,
    lamps: { ...THEMES.winter.lamps, on: false, intensity: 0, glowOpacity: 0.15 },
    particles: {
      kind: 'snow', count: 1200, color: 0xf0f5fb, size: 0.24, opacity: 0.75,
      additive: false, box: 56, top: 44, fall: [2.0, 4.2], drift: 1.5, lateral: 0.7
    }
  }
});

export const THEME_ORDER = ['winter', 'sunset', 'mist', 'rain', 'storm', 'clear', 'snowDay'];
