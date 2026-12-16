// Осмотр камеры зажатой ЛКМ: смещение взгляда (рыскание/тангаж),
// плавно возвращается к центру после отпускания кнопки.
import { clamp } from './utils.js';

export class MouseLook {
  constructor(element) {
    this.el = element;
    this.enabled = false;
    this.dragging = false;
    this.pointerId = null;
    this.lastX = 0;
    this.lastY = 0;

    this.yaw = 0;         // текущее сглаженное смещение взгляда
    this.pitch = 0;
    this.targetYaw = 0;   // цель, задаваемая мышью
    this.targetPitch = 0;

    this.mode = 'chase';
    this.yawLimit = Math.PI;
    this.minPitch = -0.35;
    this.maxPitch = 0.2;
    this.sensitivity = 0.0042;
    this.returnRate = 6.5;

    element.addEventListener('pointerdown', e => this.onDown(e));
    element.addEventListener('pointermove', e => this.onMove(e));
    element.addEventListener('pointerup', e => this.onUp(e));
    element.addEventListener('pointercancel', e => this.onUp(e));
    element.addEventListener('lostpointercapture', e => this.onUp(e));
    element.addEventListener('contextmenu', e => {
      if (this.enabled) e.preventDefault();
    });
    window.addEventListener('blur', () => { this.dragging = false; this.pointerId = null; });
  }

  setEnabled(on) {
    if (this.enabled === on) return;
    this.enabled = on;
    if (!on) {
      this.dragging = false;
      this.pointerId = null;
    }
  }

  setMode(mode) {
    this.mode = mode === 'first' ? 'first' : 'chase';
    if (this.mode === 'first') {
      this.yawLimit = 1.55;      // осмотреться вбок из-за руля
      this.minPitch = -0.55;
      this.maxPitch = 0.65;
    } else {
      this.yawLimit = Math.PI;   // обзор вокруг машины
      this.minPitch = -0.35;
      this.maxPitch = 0.2;
    }
    this.targetYaw = clamp(this.targetYaw, -this.yawLimit, this.yawLimit);
    this.targetPitch = clamp(this.targetPitch, this.minPitch, this.maxPitch);
  }

  reset() {
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.dragging = false;
    this.pointerId = null;
  }

  onDown(e) {
    if (!this.enabled || e.button !== 0) return;
    this.dragging = true;
    this.pointerId = e.pointerId;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    try { this.el.setPointerCapture(e.pointerId); } catch (e2) { /* не критично */ }
    e.preventDefault();
  }

  onMove(e) {
    if (!this.dragging || !this.enabled || e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    const sens = this.sensitivity;
    this.targetYaw = clamp(this.targetYaw + dx * sens, -this.yawLimit, this.yawLimit);
    this.targetPitch = clamp(this.targetPitch - dy * sens * 0.78, this.minPitch, this.maxPitch);
    e.preventDefault();
  }

  onUp(e) {
    if (e && this.pointerId !== null && e.pointerId !== this.pointerId) return;
    this.dragging = false;
    this.pointerId = null;
  }

  update(dt) {
    if (!this.dragging || !this.enabled) {
      const decay = Math.exp(-dt * this.returnRate);
      this.targetYaw *= decay;
      this.targetPitch *= decay;
      if (Math.abs(this.targetYaw) < 0.0005) this.targetYaw = 0;
      if (Math.abs(this.targetPitch) < 0.0005) this.targetPitch = 0;
    }
    const k = 1 - Math.exp(-dt * 18);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
  }
}
