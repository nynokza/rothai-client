'use strict';

/**
 * RO Packet Parser (B3) — reads a capture session (logs/session-*) and splits the raw
 * C->S / S->C streams into packets using packet lengths from rAthena (PACKETVER 20250604),
 * decoding the login + char handshake fields.
 *
 * Usage: node parse.js [sessionDir]
 */

const fs = require('fs');
const path = require('path');

const logsRoot = path.join(__dirname, 'logs');
let sessionDir = process.argv[2];
if (!sessionDir) {
  const dirs = fs.existsSync(logsRoot)
    ? fs.readdirSync(logsRoot).filter(n => n.startsWith('session-')).sort()
    : [];
  if (!dirs.length) { console.error('No session directory found in', logsRoot); process.exit(1); }
  sessionDir = path.join(logsRoot, dirs[dirs.length - 1]);
}
if (!fs.existsSync(sessionDir)) { console.error('Session not found:', sessionDir); process.exit(1); }

// Fixed packet sizes for packets without a length field (PACKETVER 20250604)
const FIXED_LENGTH = {
  0x0081: 3,    // SC_NOTIFY_BAN
  0x0064: 55,   // CA_LOGIN
  0x0065: 17,   // CH_ENTER
  0x0066: 3,    // CH_SELECT_CHAR
  0x0187: 6,    // PING (AID)
  0x09a1: 2,    // CH_CHARLIST_REQ
  0x09a0: 6,    // HC_CHARLIST_NOTIFY
  0x0acf: 68,   // CT_AUTH (OTP)
  0x0ac5: 156,  // HC_NOTIFY_ZONESVR (2 + 4 + 16 + 4 + 2 + 128)
  0x08b9: 12,   // HC_SECOND_PASSWD_LOGIN (2 + 4 + 4 + 2)
  0x0b1b: 2,    // (small ack)
  0x08c9: 2,
  0x007d: 2,
  0x0436: 23,   // CZ_ENTER
  0x035f: 5,    // CZ_REQUEST_MOVE
  0x0360: 6,    // CZ_REQUEST_MOVE2
  0x0368: 6,    // CZ_REQUEST_CHAT
  0x0283: 6,
  0x007f: 6,    // ZC_NOTIFY_TIME
  0x0087: 12,   // ZC_NOTIFY_PLAYERMOVE
  0x0447: 2,
};

// Packets whose length is at offset 2 (int16 LE)
const LEN_AT_2 = new Set([
  0x0ac4, // AC_ACCEPT_LOGIN
  0x0ae3, // TC_RESULT
  0x082d, // HC_ACCEPT_ENTER2
  0x006b, // HC_ACCEPT_ENTER
  0x0b72, // HC_ACK_CHARINFO_PER_PAGE
  0x0840, // HC_NOTIFY_ACCESSIBLE_MAPNAME
  0x020d, // HC_BLOCK_CHARACTER
  0x0b6f, // HC_ACCEPT_MAKECHAR
  0x0b6e, // HC_REFUSE_MAKECHAR
]);

function readString(buf, off, len) {
  const end = buf.indexOf(0, off);
  const stop = (end === -1 || end > off + len) ? off + len : end;
  return buf.subarray(off, stop).toString('latin1');
}

function parseCALogin(buf) {
  return {
    packetType: '0x' + buf.readUInt16LE(0).toString(16),
    version: buf.readUInt32LE(2),
    username: readString(buf, 6, 24),
    passwordLen: readString(buf, 30, 24).length,
    clienttype: buf.readUInt8(54),
  };
}

function parseACAcceptLogin(buf) {
  const charServers = [];
  let off = 64;
  while (off + 34 <= buf.length) {
    charServers.push({
      ip: Array.from(buf.subarray(off, off + 4)).join('.'),
      port: buf.readUInt16LE(off + 4),
      name: readString(buf, off + 6, 20),
      users: buf.readUInt16LE(off + 26),
      type: buf.readUInt16LE(off + 28),
      new_: buf.readUInt16LE(off + 30),
    });
    off += 160;
  }
  return {
    packetType: '0x' + buf.readUInt16LE(0).toString(16),
    packetLength: buf.readInt16LE(2),
    loginId1: buf.readUInt32LE(4),
    aid: buf.readUInt32LE(8),
    loginId2: buf.readUInt32LE(12),
    sex: buf.readUInt8(46),
    token: readString(buf, 47, 17),
    charServers,
  };
}

function parseCHEnter(buf) {
  return {
    packetType: '0x' + buf.readUInt16LE(0).toString(16),
    aid: buf.readUInt32LE(2),
    loginId1: buf.readUInt32LE(6),
    loginId2: buf.readUInt32LE(10),
    unknown: buf.readUInt16LE(14),
    sex: buf.readUInt8(16),
  };
}

function parseHCAcceptEnter2(buf) {
  return {
    packetType: '0x' + buf.readUInt16LE(0).toString(16),
    length: buf.readInt16LE(2),
    normal: buf.readUInt8(4),
    premium: buf.readUInt8(5),
    billing: buf.readUInt8(6),
    producible: buf.readUInt8(7),
    total: buf.readUInt8(8),
  };
}

function parseCharacterInfo(buf, off) {
  return {
    gid: buf.readUInt32LE(off),
    exp: buf.readBigInt64LE(off + 4).toString(),
    money: buf.readInt32LE(off + 12),
    jobexp: buf.readBigInt64LE(off + 16).toString(),
    joblevel: buf.readInt32LE(off + 24),
    hp: buf.readBigInt64LE(off + 50).toString(),
    maxhp: buf.readBigInt64LE(off + 58).toString(),
    sp: buf.readBigInt64LE(off + 66).toString(),
    maxsp: buf.readBigInt64LE(off + 74).toString(),
    job: buf.readInt16LE(off + 84),
    head: buf.readInt16LE(off + 86),
    body: buf.readInt16LE(off + 88),
    level: buf.readInt16LE(off + 92),
    name: readString(buf, off + 108, 24),
    slot: buf.readUInt8(off + 138),
    map: readString(buf, off + 142, 16),
    sex: buf.readUInt8(off + 174),
  };
}

function parseCharInfoPacket(buf) {
  const chars = [];
  const n = Math.floor((buf.length - 4) / 175);
  for (let i = 0; i < n; i++) chars.push(parseCharacterInfo(buf, 4 + i * 175));
  return { packetType: '0x' + buf.readUInt16LE(0).toString(16), length: buf.readInt16LE(2), chars };
}

function parseZonesvr(buf) {
  return {
    packetType: '0x' + buf.readUInt16LE(0).toString(16),
    cid: buf.readUInt32LE(2),
    map: readString(buf, 6, 16),
    ip: Array.from(buf.subarray(22, 26)).join('.'),
    port: buf.readUInt16LE(26),
    domain: readString(buf, 28, 128),
  };
}

function packetLength(buf, pos) {
  if (pos + 2 > buf.length) return null;
  const op = buf.readUInt16LE(pos);
  if (LEN_AT_2.has(op)) {
    if (pos + 4 > buf.length) return null;
    return buf.readInt16LE(pos + 2) & 0xffff;
  }
  if (FIXED_LENGTH[op]) return FIXED_LENGTH[op];
  return null;
}

function parseStream(buf, startOffset = 0, context = '') {
  const packets = [];
  let pos = startOffset;
  while (pos < buf.length) {
    if (pos + 2 > buf.length) {
      packets.push({ opcode: null, offset: pos, length: buf.length - pos, hex: buf.subarray(pos).toString('hex'), note: 'trailing' });
      break;
    }
    const op = buf.readUInt16LE(pos);
    let len = packetLength(buf, pos);
    if (!len || len < 2 || pos + len > buf.length) {
      // unknown/unsupported: consume rest of stream as one raw chunk
      packets.push({
        opcode: '0x' + op.toString(16).padStart(4, '0'),
        offset: pos,
        length: buf.length - pos,
        hex: buf.subarray(pos).toString('hex'),
        note: len && pos + len > buf.length ? 'incomplete' : 'unknown-length',
      });
      break;
    }
    const pkt = buf.subarray(pos, pos + len);
    const entry = { opcode: '0x' + op.toString(16).padStart(4, '0'), offset: pos, length: len };
    try {
      if (op === 0x0064) entry.decoded = parseCALogin(pkt);
      else if (op === 0x0ac4) entry.decoded = parseACAcceptLogin(pkt);
      else if (op === 0x0065) entry.decoded = parseCHEnter(pkt);
      else if (op === 0x082d) entry.decoded = parseHCAcceptEnter2(pkt);
      else if (op === 0x0b72) entry.decoded = parseCharInfoPacket(pkt);
      else if (op === 0x006b) {
        const chars = [];
        for (let o = 27; o + 175 <= pkt.length; o += 175) chars.push(parseCharacterInfo(pkt, o));
        entry.decoded = { packetType: '0x006b', length: pkt.readInt16LE(2), total: pkt.readUInt8(4), premium_start: pkt.readUInt8(5), premium_end: pkt.readUInt8(6), chars };
      } else if (op === 0x0ac5) entry.decoded = parseZonesvr(pkt);
      else if (op === 0x0066) entry.decoded = { packetType: '0x0066', slot: pkt.readUInt8(2) };
      else if (op === 0x0187) entry.decoded = { packetType: '0x0187', aid: pkt.readUInt32LE(2) };
    } catch (e) {
      entry.decodeError = e.message;
    }
    packets.push(entry);
    pos += len;
  }
  return packets;
}

function readBin(name) {
  const p = path.join(sessionDir, name);
  return fs.existsSync(p) ? fs.readFileSync(p) : null;
}

const result = { session: path.basename(sessionDir), streams: {} };
const files = fs.readdirSync(sessionDir).filter(f => /_c2s\.bin$|_s2c\.bin$/.test(f)).sort();
for (const f of files) {
  const buf = fs.readFileSync(path.join(sessionDir, f));
  const isCharS2C = /^char_\d+_s2c\.bin$/.test(f);
  const startOffset = isCharS2C && buf.length >= 4 ? 4 : 0;
  const parsed = parseStream(buf, startOffset, f);
  result.streams[f] = {
    rawBytes: buf.length,
    rawHeaderAid: isCharS2C && buf.length >= 4 ? buf.readUInt32LE(0) : undefined,
    packets: parsed,
  };
}

const outPath = path.join(sessionDir, 'parsed.json');
fs.writeFileSync(outPath, JSON.stringify(result, null, 2));

// Pretty summary
console.log('Session:', result.session);
console.log('Parsed JSON:', outPath);
console.log('');
for (const [name, stream] of Object.entries(result.streams)) {
  console.log(`== ${name} (${stream.rawBytes} bytes)`);
  if (stream.rawHeaderAid !== undefined) console.log('   [raw first 4 bytes] account_id =', stream.rawHeaderAid);
  for (const p of stream.packets) {
    let extra = '';
    if (p.decoded) {
      const d = p.decoded;
      if (d.username !== undefined) extra = ` version=${d.version} user=${d.username} clienttype=${d.clienttype}`;
      else if (d.aid !== undefined && d.token !== undefined) extra = ` aid=${d.aid} loginId1=0x${(d.loginId1 >>> 0).toString(16)} loginId2=0x${(d.loginId2 >>> 0).toString(16)} token=${d.token} char=${d.charServers[0] ? d.charServers[0].ip + ':' + d.charServers[0].port + ' (' + d.charServers[0].name + ')' : '-'}`;
      else if (d.aid !== undefined && d.loginId1 !== undefined) extra = ` aid=${d.aid} loginId1=0x${(d.loginId1 >>> 0).toString(16)} loginId2=0x${(d.loginId2 >>> 0).toString(16)} sex=${d.sex}`;
      else if (d.chars) extra = ` chars=[${d.chars.map(c => `${c.name}(slot ${c.slot}, Lv.${c.level}, ${c.map})`).join(', ')}]`;
      else if (d.cid !== undefined) extra = ` cid=${d.cid} map=${d.map} server=${d.ip}:${d.port}`;
      else if (d.premium !== undefined) extra = ` normal=${d.normal} premium=${d.premium} billing=${d.billing} producible=${d.producible} total=${d.total}`;
      else if (d.slot !== undefined) extra = ` slot=${d.slot}`;
      else if (d.map && d.cid === undefined && d.ip) extra = ` map=${d.map} ip=${d.ip}:${d.port}`;
      else if (d.total !== undefined && d.chars) extra = ` total=${d.total} chars=[${d.chars.map(c => c.name).join(', ')}]`;
    }
    console.log(`   ${p.opcode} len=${p.length}${p.note ? ' [' + p.note + ']' : ''}${extra}`);
  }
  console.log('');
}
