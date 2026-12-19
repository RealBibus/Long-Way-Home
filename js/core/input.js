// Клавиатура: газ/тормоз/руль/ручник + разовые действия (Esc, R, C, P)

const GAME_CODES = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space'
]);

export class Input {
  constructor({ onEscape, onReset, onCamera, onAutopilot, canPlay }) {
    this.keys = { up: false, down: false, left: false, right: false, hand: false };
    this.onEscape = onEscape;
    this.onReset = onReset;
    this.onCamera = onCamera;
    this.onAutopilot = onAutopilot;
    this.canPlay = canPlay;

    addEventListener('keydown', e => this.handleDown(e));
    addEventListener('keyup', e => this.handleUp(e));
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });
  }

  handleDown(e) {
    if (GAME_CODES.has(e.code)) {
      if (!this.canPlay()) return;
      e.preventDefault();
      this.setKey(e.code, true);
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Escape') this.onEscape();
    else if (e.code === 'KeyR' && this.canPlay()) this.onReset();
    else if (e.code === 'KeyC' && this.canPlay()) this.onCamera();
    else if (e.code === 'KeyP' && this.canPlay()) this.onAutopilot();
  }

  handleUp(e) {
    if (GAME_CODES.has(e.code)) this.setKey(e.code, false);
  }

  setKey(code, down) {
    switch (code) {
      case 'KeyW': case 'ArrowUp': this.keys.up = down; break;
      case 'KeyS': case 'ArrowDown': this.keys.down = down; break;
      case 'KeyA': case 'ArrowLeft': this.keys.left = down; break;
      case 'KeyD': case 'ArrowRight': this.keys.right = down; break;
      case 'Space': this.keys.hand = down; break;
    }
  }

  clear() {
    this.keys.up = this.keys.down = this.keys.left = this.keys.right = this.keys.hand = false;
  }
}
