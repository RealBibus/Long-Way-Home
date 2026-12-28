// Оркестратор игры: рендерер, сцена, состояние (меню / заезд / пауза),
// связка мира, трафика, игрока, камеры, настроек, онлайн-лобби и DOM-интерфейса.
import * as THREE from 'three';
import { PLAYER, TRAFFIC_MAX, ONLINE, BINDING_ACTIONS } from '../config.js';
import { THEMES } from '../themes.js';
import { SettingsStore } from '../core/settings.js';
import { Input } from '../core/input.js';
import { MouseLook } from '../core/mouseLook.js';
import { clamp } from '../core/utils.js';
import { updateClusterDisplay } from '../core/textures.js';
import { RoadPath } from '../world/roadPath.js';
import { Environment } from '../world/environment.js';
import { World } from '../world/world.js';
import { Traffic } from '../world/traffic.js';
import { Player } from './player.js';
import { Autopilot } from './autopilot.js';
import { CameraRig } from './cameraRig.js';
import { RemotePlayers } from './remotePlayers.js';
import { setCarNightFactor, PLAYER_COLOR } from './carModel.js';
import { OnlineClient } from '../online/onlineClient.js';

export const STATE = { MENU: 'menu', PLAYING: 'playing', PAUSED: 'paused' };

const ATTRACT_START = 130;

function ruPlural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

function keyLabel(code) {
  code = String(code || '');
  const names = {
    Space: 'ПРОБЕЛ', Escape: 'ESC', ControlLeft: 'Л CTRL', ControlRight: 'П CTRL',
    ShiftLeft: 'Л SHIFT', ShiftRight: 'П SHIFT', AltLeft: 'Л ALT', AltRight: 'П ALT',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Backspace: 'BACKSPACE', Enter: 'ENTER', Tab: 'TAB'
  };
  if (names[code]) return names[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
  return code;
}

export class Game {
  constructor(rootEl) {
    /* ---------- настройки ---------- */
    this.store = new SettingsStore();
    this.settings = this.store.data;

    /* ---------- рендерер, сцена, камера ---------- */
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(innerWidth, innerHeight);
    // ограничиваем pixel ratio (1.5) и дальше адаптируем его под FPS
    this.pixelCap = Math.min(window.devicePixelRatio || 1, 1.5);
    this.pixelRatio = this.pixelCap;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    rootEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0a0e15, 0.0072);

    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 2600);
    this.camera.position.set(0, 3.4, 12);

    /* ---------- мир ---------- */
    this.road = new RoadPath();
    this.road.init();

    this.env = new Environment(this.renderer, this.scene, this.camera);
    this.world = new World(this.scene, this.road, this.env.mats);
    this.traffic = new Traffic(this.scene, this.road);
    this.player = new Player(this.scene, this.settings.carModel);
    this.autopilot = new Autopilot();
    this.remote = new RemotePlayers(this.scene, this.road);
    this.rig = new CameraRig(this.camera);
    this.rig.resetAttract(ATTRACT_START);

    /* ---------- состояние ---------- */
    this.state = STATE.MENU;
    this.settingsOpen = false;
    this.settingsReturn = 'menu';
    this.keyCapture = null;
    this.elapsed = 0;
    this.clock = new THREE.Clock(false);
    this.hudClock = 0;
    this.lastKmh = -1;
    this.lastDist = '';
    this.lastTimeTxt = '';
    this.flashTimer = 0;
    this.clusterClock = 0;
    this.perfAcc = 0;
    this.perfFrames = 0;
    this.theme = THEMES.winter;

    // онлайн
    this.onlineOpen = false;
    this.onlineActive = false;
    this.onlineBusy = false;
    this.onlineLobby = null;
    this.onlineMembers = [];
    this.onlineCode = null;
    this.onlineLanUrl = '';
    this.onlineName = '';
    this.onlineTheme = 'winter';
    this.onlineTraffic = 'mid';
    this.onlineSendClock = 0;
    this.offlineToastTimer = 0;

    // переподключение
    this.reconnecting = false;
    this.reconnectInterval = null;
    this.reconnectAttempting = false;
    this.reconnectNextAt = 0;
    this.reconnectDeadline = 0;
    this.reconnectCode = '';
    this.reconnectName = '';

    this.online = new OnlineClient({
      onLobby: msg => this.onOnlineLobby(msg),
      onStarted: msg => this.onOnlineStarted(msg),
      onStates: players => this.onOnlineStates(players),
      onTraffic: cars => this.onOnlineTraffic(cars),
      onError: msg => this.onOnlineError(msg),
      onClose: wasJoined => this.onOnlineClose(wasJoined)
    });

    // столкновение — только короткая вспышка, без тряски камеры
    this.onCrash = () => {
      this.flash();
    };

    /* ---------- DOM и ввод ---------- */
    this.ui = this.collectUi();
    this.bindUi();

    this.input = new Input({
      onEscape: () => this.onEscape(),
      onReset: () => this.recoverToRoad(),
      onCamera: () => this.toggleCamera(),
      onAutopilot: () => this.toggleAutopilot(),
      getBindings: () => this.settings.bindings,
      canPlay: () => this.state === STATE.PLAYING && !this.settingsOpen && !this.reconnecting
    });

    this.mouseLook = new MouseLook(this.renderer.domElement);
    this.mouseLook.setMode(this.settings.camera);

    addEventListener('resize', () => this.onResize());

    /* ---------- стартовое наполнение мира ---------- */
    this.applyTheme(this.settings.theme || 'winter', true);
    this.traffic.setMax(TRAFFIC_MAX[this.settings.traffic] || 14);
    this.traffic.fill(this.rig.attractS + 20, 6);
    this.syncSettingsUI();
    this.updateAutopilotHud();

    this.show(this.ui.menu, true);
    this.show(this.ui.hud, false);
    this.show(this.ui.pause, false);
    this.show(this.ui.settings, false);
    this.show(this.ui.online, false);
    this.show(this.ui.reconnect, false);
    this.rig.updateAttract(0.001, 0, this.road);

    // ссылка ?join=КОД открывает окно онлайн-лобби с готовым кодом
    this.initOnlineIdentity();
  }

  /* ================== DOM ================== */
  collectUi() {
    const $ = id => document.getElementById(id);
    return {
      menu: $('menu'),
      menuNote: $('menuNote'),
      hud: $('hud'),
      hudDist: $('hudDist'),
      hudTime: $('hudTime'),
      hudSpeed: $('hudSpeed'),
      hudRadio: $('hudRadio'),
      hudMode: $('hudMode'),
      hudOnline: $('hudOnline'),
      hudHint: $('hudHint'),
      pause: $('pause'),
      pausedOnline: $('pausedOnline'),
      settings: $('settings'),
      flash: $('flash'),
      // переподключение
      reconnect: $('reconnect'),
      recCount: $('recCount'),
      recNote: $('recNote'),
      // онлайн
      online: $('online'),
      onlineTitle: $('onlineTitle'),
      onlineJoinView: $('onlineJoinView'),
      onlineLobbyView: $('onlineLobbyView'),
      onlineName: $('onlineName'),
      btnCreateLobby: $('btnCreateLobby'),
      onlineCodeInput: $('onlineCodeInput'),
      btnJoinLobby: $('btnJoinLobby'),
      onlineStatus: $('onlineStatus'),
      onlineCode: $('onlineCode'),
      onlineSeed: $('onlineSeed'),
      onlineCount: $('onlineCount'),
      onlineMembers: $('onlineMembers'),
      onlineLink: $('onlineLink'),
      onlineLobbyStatus: $('onlineLobbyStatus'),
      onlineSetTheme: $('onlineSetTheme'),
      onlineSetTraffic: $('onlineSetTraffic'),
      onlineSettingsNote: $('onlineSettingsNote'),
      btnOnlineStart: $('btnOnlineStart'),
      btnCopyCode: $('btnCopyCode'),
      btnOnlineLeave: $('btnOnlineLeave'),
      btnOnlineBack: $('btnOnlineBack'),
      // меню
      btnStart: $('btnStart'),
      btnJoin: $('btnJoin'),
      btnSettings: $('btnSettings'),
      btnSettingsBack: $('btnSettingsBack'),
      btnResume: $('btnResume'),
      btnRestart: $('btnRestart'),
      btnPauseSettings: $('btnPauseSettings'),
      btnToMenu: $('btnToMenu'),
      setTheme: $('setTheme'),
      setCamera: $('setCamera'),
      setCarModel: $('setCarModel'),
      setSens: $('setSens'),
      setSensVal: $('setSensVal'),
      setTraffic: $('setTraffic'),
      setEffects: $('setEffects'),
      setBindings: $('setBindings'),
      bindingsHint: $('bindingsHint'),
      btnResetBindings: $('btnResetBindings'),
      settingsOnlineNote: $('settingsOnlineNote')
    };
  }

  show(el, on) {
    el.classList.toggle('gone', !on);
    if (el === this.ui.hud) document.body.classList.toggle('hud-on', on);
  }

  blurActive() {
    const ae = document.activeElement;
    if (ae && ae !== document.body && typeof ae.blur === 'function') ae.blur();
  }

  bindUi() {
    const ui = this.ui;

    ui.btnStart.addEventListener('click', () => this.beginRun(this.rig.attractS + 60));
    ui.btnJoin.addEventListener('click', () => this.openOnlinePanel());
    ui.btnSettings.addEventListener('click', () => this.openSettings('menu'));
    ui.btnSettingsBack.addEventListener('click', () => this.closeSettings());
    ui.btnResume.addEventListener('click', () => this.resumeGame());
    ui.btnRestart.addEventListener('click', () => this.restartRun());
    ui.btnPauseSettings.addEventListener('click', () => this.openSettings('pause'));
    ui.btnToMenu.addEventListener('click', () => this.toMenu());

    ui.setSens.addEventListener('input', () => {
      const v = clamp(parseFloat(ui.setSens.value) || 1, 0.5, 1.8);
      this.settings.sensitivity = v;
      ui.setSensVal.textContent = v.toFixed(2);
      this.store.save();
    });

    ui.setTraffic.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.traffic;
        if (this.onlineSettingsGuard('traffic', key)) return;
        this.store.set('traffic', key);
        this.applyTrafficLimit();
        this.syncSettingsUI();
      });
    });

    ui.setTheme.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.theme;
        if (this.onlineSettingsGuard('theme', id)) return;
        if (this.settings.theme === id) return;
        this.store.set('theme', id);
        this.syncSettingsUI();
        this.applyTheme(id);
      });
    });

    ui.setCamera.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => this.setCamera(btn.dataset.camera));
    });

    ui.setCarModel.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => this.setCarModel(btn.dataset.carmodel));
    });

    const toggleRow = (el, key) => {
      el.addEventListener('click', () => {
        this.store.set(key, !this.settings[key]);
        this.syncSettingsUI();
      });
    };
    toggleRow(ui.setEffects, 'effects');

    ui.setBindings.querySelectorAll('button[data-action]').forEach(btn => {
      btn.addEventListener('click', () => this.beginKeyCapture(btn.dataset.action));
    });
    ui.btnResetBindings.addEventListener('click', () => {
      this.keyCapture = null;
      this.store.resetBindings();
      this.syncSettingsUI();
    });
    // Capture-фазовый обработчик перехватывает клавишу до игрового Input.
    addEventListener('keydown', e => this.captureKey(e), true);

    /* ---------- онлайн-лобби ---------- */
    ui.onlineName.addEventListener('input', () => this.saveOnlineName());
    ui.btnCreateLobby.addEventListener('click', () => this.doCreateLobby());
    ui.btnJoinLobby.addEventListener('click', () => this.doJoinLobby());
    ui.onlineCodeInput.addEventListener('input', () => {
      ui.onlineCodeInput.value = ui.onlineCodeInput.value
        .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });
    ui.onlineCodeInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this.doJoinLobby(); }
    });
    ui.onlineName.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this.doCreateLobby(); }
    });
    ui.onlineSetTheme.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!this.isOnlineHost()) return;
        const lobby = this.onlineLobby || this.online.lobby;
        if (!lobby) return;
        this.online.sendSettings({
          theme: btn.dataset.theme,
          traffic: lobby.traffic || this.onlineTraffic
        });
      });
    });
    ui.onlineSetTraffic.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!this.isOnlineHost()) return;
        const lobby = this.onlineLobby || this.online.lobby;
        if (!lobby) return;
        this.online.sendSettings({
          theme: lobby.theme || this.onlineTheme,
          traffic: btn.dataset.traffic
        });
      });
    });
    ui.btnOnlineStart.addEventListener('click', () => {
      const lobby = this.online.lobby;
      if (!lobby || lobby.you !== lobby.hostId) return;
      ui.onlineLobbyStatus.textContent = 'Запускаем заезд…';
      ui.onlineLobbyStatus.classList.add('ok');
      this.online.start();
    });
    ui.btnOnlineLeave.addEventListener('click', () => this.goToJoinView('Вы вышли из лобби'));
    ui.btnCopyCode.addEventListener('click', () => {
      if (!this.onlineCode) return;
      this.copyText(this.onlineCode, ui.btnCopyCode, 'СКОПИРОВАНО');
    });
    ui.btnOnlineBack.addEventListener('click', () => this.closeOnlinePanel());
  }

  /* ================== Переназначение клавиш ================== */
  beginKeyCapture(action) {
    if (!BINDING_ACTIONS.includes(action)) return;
    this.keyCapture = { action };
    if (this.input) this.input.clear();
    this.syncSettingsUI();
  }

  captureKey(e) {
    if (!this.keyCapture) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape' || !e.code) {
      this.keyCapture = null;
      this.syncSettingsUI();
      return;
    }

    const action = this.keyCapture.action;
    const bindings = this.settings.bindings;
    if ((bindings[action] || []).includes(e.code)) {
      this.keyCapture = null;
      this.syncSettingsUI();
      return;
    }

    // Если клавиша занята другим действием, меняем привязки местами.
    const previous = (bindings[action] || [])[0];
    for (const other of BINDING_ACTIONS) {
      if (other === action) continue;
      const codes = bindings[other] || [];
      const had = codes.includes(e.code);
      bindings[other] = codes.filter(code => code !== e.code);
      if (had && !bindings[other].length && previous) bindings[other] = [previous];
    }
    bindings[action] = [e.code, ...(bindings[action] || []).filter(code => code !== e.code)];
    this.store.set('bindings', bindings);
    this.keyCapture = null;
    if (this.input) this.input.clear();
    this.syncSettingsUI();
  }

  updateControlHints() {
    const bindings = this.settings.bindings;
    const primary = action => keyLabel((bindings[action] && bindings[action][0]) || '');
    this.ui.hudHint.innerHTML =
      `${primary('up')} / ${primary('down')} — газ и тормоз &nbsp;·&nbsp; ${primary('left')} / ${primary('right')} — руль &nbsp;·&nbsp; ${primary('hand')} — ручник<br>` +
      `${primary('camera')} — камера &nbsp;·&nbsp; ${primary('autopilot')} — автопилот &nbsp;·&nbsp; ЛКМ — осмотреться &nbsp;·&nbsp; ${primary('reset')} — на дорогу &nbsp;·&nbsp; ESC — пауза`;
  }

  /* ================== Онлайн-настройки: хост и гости ================== */
  inOnlineContext() {
    return this.onlineActive || !!(this.online.lobby && this.online.joined);
  }

  isOnlineHost() {
    const lobby = this.onlineLobby || this.online.lobby;
    return !!(lobby && lobby.you === lobby.hostId);
  }

  // Возвращает true, если клик по настройке сцены/трафика обработан онлайном
  // (хост отправляет выбор на сервер, гость — ничего не меняет).
  onlineSettingsGuard(kind, value) {
    if (!this.inOnlineContext()) return false;
    if (!this.isOnlineHost()) return true;
    const lobby = this.onlineLobby || this.online.lobby;
    if (!lobby) return true;
    this.online.sendSettings({
      theme: kind === 'theme' ? value : (lobby.theme || this.onlineTheme),
      traffic: kind === 'traffic' ? value : (lobby.traffic || this.onlineTraffic)
    });
    return true;
  }

  // Применяем настройки, пришедшие с сервера (одинаковые у всех участников).
  applyOnlineSettings(themeId, trafficKey) {
    if (typeof themeId === 'string' && ONLINE.THEME_IDS.includes(themeId)) this.onlineTheme = themeId;
    if (typeof trafficKey === 'string' && ONLINE.TRAFFIC_KEYS.includes(trafficKey)) this.onlineTraffic = trafficKey;
    if (!this.inOnlineContext()) return;
    if (this.theme.id !== this.onlineTheme) this.applyTheme(this.onlineTheme);
    this.applyTrafficLimit();
    this.syncSettingsUI();
  }

  // Возврат к личным настройкам после выхода из онлайна.
  restoreLocalTheme() {
    const id = this.settings.theme && THEMES[this.settings.theme] ? this.settings.theme : 'winter';
    if (!this.theme || this.theme.id !== id) this.applyTheme(id);
    this.applyTrafficLimit();
    this.syncSettingsUI();
  }

  syncSettingsUI() {
    const s = this.settings, ui = this.ui;
    const onlineCtx = this.inOnlineContext();
    const host = this.isOnlineHost();
    const themeId = onlineCtx ? this.onlineTheme : s.theme;
    const trafficKey = onlineCtx ? this.onlineTraffic : s.traffic;
    const locked = onlineCtx && !host;

    ui.setSens.value = s.sensitivity;
    ui.setSensVal.textContent = Number(s.sensitivity).toFixed(2);

    ui.setCamera.querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset.camera === s.camera);
    });
    ui.setCarModel.querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset.carmodel === s.carModel);
    });
    ui.setTraffic.querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset.traffic === trafficKey);
      b.disabled = locked;
    });
    ui.setTheme.querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset.theme === themeId);
      b.disabled = locked;
    });

    const setToggle = (el, on) => {
      el.classList.toggle('on', on);
      el.textContent = on ? 'вкл' : 'выкл';
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    setToggle(ui.setEffects, !!s.effects);

    ui.setBindings.querySelectorAll('button[data-action]').forEach(btn => {
      const action = btn.dataset.action;
      const capturing = this.keyCapture && this.keyCapture.action === action;
      btn.classList.toggle('capturing', !!capturing);
      btn.textContent = capturing
        ? 'НАЖМИ КЛАВИШУ…'
        : (s.bindings[action] || []).map(keyLabel).join(' / ');
    });
    ui.bindingsHint.textContent = this.keyCapture
      ? 'Нажмите новую клавишу. Esc — отмена, занятая клавиша обменяется действиями.'
      : 'Нажмите на кнопку клавиши, чтобы переназначить управление.';
    this.updateControlHints();

    const note = ui.settingsOnlineNote;
    if (onlineCtx) {
      note.style.display = '';
      note.textContent = host
        ? 'ОНЛАЙН-ЗАЕЗД · ВЫ ХОСТ — сцену, погоду и плотность трафика видят все игроки.'
        : 'ОНЛАЙН-ЗАЕЗД · СЦЕНУ, ПОГОДУ И ТРАФИК ВЫБИРАЕТ ТОЛЬКО ХОСТ.';
    } else {
      note.style.display = 'none';
      note.textContent = '';
    }
  }

  /* ================== Камера ================== */
  setCamera(mode) {
    if (mode !== 'first' && mode !== 'chase') return;
    if (this.settings.camera === mode) return;
    this.store.set('camera', mode);
    this.mouseLook.reset();
    this.mouseLook.setMode(mode);
    this.rig.init = false;
    this.syncSettingsUI();
  }

  /* ================== Модель машины ================== */
  setCarModel(mode) {
    if (!['auto', 'procedural', 'car1', 'car2'].includes(mode)) return;
    if (this.settings.carModel === mode) return;
    this.store.set('carModel', mode);
    this.player.rebuildCar(mode);
    this.syncSettingsUI();
  }

  toggleCamera() {
    if (this.state !== STATE.PLAYING || this.settingsOpen || this.reconnecting) return;
    this.setCamera(this.settings.camera === 'first' ? 'chase' : 'first');
    this.mouseLook.reset();
  }

  /* ================== СЦЕНА ================== */
  applyTheme(themeId, initial = false) {
    const theme = THEMES[themeId] || THEMES.winter;
    this.theme = theme;

    this.env.applyTheme(theme);
    setCarNightFactor(theme.night);
    this.world.setTheme(theme, this.env.mats.treeGeo);

    const focusS = (this.state !== STATE.MENU && this.player.roadPoint)
      ? this.player.roadPoint.s
      : this.rig.attractS;
    this.world.rebuild(focusS);

    // сразу освещаем сцену под новую тему (важно на паузе и в меню)
    const cam = this.camera.position;
    this.env.updateSun(cam.x, cam.y, cam.z);
    this.env.follow(this.camera);
    this.env.updateLampLights(this.world, cam.x, cam.z, this.elapsed);
    this.env.updateParticles(0, this.elapsed, cam, this.settings.effects);

    this.ui.hudRadio.textContent = theme.radio;
    this.ui.menuNote.textContent = theme.menuNote;
    document.body.dataset.theme = theme.id;
  }

  // Плотность локального трафика. В онлайн-заезде машины задаёт сервер,
  // а в лобби действует выбор хоста (для предпросмотра у всех участников).
  applyTrafficLimit() {
    if (this.onlineActive || (this.online.lobby && this.online.joined)) {
      this.traffic.setMax(TRAFFIC_MAX[this.onlineTraffic] || 14);
    } else {
      this.traffic.setMax(TRAFFIC_MAX[this.settings.traffic] || 14);
    }
  }

  /* ================== Автопилот ================== */
  setAutopilot(enabled) {
    if (this.autopilot.enabled === enabled) return;
    this.autopilot.toggle();
    this.input.clear();
    this.updateAutopilotHud();
  }

  toggleAutopilot() {
    if (this.state !== STATE.PLAYING || this.settingsOpen || this.reconnecting) return;
    this.setAutopilot(!this.autopilot.enabled);
  }

  updateAutopilotHud() {
    const el = this.ui.hudMode;
    if (!el) return;
    const key = keyLabel((this.settings.bindings.autopilot && this.settings.bindings.autopilot[0]) || 'KeyP');
    el.textContent = this.autopilot.enabled ? `АВТОПИЛОТ ВКЛ · ${key} — ВЫКЛЮЧИТЬ` : `${key} — АВТОПИЛОТ`;
    el.classList.toggle('on', this.autopilot.enabled);
  }

  /* ================== HUD и вспышка ================== */
  updateHud(dt) {
    const ui = this.ui;
    const kmh = Math.round(Math.abs(this.player.speed) * 3.6);
    if (kmh !== this.lastKmh) {
      ui.hudSpeed.textContent = kmh;
      this.lastKmh = kmh;
    }

    this.hudClock += dt;
    if (this.hudClock < 0.1) return;
    this.hudClock = 0;

    const distTxt = (this.player.dist / 1000).toFixed(1) + ' км';
    if (distTxt !== this.lastDist) {
      ui.hudDist.textContent = distTxt;
      this.lastDist = distTxt;
    }

    const sec = Math.floor(this.player.time);
    const tTxt = String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
    if (tTxt !== this.lastTimeTxt) {
      ui.hudTime.textContent = tTxt;
      this.lastTimeTxt = tTxt;
    }

    // живая приборная панель (видна только в виде из салона)
    if (this.settings.camera === 'first') {
      this.clusterClock += 0.1;
      if (this.clusterClock >= 0.3) {
        this.clusterClock = 0;
        const spdN = Math.min(1, Math.abs(this.player.speed) / PLAYER.MAX_SPEED);
        updateClusterDisplay({
          kmh,
          rpm: 0.9 + spdN * 3.6 + Math.abs(this.player.steer) * 0.5,
          gear: this.player.speed < -0.3 ? 'R' : (Math.abs(this.player.speed) < 0.25 ? 'P' : 'D'),
          dist: this.player.dist / 1000,
          time: tTxt
        });
      }
    }
  }

  flash() {
    const el = this.ui.flash;
    el.classList.add('on');
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => el.classList.remove('on'), 70);
  }

  /* ================== Переходы состояний ================== */
  startDriving(baseS) {
    baseS = Math.max(40, baseS);

    this.player.spawn(this.road, baseS);
    if (!this.onlineActive) {
      this.traffic.setOnline(false);
      this.traffic.clearNear(baseS, 65);
      this.traffic.fill(baseS + 30, 6);
    }
    this.world.ensure(this.player.roadPoint.s);

    this.autopilot.reset();
    this.updateAutopilotHud();
    this.input.clear();
    this.blurActive();

    this.state = STATE.PLAYING;
    this.settingsOpen = false;
    this.onlineOpen = false;
    this.show(this.ui.menu, false);
    this.show(this.ui.online, false);
    this.show(this.ui.pause, false);
    this.show(this.ui.settings, false);
    this.show(this.ui.hud, true);

    this.lastKmh = -1;
    this.lastDist = '';
    this.lastTimeTxt = '';
    this.hudClock = 1;
    this.clusterClock = 0;
    this.onlineSendClock = 0;
    this.updateHud(0);

    this.mouseLook.reset();
    this.mouseLook.setMode(this.settings.camera);
    this.mouseLook.setEnabled(true);
    document.body.classList.add('can-look');
    document.body.classList.remove('looking');

    if (this.settings.camera === 'first') {
      this.rig.updateFirst(0, this.player, this.settings, this.mouseLook);
    } else {
      this.rig.updateChase(0, this.player, this.settings, true, this.mouseLook);
    }
  }

  beginRun(baseS) {
    // одиночный заезд: выходим из лобби, если оно было открыто
    if (this.online.lobby) this.online.leave();
    this.onlineActive = false;
    this.onlineLobby = null;
    this.onlineMembers = [];
    this.onlineCode = null;
    this.onlineOpen = false;
    this.remote.clear();
    this.remote.setActive(false);
    this.ui.hudOnline.classList.add('gone');
    this.ui.pausedOnline.classList.add('gone');
    this.player.setColor(PLAYER_COLOR);
    this.updateOnlineHud();
    this.restoreLocalTheme();
    this.startDriving(baseS);
  }

  pauseGame() {
    if (this.state !== STATE.PLAYING || this.reconnecting) return;
    this.state = STATE.PAUSED;
    this.input.clear();
    this.blurActive();
    this.mouseLook.setEnabled(false);
    this.mouseLook.reset();
    document.body.classList.remove('can-look', 'looking');
    this.show(this.ui.pause, true);
  }

  resumeGame() {
    if (this.state !== STATE.PAUSED || this.reconnecting) return;
    this.state = STATE.PLAYING;
    this.input.clear();
    this.blurActive();
    this.show(this.ui.pause, false);
    this.show(this.ui.settings, false);
    this.settingsOpen = false;
    this.show(this.ui.hud, true);
    this.mouseLook.setMode(this.settings.camera);
    this.mouseLook.reset();
    this.mouseLook.setEnabled(true);
    document.body.classList.add('can-look');
  }

  restartRun() {
    if (this.reconnecting) return;
    const base = this.player.roadPoint ? this.player.roadPoint.s + 25 : this.rig.attractS + 60;
    this.settingsOpen = false;
    this.startDriving(base);
  }

  toMenu() {
    this.stopReconnect();
    this.show(this.ui.reconnect, false);
    document.body.classList.remove('reconnecting');
    if (this.onlineActive || this.online.lobby) {
      if (this.online.joined || this.online.lobby) this.online.leave();
    }
    this.onlineActive = false;
    this.onlineLobby = null;
    this.onlineMembers = [];
    this.onlineOpen = false;
    this.onlineCode = null;
    this.remote.clear();
    this.remote.setActive(false);
    this.traffic.setOnline(false);
    this.player.setColor(PLAYER_COLOR);
    this.applyTrafficLimit();
    this.show(this.ui.online, false);
    this.resetOnlinePanel();
    this.updateOnlineHud();

    this.state = STATE.MENU;
    this.autopilot.reset();
    this.updateAutopilotHud();
    this.input.clear();
    this.blurActive();
    this.settingsOpen = false;
    this.mouseLook.setEnabled(false);
    this.mouseLook.reset();
    document.body.classList.remove('can-look', 'looking');

    const s = this.player.roadPoint
      ? Math.max(20, this.player.roadPoint.s - 30)
      : this.rig.attractS;
    this.rig.resetAttract(s);
    this.player.hide();
    this.restoreLocalTheme();
    this.world.ensure(this.rig.attractS);
    this.traffic.setOnline(false);
    this.traffic.fill(this.rig.attractS + 20, 6);

    this.show(this.ui.hud, false);
    this.show(this.ui.pause, false);
    this.show(this.ui.settings, false);
    this.show(this.ui.menu, true);

    this.rig.updateAttract(0.001, this.elapsed, this.road);
  }

  recoverToRoad() {
    if (this.state !== STATE.PLAYING || this.settingsOpen || this.reconnecting) return;
    this.player.recover(this.road);
  }

  /* ================== Настройки (оверлей) ================== */
  openSettings(from) {
    if (this.reconnecting) return;
    this.settingsReturn = from;
    this.settingsOpen = true;
    this.keyCapture = null;
    this.input.clear();
    this.blurActive();
    this.syncSettingsUI();
    if (from === 'menu') this.show(this.ui.menu, false);
    if (from === 'pause') this.show(this.ui.pause, false);
    this.show(this.ui.settings, true);
  }

  closeSettings() {
    if (!this.settingsOpen) return;
    this.keyCapture = null;
    this.settingsOpen = false;
    this.blurActive();
    this.show(this.ui.settings, false);
    if (this.settingsReturn === 'pause' && this.state === STATE.PAUSED) {
      this.show(this.ui.pause, true);
    } else if (this.state === STATE.MENU) {
      this.show(this.ui.menu, true);
    }
  }

  onEscape() {
    if (this.reconnecting) return;
    if (this.keyCapture) {
      this.keyCapture = null;
      this.syncSettingsUI();
      return;
    }
    if (this.onlineOpen && this.state === STATE.MENU) {
      this.closeOnlinePanel();
      return;
    }
    if (this.settingsOpen) { this.closeSettings(); return; }
    if (this.state === STATE.PLAYING) this.pauseGame();
    else if (this.state === STATE.PAUSED) this.resumeGame();
  }

  onResize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  }

  /* ================== Онлайн-лобби: UI ================== */
  initOnlineIdentity() {
    let name = '';
    try { name = localStorage.getItem('lwh.name') || ''; } catch (e) { /* ignore */ }
    this.ui.onlineName.value = (name || 'Игрок').slice(0, 18);
    this.onlineName = this.readOnlineName();

    let code = '';
    try {
      const q = new URLSearchParams(location.search);
      code = (q.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    } catch (e) { /* ignore */ }

    if (code.length === 4) {
      this.openOnlinePanel();
      this.ui.onlineCodeInput.value = code;
      this.setOnlineStatus('Введите имя и нажмите «ВОЙТИ», чтобы присоединиться к лобби ' + code, false);
    }
  }

  saveOnlineName() {
    const name = this.readOnlineName();
    this.onlineName = name;
    try { localStorage.setItem('lwh.name', name); } catch (e) { /* ignore */ }
  }

  readOnlineName() {
    const raw = (this.ui.onlineName.value || '').replace(/\s+/g, ' ').trim().slice(0, 18);
    return raw || 'Игрок';
  }

  setOnlineStatus(text, ok, where = 'join') {
    const el = where === 'lobby' ? this.ui.onlineLobbyStatus : this.ui.onlineStatus;
    el.textContent = text || '';
    el.classList.toggle('ok', !!ok);
  }

  setOnlineBusy(on) {
    this.onlineBusy = on;
    this.ui.btnCreateLobby.disabled = on;
    this.ui.btnJoinLobby.disabled = on;
    this.ui.btnCreateLobby.textContent = on ? 'ПОДКЛЮЧЕНИЕ…' : 'СОЗДАТЬ ЛОББИ';
  }

  resetOnlinePanel() {
    const ui = this.ui;
    ui.onlineTitle.textContent = 'ОНЛАЙН-ЗАЕЗД';
    ui.onlineJoinView.classList.remove('gone');
    ui.onlineLobbyView.classList.add('gone');
    ui.onlineLobbyStatus.textContent = '';
    ui.onlineStatus.textContent = '';
    ui.onlineStatus.classList.remove('ok');
    ui.onlineLobbyStatus.classList.remove('ok');
    ui.onlineMembers.innerHTML = '';
    ui.onlineCodeInput.value = '';
    ui.btnOnlineStart.disabled = true;
    ui.btnOnlineStart.textContent = 'ЖДЁМ ХОСТА…';
    ui.btnOnlineBack.textContent = 'НАЗАД';
    ui.onlineLink.textContent = '';
    ui.onlineSettingsNote.textContent = '';
    this.onlineLanUrl = '';
    this.setOnlineBusy(false);
  }

  openOnlinePanel() {
    this.blurActive();
    this.onlineOpen = true;
    this.show(this.ui.menu, false);
    this.show(this.ui.online, true);
    if (this.online.lobby) {
      this.renderOnlineLobby(this.online.lobby);
    } else {
      this.ui.onlineTitle.textContent = 'ОНЛАЙН-ЗАЕЗД';
      this.ui.onlineJoinView.classList.remove('gone');
      this.ui.onlineLobbyView.classList.add('gone');
      this.ui.btnOnlineBack.textContent = 'НАЗАД';
      this.setOnlineStatus('', false);
    }
    setTimeout(() => {
      if (this.onlineOpen && this.ui.onlineLobbyView.classList.contains('gone')) {
        const input = this.ui.onlineCodeInput.value ? this.ui.onlineName : this.ui.onlineCodeInput;
        try { input.focus(); } catch (e) { /* ignore */ }
      }
    }, 30);
  }

  closeOnlinePanel() {
    if (this.online.lobby || this.online.joined) this.online.leave();
    this.onlineLobby = null;
    this.onlineCode = null;
    this.onlineOpen = false;
    this.show(this.ui.online, false);
    this.resetOnlinePanel();
    this.restoreLocalTheme();
    if (this.state === STATE.MENU) this.show(this.ui.menu, true);
  }

  goToJoinView(statusMsg) {
    if (this.online.lobby || this.online.joined) this.online.leave();
    this.onlineLobby = null;
    this.onlineCode = null;
    this.ui.onlineTitle.textContent = 'ОНЛАЙН-ЗАЕЗД';
    this.ui.onlineJoinView.classList.remove('gone');
    this.ui.onlineLobbyView.classList.add('gone');
    this.ui.onlineLobbyStatus.textContent = '';
    this.ui.onlineLobbyStatus.classList.remove('ok');
    this.ui.btnOnlineBack.textContent = 'НАЗАД';
    this.setOnlineStatus(statusMsg || '', false);
    this.restoreLocalTheme();
  }

  async doCreateLobby() {
    if (this.onlineBusy) return;
    this.saveOnlineName();
    this.setOnlineBusy(true);
    this.setOnlineStatus('Подключаемся к серверу…', false);
    try {
      await this.online.createLobby(this.readOnlineName(), {
        theme: this.settings.theme,
        traffic: this.settings.traffic
      });
    } catch (e) {
      this.setOnlineStatus('Не удалось подключиться. Запустите игру через start-game.cmd (нужен Node.js) и попробуйте снова.', false);
    } finally {
      this.setOnlineBusy(false);
    }
  }

  async doJoinLobby() {
    if (this.onlineBusy) return;
    const code = (this.ui.onlineCodeInput.value || '').trim().toUpperCase();
    if (code.length !== 4) {
      this.setOnlineStatus('Введите код лобби из 4 символов', false);
      return;
    }
    this.saveOnlineName();
    this.setOnlineBusy(true);
    this.setOnlineStatus('Ищем лобби ' + code + '…', false);
    try {
      await this.online.joinLobby(code, this.readOnlineName());
    } catch (e) {
      this.setOnlineStatus('Не удалось подключиться. Запустите игру через start-game.cmd (нужен Node.js) и попробуйте снова.', false);
    } finally {
      this.setOnlineBusy(false);
    }
  }

  copyText(text, btn, okLabel) {
    if (!text) return;
    const mark = () => {
      if (!btn) return;
      if (!btn.dataset.orig) btn.dataset.orig = btn.textContent;
      btn.textContent = okLabel;
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(() => { btn.textContent = btn.dataset.orig; }, 1600);
    };
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) mark();
      } catch (e) { /* ignore */ }
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(mark).catch(fallback);
    } else {
      fallback();
    }
  }

  renderOnlineLobby(msg) {
    const ui = this.ui;
    this.onlineCode = msg.code;
    this.onlineLanUrl = msg.lanUrl || '';
    this.onlineLobby = msg;
    this.onlineMembers = msg.members || [];

    ui.onlineTitle.textContent = 'ЛОББИ ' + msg.code;
    ui.onlineJoinView.classList.add('gone');
    ui.onlineLobbyView.classList.remove('gone');
    ui.onlineCode.textContent = msg.code;
    ui.onlineSeed.textContent = String(msg.seed);
    ui.onlineCount.textContent = msg.members.length + ' / ' + ONLINE.MAX_PLAYERS;
    ui.btnOnlineBack.textContent = 'В МЕНЮ (ВЫЙТИ ИЗ ЛОББИ)';

    ui.onlineMembers.innerHTML = '';
    for (const m of msg.members) {
      const row = document.createElement('div');
      row.className = 'member-row';
      const dot = document.createElement('span');
      dot.className = 'member-dot';
      const col = (ONLINE.COLORS[((m.colorIdx | 0) % ONLINE.COLORS.length + ONLINE.COLORS.length) % ONLINE.COLORS.length] >>> 0).toString(16).padStart(6, '0');
      dot.style.background = '#' + col;
      const name = document.createElement('span');
      name.className = 'member-name';
      name.textContent = m.name;
      row.append(dot, name);
      if (m.host) {
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = 'ХОСТ';
        row.append(tag);
      }
      if (m.id === msg.you) {
        const you = document.createElement('span');
        you.className = 'member-you';
        you.textContent = 'ЭТО ВЫ';
        row.append(you);
      }
      ui.onlineMembers.append(row);
    }

    if (msg.lanUrl) {
      ui.onlineLink.textContent = 'Друг в той же сети может открыть: ' + msg.lanUrl;
      ui.onlineLink.style.display = '';
    } else {
      ui.onlineLink.textContent = '';
      ui.onlineLink.style.display = 'none';
    }

    const isHost = msg.you === msg.hostId;
    // настройки заезда: редактирует только хост, у гостей заблокированы
    const themeId = msg.theme || 'winter';
    const trafficKey = msg.traffic || 'mid';
    ui.onlineSetTheme.querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset.theme === themeId);
      b.disabled = !isHost;
    });
    ui.onlineSetTraffic.querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', b.dataset.traffic === trafficKey);
      b.disabled = !isHost;
    });
    ui.onlineSettingsNote.textContent = isHost
      ? 'ВЫ ХОСТ — сцена, погода и плотность трафика применяются у всех участников одновременно.'
      : 'Сцену, погоду и плотность трафика выбирает только хост. У всех участников они одинаковые.';

    ui.onlineLobbyStatus.classList.remove('ok');
    if (isHost) {
      ui.btnOnlineStart.disabled = false;
      ui.btnOnlineStart.textContent = 'НАЧАТЬ ЗАЕЗД';
      ui.onlineLobbyStatus.textContent = msg.members.length > 1
        ? 'Все на месте? «НАЧАТЬ ЗАЕЗД» — старт для всех одновременно.'
        : 'Отправьте код другу. Заезд начнётся для всех одновременно.';
    } else {
      const host = msg.members.find(m => m.id === msg.hostId);
      ui.btnOnlineStart.disabled = true;
      ui.btnOnlineStart.textContent = 'ЖДЁМ ХОСТА…';
      ui.onlineLobbyStatus.textContent = 'Вы в лобби. ' + (host ? 'Хост ' + host.name : 'Хост') + ' начнёт заезд, когда все соберутся.';
    }
  }

  updateOnlineHud() {
    const el = this.ui.hudOnline;
    if (this.onlineActive) {
      clearTimeout(this.offlineToastTimer);
      const n = this.onlineMembers.length || 1;
      const people = n + ' ' + ruPlural(n, 'ИГРОК', 'ИГРОКА', 'ИГРОКОВ');
      el.textContent = 'ОНЛАЙН · КОД ' + (this.onlineCode || '----') + ' · ' + people;
      el.classList.remove('gone');
      this.ui.pausedOnline.textContent = 'ОНЛАЙН-ЗАЕЗД · КОД ' + (this.onlineCode || '----') + ' · ' + people;
      this.ui.pausedOnline.classList.remove('gone');
    } else {
      el.classList.add('gone');
      this.ui.pausedOnline.classList.add('gone');
    }
  }

  /* ================== Онлайн-лобби: события сервера ================== */
  onOnlineLobby(msg) {
    const wasReconnecting = this.reconnecting;
    this.onlineLobby = msg;
    this.onlineMembers = msg.members || [];
    this.onlineCode = msg.code;
    this.onlineLanUrl = msg.lanUrl || '';
    this.applyOnlineSettings(msg.theme, msg.traffic);

    if (wasReconnecting) {
      this.stopReconnect();
      this.show(this.ui.reconnect, false);
      document.body.classList.remove('reconnecting');
      if (this.onlineActive && !msg.started) {
        // лобби больше не в заезде — выходим в меню
        this.toMenu();
        return;
      }
      if (this.onlineActive) {
        // вернулись в идущий заезд: продолжаем с текущего места
        const selfId = this.online.selfId;
        const self = this.onlineMembers.find(m => m.id === selfId);
        if (self) this.player.setColor(ONLINE.COLORS[(self.colorIdx | 0) % ONLINE.COLORS.length]);
        this.remote.syncMembers(this.onlineMembers, selfId);
        this.updateOnlineHud();
        if (this.state === STATE.PLAYING) {
          this.input.clear();
          this.mouseLook.setMode(this.settings.camera);
          this.mouseLook.reset();
          this.mouseLook.setEnabled(true);
          document.body.classList.add('can-look');
        }
        return;
      }
    }

    if (this.onlineActive) {
      const selfId = this.online.selfId;
      const self = this.onlineMembers.find(m => m.id === selfId);
      if (self) this.player.setColor(ONLINE.COLORS[(self.colorIdx | 0) % ONLINE.COLORS.length]);
      this.remote.syncMembers(this.onlineMembers, selfId);
      this.updateOnlineHud();
    }
    if (this.onlineOpen && this.state === STATE.MENU) {
      this.renderOnlineLobby(msg);
    }
  }

  onOnlineStarted(msg) {
    const members = msg.members || this.onlineMembers || [];
    this.onlineMembers = members;
    this.onlineCode = (this.online.lobby && this.online.lobby.code) || this.onlineCode || '----';
    this.applyOnlineSettings(msg.theme, msg.traffic);
    if (this.onlineActive) {
      // повторный вход в уже идущий заезд (после переподключения) — не перезапускаем
      this.remote.syncMembers(members, this.online.selfId);
      this.updateOnlineHud();
      return;
    }
    this.onlineOpen = false;
    this.show(this.ui.online, false);
    this.show(this.ui.reconnect, false);
    this.beginOnlineRun(msg.seed, members, msg.startS || ONLINE.START_S, msg.theme, msg.traffic);
  }

  beginOnlineRun(seed, members = [], startS = ONLINE.START_S, themeId, trafficKey) {
    this.onlineActive = true;
    this.onlineMembers = members;
    if (typeof themeId === 'string' && ONLINE.THEME_IDS.includes(themeId)) this.onlineTheme = themeId;
    if (typeof trafficKey === 'string' && ONLINE.TRAFFIC_KEYS.includes(trafficKey)) this.onlineTraffic = trafficKey;

    const selfId = this.online.selfId || (this.online.lobby && this.online.lobby.you);
    const selfMember = members.find(m => m.id === selfId);
    const colorIdx = selfMember ? selfMember.colorIdx : 0;
    this.player.setColor(ONLINE.COLORS[colorIdx % ONLINE.COLORS.length]);

    // одинаковый сид = одинаковая дорога, погода и трафик у всех игроков
    this.road.init(seed);
    this.rig.attractS = Math.max(20, startS - 40);
    if (this.theme.id !== this.onlineTheme) this.applyTheme(this.onlineTheme);
    this.world.rebuild(startS);

    this.traffic.setOnline(true);
    this.traffic.clear();

    this.remote.clear();
    this.remote.setActive(true);
    this.remote.syncMembers(members, selfId);

    this.startDriving(startS);
    this.updateOnlineHud();
    this.syncSettingsUI();
  }

  onOnlineStates(players) {
    if (this.reconnecting) return;
    this.remote.applyStates(players, this.online.selfId);
  }

  onOnlineTraffic(cars) {
    if (this.reconnecting) return;
    if (!this.onlineActive || !this.traffic.online) return;
    this.traffic.applySnapshot(cars);
  }

  onOnlineError(message) {
    if (this.reconnecting) {
      this.ui.recNote.innerHTML = 'Сервер отвечает, но заезд пока недоступен.<br>Продолжаем попытки восстановить соединение…';
      return;
    }
    this.setOnlineStatus(message, false, 'join');
    if (!this.ui.onlineLobbyView.classList.contains('gone')) {
      this.setOnlineStatus(message, false, 'lobby');
    }
  }

  /* ================== Переподключение при потере связи ================== */
  startReconnect() {
    if (this.reconnecting) return;
    const code = this.onlineCode || (this.onlineLobby && this.onlineLobby.code) || (this.online.lobby && this.online.lobby.code);
    if (!code) {
      this.onOnlineLostNoCode();
      return;
    }
    this.reconnecting = true;
    this.reconnectCode = code;
    this.reconnectName = this.onlineName || this.readOnlineName();
    this.reconnectAttempting = false;
    this.reconnectNextAt = 0;
    this.reconnectDeadline = performance.now() + ONLINE.RECONNECT_SECONDS * 1000;

    // закрываем старый сокет, чтобы не было повторных onClose
    this.online.close();

    const ui = this.ui;
    ui.recCount.textContent = String(ONLINE.RECONNECT_SECONDS);
    ui.recNote.innerHTML =
      'Сервер не отвечает или пропала сеть.<br>' +
      'Пытаемся восстановить соединение…<br>' +
      'Если не получится — через ' + ONLINE.RECONNECT_SECONDS + ' секунд игра выйдет в меню.';
    this.show(ui.reconnect, true);
    document.body.classList.add('reconnecting');
    this.input.clear();
    this.blurActive();
    this.mouseLook.setEnabled(false);
    this.mouseLook.reset();
    document.body.classList.remove('can-look', 'looking');

    if (this.reconnectInterval) clearInterval(this.reconnectInterval);
    this.reconnectInterval = setInterval(() => this.reconnectTick(), 100);
    this.reconnectTick();
  }

  stopReconnect() {
    if (this.reconnectInterval) {
      clearInterval(this.reconnectInterval);
      this.reconnectInterval = null;
    }
    this.reconnecting = false;
    this.reconnectAttempting = false;
  }

  reconnectTick() {
    if (!this.reconnecting) return;
    const now = performance.now();
    const left = Math.max(0, this.reconnectDeadline - now);
    const sec = Math.ceil(left / 1000);
    const txt = String(sec);
    if (this.ui.recCount.textContent !== txt) this.ui.recCount.textContent = txt;
    if (left <= 0) {
      this.failReconnect();
      return;
    }
    if (this.online.joined) return;
    if (!this.reconnectAttempting && now >= this.reconnectNextAt) {
      this.reconnectAttempting = true;
      this.reconnectNextAt = now + ONLINE.RECONNECT_RETRY * 1000;
      this.online.rejoin(this.reconnectCode, this.reconnectName, ONLINE.RECONNECT_TIMEOUT)
        .catch(() => { /* попробуем ещё раз на следующем тике */ })
        .finally(() => { this.reconnectAttempting = false; });
    }
  }

  failReconnect() {
    this.stopReconnect();
    this.online.close();
    this.show(this.ui.reconnect, false);
    document.body.classList.remove('reconnecting');
    this.onlineLobby = null;
    this.onlineMembers = [];
    this.onlineCode = null;
    // не восстановились за 15 секунд — выкидываем в меню
    this.toMenu();
  }

  // Связь потеряна, но код лобби неизвестен (крайний случай) — сразу в меню.
  onOnlineLostNoCode() {
    this.stopReconnect();
    this.online.close();
    this.show(this.ui.reconnect, false);
    document.body.classList.remove('reconnecting');
    this.toMenu();
  }

  onOnlineClose() {
    if (this.reconnecting) return;
    const ctx = this.onlineActive || !!this.onlineLobby || !!(this.online.lobby);
    if (ctx && this.onlineCode) {
      this.startReconnect();
      return;
    }
    const wasActive = this.onlineActive;
    this.onlineActive = false;
    this.player.setColor(PLAYER_COLOR);
    this.remote.clear();
    this.remote.setActive(false);
    this.ui.pausedOnline.classList.add('gone');

    if (wasActive) {
      // крайний случай: код лобби не сохранился — возвращаемся в меню
      this.toMenu();
    } else if (this.onlineOpen) {
      this.onlineLobby = null;
      this.onlineMembers = [];
      this.ui.onlineTitle.textContent = 'ОНЛАЙН-ЗАЕЗД';
      this.ui.onlineJoinView.classList.remove('gone');
      this.ui.onlineLobbyView.classList.add('gone');
      this.ui.btnOnlineBack.textContent = 'НАЗАД';
      this.setOnlineStatus('Соединение потеряно. Проверьте, что сервер запущен, и попробуйте снова.', false);
    } else {
      this.onlineLobby = null;
      this.onlineMembers = [];
    }
  }

  sendOnlineState(dt) {
    if (!this.onlineActive || !this.online.joined || this.reconnecting) return;
    this.onlineSendClock += dt;
    if (this.onlineSendClock < ONLINE.STATE_RATE) return;
    this.onlineSendClock = 0;
    const p = this.player, rp = p.roadPoint;
    if (!rp) return;
    this.online.sendState({
      x: p.x, y: p.y, z: p.z, a: p.a,
      s: rp.s, lat: rp.lat,
      speed: p.speed, steer: p.steer
    });
  }

  /* ================== Главный цикл ================== */
  start() {
    this.clock.start();
    const loop = () => {
      requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  // Адаптивное разрешение: держим плавность, снижая pixel ratio при просадках FPS.
  adaptResolution(rawDt) {
    if (!(rawDt > 0) || rawDt > 0.4) return;
    this.perfAcc += rawDt;
    this.perfFrames++;
    if (this.perfAcc < 2) return;
    const avg = this.perfAcc / this.perfFrames;
    this.perfAcc = 0;
    this.perfFrames = 0;
    let pr = this.pixelRatio;
    if (avg > 0.026 && pr > 0.78) pr = Math.max(0.75, pr - 0.15);
    else if (avg < 0.0145 && pr < this.pixelCap) pr = Math.min(this.pixelCap, pr + 0.1);
    if (Math.abs(pr - this.pixelRatio) > 0.001) {
      this.pixelRatio = pr;
      this.renderer.setPixelRatio(pr);
    }
  }

  frame() {
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;
    const state = this.state;
    const cam = this.camera;
    const first = this.settings.camera === 'first';

    this.adaptResolution(rawDt);

    // потеря связи: симуляция замирает, поверх всего экрана — отсчёт переподключения
    if (this.reconnecting) {
      this.renderer.render(this.scene, cam);
      return;
    }

    if (state === STATE.PLAYING) {
      const focusS = this.player.roadPoint ? this.player.roadPoint.s : this.player.startS;
      this.world.ensure(focusS);

      // Любое ручное управление сразу возвращает контроль водителю.
      const manual = this.input.keys;
      if (this.autopilot.enabled && (manual.up || manual.down || manual.left || manual.right || manual.hand)) {
        this.setAutopilot(false);
      }
      const drivingInput = this.autopilot.enabled
        ? this.autopilot.update(this.player, this.road, this.traffic, dt)
        : this.input;

      this.player.update(dt, {
        input: drivingInput,
        road: this.road,
        theme: this.theme,
        traffic: this.traffic,
        settings: this.settings,
        onCrash: this.onCrash,
        firstPerson: first
      });

      if (this.traffic.online) this.traffic.updateOnline(dt);
      else this.traffic.update(dt, this.player.roadPoint.s);

      this.mouseLook.update(dt);
      if (first) this.rig.updateFirst(dt, this.player, this.settings, this.mouseLook);
      else this.rig.updateChase(dt, this.player, this.settings, false, this.mouseLook);

      this.remote.update(dt);
      this.sendOnlineState(dt);
      this.updateHud(dt);
      document.body.classList.toggle('looking', this.mouseLook.dragging);
    } else if (state === STATE.MENU) {
      this.world.ensure(this.rig.attractS);
      if (this.traffic.online) this.traffic.updateOnline(dt);
      else this.traffic.update(dt, this.rig.attractS);
      this.rig.updateAttract(dt, this.elapsed, this.road);
      document.body.classList.remove('looking');
    } else {
      document.body.classList.remove('looking');
    }

    // окружение следует за камерой в любом состоянии
    this.env.updateSun(cam.position.x, cam.position.y, cam.position.z);
    this.env.follow(cam);
    this.env.updateLampLights(this.world, cam.position.x, cam.position.z, this.elapsed);
    this.env.updateParticles(state === STATE.PAUSED ? 0 : dt, this.elapsed, cam.position, this.settings.effects);
    this.env.updateWeather(state === STATE.PAUSED ? 0 : dt);

    this.renderer.render(this.scene, cam);
  }
}
