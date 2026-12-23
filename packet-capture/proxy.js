'use strict';

/**
 * RO Packet Capture Proxy (B2)
 *
 * Listens on 127.0.0.1:6900/6121/5121 (where the game client connects) and forwards
 * to rAthena bound on 127.0.0.2:6900/6121/5121 (backend), logging every packet in both directions.
 *
 * Output per session (logs/session-<timestamp>/):
 *   capture.log                 readable lines: [time] [service#conn] DIR len hex
 *   <service>#<conn>_c2s.bin    raw bytes client -> server
 *   <service>#<conn>_s2c.bin    raw bytes server -> client
 *
 * Env overrides (for tests): CAPTURE_HOST, CAPTURE_BACKEND, CAPTURE_PORTS="login:6900,char:6121,map:5121"
 */

const net = require('net');
const fs = require('fs');
const path = require('path');

const LISTEN_HOST = process.env.CAPTURE_HOST || '127.0.0.1';
const BACKEND_HOST = process.env.CAPTURE_BACKEND || '127.0.0.2';

const DEFAULT_SERVICES = [
  { name: 'login', port: 6900 },
  { name: 'char', port: 6121 },
  { name: 'map', port: 5121 },
];

function parseServices() {
  if (!process.env.CAPTURE_PORTS) return DEFAULT_SERVICES;
  return process.env.CAPTURE_PORTS.split(',').map(part => {
    const [name, port] = part.trim().split(':');
    return { name, port: parseInt(port, 10) };
  }).filter(s => s.name && Number.isFinite(s.port));
}

const SERVICES = parseServices();

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function iso() {
  return new Date().toISOString();
}

const sessionDir = path.join(__dirname, 'logs', 'session-' + stamp());
fs.mkdirSync(sessionDir, { recursive: true });
const logStream = fs.createWriteStream(path.join(sessionDir, 'capture.log'), { flags: 'a' });

function logLine(line) {
  logStream.write(line + '\n');
  console.log(line);
}

function hexDump(buf, max = 8192) {
  if (buf.length <= max) return buf.toString('hex');
  return buf.subarray(0, max).toString('hex') + `...(${buf.length} bytes total)`;
}

let anyListening = 0;

for (const svc of SERVICES) {
  let counter = 0;

  const server = net.createServer((client) => {
    const cid = ++counter;
    const tag = `${svc.name}#${cid}`;
    const startedAt = Date.now();
    let bytesC2S = 0, bytesS2C = 0, closed = false;

    logLine(`[${iso()}] [${tag}] CONNECT client ${client.remoteAddress}:${client.remotePort}`);

    const c2sPath = path.join(sessionDir, `${svc.name}_${cid}_c2s.bin`);
    const s2cPath = path.join(sessionDir, `${svc.name}_${cid}_s2c.bin`);
    const c2sFile = fs.createWriteStream(c2sPath);
    const s2cFile = fs.createWriteStream(s2cPath);

    const backend = net.createConnection({ host: BACKEND_HOST, port: svc.port });
    client.setNoDelay(true);
    backend.setNoDelay(true);

    backend.on('connect', () => {
      logLine(`[${iso()}] [${tag}] BACKEND connected ${BACKEND_HOST}:${svc.port}`);
    });

    client.on('data', (buf) => {
      bytesC2S += buf.length;
      c2sFile.write(buf);
      logLine(`[${iso()}] [${tag}] C->S ${buf.length}B ${hexDump(buf)}`);
      if (!backend.destroyed) backend.write(buf);
    });

    backend.on('data', (buf) => {
      bytesS2C += buf.length;
      s2cFile.write(buf);
      logLine(`[${iso()}] [${tag}] S->C ${buf.length}B ${hexDump(buf)}`);
      if (!client.destroyed) client.write(buf);
    });

    client.on('error', (err) => {
      logLine(`[${iso()}] [${tag}] CLIENT error: ${err.message}`);
    });
    backend.on('error', (err) => {
      logLine(`[${iso()}] [${tag}] BACKEND error: ${err.message} (is rAthena running on ${BACKEND_HOST}:${svc.port}?)`);
      client.destroy();
    });

    function finish(reason) {
      if (closed) return;
      closed = true;
      c2sFile.end();
      s2cFile.end();
      logLine(`[${iso()}] [${tag}] CLOSE (${reason}) ${((Date.now() - startedAt) / 1000).toFixed(1)}s C->S=${bytesC2S}B S->C=${bytesS2C}B`);
    }

    client.on('close', () => { backend.destroy(); finish('client closed'); });
    backend.on('close', () => { client.destroy(); finish('backend closed'); });
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[ERR] ${LISTEN_HOST}:${svc.port} is already in use — close the running rAthena ${svc.name} server first (or another proxy).`);
    } else {
      console.error(`[ERR] ${svc.name} listener: ${err.message}`);
    }
    process.exit(1);
  });

  server.listen(svc.port, LISTEN_HOST, () => {
    anyListening++;
    logLine(`[proxy] ${svc.name}: listening ${LISTEN_HOST}:${svc.port} -> ${BACKEND_HOST}:${svc.port}`);
  });
}

process.on('SIGINT', () => {
  logLine('[proxy] shutting down...');
  logStream.end(() => process.exit(0));
  setTimeout(() => process.exit(0), 300);
});
