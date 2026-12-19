// Клавиатура с сохраняемыми привязками. Escape остаётся фиксированной клавишей паузы.
import { SETTINGS_DEFAULTS, BINDING_ACTIONS } from '../config.js';

const DRIVING_ACTIONS = new Set(['up', 'down', 'left', 'right', 'hand']);

export class Input {
  constructor({ onEscape, onReset, onCamera, onAutopilot, getBindings, canPlay }) {
    this.keys = { up: false, down: false, left: false, right: false, hand: false };
    this.onEscape = onEscape;
    this.onReset = onReset;
    this.onCamera = onCamera;
    this.onAutopilot = onAutopilot;
    this.getBindings = getBindings || (() => SETTINGS_DEFAULTS.bindings);
    this.canPlay = canPlay;
    this.pressed = new Map();
    this.actionCodes = new Map();

    addEventListener('keydown', e => this.handleDown(e));
    addEventListener('keyup', e => this.handleUp(e));
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });
  }

  actionForCode(code) {
    const bindings = this.getBindings() || SETTINGS_DEFAULTS.bindings;
    for (const action of BINDING_ACTIONS) {
      const codes = bindings[action] || [];
      if (codes.includes(code)) return action;
    }
    return null;
  }

  handleDown(e) {
    const action = this.actionForCode(e.code);
    if (action) {
      if (!this.canPlay()) return;
      e.preventDefault();
      if (DRIVING_ACTIONS.has(action)) {
        this.pressed.set(e.code, action);
        if (!this.actionCodes.has(action)) this.actionCodes.set(action, new Set());
        this.actionCodes.get(action).add(e.code);
        this.setKey(action, true);
        return;
      }
      if (e.repeat) return;
      if (action === 'reset' && this.onReset) this.onReset();
      else if (action === 'camera' && this.onCamera) this.onCamera();
      else if (action === 'autopilot' && this.onAutopilot) this.onAutopilot();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Escape') this.onEscape();
  }

  handleUp(e) {
    const action = this.pressed.get(e.code) || this.actionForCode(e.code);
    if (!action) return;
    this.pressed.delete(e.code);
    if (!DRIVING_ACTIONS.has(action)) return;
    const codes = this.actionCodes.get(action);
    if (codes) {
      codes.delete(e.code);
      if (codes.size) {
        this.setKey(action, true);
        return;
      }
      this.actionCodes.delete(action);
    }
    this.setKey(action, false);
  }

  setKey(action, down) {
    if (Object.prototype.hasOwnProperty.call(this.keys, action)) this.keys[action] = down;
  }

  clear() {
    this.keys.up = this.keys.down = this.keys.left = this.keys.right = this.keys.hand = false;
    this.pressed.clear();
    this.actionCodes.clear();
  }
}
