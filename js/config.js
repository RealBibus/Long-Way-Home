// Общие константы игры

export const SETTINGS_KEY = 'lwh.settings.v4';
export const SETTINGS_KEY_OLD = 'lwh.settings.v3';

export const BINDING_ACTIONS = ['up', 'down', 'left', 'right', 'hand', 'camera', 'reset', 'autopilot'];

export const SETTINGS_DEFAULTS = {
  sensitivity: 1,
  traffic: 'mid',          // low | mid | high (в онлайне выбирает только хост)
  effects: true,           // частицы в воздухе (снег / пыльца / морось)
  theme: 'winter',         // id сцены и погоды из themes.js (в онлайне выбирает только хост)
  camera: 'chase',         // chase | first
  carModel: 'auto',        // auto | procedural | car1 | car2 — модель машины игрока
  bindings: {              // массивы сохраняют альтернативные клавиши по умолчанию
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    hand: ['Space'],
    camera: ['KeyC'],
    reset: ['KeyR'],
    autopilot: ['KeyP']
  }
};

export const TRAFFIC_MAX = { low: 7, mid: 14, high: 24 };
export const TRAFFIC_DEFAULT = 'mid';

export const ONLINE = {
  MAX_PLAYERS: 4,
  START_S: 120,
  COLORS: [0xc75c2c, 0x3f7fbf, 0x6fae5a, 0xd9a441],
  STATE_RATE: 0.05,        // период отправки своей позиции, с
  RECONNECT_SECONDS: 15,   // сколько пытаемся переподключиться, прежде чем выйти в меню
  RECONNECT_RETRY: 1.1,    // пауза между попытками, с
  RECONNECT_TIMEOUT: 2600, // таймаут одной попытки подключения, мс
  THEME_IDS: ['winter', 'sunset', 'mist', 'rain', 'storm', 'clear', 'snowDay'],
  TRAFFIC_KEYS: ['low', 'mid', 'high']
};

export const ROAD = {
  STEP: 4,               // шаг узлов осевой линии, м
  CHUNK_NODES: 20,       // узлов в чанке
  HALF: 8,               // максимальная половина ширины дороги (шоссе 2+2 по 4 м)
  LANE_W: 4,             // ширина полосы, м
  DASH_PERIOD: 9,        // период прерывистой разметки, м
  DASH_LEN: 3,           // длина штриха, м
  SHOULDER: 1600,        // докуда тянется поле по обе стороны дороги
  MAX_CURV: 0.0092,      // макс. кривизна (радиус ~109 м)
  MAX_SLOPE: 0.05,       // макс. уклон (5%)
  LAMP_SPACING: 36,      // шаг фонарей, м
  VIEW_BEHIND: 150,      // сколько метров дороги держим позади
  VIEW_AHEAD: 440        // сколько метров строим впереди
};

export const CHUNK_LEN = ROAD.STEP * ROAD.CHUNK_NODES; // 80 м

export const PLAYER = {
  MAX_SPEED: 52,         // м/с (~187 км/ч)
  REVERSE_SPEED: 11,
  START_SPEED: 13
};
