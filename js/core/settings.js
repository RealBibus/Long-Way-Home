// Хранилище настроек: значения по умолчанию, валидация, localStorage.
import { SETTINGS_KEY, SETTINGS_KEY_OLD, SETTINGS_DEFAULTS, TRAFFIC_MAX } from '../config.js';
import { THEMES } from '../themes.js';
import { clamp } from './utils.js';

function sanitize(raw) {
  const out = { ...SETTINGS_DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;

  const sens = Number(raw.sensitivity);
  if (Number.isFinite(sens)) out.sensitivity = clamp(sens, 0.5, 1.8);

  if (typeof raw.traffic === 'string' && raw.traffic in TRAFFIC_MAX) out.traffic = raw.traffic;
  if (typeof raw.theme === 'string' && raw.theme in THEMES) out.theme = raw.theme;
  if (raw.camera === 'first' || raw.camera === 'chase') out.camera = raw.camera;
  if (typeof raw.effects === 'boolean') out.effects = raw.effects;

  // миграция со старой версии настроек (snow -> effects)
  if (typeof raw.effects !== 'boolean' && typeof raw.snow === 'boolean') out.effects = raw.snow;
  return out;
}

export class SettingsStore {
  constructor() {
    this.data = { ...SETTINGS_DEFAULTS };
    this.load();
  }

  load() {
    try {
      let raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) raw = localStorage.getItem(SETTINGS_KEY_OLD);
      if (raw) this.data = { ...this.data, ...sanitize(JSON.parse(raw)) };
    } catch (e) {
      // localStorage может быть недоступен (приватный режим, file:// и т.п.)
    }
  }

  save() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.data));
    } catch (e) { /* игнорируем */ }
  }

  set(key, value) {
    this.data[key] = value;
    this.save();
  }
}
