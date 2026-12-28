// Хранилище настроек: значения по умолчанию, валидация, localStorage.
import { SETTINGS_KEY, SETTINGS_KEY_OLD, SETTINGS_DEFAULTS, BINDING_ACTIONS, TRAFFIC_MAX } from '../config.js';
import { THEMES } from '../themes.js';
import { clamp } from './utils.js';

function cloneBindings(bindings) {
  const out = {};
  for (const action of BINDING_ACTIONS) {
    const value = bindings && bindings[action];
    out[action] = Array.isArray(value)
      ? value.filter(code => typeof code === 'string' && code.length).slice(0, 4)
      : [...SETTINGS_DEFAULTS.bindings[action]];
  }
  return out;
}

function sanitizeBindings(raw) {
  const out = cloneBindings(SETTINGS_DEFAULTS.bindings);
  if (!raw || typeof raw !== 'object') return out;
  for (const action of BINDING_ACTIONS) {
    const value = raw[action];
    if (typeof value === 'string' && /^[A-Za-z0-9]+$/.test(value)) {
      out[action] = [value];
    } else if (Array.isArray(value)) {
      const codes = value
        .filter(code => typeof code === 'string' && /^[A-Za-z0-9]+$/.test(code))
        .slice(0, 4);
      if (codes.length) out[action] = [...new Set(codes)];
    }
  }
  return out;
}

function sanitize(raw) {
  const out = { ...SETTINGS_DEFAULTS, bindings: cloneBindings(SETTINGS_DEFAULTS.bindings) };
  if (!raw || typeof raw !== 'object') return out;

  const sens = Number(raw.sensitivity);
  if (Number.isFinite(sens)) out.sensitivity = clamp(sens, 0.5, 1.8);

  if (typeof raw.traffic === 'string' && raw.traffic in TRAFFIC_MAX) out.traffic = raw.traffic;
  if (typeof raw.theme === 'string' && raw.theme in THEMES) out.theme = raw.theme;
  if (raw.camera === 'first' || raw.camera === 'chase') out.camera = raw.camera;
  if (raw.carModel === 'auto' || raw.carModel === 'procedural' || raw.carModel === 'car1' || raw.carModel === 'car2') {
    out.carModel = raw.carModel;
  }
  if (typeof raw.effects === 'boolean') out.effects = raw.effects;
  out.bindings = sanitizeBindings(raw.bindings);

  // миграция со старой версии настроек (snow -> effects)
  if (typeof raw.effects !== 'boolean' && typeof raw.snow === 'boolean') out.effects = raw.snow;
  return out;
}

export class SettingsStore {
  constructor() {
    this.data = { ...SETTINGS_DEFAULTS, bindings: cloneBindings(SETTINGS_DEFAULTS.bindings) };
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
    this.data[key] = key === 'bindings' ? sanitizeBindings(value) : value;
    this.save();
  }

  resetBindings() {
    this.data.bindings = cloneBindings(SETTINGS_DEFAULTS.bindings);
    this.save();
  }
}
