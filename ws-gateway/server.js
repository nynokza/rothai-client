'use strict';

/**
 * RO Web Client — WebSocket Gateway (B1)
 *
 * Modes (selected per connection with ?server=...):
 *   ?server=mock   -> in-memory mock protocol (JSON text) + binary echo. For client dev without rAthena.
 *   ?server=login  -> raw binary bridge: WebSocket <-> TCP <target host>:6900 (rAthena login-server)
 *   ?server=char   -> raw binary bridge: WebSocket <-> TCP <target host>:6121 (rAthena char-server)
 *   ?server=map    -> raw binary bridge: WebSocket <-> TCP <target host>:5121 (rAthena map-server)
 *
 * Target host (default 43.254.133.235 — remote game server):
 *   --host <ip|host>          or env RO_TARGET_HOST (e.g. --host 127.0.0.1 for the local Emulator)
 *   --bind <ip>               or env RO_GATEWAY_BIND / GATEWAY_HOST (default 127.0.0.1; 0.0.0.0 = public)
 *   --login-port/--char-port/--map-port  or env RO_LOGIN_PORT / RO_CHAR_PORT / RO_MAP_PORT
 * Per connection the client may pass the server-advertised endpoint (from AC_ACCEPT_LOGIN /
 * HC_NOTIFY_ZONESVR): ?server=char&host=1.2.3.4&port=6121 (validated; falls back to the defaults).
 *
 * HTTP:
 *   GET /health    -> gateway stats (JSON)
 *   GET /          -> info text
 *
 * In bridge mode: WS binary messages are forwarded verbatim as TCP bytes (raw RO packets)
 * and TCP bytes are sent back as WS binary messages. Text JSON messages are reserved for
 * gateway control (ping/pong) and gateway_event notifications.
 */

const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const HOST = (process.env.RO_GATEWAY_BIND || process.env.GATEWAY_HOST || argValue('bind') || '127.0.0.1').trim();
const PORT = parseInt(process.env.GATEWAY_PORT || '8096', 10);
const MOCK_ONLY = process.argv.includes('--mock-only');

function argValue(name) {
  const pre = '--' + name + '=';
  const hit = process.argv.find(a => a.startsWith(pre));
  if (hit) return hit.slice(pre.length);
  const i = process.argv.indexOf('--' + name);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  return '';
}
function parsePort(v, fallback) {
  const n = parseInt(v, 10);
  return (n > 0 && n < 65536) ? n : fallback;
}
function isValidHost(h) {
  return typeof h === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/.test(h);
}

// Game server the gateway bridges to. Default = remote server; override for local Emulator with
// `--host 127.0.0.1` (or env RO_TARGET_HOST=127.0.0.1).
const DEFAULT_TARGET_HOST = (process.env.RO_TARGET_HOST || argValue('host') || '43.254.133.235').trim();
const TARGET_HOST = isValidHost(DEFAULT_TARGET_HOST) ? DEFAULT_TARGET_HOST : '43.254.133.235';
const CONNECT_TIMEOUT_MS = parsePort(process.env.RO_TARGET_TIMEOUT_MS || argValue('timeout-ms'), 8000);

const TARGETS = {
  login: { host: TARGET_HOST, port: parsePort(process.env.RO_LOGIN_PORT || argValue('login-port'), 6900), name: 'rAthena login-server' },
  char: { host: TARGET_HOST, port: parsePort(process.env.RO_CHAR_PORT || argValue('char-port'), 6121), name: 'rAthena char-server' },
  map: { host: TARGET_HOST, port: parsePort(process.env.RO_MAP_PORT || argValue('map-port'), 5121), name: 'rAthena map-server' },
};

function parseList(v) {
  return String(v || '').split(',').map(s => s.trim()).filter(Boolean);
}

// Hosts the browser may ask the gateway to connect to via ?host=... (server-advertised endpoints).
// Default = the configured game server host only; add more with RO_ALLOWED_HOSTS=a,b or '*' (unsafe).
const ALLOWED_HOSTS_RAW = parseList(process.env.RO_ALLOWED_HOSTS || argValue('allowed-hosts'));
const ALLOW_ANY_HOST = ALLOWED_HOSTS_RAW.includes('*');
const ALLOWED_TARGET_HOSTS = new Set([TARGET_HOST, ...ALLOWED_HOSTS_RAW.filter(h => h !== '*')]);
// Optional browser Origin allowlist (comma-separated, e.g. https://ro.example.com). Empty = allow all.
const ALLOWED_ORIGINS = parseList(process.env.RO_ALLOWED_ORIGINS || argValue('allowed-origins'));

// Resolve the TCP target for a connection: per-connection ?host=&port= (server-advertised endpoint)
// overrides the gateway defaults; invalid or non-allowlisted hosts are ignored.
function resolveTarget(serverName, url) {
  const base = TARGETS[serverName];
  const qHost = (url.searchParams.get('host') || '').trim();
  const qPort = parseInt(url.searchParams.get('port') || '', 10);
  const hostAllowed = isValidHost(qHost) && (ALLOW_ANY_HOST || ALLOWED_TARGET_HOSTS.has(qHost));
  const host = hostAllowed ? qHost : base.host;
  const port = (qPort > 0 && qPort < 65536) ? qPort : base.port;
  return {
    host,
    port,
    name: base.name + (host !== base.host || port !== base.port ? ' (advertised)' : ''),
    advertised: host !== base.host || port !== base.port,
  };
}

const stats = {
  startedAt: Date.now(),
  connections: 0,
  active: 0,
  wsMessagesIn: 0,
  wsMessagesOut: 0,
  tcpBytesIn: 0,
  tcpBytesOut: 0,
  mockMessages: 0,
};

let nextConnId = 1;

function ts() {
  const d = new Date();
  return d.toTimeString().slice(0, 8) + '.' + String(d.getMilliseconds()).padStart(3, '0');
}
function log(tag, msg) {
  console.log(`[${ts()}] [${tag}] ${msg}`);
}

// ---------------------------------------------------------------- HTTP
const httpServer = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      service: 'ro-ws-gateway',
      mode: MOCK_ONLY ? 'mock-only' : 'mock+bridge',
      port: PORT,
      bindHost: HOST,
      targets: TARGETS,
      allowedTargetHosts: ALLOW_ANY_HOST ? ['*'] : [...ALLOWED_TARGET_HOSTS],
      allowedOrigins: ALLOWED_ORIGINS.length ? ALLOWED_ORIGINS : ['*'],
      connectTimeoutMs: CONNECT_TIMEOUT_MS,
      stats,
    }, null, 2));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end([
    'RO WebSocket Gateway',
    '',
    'WebSocket: ws://' + HOST + ':' + PORT + '/?server=mock|login|char|map',
    'Health   : http://' + HOST + ':' + PORT + '/health',
    '',
    'mock  = mock protocol (JSON) + binary echo',
    'login = binary bridge to rAthena login ' + TARGETS.login.host + ':' + TARGETS.login.port,
    'char  = binary bridge to rAthena char   ' + TARGETS.char.host + ':' + TARGETS.char.port,
    'map   = binary bridge to rAthena map    ' + TARGETS.map.host + ':' + TARGETS.map.port,
    'optional per-connection target: &host=<ip|host>&port=<port>',
  ].join('\n'));
});

// ---------------------------------------------------------------- WebSocket
const wss = new WebSocketServer({
  server: httpServer,
  perMessageDeflate: false,
  maxPayload: 2 * 1024 * 1024,
});

function sendJSON(ws, obj) {
  if (ws.readyState !== ws.OPEN) return;
  ws.send(JSON.stringify(obj));
  stats.wsMessagesOut++;
}

wss.on('connection', (ws, req) => {
  const id = nextConnId++;
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const server = (url.searchParams.get('server') || 'mock').toLowerCase();

  stats.connections++;
  stats.active++;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  log('conn#' + id, `open from ${req.socket.remoteAddress} server=${server}`);

  ws.on('close', (code, reason) => {
    stats.active = Math.max(0, stats.active - 1);
    log('conn#' + id, `closed code=${code}${reason && reason.length ? ' reason=' + reason : ''}`);
  });
  ws.on('error', (err) => {
    log('conn#' + id, `ws error: ${err.message}`);
  });

  // Optional Origin allowlist (protects a publicly exposed gateway from cross-site WebSocket use).
  const origin = req.headers.origin || '';
  if (ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes('*') && origin && !ALLOWED_ORIGINS.includes(origin)) {
    log('conn#' + id, `rejected origin ${origin}`);
    sendJSON(ws, { type: 'gateway_event', event: 'rejected', reason: 'origin not allowed' });
    ws.close(1008, 'origin not allowed');
    return;
  }

  if (server === 'mock') {
    handleMock(id, ws);
    return;
  }

  if (MOCK_ONLY) {
    sendJSON(ws, { type: 'gateway_event', event: 'rejected', reason: 'mock-only mode' });
    ws.close(1008, 'mock-only mode');
    return;
  }

  const target = resolveTarget(server, url);
  if (!target) {
    sendJSON(ws, { type: 'gateway_event', event: 'rejected', reason: 'unknown server: ' + server });
    ws.close(1008, 'unknown server');
    return;
  }

  handleBridge(id, ws, server, target);
});

// ---------------------------------------------------------------- Mock mode
function handleMock(id, ws) {
  ws.on('message', (data, isBinary) => {
    stats.wsMessagesIn++;
    stats.mockMessages++;

    // Raw binary frame -> echo back verbatim (tests binary transport for future RO packets)
    if (isBinary) {
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      if (buf.length > 64) {
        log('mock#' + id, `<- binary ${buf.length}B -> echo`);
      } else {
        log('mock#' + id, `<- binary ${buf.toString('hex')} -> echo`);
      }
      ws.send(buf, { binary: true });
      stats.wsMessagesOut++;
      return;
    }

    let msg;
    try {
      msg = JSON.parse(data.toString('utf8'));
    } catch (_) {
      sendJSON(ws, { type: 'error', error: 'invalid json' });
      return;
    }
    const type = msg && msg.type;
    log('mock#' + id, `<- ${type || '?'}`);

    switch (type) {
      case 'hello':
        sendJSON(ws, {
          type: 'welcome',
          gateway: 'ro-ws-gateway',
          mode: 'mock',
          protocol: 1,
          serverTime: Date.now(),
        });
        break;

      case 'ping':
        sendJSON(ws, { type: 'pong', t: msg.t, serverTime: Date.now() });
        break;

      case 'mock_login': {
        const userid = String(msg.userid || 'testuser');
        const token = crypto.randomBytes(8).toString('hex');
        sendJSON(ws, {
          type: 'login_ok',
          userid,
          token,
          charServer: { host: '127.0.0.1', port: 6121 },
          message: 'mock login accepted',
        });
        break;
      }

      case 'mock_chars':
        sendJSON(ws, {
          type: 'char_list',
          chars: [
            { slot: 0, gid: 150000, name: 'Nokza', job: 'Archer', baseLevel: 29, jobLevel: 38 },
            { slot: 1, gid: 150001, name: 'WebTester', job: 'Novice', baseLevel: 1, jobLevel: 1 },
          ],
        });
        break;

      case 'mock_enter':
        sendJSON(ws, {
          type: 'map_enter',
          map: 'prontera',
          mapName: 'Prontera',
          x: 156,
          y: 208,
          charName: msg.name || 'Nokza',
          serverTime: Date.now(),
        });
        break;

      case 'mock_move':
        sendJSON(ws, {
          type: 'move_ack',
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          serverTime: Date.now(),
        });
        break;

      case 'echo':
        sendJSON(ws, { type: 'echo', payload: msg.payload });
        break;

      default:
        sendJSON(ws, { type: 'error', error: 'unknown message type: ' + String(type) });
    }
  });
}

// ---------------------------------------------------------------- TCP bridge mode
function handleBridge(id, ws, serverName, target) {
  const tag = `${serverName}#${id}`;
  let tcpConnected = false;
  const pending = [];
  let closed = false;

  const socket = net.createConnection({ host: target.host, port: target.port });
  socket.setNoDelay(true);

  // Don't let an unreachable game server hang the browser for the OS SYN timeout (~21s).
  const connectTimer = setTimeout(() => {
    if (!tcpConnected) {
      socket.destroy(new Error('connect timeout ' + CONNECT_TIMEOUT_MS + 'ms'));
    }
  }, CONNECT_TIMEOUT_MS);

  socket.on('connect', () => {
    tcpConnected = true;
    clearTimeout(connectTimer);
    log(tag, `TCP connected -> ${target.host}:${target.port} (${target.name})`);
    sendJSON(ws, {
      type: 'gateway_event',
      event: 'tcp_connected',
      server: serverName,
      host: target.host,
      port: target.port,
    });
    for (const buf of pending) {
      socket.write(buf);
      stats.tcpBytesOut += buf.length;
    }
    pending.length = 0;
  });

  socket.on('data', (buf) => {
    stats.tcpBytesIn += buf.length;
    if (ws.readyState === ws.OPEN) {
      ws.send(buf, { binary: true });
      stats.wsMessagesOut++;
    }
  });

  socket.on('error', (err) => {
    clearTimeout(connectTimer);
    log(tag, `TCP error: ${err.message} (${target.host}:${target.port})`);
    sendJSON(ws, {
      type: 'gateway_event',
      event: 'tcp_error',
      server: serverName,
      host: target.host,
      port: target.port,
      message: err.message,
    });
    if (ws.readyState === ws.OPEN) ws.close(1011, 'tcp error');
  });

  socket.on('close', () => {
    clearTimeout(connectTimer);
    if (closed) return;
    closed = true;
    log(tag, 'TCP closed');
    sendJSON(ws, { type: 'gateway_event', event: 'tcp_closed', server: serverName });
    if (ws.readyState === ws.OPEN) ws.close(1000, 'tcp closed');
  });

  ws.on('message', (data, isBinary) => {
    stats.wsMessagesIn++;
    // Text JSON is only for gateway control (ping); binary = raw RO packet bytes
    if (!isBinary) {
      let msg;
      try { msg = JSON.parse(data.toString('utf8')); } catch (_) { msg = null; }
      if (msg && msg.type === 'ping') {
        sendJSON(ws, { type: 'pong', t: msg.t, serverTime: Date.now(), server: serverName });
      }
      return;
    }
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (!tcpConnected) {
      pending.push(buf);
      return;
    }
    socket.write(buf);
    stats.tcpBytesOut += buf.length;
    log(tag, `-> TCP ${buf.length}B ${buf.subarray(0, Math.min(32, buf.length)).toString('hex')}`);
  });

  ws.on('close', () => {
    closed = true;
    socket.destroy();
  });
}

// ---------------------------------------------------------------- heartbeat
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try { ws.ping(); } catch (_) {}
  }
}, 15000);

wss.on('close', () => clearInterval(heartbeat));

httpServer.listen(PORT, HOST, () => {
  try { fs.writeFileSync(path.join(__dirname, 'port.txt'), String(PORT)); } catch (_) {}
  log('gateway', `listening on http://${HOST}:${PORT} (ws://${HOST}:${PORT}/?server=mock|login|char|map)`);
  log('gateway', MOCK_ONLY
    ? 'mode: mock-only'
    : `mode: mock + TCP bridge (login:${TARGETS.login.port} char:${TARGETS.char.port} map:${TARGETS.map.port} -> host ${TARGET_HOST}; allowed hosts: ${ALLOW_ANY_HOST ? '*' : [...ALLOWED_TARGET_HOSTS].join(',')})`);
  if (HOST === '0.0.0.0' && ALLOW_ANY_HOST) {
    log('gateway', 'WARNING: listening on all interfaces with RO_ALLOWED_HOSTS=* — anyone can use this as a TCP proxy');
  }
});

process.on('SIGINT', () => {
  log('gateway', 'shutting down...');
  for (const ws of wss.clients) { try { ws.close(1001, 'server shutdown'); } catch (_) {} }
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500);
});
