'use strict';

/**
 * RO Web Client — WebSocket Gateway (B1)
 *
 * Modes (selected per connection with ?server=...):
 *   ?server=mock   -> in-memory mock protocol (JSON text) + binary echo. For client dev without rAthena.
 *   ?server=login  -> raw binary bridge: WebSocket <-> TCP 127.0.0.1:6900 (rAthena login-server)
 *   ?server=char   -> raw binary bridge: WebSocket <-> TCP 127.0.0.1:6121 (rAthena char-server)
 *   ?server=map    -> raw binary bridge: WebSocket <-> TCP 127.0.0.1:5121 (rAthena map-server)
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

const HOST = process.env.GATEWAY_HOST || '0.0.0.0';
const PORT = parseInt(process.env.GATEWAY_PORT || '8096', 10);
const MOCK_ONLY = process.argv.includes('--mock-only');

const TARGETS = {
  login: { host: '127.0.0.1', port: 6900, name: 'rAthena login-server' },
  char: { host: '127.0.0.1', port: 6121, name: 'rAthena char-server' },
  map: { host: '127.0.0.1', port: 5121, name: 'rAthena map-server' },
};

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
      targets: TARGETS,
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
    'login = binary bridge to rAthena login 127.0.0.1:6900',
    'char  = binary bridge to rAthena char  127.0.0.1:6121',
    'map   = binary bridge to rAthena map   127.0.0.1:5121',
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

  if (server === 'mock') {
    handleMock(id, ws);
    return;
  }

  if (MOCK_ONLY) {
    sendJSON(ws, { type: 'gateway_event', event: 'rejected', reason: 'mock-only mode' });
    ws.close(1008, 'mock-only mode');
    return;
  }

  const target = TARGETS[server];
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

  socket.on('connect', () => {
    tcpConnected = true;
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
    log(tag, `TCP error: ${err.message}`);
    sendJSON(ws, {
      type: 'gateway_event',
      event: 'tcp_error',
      server: serverName,
      message: err.message,
    });
    if (ws.readyState === ws.OPEN) ws.close(1011, 'tcp error');
  });

  socket.on('close', () => {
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
  log('gateway', MOCK_ONLY ? 'mode: mock-only' : 'mode: mock + TCP bridge (login:6900 char:6121 map:5121)');
});

process.on('SIGINT', () => {
  log('gateway', 'shutting down...');
  for (const ws of wss.clients) { try { ws.close(1001, 'server shutdown'); } catch (_) {} }
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500);
});
