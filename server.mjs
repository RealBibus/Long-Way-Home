// Локальный сервер Long Way Home: статика + WebSocket-лобби (/ws) без зависимостей.
// Использование:  node server.mjs [порт] [--no-open]
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { TrafficSim } from './js/world/trafficSim.js';
import { RoadPlan } from './js/world/roadPlan.js';
import { ONLINE, TRAFFIC_MAX } from './js/config.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const noOpen = args.includes('--no-open');
const portArg = args.find(a => /^\d+$/.test(a));
const basePort = Number(process.env.PORT || portArg || 5173);
let currentPort = basePort;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

/* ================== HTTP: статика ================== */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';

    const file = path.resolve(ROOT, '.' + pathname);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('403');
      return;
    }

    let data;
    try {
      data = await readFile(file);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404: ' + pathname);
      return;
    }

    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(data);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('500');
  }
});

/* ================== WebSocket (RFC 6455) ================== */
function wsFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, payload]);
}

function wsSend(ws, obj) {
  if (!ws || ws.destroyed || !ws.writable) return;
  try { ws.write(wsFrame(1, Buffer.from(JSON.stringify(obj)))); } catch (e) { /* сокет закрылся */ }
}

function wsSendRaw(ws, opcode, payload) {
  if (!ws || ws.destroyed || !ws.writable) return;
  try { ws.write(wsFrame(opcode, payload)); } catch (e) { /* сокет закрылся */ }
}

server.on('upgrade', (req, socket) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (e) { socket.destroy(); return; }
  const key = req.headers['sec-websocket-key'];
  const upgrade = String(req.headers.upgrade || '').toLowerCase();
  if (url.pathname !== '/ws' || upgrade !== 'websocket' || !key) {
    socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  const accept = crypto.createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
  );
  socket.setNoDelay(true);
  attachWs(socket);
});

function attachWs(ws) {
  ws._buf = Buffer.alloc(0);
  ws._frags = [];
  ws._meta = null;

  ws.on('data', chunk => {
    let buf = ws._buf.length ? Buffer.concat([ws._buf, chunk]) : chunk;
    let offset = 0;
    while (true) {
      if (buf.length - offset < 2) break;
      const b0 = buf[offset], b1 = buf[offset + 1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let p = offset + 2;
      if (len === 126) {
        if (buf.length - p < 2) break;
        len = buf.readUInt16BE(p); p += 2;
      } else if (len === 127) {
        if (buf.length - p < 8) break;
        const big = buf.readBigUInt64BE(p); p += 8;
        if (big > 1000000n) { ws.destroy(); return; }
        len = Number(big);
      }
      if (len > 65536) { ws.destroy(); return; }
      if (masked) {
        if (buf.length - p < 4) break;
      }
      const need = (masked ? 4 : 0) + len;
      if (buf.length - p < need) break;

      let payload;
      if (masked) {
        const mask = buf.subarray(p, p + 4);
        p += 4;
        payload = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) payload[i] = buf[p + i] ^ mask[i & 3];
      } else {
        payload = Buffer.from(buf.subarray(p, p + len));
      }
      offset = p + len;

      if (opcode === 8) { // close
        wsSendRaw(ws, 8, Buffer.alloc(0));
        ws.end();
        return;
      }
      if (opcode === 9) { wsSendRaw(ws, 10, payload); continue; } // ping -> pong
      if (opcode === 10) continue; // pong
      if (opcode === 0) { // continuation
        ws._frags.push(payload);
        if (fin) {
          const full = Buffer.concat(ws._frags);
          ws._frags = [];
          onWsMessage(ws, full.toString('utf8'));
        }
        continue;
      }
      if (opcode === 1) { // text
        if (fin) onWsMessage(ws, payload.toString('utf8'));
        else ws._frags = [payload];
      }
    }
    ws._buf = buf.subarray(offset);
  });

  ws.on('close', () => cleanupWs(ws));
  ws.on('error', () => cleanupWs(ws));
}

/* ================== Лобби и синхронизация ================== */
const rooms = new Map();
let nextPlayerId = 1;
let joinSeq = 0;
let tickCount = 0;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TRAFFIC_SALT = 0x5bd1e995;

function makeCode() {
  for (let tries = 0; tries < 500; tries++) {
    const bytes = crypto.randomBytes(4);
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (!rooms.has(c)) return c;
  }
  throw new Error('Не удалось сгенерировать код лобби');
}

function cleanName(raw) {
  const s = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return s || 'Игрок';
}

function lanAddress() {
  const nets = os.networkInterfaces();
  let fallback = null;
  for (const name of Object.keys(nets)) {
    for (const n of nets[name] || []) {
      if (n.family !== 'IPv4' || n.internal) continue;
      if (/^169\.254\./.test(n.address)) continue;
      if (/^192\.168\./.test(n.address)) return n.address;
      if (!fallback) fallback = n.address;
    }
  }
  return fallback;
}

function publicMembers(room) {
  return [...room.members.values()]
    .sort((a, b) => a.order - b.order)
    .map(m => ({ id: m.id, name: m.name, colorIdx: m.colorIdx, host: m.id === room.hostId }));
}

function lobbyMessage(room, member) {
  const ip = lanAddress();
  return {
    t: 'lobby',
    code: room.code,
    seed: room.seed,
    you: member.id,
    hostId: room.hostId,
    started: room.started,
    startS: ONLINE.START_S,
    theme: room.theme,
    traffic: room.traffic,
    members: publicMembers(room),
    lanUrl: ip ? `http://${ip}:${currentPort}/?join=${room.code}` : ''
  };
}

function startedMessage(room) {
  return {
    t: 'started', seed: room.seed, startS: ONLINE.START_S,
    theme: room.theme, traffic: room.traffic,
    members: publicMembers(room)
  };
}

function broadcast(room, msg) {
  for (const m of room.members.values()) wsSend(m.ws, msg);
}

function broadcastLobby(room) {
  for (const m of room.members.values()) wsSend(m.ws, lobbyMessage(room, m));
}

function sendTrafficTo(room, ws) {
  wsSend(ws, { t: 'traffic', cars: room.sim.snapshot() });
}

function addMember(room, ws, name) {
  if (room.emptyTimer) { clearTimeout(room.emptyTimer); room.emptyTimer = null; }
  const used = new Set([...room.members.values()].map(m => m.colorIdx));
  let colorIdx = 0;
  while (used.has(colorIdx) && colorIdx < ONLINE.MAX_PLAYERS - 1) colorIdx++;
  const member = {
    id: 'p' + (nextPlayerId++),
    name: cleanName(name),
    colorIdx,
    ws,
    order: joinSeq++,
    state: null
  };
  room.members.set(member.id, member);
  ws._meta = { room, member };
  // если хост вышел и не вернулся — им становится первый вошедший
  if (!room.hostId || !room.members.has(room.hostId)) room.hostId = member.id;
  return member;
}

const EMPTY_ROOM_GRACE_MS = 30000;

// Пустое лобби живёт ещё 30 секунд: за это время игрок может переподключиться
// (пока идёт 15-секундный отсчёт «потеря связи»).
function scheduleRoomCleanup(room) {
  if (room.emptyTimer) clearTimeout(room.emptyTimer);
  room.emptyTimer = setTimeout(() => {
    room.emptyTimer = null;
    if (room.members.size === 0) rooms.delete(room.code);
  }, EMPTY_ROOM_GRACE_MS);
  if (typeof room.emptyTimer.unref === 'function') room.emptyTimer.unref();
}

function leaveRoom(ws) {
  const meta = ws._meta;
  ws._meta = null;
  if (!meta) return;
  const room = meta.room;
  if (!room || !room.members.has(meta.member.id)) return;
  room.members.delete(meta.member.id);
  if (room.members.size === 0) {
    room.hostId = null;
    scheduleRoomCleanup(room);
    return;
  }
  if (room.hostId === meta.member.id) {
    // хост ушёл — передаём лобби следующему участнику
    room.hostId = room.members.keys().next().value;
  }
  broadcastLobby(room);
}

function cleanupWs(ws) {
  if (ws._cleaned) return;
  ws._cleaned = true;
  leaveRoom(ws);
}

function resetTrafficForStart(room) {
  room.sim.setMax(TRAFFIC_MAX[room.traffic] || 14);
  room.sim.reset((room.seed ^ TRAFFIC_SALT) >>> 0, room.plan);
  room.sim.clearNear(ONLINE.START_S, 40);
  room.sim.fill(ONLINE.START_S + 40, 6, Infinity);
}

function validTheme(v) {
  return typeof v === 'string' && ONLINE.THEME_IDS.includes(v);
}
function validTraffic(v) {
  return typeof v === 'string' && ONLINE.TRAFFIC_KEYS.includes(v);
}

function onCreate(ws, msg) {
  leaveRoom(ws);
  const code = makeCode();
  const seed = crypto.randomInt(1, 0x7fffffff);
  const theme = validTheme(msg.theme) ? msg.theme : 'winter';
  const traffic = validTraffic(msg.traffic) ? msg.traffic : 'mid';
  const plan = new RoadPlan(seed);
  const room = {
    code, seed, hostId: null, members: new Map(),
    started: false, theme, traffic, plan,
    sim: new TrafficSim((seed ^ TRAFFIC_SALT) >>> 0, TRAFFIC_MAX[traffic] || 14, plan),
    ticks: 0
  };
  rooms.set(code, room);
  room.sim.fill(ONLINE.START_S + 40, 6, Infinity);
  const member = addMember(room, ws, msg.name);
  room.hostId = member.id;
  broadcastLobby(room);
}

// Настройки заезда (погода/сцена и плотность трафика) — только от хоста лобби.
function onSettings(ws, msg) {
  const meta = ws._meta;
  if (!meta) { wsSend(ws, { t: 'error', message: 'Вы не в лобби' }); return; }
  const room = meta.room;
  if (meta.member.id !== room.hostId) {
    wsSend(ws, { t: 'error', message: 'Погоду и трафик выбирает только хост' });
    return;
  }
  let changed = false;
  const nextTheme = validTheme(msg.theme) ? msg.theme : room.theme;
  const nextTraffic = validTraffic(msg.traffic) ? msg.traffic : room.traffic;
  if (nextTheme !== room.theme) { room.theme = nextTheme; changed = true; }
  if (nextTraffic !== room.traffic) {
    room.traffic = nextTraffic;
    changed = true;
    room.sim.setMax(TRAFFIC_MAX[room.traffic] || 14);
    if (!room.started) {
      room.sim.fill(ONLINE.START_S + 40, 6, Infinity);
    }
    broadcast(room, { t: 'traffic', cars: room.sim.snapshot() });
  }
  if (changed) broadcastLobby(room);
}

function onJoin(ws, msg) {
  const code = String(msg.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    wsSend(ws, { t: 'error', message: 'Лобби с таким кодом не найдено' });
    return;
  }
  if (ws._meta && ws._meta.room === room) {
    // уже в этом лобби — просто пришлём актуальное состояние
    wsSend(ws, lobbyMessage(room, ws._meta.member));
    if (room.started) wsSend(ws, startedMessage(room));
    return;
  }
  leaveRoom(ws);
  if (room.members.size >= ONLINE.MAX_PLAYERS) {
    wsSend(ws, { t: 'error', message: `Лобби заполнено (максимум ${ONLINE.MAX_PLAYERS} игрока)` });
    return;
  }
  addMember(room, ws, msg.name);
  broadcastLobby(room);
  if (room.started) {
    // игрок зашёл в уже идущий заезд — сразу подключаем к гонке
    wsSend(ws, startedMessage(room));
    sendTrafficTo(room, ws);
  }
}

function onStart(ws) {
  const meta = ws._meta;
  if (!meta) { wsSend(ws, { t: 'error', message: 'Вы не в лобби' }); return; }
  const room = meta.room;
  if (meta.member.id !== room.hostId) {
    wsSend(ws, { t: 'error', message: 'Начать заезд может только хост лобби' });
    return;
  }
  if (room.started) return;
  room.started = true;
  for (const m of room.members.values()) m.state = null;
  resetTrafficForStart(room);
  broadcast(room, startedMessage(room));
  broadcast(room, { t: 'traffic', cars: room.sim.snapshot() });
}

function num(v, min = -1e7, max = 1e7) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
}

function onState(ws, msg) {
  const meta = ws._meta;
  if (!meta || !meta.room.started) return;
  meta.member.state = {
    id: meta.member.id,
    x: num(msg.x), y: num(msg.y), z: num(msg.z),
    a: num(msg.a, -1e4, 1e4),
    s: num(msg.s),
    speed: num(msg.speed, -100, 100),
    steer: num(msg.steer, -1, 1)
  };
}

function onWsMessage(ws, text) {
  let msg;
  try { msg = JSON.parse(text); } catch (e) { return; }
  if (!msg || typeof msg.t !== 'string') return;
  switch (msg.t) {
    case 'create': onCreate(ws, msg); break;
    case 'join': onJoin(ws, msg); break;
    case 'leave': leaveRoom(ws); break;
    case 'start': onStart(ws); break;
    case 'settings': onSettings(ws, msg); break;
    case 'state': onState(ws, msg); break;
    case 'ping': wsSend(ws, { t: 'pong' }); break;
    default: break;
  }
}

// Общий тик симуляции трафика: 20 Гц, рассылка снапшотов и позиций — 10 Гц.
setInterval(() => {
  tickCount++;
  for (const room of rooms.values()) {
    if (!room.started || room.members.size === 0) continue;

    // общий фокус трафика — средняя позиция всех игроков в заезде
    let sum = 0, count = 0;
    for (const m of room.members.values()) {
      if (m.state) { sum += m.state.s; count++; }
    }
    const focus = count ? sum / count : ONLINE.START_S;
    room.sim.step(0.05, focus, Infinity);
    room.ticks++;

    if (tickCount % 2 === 0) {
      broadcast(room, { t: 'traffic', cars: room.sim.snapshot() });
      const players = [];
      for (const m of room.members.values()) if (m.state) players.push(m.state);
      if (players.length) broadcast(room, { t: 'states', players });
    }
  }
}, 50);

/* ================== Запуск ================== */
function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
    }
  } catch (e) { /* не критично */ }
}

function announce(port) {
  currentPort = port;
  const url = `http://localhost:${port}/`;
  const ip = lanAddress();
  console.log('');
  console.log('  LONG WAY HOME — сервер запущен');
  console.log('');
  console.log('  Игра у вас:          ' + url);
  if (ip) console.log('  Другу в той же сети: http://' + ip + ':' + port + '/');
  console.log('');
  console.log('  Онлайн: в меню нажмите «ПРИСОЕДИНИТЬСЯ» → «СОЗДАТЬ ЛОББИ»');
  console.log('  и отправьте другу код лобби. Для игры через интернет');
  console.log('  нужен доступ к этому порту (проброс порта/туннель) или');
  console.log('  размещение папки на сервере с Node.js.');
  console.log('');
  console.log('  Не закрывайте это окно, пока играете. Ctrl+C — остановить.');
  console.log('');
  if (!noOpen) openBrowser(url);
}

function tryListen(port, attempt = 0) {
  const onError = err => {
    server.removeListener('listening', onListening);
    if (err.code === 'EADDRINUSE' && attempt < 20) {
      tryListen(port + 1, attempt + 1);
    } else {
      console.error('Не удалось запустить сервер:', err.message);
      process.exit(1);
    }
  };
  const onListening = () => {
    server.removeListener('error', onError);
    announce(port);
  };
  server.once('error', onError);
  server.once('listening', onListening);
  server.listen(port, '0.0.0.0');
}

server.on('error', err => {
  if (err.code !== 'EADDRINUSE') console.error('Ошибка сервера:', err.message);
});
tryListen(basePort);

process.on('SIGINT', () => {
  try { server.close(); } catch (e) { /* ignore */ }
  process.exit(0);
});
