'use strict';

/**
 * RO Packet Parser — reads a capture session (logs/session-*) and splits every C->S / S->C
 * stream into packets using the packet-length tables shared with the web client
 * (web-client-poc/js/ro-protocol.js) plus the client->server table below.
 *
 * Usage:
 *   node parse.js [sessionDir] [--verbose]
 *
 * Outputs in the session directory:
 *   parsed.json        full per-packet parse (opcode, length, offset, decoded login/char fields)
 *   opcode-report.json opcode counts/bytes per stream
 *   report.txt         readable opcode frequency report
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const logsRoot = path.join(__dirname, 'logs');
const args = process.argv.slice(2);
const verbose = args.includes('--verbose') || args.includes('-v');
let sessionDir = args.find(a => !a.startsWith('-'));
if (!sessionDir) {
  const dirs = fs.existsSync(logsRoot)
    ? fs.readdirSync(logsRoot).filter(n => n.startsWith('session-')).sort()
    : [];
  if (!dirs.length) { console.error('No session directory found in', logsRoot); process.exit(1); }
  sessionDir = path.join(logsRoot, dirs[dirs.length - 1]);
}
if (!fs.existsSync(sessionDir)) { console.error('Session not found:', sessionDir); process.exit(1); }

// ---------------------------------------------------------------------------
// Packet length tables
// ---------------------------------------------------------------------------
// S->C lengths come from the same table the web client uses (single source of truth).
const protocolPath = path.join(__dirname, '..', 'web-client-poc', 'js', 'ro-protocol.js');
if (!fs.existsSync(protocolPath)) {
  console.error('Missing web client protocol tables:', protocolPath);
  process.exit(1);
}
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(protocolPath, 'utf8'), sandbox);
const RO = sandbox.window.ROProtocol;
const SC_FIXED_LENGTH = RO.FIXED_LENGTH;
const SC_LEN_AT_2 = RO.LEN_AT_2;

// C->S fixed lengths (rAthena src/map/clif_packetdb.hpp, filtered to PACKETVER 20250604 + captured).
const CS_FIXED_LENGTH = {
  0x0064: 55,   // CA_LOGIN
  0x0065: 17,   // CH_ENTER
  0x0066: 3,    // CH_SELECT_CHAR
  0x007d: 2,    // CZ_NOTIFY_ACTORINIT
  0x0090: 7,    // CZ_... (unknown in local clif_packetdb; 7B seen in real client)
  0x00ab: 4,    // CZ_UNEQUIP_ITEM
  0x00b2: 3,    // CZ_RESTART
  0x00b8: 7,    // CZ_NPC_SELECT_MENU
  0x00b9: 6,    // CZ_NPC_NEXT_CLICKED
  0x00bb: 5,    // CZ_STATUS_UP
  0x00c5: 7,    // CZ_... (7B seen in real client)
  0x00c9: 20,   // CZ_... (20B seen in real client)
  0x0112: 4,    // CZ_SKILL_UP
  0x0146: 6,    // CZ_... (6B seen in real client)
  0x0187: 6,    // PING (AID)
  0x018a: 4,    // CZ_QUIT_GAME
  0x035f: 5,    // CZ_REQUEST_MOVE
  0x0360: 6,    // CZ_TICK
  0x0361: 5,    // CZ_CHANGE_DIRECTION
  0x0362: 6,    // CZ_TAKE_ITEM / CZ_DROP_ITEM
  0x0368: 6,    // CZ_GET_CHAR_NAME / SOLVE_CHAR_NAME
  0x0436: 23,   // CZ_ENTER
  0x0437: 7,    // CZ_ACTION_REQUEST
  0x0438: 10,   // CZ_USE_SKILL_TO_ID / CZ_USE_SKILL_TO_POS
  0x0439: 8,    // CZ_USE_ITEM
  0x0447: 2,    // CZ_BLOCKING_PLAY_CANCEL
  0x084a: 2,    // CZ_CASHSHOP_CLOSE
  0x08c9: 2,    // CZ_CASHSHOP_LIST_REQUEST
  0x0998: 8,    // CZ_... (8B seen in real client)
  0x09a1: 2,    // CH_CHARLIST_REQ
  0x09d4: 2,    // CZ_NPC_SHOP_CLOSED
  0x09e9: 2,    // CZ_CLOSE_MAILBOX
  0x0a39: 36,   // CH_MAKE_CHAR
  0x0ac0: 26,   // CZ_MAIL_REFRESH_INBOX
  0x0acf: 68,   // CT_AUTH (client auth/OTP-like step)
  0x0b1c: 2,    // CZ_... (2B)
  0x0b4c: 2,    // CZ_GET_ACCOUNT_LIMITED_SALE_LIST
  0x0b6d: 6,    // CZ_SE_CASHSHOP_OPEN2
  0x0b93: 12,   // CZ_... (12B)
  0x0bf3: 4,    // CZ_... (4B)
};

const CS_NAMES = {
  0x0064: 'CA_LOGIN', 0x0065: 'CH_ENTER', 0x0066: 'CH_SELECT_CHAR', 0x007d: 'CZ_NOTIFY_ACTORINIT',
  0x0090: 'CZ_UNKNOWN_0090', 0x00ab: 'CZ_UNEQUIP_ITEM', 0x00b2: 'CZ_RESTART',
  0x00b8: 'CZ_NPC_SELECT_MENU', 0x00b9: 'CZ_NPC_NEXT_CLICKED', 0x00bb: 'CZ_STATUS_UP',
  0x00c5: 'CZ_UNKNOWN_00C5', 0x00c9: 'CZ_UNKNOWN_00C9', 0x0112: 'CZ_SKILL_UP',
  0x0146: 'CZ_UNKNOWN_0146', 0x0187: 'PING', 0x018a: 'CZ_QUIT_GAME',
  0x035f: 'CZ_REQUEST_MOVE', 0x0360: 'CZ_TICK', 0x0361: 'CZ_CHANGE_DIRECTION',
  0x0362: 'CZ_TAKE/DROP_ITEM', 0x0368: 'CZ_GET_CHAR_NAME', 0x0436: 'CZ_ENTER',
  0x0437: 'CZ_ACTION_REQUEST', 0x0438: 'CZ_USE_SKILL', 0x0439: 'CZ_USE_ITEM',
  0x0447: 'CZ_BLOCKING_PLAY_CANCEL', 0x084a: 'CZ_CASHSHOP_CLOSE', 0x08c9: 'CZ_CASHSHOP_LIST_REQUEST',
  0x0998: 'CZ_UNKNOWN_0998', 0x09a1: 'CH_CHARLIST_REQ', 0x09d4: 'CZ_NPC_SHOP_CLOSED',
  0x09e9: 'CZ_CLOSE_MAILBOX', 0x0a39: 'CH_MAKE_CHAR', 0x0ac0: 'CZ_MAIL_REFRESH_INBOX',
  0x0acf: 'CT_AUTH', 0x0b1c: 'CZ_UNKNOWN_0B1C', 0x0b4c: 'CZ_GET_ACCOUNT_LIMITED_SALE_LIST',
  0x0b6d: 'CZ_SE_CASHSHOP_OPEN2', 0x0b93: 'CZ_UNKNOWN_0B93', 0x0bf3: 'CZ_UNKNOWN_0BF3',
};

const SC_NAMES = {
  0x0ac4: 'AC_ACCEPT_LOGIN', 0x0ae3: 'TC_RESULT/OTP (0x0ae3)', 0x0ac5: 'HC_NOTIFY_ZONESVR',
  0x082d: 'HC_ACCEPT_ENTER2', 0x0b72: 'HC_ACK_CHARINFO_PER_PAGE', 0x006b: 'HC_ACCEPT_ENTER',
  0x08b9: 'HC_SECOND_PASSWD_LOGIN', 0x09a0: 'HC_CHARLIST_NOTIFY', 0x020d: 'HC_BLOCK_CHARACTER',
  0x0283: 'ZC_ACCEPT_ENTER (AID)', 0x02eb: 'ZC_ACCEPT_ENTER2', 0x0b18: 'ZC_EXTEND_BODYITEM_SIZE',
  0x09fd: 'ZC_NOTIFY_MOVEENTRY11', 0x09fe: 'ZC_NOTIFY_NEWENTRY11', 0x09ff: 'ZC_NOTIFY_STANDENTRY11',
  0x0087: 'ZC_NOTIFY_PLAYERMOVE', 0x0088: 'ZC_STOPMOVE', 0x0080: 'ZC_NOTIFY_VANISH',
  0x00b0: 'ZC_PAR_CHANGE', 0x00be: 'ZC_STATUS_CHANGE', 0x0141: 'ZC_COUPLESTATUS',
  0x01d7: 'ZC_SPRITE_CHANGE', 0x0acb: 'ZC_LONGLONGPAR_CHANGE', 0x0adf: 'ZC_ACK_REQNAMEALL_NPC',
  0x0a30: 'ZC_ACK_REQNAMEALL', 0x08c8: 'ZC_NOTIFY_ACT', 0x0977: 'ZC_HP_INFO',
  0x0b41: 'ZC_ITEM_PICKUP_ACK', 0x0b1a: 'ZC_USESKILL_ACK', 0x0983: 'ZC_MSG_STATE_CHANGE3',
  0x0b08: 'ZC_INVENTORY_START', 0x0b09: 'ZC_INVENTORY_ITEMLIST_EQUIP', 0x0b39: 'ZC_INVENTORY_ITEMLIST_NORMAL',
  0x0b0b: 'ZC_INVENTORY_END', 0x00b4: 'ZC_SAY_DIALOG', 0x00b7: 'ZC_MENU_LIST',
  0x00c4: 'ZC_SELECT_DEALTYPE', 0x02c1: 'ZC_SAY_DIALOG/script', 0x0b77: 'ZC_PC_PURCHASE_ITEMLIST',
  0x00c7: 'ZC_PC_SELL_ITEMLIST', 0x0b6e: 'ZC_SE_CASHSHOP_OPEN', 0x0147: 'ZC_AUTORUN_SKILL',
  0x0229: 'ZC_STATE_CHANGE', 0x09f9: 'ZC_ADD_QUEST_EX', 0x08fe: 'ZC_HUNTING_QUEST_INFO',
  0x09fa: 'ZC_UPDATE_MISSION_HUNT_EX', 0x0091: 'ZC_NPCACK_MAPMOVE', 0x0092: 'ZC_NPCACK_SERVERMOVE',
  0x0ac7: 'ZC_NPCACK_SERVERMOVE (domain)', 0x008e: 'ZC_NOTIFY_PLAYERCHAT', 0x008d: 'ZC_NOTIFY_CHAT',
  0x01c3: 'ZC_BROADCAST2', 0x007f: 'ZC_NOTIFY_TIME', 0x02d9: 'ZC_CONFIG',
  0x00b5: 'ZC_WAIT_DIALOG', 0x00b6: 'ZC_CLOSE_DIALOG', 0x0446: 'ZC_QUEST_SHOW_EVENT',
  0x0acc: 'ZC_NOTIFY_EXP2', 0x01c8: 'ZC_USE_ITEM_ACK', 0x0139: 'ZC_ATTACK_FAILURE_FOR_DISTANCE',
  0x013a: 'ZC_ATTACK_RANGE', 0x0b20: 'ZC_SHORTCUT_KEY_LIST', 0x01b3: 'ZC_SHOW_IMAGE',
  0x0999: 'ZC_REQ_WEAR_EQUIP_ACK', 0x099a: 'ZC_REQ_TAKEOFF_EQUIP_ACK', 0x0110: 'ZC_ACK_TOUSESKILL',
  0x010e: 'ZC_SKILLINFO_UPDATE', 0x07e1: 'ZC_SKILLINFO_UPDATE2', 0x0111: 'ZC_ADD_SKILL',
  0x0441: 'ZC_SKILLINFO_DELETE', 0x0ade: 'ZC_WEIGHT_LIMIT', 0x0b1b: 'ZC_... (2B)',
  0x02b4: 'ZC_... (6B)', 0x018b: 'ZC_... (4B)', 0x07fa: 'ZC_... (16B, new client)',
  0x0ac2: 'ZC_... (5B)', 0x01b9: 'ZC_... (6B)', 0x00b3: 'ZC_... (3B)', 0x0196: 'ZC_... (9B)',
  0x02d9: 'ZC_CONFIG', 0x02da: 'ZC_CONFIG_NOTIFY', 0x02c9: 'ZC_PARTY_CONFIG',
  0x0144: 'ZC_COMPASS', 0x01d4: 'ZC_OPEN_EDITDLGSTR', 0x0142: 'ZC_OPEN_EDITDLG',
  0x00bc: 'ZC_STATUS_CHANGE_ACK', 0x099b: 'ZC_MAPTYPE_PROPERTY2', 0x0a9b: 'ZC_... (variable)',
  0x0add: 'ZC_... (24B)', 0x00a1: 'ZC_ITEM_DISAPPEAR', 0x0b8d: 'ZC_REPUTE_INFO',
  0x00c0: 'ZC_EMOTION', 0x010f: 'ZC_SKILL_LIST', 0x0a24: 'ZC_ACH_UPDATE',
  0x0ad4: 'ZC_...', 0x0ada: 'ZC_...', 0x0adb: 'ZC_...', 0x0adc: 'ZC_...',
};

// ---------------------------------------------------------------------------
// Login / char decoders (kept from the original parser)
// ---------------------------------------------------------------------------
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

function decodePacket(mode, op, pkt) {
  try {
    if (mode === 'c2s') {
      if (op === 0x0064) return parseCALogin(pkt);
      if (op === 0x0065) return parseCHEnter(pkt);
      if (op === 0x0066) return { packetType: '0x0066', slot: pkt.readUInt8(2) };
      if (op === 0x0187) return { packetType: '0x0187', aid: pkt.readUInt32LE(2) };
      if (op === 0x035f && pkt.length >= 5) {
        // CZ_REQUEST_MOVE: 3-byte packed destination (x 10 bits, y 10 bits)
        const v = pkt[2] | (pkt[3] << 8) | (pkt[4] << 16);
        return { packetType: '0x035f', x: v & 0x3ff, y: (v >> 10) & 0x3ff };
      }
      if (op === 0x0437 && pkt.length >= 7) {
        return { packetType: '0x0437', targetId: pkt.readUInt32LE(2), action: pkt.readUInt8(6) };
      }
      if (op === 0x0362 && pkt.length >= 6) {
        return { packetType: '0x0362', itemId: pkt.readUInt32LE(2), amount: pkt.readInt16LE(4) ? pkt.readInt16LE(4) : pkt.readUInt16LE(4) };
      }
      if (op === 0x0439 && pkt.length >= 8) {
        return { packetType: '0x0439', index: pkt.readUInt16LE(2), itemId: pkt.readUInt32LE(4) };
      }
      if (op === 0x00bb && pkt.length >= 5) {
        return { packetType: '0x00bb', stat: pkt.readUInt16LE(2), value: pkt.readUInt8(4) };
      }
      if (op === 0x0112 && pkt.length >= 4) {
        return { packetType: '0x0112', skillId: pkt.readUInt16LE(2) };
      }
      if (op === 0x0361 && pkt.length >= 5) {
        return { packetType: '0x0361', headDir: pkt.readUInt16LE(2), dir: pkt.readUInt8(4) };
      }
      return null;
    }
    if (op === 0x0ac4) return parseACAcceptLogin(pkt);
    if (op === 0x082d) return parseHCAcceptEnter2(pkt);
    if (op === 0x0b72) return parseCharInfoPacket(pkt);
    if (op === 0x006b) {
      const chars = [];
      for (let o = 27; o + 175 <= pkt.length; o += 175) chars.push(parseCharacterInfo(pkt, o));
      return {
        packetType: '0x006b', length: pkt.readInt16LE(2), total: pkt.readUInt8(4),
        premium_start: pkt.readUInt8(5), premium_end: pkt.readUInt8(6), chars,
      };
    }
    if (op === 0x0ac5) return parseZonesvr(pkt);
    if (op === 0x02eb && pkt.length >= 13) {
      return { packetType: '0x02eb', x: pkt.readUInt16LE(2), y: pkt.readUInt16LE(4), dir: pkt.readUInt8(6) };
    }
    return null;
  } catch (e) {
    return { decodeError: e.message };
  }
}

// ---------------------------------------------------------------------------
// Stream splitting
// ---------------------------------------------------------------------------
function packetLengthAt(buf, pos, mode) {
  if (pos + 2 > buf.length) return null;
  const op = buf.readUInt16LE(pos);
  if (mode === 's2c') {
    if (SC_LEN_AT_2.has(op)) {
      if (pos + 4 > buf.length) return null;
      const l = buf.readUInt16LE(pos + 2);
      return l >= 4 ? l : null;
    }
    return SC_FIXED_LENGTH[op] || null;
  }
  return CS_FIXED_LENGTH[op] || null;
}

// Find the next plausible packet boundary after an unknown opcode (same heuristic as web client ROPacketStream).
function findResyncOffset(buf, pos, mode) {
  const n = buf.length;
  const maxScan = Math.min(n - 2, pos + 8192);
  for (let k = pos + 2; k <= maxScan; k++) {
    const l1 = packetLengthAt(buf, k, mode);
    if (!l1 || k + l1 > n) continue;
    const k2 = k + l1;
    if (k2 === n) return k;
    if (k2 + 2 <= n) {
      const l2 = packetLengthAt(buf, k2, mode);
      if (l2 && k2 + l2 <= n) return k;
    }
  }
  return 0;
}

function parseStream(buf, startOffset, mode) {
  const packets = [];
  let pos = startOffset;
  while (pos < buf.length) {
    if (pos + 2 > buf.length) {
      packets.push({ opcode: null, offset: pos, length: buf.length - pos, hex: buf.subarray(pos).toString('hex'), note: 'trailing' });
      break;
    }
    const op = buf.readUInt16LE(pos);
    const opcode = '0x' + op.toString(16).padStart(4, '0');
    const names = mode === 'c2s' ? CS_NAMES : SC_NAMES;
    const len = packetLengthAt(buf, pos, mode);
    if (!len) {
      const resync = mode === 's2c' ? findResyncOffset(buf, pos, mode) : 0;
      const end = resync > 0 ? resync : buf.length;
      packets.push({
        opcode, opcodeNumber: op, name: names[op] || '?', offset: pos, length: end - pos,
        hex: buf.subarray(pos, end).toString('hex'), unknown: true, note: resync > 0 ? 'unknown-resync' : 'unknown-length',
      });
      pos = end;
      continue;
    }
    if (pos + len > buf.length) {
      packets.push({
        opcode, opcodeNumber: op, name: names[op] || '?', offset: pos, length: buf.length - pos,
        hex: buf.subarray(pos).toString('hex'), note: 'incomplete',
      });
      break;
    }
    const pkt = buf.subarray(pos, pos + len);
    const entry = { opcode, opcodeNumber: op, name: names[op] || '?', offset: pos, length: len };
    const decoded = decodePacket(mode, op, pkt);
    if (decoded) entry.decoded = decoded;
    packets.push(entry);
    pos += len;
  }
  return packets;
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
const result = { session: path.basename(sessionDir), streams: {} };
const files = fs.readdirSync(sessionDir).filter(f => /_c2s\.bin$|_s2c\.bin$/.test(f)).sort();
for (const f of files) {
  const buf = fs.readFileSync(path.join(sessionDir, f));
  const mode = /_c2s\.bin$/.test(f) ? 'c2s' : 's2c';
  const isCharS2C = mode === 's2c' && /^char_\d+_s2c\.bin$/.test(f);
  const startOffset = isCharS2C && buf.length >= 4 ? 4 : 0;
  const parsed = parseStream(buf, startOffset, mode);
  result.streams[f] = {
    mode,
    rawBytes: buf.length,
    rawHeaderAid: isCharS2C && buf.length >= 4 ? buf.readUInt32LE(0) : undefined,
    startOffset,
    packets: parsed,
  };
}

const parsedPath = path.join(sessionDir, 'parsed.json');
fs.writeFileSync(parsedPath, JSON.stringify(result, null, 2));

// Opcode frequency report
const report = { session: result.session, generatedAt: new Date().toISOString(), streams: {} };
const reportLines = [];
function fmtName(s, n) { return s.padEnd(n, ' '); }
function decodedText(d) {
  if (!d) return '';
  if (d.decodeError) return ' <decode error: ' + d.decodeError + '>';
  if (d.username !== undefined) return ` version=${d.version} user=${d.username} clienttype=${d.clienttype}`;
  if (d.aid !== undefined && d.token !== undefined) return ` aid=${d.aid} loginId1=0x${(d.loginId1 >>> 0).toString(16)} loginId2=0x${(d.loginId2 >>> 0).toString(16)} token=${d.token} char=${d.charServers[0] ? d.charServers[0].ip + ':' + d.charServers[0].port + ' (' + d.charServers[0].name + ')' : '-'}`;
  if (d.aid !== undefined && d.loginId1 !== undefined) return ` aid=${d.aid} loginId1=0x${(d.loginId1 >>> 0).toString(16)} loginId2=0x${(d.loginId2 >>> 0).toString(16)} sex=${d.sex}`;
  if (d.chars) return ` chars=[${d.chars.map(c => `${c.name}(slot ${c.slot}, Lv.${c.level}, ${c.map})`).join(', ')}]`;
  if (d.cid !== undefined) return ` cid=${d.cid} map=${d.map} server=${d.ip}:${d.port}`;
  if (d.premium !== undefined) return ` normal=${d.normal} premium=${d.premium} billing=${d.billing} producible=${d.producible} total=${d.total}`;
  if (d.slot !== undefined) return ` slot=${d.slot}`;
  if (d.x !== undefined && d.y !== undefined && d.targetId === undefined) return ` x=${d.x} y=${d.y}` + (d.dir !== undefined ? ` dir=${d.dir}` : '');
  if (d.targetId !== undefined) return ` target=${d.targetId} action=${d.action}`;
  if (d.itemId !== undefined) return ` itemId=${d.itemId}` + (d.amount !== undefined ? ` amount=${d.amount}` : '') + (d.index !== undefined ? ` index=${d.index}` : '');
  if (d.skillId !== undefined) return ` skillId=${d.skillId}`;
  if (d.stat !== undefined) return ` stat=${d.stat} value=${d.value}`;
  if (d.dir !== undefined) return ` dir=${d.dir}`;
  if (d.aid !== undefined) return ` aid=${d.aid}`;
  return '';
}

reportLines.push('Session: ' + report.session);
reportLines.push('Generated: ' + report.generatedAt);
reportLines.push('');
for (const [name, stream] of Object.entries(result.streams)) {
  const byOp = new Map();
  let unknown = 0;
  let trailing = 0;
  for (const p of stream.packets) {
    const key = p.opcode || 'trailing';
    const e = byOp.get(key) || { opcode: key, name: p.name || '?', count: 0, bytes: 0 };
    e.count++;
    e.bytes += p.length;
    byOp.set(key, e);
    if (p.unknown) unknown++;
    if (!p.opcode) trailing++;
  }
  const ops = [...byOp.values()].sort((a, b) => b.count - a.count || b.bytes - a.bytes);
  report.streams[name] = {
    mode: stream.mode, rawBytes: stream.rawBytes, packets: stream.packets.length,
    unknown, trailing, bytesInPackets: ops.reduce((s, o) => s + o.bytes, 0), opcodes: ops,
  };
  reportLines.push(`== ${name} — ${stream.rawBytes} bytes, ${stream.packets.length} packets` +
    (unknown ? `, ${unknown} unknown` : '') + (trailing ? `, ${trailing} trailing` : ''));
  if (stream.rawHeaderAid !== undefined) reportLines.push('   [raw header] account_id = ' + stream.rawHeaderAid);
  for (const o of ops) {
    reportLines.push('   ' + fmtName(o.opcode, 8) + ' ' + fmtName(o.name, 28) + ' x' + String(o.count).padStart(4) + '  ' + String(o.bytes).padStart(6) + 'B');
  }
  // Login/char streams are small: keep decoded handshake lines in the readable report.
  if (name.startsWith('login_') || name.startsWith('char_')) {
    for (const p of stream.packets) {
      if (p.decoded) reportLines.push('      ' + p.opcode + ' len=' + p.length + decodedText(p.decoded));
    }
  }
  reportLines.push('');
}
const reportJsonPath = path.join(sessionDir, 'opcode-report.json');
const reportTxtPath = path.join(sessionDir, 'report.txt');
fs.writeFileSync(reportJsonPath, JSON.stringify(report, null, 2));
fs.writeFileSync(reportTxtPath, reportLines.join('\n') + '\n');

// Console output
console.log('Session:', result.session);
console.log('Parsed JSON:', parsedPath);
console.log('Opcode report:', reportTxtPath);
console.log('');
for (const line of reportLines.slice(3)) console.log(line);
if (verbose) {
  for (const [name, stream] of Object.entries(result.streams)) {
    console.log(`-- ${name} packets (${stream.packets.length}) --`);
    for (const p of stream.packets) {
      console.log(`   @${String(p.offset).padStart(6)} ${String(p.opcode || '----').padEnd(8)} len=${String(p.length).padStart(5)} ${fmtName(p.name || '?', 28)}${p.note ? ' [' + p.note + ']' : ''}${decodedText(p.decoded)}`);
    }
  }
}
