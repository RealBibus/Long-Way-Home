// Клиент онлайн-лобби: одно WebSocket-соединение с сервером (тот же порт, путь /ws).
// Создание лобби, вход по коду, настройки хоста, приём снапшотов трафика и позиций игроков.
// Поддерживает переподключение к тому же лобби по коду.

export class OnlineClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.ws = null;
    this.connected = false;
    this.connecting = null;
    this.joined = false;
    this.lobby = null;
    this.selfId = null;
  }

  url() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/ws`;
  }

  connect(timeoutMs = 6000) {
    if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.connecting) return this.connecting;

    // прошлый сокет ещё закрывается — глушим его события, чтобы не было ложных onClose
    if (this.ws) {
      const old = this.ws;
      old._suppress = true;
      this.ws = null;
    }
    this.connected = false;
    this.joined = false;
    this.lobby = null;
    this.selfId = null;

    const p = new Promise((resolve, reject) => {
      let ws;
      try {
        ws = new WebSocket(this.url());
      } catch (e) {
        reject(e);
        return;
      }
      this.ws = ws;
      ws._suppress = false;
      let settled = false;
      let opened = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        ws._suppress = true;
        try { ws.close(); } catch (e) { /* ignore */ }
        if (this.ws === ws) {
          this.ws = null;
          this.connected = false;
          this.connecting = null;
          this.joined = false;
          this.lobby = null;
        }
        reject(new Error('timeout'));
      }, Math.max(200, timeoutMs));

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        opened = true;
        clearTimeout(timer);
        if (this.ws !== ws) return;
        this.connecting = null;
        this.connected = true;
        if (this.handlers.onOpen) this.handlers.onOpen();
        resolve();
      };
      ws.onmessage = ev => {
        if (this.ws !== ws) return;
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (!msg || !msg.t) return;
        if (msg.t === 'lobby') {
          this.lobby = msg;
          this.selfId = msg.you;
          this.joined = true;
          if (this.handlers.onLobby) this.handlers.onLobby(msg);
        } else if (msg.t === 'started') {
          if (this.handlers.onStarted) this.handlers.onStarted(msg);
        } else if (msg.t === 'states') {
          if (this.handlers.onStates) this.handlers.onStates(msg.players || []);
        } else if (msg.t === 'traffic') {
          if (this.handlers.onTraffic) this.handlers.onTraffic(msg.cars || []);
        } else if (msg.t === 'error') {
          if (this.handlers.onError) this.handlers.onError(msg.message || 'Ошибка сервера');
        }
      };
      ws.onerror = () => { /* дальше придёт onclose или сработает таймаут */ };
      ws.onclose = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(new Error('closed'));
        }
        if (this.ws !== ws) return;
        const wasJoined = this.joined;
        const suppress = !!ws._suppress;
        this.ws = null;
        this.connected = false;
        this.connecting = null;
        this.joined = false;
        this.lobby = null;
        this.selfId = null;
        if (opened && !suppress && this.handlers.onClose) this.handlers.onClose(wasJoined);
      };
    });
    this.connecting = p;
    // при ошибке до открытия сбрасываем «connecting», чтобы можно было повторить
    p.catch(() => { if (this.connecting === p) this.connecting = null; });
    return p;
  }

  _send(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try { this.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }

  async createLobby(name, settings = {}) {
    await this.connect();
    this.joined = false;
    this.lobby = null;
    this._send({ t: 'create', name, theme: settings.theme, traffic: settings.traffic });
  }

  async joinLobby(code, name) {
    await this.connect();
    if (this.joined) this.leave();
    this.joined = false;
    this.lobby = null;
    this._send({ t: 'join', code, name });
  }

  // Попытка переподключиться к уже существующему лобби по коду.
  async rejoin(code, name, timeoutMs = 2600) {
    await this.connect(timeoutMs);
    if (this.joined) return;
    this._send({ t: 'join', code, name });
  }

  start() {
    this._send({ t: 'start' });
  }

  // Настройки заезда (погода/сцена, плотность трафика) — сервер применяет только от хоста.
  sendSettings(settings) {
    if (!this.joined) return false;
    return this._send({ t: 'settings', theme: settings.theme, traffic: settings.traffic });
  }

  leave() {
    if (this.joined) this._send({ t: 'leave' });
    this.joined = false;
    this.lobby = null;
    this.selfId = null;
  }

  sendState(state) {
    if (!this.joined) return;
    this._send({ t: 'state', ...state });
  }

  // Принудительно закрыть соединение без события onClose (выход, таймаут переподключения).
  close() {
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    this.connecting = null;
    this.joined = false;
    this.lobby = null;
    this.selfId = null;
    if (ws) {
      ws._suppress = true;
      try { ws.close(); } catch (e) { /* ignore */ }
    }
  }
}
