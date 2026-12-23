// RO packet protocol helpers for PACKETVER 20250604 (login + char handshake)
// Derived from rAthena src/common/packets.hpp + captured packets (packet-capture logs).
(function (global) {
  'use strict';

  const FIXED_LENGTH = {
    0x0081: 3,    // SC_NOTIFY_BAN
    0x0064: 55,   // CA_LOGIN
    0x0065: 17,   // CH_ENTER
    0x0066: 3,    // CH_SELECT_CHAR
    0x0a39: 36,   // CH_MAKE_CHAR (PACKETVER >= 20151001: name[24], slot.B, hairColor.W, hairStyle.W, job.L, sex.B)
    0x006e: 3,    // HC_REFUSE_MAKECHAR (error.B)
    0x0b6f: 177,  // HC_ACCEPT_MAKECHAR (PACKETVER_MAIN_NUM >= 20201007: CHARACTER_INFO 175B)
    0x0187: 6,    // PING (AID)
    0x09a1: 2,    // CH_CHARLIST_REQ
    0x09a0: 6,    // HC_CHARLIST_NOTIFY
    0x0acf: 68,   // CT_AUTH (OTP)
    0x0ac5: 156,  // HC_NOTIFY_ZONESVR
    0x08b9: 12,   // HC_SECOND_PASSWD_LOGIN
    0x08c9: 2,
    0x007d: 2,
    0x0b1b: 2,
    0x0447: 2,
    0x0283: 6,    // map connection accepted (AID)
    0x0b18: 4,    // ZC_EXTEND_BODYITEM_SIZE
    0x02eb: 13,   // ZC_ACCEPT_ENTER2 (spawn position)
    0x0091: 22,   // ZC_NPCACK_MAPMOVE (warp: map[16], x.W, y.W)
    0x0092: 28,   // ZC_NPCACK_SERVERMOVE (old: map[16], x, y, ip, port)
    0x0ac7: 156,  // ZC_NPCACK_SERVERMOVE (map[16], x, y, ip, port, domain[128])
    0x00b0: 8,    // ZC_PAR_CHANGE
    0x00b1: 8,    // ZC_LONGPAR_CHANGE
    0x0acb: 12,   // ZC_LONGLONGPAR_CHANGE
    0x0291: 4,    // ZC_MSG (msgId)
    0x00c9: 4,    // small map packet
    0x0436: 23,   // CZ_ENTER (client variant with extra padding)
    0x035f: 5,    // CZ_REQUEST_MOVE
    0x0360: 6,    // CZ_REQUEST_MOVE2
    0x0368: 6,    // name request (NOT chat on 2021 client)
    0x007f: 6,    // ZC_NOTIFY_TIME
    0x0087: 12,   // ZC_NOTIFY_PLAYERMOVE (self)
    0x0086: 16,   // ZC_NOTIFY_MOVE (other unit: gid, moveData[6], startTime)
    0x0088: 10,   // ZC_STOPMOVE (gid, x.W, y.W)
    0x0080: 7,    // ZC_NOTIFY_VANISH (gid, type)
    0x009c: 9,    // ZC_CHANGE_DIRECTION (srcId, headDir.W, dir)
    0x00c0: 7,    // ZC_EMOTION (gid, type)
    0x01d7: 15,   // ZC_SPRITE_CHANGE (aid, type, val.L, val2.L)
    0x0ade: 6,    // ZC_WEIGHT_LIMIT (percentage.L)
    0x0b0b: 4,    // ZC_INVENTORY_END
    0x0b20: 271,  // ZC_SHORTCUT_KEY_LIST (PACKETVER >= 20190522)
    0x099b: 8,    // ZC_MAPTYPE_PROPERTY2
    0x0141: 14,   // ZC_COUPLESTATUS (statusType.L, base.L, plus.L)
    0x013a: 4,    // ZC_ATTACK_RANGE
    0x00bd: 44,   // ZC_STATUS
    0x00bc: 6,    // ZC_STATUS_CHANGE_ACK (statId.W, ok.B, value.B)
    0x00be: 5,    // ZC_STATUS_CHANGE (statusId.W, value.B)
    0x02c9: 3,    // ZC_PARTY_CONFIG
    0x02da: 3,    // ZC_CONFIG_NOTIFY
    0x02d9: 10,   // ZC_CONFIG
    0x0446: 14,   // ZC_QUEST_SHOW_EVENT
    0x00b5: 6,    // ZC_WAIT_DIALOG (npcId.L)
    0x00b6: 6,    // ZC_CLOSE_DIALOG (npcId.L)
    0x08d6: 6,    // ZC_CLEAR_DIALOG (npcId.L)
    0x0142: 6,    // ZC_OPEN_EDITDLG (numeric input, npcId.L)
    0x01d4: 6,    // ZC_OPEN_EDITDLGSTR (string input, npcId.L)
    0x080e: 14,   // ZC_NOTIFY_HP_TO_GROUPM (old: aid.L, hp.L, maxhp.L)
    0x0bab: 22,   // ZC_NOTIFY_HP_TO_GROUPM (>= 20141016: aid.L, hp.L, maxhp.L, sp.L, maxsp.L)
    0x01b3: 67,   // ZC_SHOW_IMAGE (image[64], type.B)
    0x00c4: 6,    // ZC_SELECT_DEALTYPE (npcId.L)
    0x0144: 23,   // ZC_COMPASS (npcId, type, x, y, id, color)
    0x08c8: 34,   // ZC_NOTIFY_ACT (attack / damage animation, PACKETVER >= 20131223)
    0x0977: 14,   // ZC_HP_INFO (monster HP bar: gid.L, hp.L, maxhp.L)
    0x0999: 11,   // ZC_REQ_WEAR_EQUIP_ACK (V5: index.W, location.L, viewId.W, result.B)
    0x099a: 9,    // ZC_REQ_TAKEOFF_EQUIP_ACK (V5: index.W, wearLocation.L, flag.B, 0 = success) = 2+2+4+1 packed
    0x0110: 14,   // ZC_ACK_TOUSESKILL (MAIN PACKETVER >= 20181121: skillId.W, btype.L, itemId.L, flag.B, cause.B)
    0x010e: 11,   // ZC_SKILLINFO_UPDATE (skillId.W, level.W, sp.W, range.W, upFlag.B)
    0x07e1: 15,   // ZC_SKILLINFO_UPDATE2 (skillId.W, inf.L, level.W, sp.W, range.W, upFlag.B)
    0x0111: 39,   // ZC_ADD_SKILL (opcode.W + SKILLDATA[37] with name[24]) — MAIN-only PACKETVER build
    0x0441: 4,    // ZC_SKILLINFO_DELETE (skillId.W)
    // packets seen in real rAthena captures that were missing from the stream length tables
    // (unknown opcodes previously swallowed the rest of the WS chunk → desync / lost ZC_NOTIFY_ACT & spawns)
    0x0139: 16,   // ZC_ATTACK_FAILURE_FOR_DISTANCE (targetAid.L, targetX.W, targetY.W, x.W, y.W, range.W)
    0x09e7: 3,    // ZC_NOTIFY_UNREADMAIL
    0x0a24: 66,   // ZC_ACH_UPDATE
    0x0adf: 58,   // ZC_ACK_REQNAMEALL_NPC (gid.L, groupId.L, name[24], title[24])
    0x01c8: 15,   // ZC_USE_ITEM_ACK (PACKETVER >= 20181121: index.W, itemId.L, AID.L, amount.W, result.B)
    0x0acc: 18,   // ZC_NOTIFY_EXP2 (gained/lost EXP: aid.L, amount.Q, varId.W, expType.W)
    0x0add: 24,   // ZC_... (observed on wire as 24B for PACKETVER 20250604; clif_packetdb lists 22 for older builds)
    0x019b: 10,   // ZC_NOTIFY_EFFECT (aid.L, effectId.L)
    0x009d: 19,   // ZC_ITEM_ENTRY (PACKETVER >= 20181121: id.L, itemId.L, identify.B, x.W, y.W, amount.W, subX.B, subY.B)
    0x00a1: 6,    // ZC_ITEM_DISAPPEAR (item id.L)
    0x0b41: 70,   // ZC_ITEM_PICKUP_ACK (MAIN PACKETVER >= 20200916: index.W, count.W, nameid.L, ..., type.B, result.B, ...)
    0x00c4: 6,    // ZC_SELECT_DEALTYPE (npcId.L — NPC shop buy/sell menu)
    0x00ca: 3,    // ZC_PC_PURCHASE_RESULT (result.B)
    0x00cb: 3,    // ZC_PC_SELL_RESULT (result.B)
    // Opcodes observed in real-client capture session-20261223-212456 (PACKETVER 20250604)
    0x0a30: 106,  // ZC_ACK_REQNAMEALL (gid, name/party/guild/position/title)
    0x0983: 29,   // ZC_MSG_STATE_CHANGE3
    0x0b1a: 29,   // ZC_USESKILL_ACK (PACKETVER >= 20181212: srcId, dstId, x, y, skillId, element, delay, disposable, attackMT)
    0x0147: 39,   // ZC_AUTORUN_SKILL
    0x0196: 9,    // ZC_... (9B fixed)
    0x0229: 15,   // ZC_STATE_CHANGE
    0x07fa: 16,   // new-client fixed 16B record (repeats in batches)
    0x02b4: 6,    // ZC_... (6B fixed)
    0x0b6e: 14,   // ZC_SE_CASHSHOP_OPEN
    0x018b: 4,    // ZC_... (4B fixed, seen at end of map session)
    0x0ac2: 5,    // ZC_... (5B fixed, seen in map S->C stream)
    0x01b9: 6,    // ZC_... (6B fixed, seen in map S->C stream)
    0x00b3: 3,    // ZC_... (3B fixed, seen at end of map#1)
    0x09f9: 143,  // ZC_ADD_QUEST_EX (clif_packetdb: packet(0x09F9,143))
  };

  const LEN_AT_2 = new Set([
    0x0ac4, // AC_ACCEPT_LOGIN
    0x0ae3, // TC_RESULT
    0x082d, // HC_ACCEPT_ENTER2
    0x006b, // HC_ACCEPT_ENTER
    0x0b72, // HC_ACK_CHARINFO_PER_PAGE
    0x0840, // HC_NOTIFY_ACCESSIBLE_MAPNAME
    0x020d, // HC_BLOCK_CHARACTER
    0x008e, // ZC_NOTIFY_PLAYERCHAT (own chat message: opcode+len+text)
    0x008d, // ZC_NOTIFY_CHAT (other speaker: opcode+len+gid+text)
    0x01c3, // ZC_BROADCAST2 (announcement)
    0x09fd, // ZC_NOTIFY_MOVEENTRY11 (unit walking)
    0x09fe, // ZC_NOTIFY_NEWENTRY11 (unit spawn)
    0x09ff, // ZC_NOTIFY_STANDENTRY11 (unit idle)
    0x010f, // ZC_SKILL_LIST
    0x0b08, // ZC_INVENTORY_START
    0x0b09, // ZC_INVENTORY_ITEMLIST_EQUIP
    0x0b39, // ZC_INVENTORY_ITEMLIST_NORMAL
    0x0b8d, // ZC_REPUTE_INFO
    0x0a9b, // ZC_... (variable, len at 2)
    0x0201, // ZC_... (variable, len at 2)
    0x00b4, // ZC_SAY_DIALOG (len, npcId, message)
    0x00b7, // ZC_MENU_LIST (len, npcId, menu items separated by ':')
    0x0a23, // ZC_ALL_ACH_LIST (achievement list, len.W at 2)
    0x09f8, // ZC_ALL_QUEST_LIST3 (quest list, len.W at 2)
    0x0aff, // ZC_ALL_QUEST_LIST4 (quest list, len.W at 2)
    0x02c1, // ZC_... (clif_packetdb: packet(0x02c1,-1) — NPC/dialog text, len.W at 2)
    0x0b77, // ZC_PC_PURCHASE_ITEMLIST (NPC shop buy list, len.W at 2, entries 19B)
    0x00c7, // ZC_PC_SELL_ITEMLIST (NPC shop sell list, len.W at 2, entries 10B)
    0x08fe, // ZC_HUNTING_QUEST_INFO (variable, len.W at 2)
    0x09fa, // ZC_UPDATE_MISSION_HUNT_EX (variable, len.W at 2)
  ]);

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function i16(b, o) { return ((b[o] | (b[o + 1] << 8)) << 16) >> 16; }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function i32(b, o) { return b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24); }
  function u16le(val) { return [val & 0xff, (val >> 8) & 0xff]; }
  function u32le(val) { return [val & 0xff, (val >>> 8) & 0xff, (val >>> 16) & 0xff, (val >>> 24) & 0xff]; }

  function readStr(b, off, len) {
    let end = off;
    while (end < off + len && b[end] !== 0) end++;
    let s = '';
    for (let i = off; i < end; i++) s += String.fromCharCode(b[i]);
    return s;
  }

  function writeStr(arr, off, len, str) {
    for (let i = 0; i < len; i++) arr[off + i] = i < str.length ? (str.charCodeAt(i) & 0xff) : 0;
  }

  function concat(a, b) {
    if (!a || !a.length) return b;
    const out = new Uint8Array(a.length + b.length);
    out.set(a, 0); out.set(b, a.length);
    return out;
  }

  // Incremental stream parser: handles partial packets and multiple packets per WS binary frame
  class ROPacketStream {
    constructor() { this.buf = new Uint8Array(0); }
    // length of the packet header starting at `off` inside this.buf; 0 = not a plausible packet, -1 = needs more bytes
    _headerLenAt(off) {
      const b = this.buf;
      if (off + 2 > b.length) return 0;
      const op = u16(b, off);
      if (LEN_AT_2.has(op)) {
        if (off + 4 > b.length) return -1;
        const l = u16(b, off + 2);
        if (l < 4) return 0;
        if (off + l > b.length) return -1;
        return l;
      }
      const l = FIXED_LENGTH[op];
      if (!l) return 0;
      if (off + l > b.length) return -1;
      return l;
    }
    // For an unknown opcode: find the next offset that looks like a real packet boundary (2 consecutive
    // plausible packets, or a valid packet ending exactly at the buffer end) so one unknown packet does not
    // swallow every packet after it in the same WS chunk. Returns 0 when no safe resync point is found.
    _findResyncOffset() {
      const n = this.buf.length;
      const maxScan = Math.min(n - 2, 8192);
      for (let k = 2; k <= maxScan; k++) {
        const l1 = this._headerLenAt(k);
        if (l1 <= 0) continue;
        const k2 = k + l1;
        if (k2 === n) return k;
        if (k2 < n) {
          const l2 = this._headerLenAt(k2);
          if (l2 > 0 || (l2 === -1 && k + l1 + 2 <= n && FIXED_LENGTH[u16(this.buf, k2)] !== undefined)) return k;
        }
      }
      return 0;
    }
    push(chunk) {
      this.buf = concat(this.buf, chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
      const packets = [];
      for (;;) {
        if (this.buf.length < 2) break;
        const opcode = u16(this.buf, 0);
        let len = null;
        if (this.buf.length >= 4 && LEN_AT_2.has(opcode)) len = u16(this.buf, 2);
        else if (FIXED_LENGTH[opcode]) len = FIXED_LENGTH[opcode];
        if (len === null) {
          // Unknown opcode length: try to resync to the next plausible packet boundary instead of
          // consuming the rest of the buffer (which used to drop every following packet in the chunk).
          const resync = this._findResyncOffset();
          if (resync > 0) {
            packets.push({ opcode, bytes: this.buf.subarray(0, resync), unknown: true });
            this.buf = this.buf.subarray(resync);
            continue;
          }
          if (this.buf.length >= 16384) {
            packets.push({ opcode, bytes: this.buf, unknown: true });
            this.buf = new Uint8Array(0);
          }
          break; // wait for more data to find a resync point
        }
        if (len < 2) {
          packets.push({ opcode, bytes: this.buf, unknown: true });
          this.buf = new Uint8Array(0);
          break;
        }
        if (this.buf.length < len) break;
        packets.push({ opcode, bytes: this.buf.subarray(0, len) });
        this.buf = this.buf.subarray(len);
      }
      return packets;
    }
  }

  // ---------------------------------------------------------------- builders
  function buildCALogin(opts) {
    const b = new Uint8Array(55);
    b.set(u16le(0x0064), 0);
    b.set(u32le(opts.version !== undefined ? opts.version : 55), 2);
    writeStr(b, 6, 24, opts.username || '');
    writeStr(b, 30, 24, opts.password || '');
    b[54] = opts.clienttype || 0;
    return b;
  }

  function buildCHEnter(opts) {
    const b = new Uint8Array(17);
    b.set(u16le(0x0065), 0);
    b.set(u32le(opts.aid >>> 0), 2);
    b.set(u32le(opts.loginId1 >>> 0), 6);
    b.set(u32le(opts.loginId2 >>> 0), 10);
    b.set(u16le(0), 14);
    b[16] = opts.sex & 0xff;
    return b;
  }

  function buildCHSelectChar(slot) {
    return new Uint8Array([0x66, 0x00, slot & 0xff]);
  }

  // ---------------------------------------------------------------- combat / inventory / equipment
  // C->S 0x088e CZ_ACTION_REQUEST (7B): opcode.W, targetId.L, action.B (0=attack once, 7=continuous attack, 2=sit, 3=stand)
  function buildCZActionRequest(targetId, action) {
    const b = new Uint8Array(7);
    b.set(u16le(0x088e), 0);
    b.set(u32le((targetId >>> 0)), 2);
    b[6] = (action | 0) & 0xff;
    return b;
  }
  // C->S 0x0439 CZ_USE_ITEM (8B): opcode.W, index.W, aid.L
  function buildCZUseItem(index, aid) {
    const b = new Uint8Array(8);
    b.set(u16le(0x0439), 0);
    b.set(u16le(index & 0xffff), 2);
    b.set(u32le((aid || 0) >>> 0), 4);
    return b;
  }
  // C->S 0x0362 CZ_ITEM_PICKUP2 (6B): opcode.W, item aid.L
  function buildCZItemPickup(aid) {
    const b = new Uint8Array(6);
    b.set(u16le(0x0362), 0);
    b.set(u32le(aid >>> 0), 2);
    return b;
  }
  // S->C 0x009d ZC_ITEM_ENTRY (19B, MAIN PACKETVER >= 20181121):
  // opcode.W, id.L, itemId.L, identify.B, x.W, y.W, amount.W, subX.B, subY.B
  function parseZCItemEntry(b) {
    return {
      opcode: 0x009d, aid: u32(b, 2), itemId: u32(b, 6), identify: b[10],
      x: u16(b, 11), y: u16(b, 13), amount: u16(b, 15), subX: b[17], subY: b[18],
    };
  }
  // S->C 0x00a1 ZC_ITEM_DISAPPEAR (6B): opcode.W, id.L
  function parseZCItemDisappear(b) {
    return { opcode: 0x00a1, aid: u32(b, 2) };
  }
  // C->S 0x0998 CZ_REQ_WEAR_EQUIP (8B): opcode.W, index.W, position.L
  function buildCZReqWearEquip(index, position) {
    const b = new Uint8Array(8);
    b.set(u16le(0x0998), 0);
    b.set(u16le(index & 0xffff), 2);
    b.set(u32le((position || 0) >>> 0), 4);
    return b;
  }
  // C->S 0x00ab CZ_REQ_TAKEOFF_EQUIP (4B): opcode.W, index.W
  function buildCZReqTakeoffEquip(index) {
    const b = new Uint8Array(4);
    b.set(u16le(0x00ab), 0);
    b.set(u16le(index & 0xffff), 2);
    return b;
  }
  // ---------------------------------------------------------------- skills / hotbar / storage (PACKETVER 20250604, MAIN build)
  // C->S 0x0438 CZ_USE_SKILL (10B): opcode.W, skillLv.W, skillId.W, targetId.L
  function buildCZUseSkill(skillLv, skillId, targetId) {
    const b = new Uint8Array(10);
    b.set(u16le(0x0438), 0);
    b.set(u16le(skillLv & 0xffff), 2);
    b.set(u16le(skillId & 0xffff), 4);
    b.set(u32le((targetId || 0) >>> 0), 6);
    return b;
  }
  // C->S 0x00bb CZ_STATUS_CHANGE (5B): opcode.W, statusId.W (SP_STR..SP_LUK = 13..18), amount.B
  function buildCZStatusUp(statId, amount) {
    const b = new Uint8Array(5);
    b.set(u16le(0x00bb), 0);
    b.set(u16le(statId & 0xffff), 2);
    b[4] = Math.max(1, Math.min(255, amount | 0 || 1));
    return b;
  }
  // C->S 0x0112 CZ_UPGRADE_SKILLLEVEL (4B): opcode.W, skillId.W
  function buildCZSkillUp(skillId) {
    const b = new Uint8Array(4);
    b.set(u16le(0x0112), 0);
    b.set(u16le(skillId & 0xffff), 2);
    return b;
  }
  // C->S 0x0366 CZ_USE_SKILL_TOGROUND (10B): opcode.W, skillLv.W, skillId.W, x.W, y.W
  function buildCZUseSkillToGround(skillLv, skillId, x, y) {
    const b = new Uint8Array(10);
    b.set(u16le(0x0366), 0);
    b.set(u16le(skillLv & 0xffff), 2);
    b.set(u16le(skillId & 0xffff), 4);
    b.set(u16le(x & 0xffff), 6);
    b.set(u16le(y & 0xffff), 8);
    return b;
  }
  // C->S 0x0b21 CZ_SHORTCUT_KEY_CHANGE2 (13B): opcode.W, tab.W, index.W, isSkill.B, id.L, count.W
  function buildCZShortcutKeyChange(tab, index, isSkill, id, count) {
    const b = new Uint8Array(13);
    b.set(u16le(0x0b21), 0);
    b.set(u16le(tab & 0xffff), 2);
    b.set(u16le(index & 0xffff), 4);
    b[6] = isSkill ? 1 : 0;
    b.set(u32le((id || 0) >>> 0), 7);
    b.set(u16le((count || 0) & 0xffff), 11);
    return b;
  }
  // C->S 0x0364 CZ_MOVE_ITEM_FROM_BODY_TO_STORE (8B): opcode.W, index.W (inventory client index = slot+2), amount.L
  function buildCZMoveItemToStorage(index, amount) {
    const b = new Uint8Array(8);
    b.set(u16le(0x0364), 0);
    b.set(u16le(index & 0xffff), 2);
    b.set(u32le((amount || 0) >>> 0), 4);
    return b;
  }
  // C->S 0x0365 CZ_MOVE_ITEM_FROM_STORE_TO_BODY (8B): opcode.W, index.W (storage index = slot+1), amount.L
  function buildCZMoveItemFromStorage(index, amount) {
    const b = new Uint8Array(8);
    b.set(u16le(0x0365), 0);
    b.set(u16le(index & 0xffff), 2);
    b.set(u32le((amount || 0) >>> 0), 4);
    return b;
  }
  // C->S 0x00f7 CZ_CLOSE_STORE (2B): opcode.W
  function buildCZCloseStore() {
    return new Uint8Array(u16le(0x00f7));
  }
  // SKILLDATA for MAIN-only PACKETVER builds (no PACKETVER_RE_NUM >= 20190807): 37 bytes
  //   id.W, inf.L, level.W, sp.W, range2.W, name[24], upFlag.B
  function parseSkillData(b, off) {
    return {
      id: u16(b, off), inf: u32(b, off + 2), level: u16(b, off + 6), sp: u16(b, off + 8),
      range: u16(b, off + 10), name: readStr(b, off + 12, 24), upFlag: b[off + 36],
    };
  }
  // S->C 0x010f ZC_SKILLINFO_LIST: opcode.W, len.W, SKILLDATA[37]*n
  function parseZCSkillInfoList(b) {
    const len = Math.min(b.length, u16(b, 2));
    const skills = [];
    for (let off = 4; off + 37 <= len; off += 37) skills.push(parseSkillData(b, off));
    return { opcode: 0x010f, skills };
  }
  // S->C 0x0111 ZC_ADD_SKILL: opcode.W + SKILLDATA[37]
  function parseZCAddSkill(b) {
    return { opcode: 0x0111, skill: parseSkillData(b, 2) };
  }
  // S->C 0x010e ZC_SKILLINFO_UPDATE (11B): opcode, id.W, level.W, sp.W, range2.W, upFlag.B
  function parseZCSkillInfoUpdate(b) {
    return { opcode: 0x010e, id: u16(b, 2), level: u16(b, 4), sp: u16(b, 6), range: u16(b, 8), upFlag: b[10] };
  }
  // S->C 0x07e1 ZC_SKILLINFO_UPDATE2 (15B): opcode, id.W, inf.L, level.W, sp.W, range2.W, upFlag.B
  function parseZCSkillInfoUpdate2(b) {
    return { opcode: 0x07e1, id: u16(b, 2), inf: u32(b, 4), level: u16(b, 8), sp: u16(b, 10), range: u16(b, 12), upFlag: b[14] };
  }
  // S->C 0x0441 ZC_SKILLINFO_DELETE (4B): opcode, id.W
  function parseZCSkillInfoDelete(b) {
    return { opcode: 0x0441, id: u16(b, 2) };
  }
  // S->C 0x0110 ZC_ACK_TOUSESKILL (14B, MAIN PACKETVER >= 20181121): opcode, skillId.W, btype.L, itemId.L, flag.B, cause.B
  function parseZCUseSkillAck(b) {
    return { opcode: 0x0110, skillId: u16(b, 2), btype: i32(b, 4), itemId: u32(b, 8), flag: b[12], cause: b[13] };
  }
  // ---------------------------------------------------------------- death / respawn / NPC shop (PACKETVER 20250604)
  // C->S 0x00b2 CZ_RESTART (3B): opcode.W, type.B (0 = respawn at save point, 1 = back to char-select)
  function buildCZRestart(type) {
    const b = new Uint8Array(3);
    b.set(u16le(0x00b2), 0);
    b[2] = (type | 0) & 0xff;
    return b;
  }
  // C->S 0x00c5 CZ_ACK_SELECT_DEALTYPE (7B): opcode.W, npcId.L, type.B (0 = buy, 1 = sell)
  function buildCZSelectDealType(npcId, type) {
    const b = new Uint8Array(7);
    b.set(u16le(0x00c5), 0);
    b.set(u32le((npcId || 0) >>> 0), 2);
    b[6] = (type | 0) & 0xff;
    return b;
  }
  // S->C 0x0b77 ZC_PC_PURCHASE_ITEMLIST: opcode.W, len.W, items[19B]:
  //   itemId.L, price.L, discountPrice.L, itemType.B, viewSprite.W, location.L
  function parseZCPurchaseItemList(b) {
    const len = Math.min(b.length, u16(b, 2));
    const items = [];
    for (let off = 4; off + 19 <= len; off += 19) {
      items.push({
        itemId: u32(b, off), price: u32(b, off + 4), discountPrice: u32(b, off + 8),
        itemType: b[off + 12], viewSprite: u16(b, off + 13), location: u32(b, off + 15),
      });
    }
    return { opcode: 0x0b77, items };
  }
  // C->S 0x00c8 CZ_PC_PURCHASE_ITEMLIST: opcode.W, len.W, items[6B]: amount.W, itemId.L
  function buildCZPurchaseItems(items) {
    const list = items || [];
    const total = 4 + list.length * 6;
    const b = new Uint8Array(total);
    b.set(u16le(0x00c8), 0);
    b.set(u16le(total), 2);
    for (let i = 0; i < list.length; i++) {
      const o = 4 + i * 6;
      b.set(u16le(list[i].amount & 0xffff), o);
      b.set(u32le((list[i].itemId || 0) >>> 0), o + 2);
    }
    return b;
  }
  // S->C 0x00ca ZC_PC_PURCHASE_RESULT (3B): opcode.W, result.B
  function parseZCPurchaseResult(b) {
    return { opcode: 0x00ca, result: b[2] };
  }
  // S->C 0x00c7 ZC_PC_SELL_ITEMLIST: opcode.W, len.W, items[10B]: index.W, price.L, overcharge.L
  function parseZCSellItemList(b) {
    const len = Math.min(b.length, u16(b, 2));
    const items = [];
    for (let off = 4; off + 10 <= len; off += 10) {
      items.push({ index: u16(b, off), price: u32(b, off + 2), overcharge: u32(b, off + 6) });
    }
    return { opcode: 0x00c7, items };
  }
  // C->S 0x00c9 CZ_PC_SELL_ITEMLIST: opcode.W, len.W, items[4B]: index.W, amount.W
  function buildCZSellItems(items) {
    const list = items || [];
    const total = 4 + list.length * 4;
    const b = new Uint8Array(total);
    b.set(u16le(0x00c9), 0);
    b.set(u16le(total), 2);
    for (let i = 0; i < list.length; i++) {
      const o = 4 + i * 4;
      b.set(u16le(list[i].index & 0xffff), o);
      b.set(u16le(list[i].amount & 0xffff), o + 2);
    }
    return b;
  }
  // S->C 0x00cb ZC_PC_SELL_RESULT (3B): opcode.W, result.B (0 = success, 1 = fail)
  function parseZCSellResult(b) {
    return { opcode: 0x00cb, result: b[2] };
  }
  // S->C 0x0b41 ZC_ITEM_PICKUP_ACK (70B, MAIN PACKETVER >= 20200916):
  //   index.W, count.W, nameid.L, IsIdentified.B, IsDamaged.B, cards[4].L, location.L, type.B, result.B,
  //   expire.L, bindOnEquip.W, option_data[5×5B], favorite.B, look.W, refine.B, grade.B
  function parseZCItemPickupAck(b) {
    return {
      opcode: 0x0b41, index: u16(b, 2), count: u16(b, 4), itemId: u32(b, 6), identified: b[10], damaged: b[11],
      location: u32(b, 28), type: b[32], result: b[33], expire: u32(b, 34), favorite: b[65],
      look: u16(b, 66), refine: b[68], grade: b[69],
    };
  }

  // S->C 0x0139 ZC_ATTACK_FAILURE_FOR_DISTANCE (16B): opcode.W, targetAID.L, targetX.W, targetY.W, x.W, y.W, atkRange.W
  // rAthena clif_movetoattack(): sent when a player requests an attack on a target that is too far —
  // the client is expected to walk toward the target and issue the attack again.
  function parseZCAttackFailureForDistance(b) {
    return { opcode: 0x0139, targetAid: u32(b, 2), targetX: u16(b, 6), targetY: u16(b, 8), x: u16(b, 10), y: u16(b, 12), range: u16(b, 14) };
  }

  // S->C 0x08c8 ZC_NOTIFY_ACT (34B): attack / damage between src and target
  function parseZCNotifyAct(b) {
    return {
      opcode: 0x08c8, srcId: u32(b, 2), targetId: u32(b, 6), tick: u32(b, 10), srcSpeed: i32(b, 14), dmgSpeed: i32(b, 18),
      damage: i32(b, 22), isSPDamage: b[26], div: u16(b, 27), type: b[29], damage2: i32(b, 30),
    };
  }
  // S->C 0x0977 ZC_HP_INFO (14B): opcode.W, gid.L, hp.L, maxhp.L
  function parseZCHpInfo(b) {
    return { opcode: 0x0977, gid: u32(b, 2), hp: i32(b, 6), maxhp: i32(b, 10) };
  }
  // S->C 0x0999 ZC_REQ_WEAR_EQUIP_ACK (11B): index.W, wearLocation.L, viewId.W, result.B
  // rAthena clif_equipitemack_flag (PACKETVER >= 20121205): 0 = OK, 1 = fail (level), 2 = fail
  function parseZCWearEquipAck(b) {
    return { opcode: 0x0999, index: u16(b, 2), location: u32(b, 4), viewId: u16(b, 8), result: b[10] };
  }
  // S->C 0x099a ZC_REQ_TAKEOFF_EQUIP_ACK (9B packed): index.W, wearLocation.L, flag.B (0 = success)
  function parseZCTakeoffEquipAck(b) {
    return { opcode: 0x099a, index: u16(b, 2), location: u32(b, 4), flag: b[8] };
  }
  // S->C 0x0b08 ZC_INVENTORY_START: opcode.W, len.W, invType.B, name[]
  function parseZCInventoryStart(b) {
    return { opcode: 0x0b08, invType: b[4], name: readStr(b, 5, Math.max(0, u16(b, 2) - 5)) };
  }
  // S->C 0x0b0b ZC_INVENTORY_END (4B): opcode.W, invType.B, flag.B
  function parseZCInventoryEnd(b) {
    return { opcode: 0x0b0b, invType: b[2], flag: b[3] };
  }
  // S->C 0x0b39 ZC_INVENTORY_ITEMLIST_EQUIP (PACKETVER >= 20200916): opcode.W len.W invType.B + EQUIPITEM_INFO[68] list
  function parseZCInventoryEquipList(b) {
    const items = [];
    const len = Math.min(b.length, u16(b, 2));
    for (let off = 5; off + 68 <= len; off += 68) {
      items.push({
        index: u16(b, off), itemId: u32(b, off + 2), type: b[off + 6], location: u32(b, off + 7),
        wearState: u32(b, off + 11), cards: [u32(b, off + 15), u32(b, off + 19), u32(b, off + 23), u32(b, off + 27)],
        expire: u32(b, off + 31), sprite: u16(b, off + 37), refine: b[off + 65], grade: b[off + 66], flag: b[off + 67],
      });
    }
    return { opcode: 0x0b09, invType: b[4], items };
  }
  // S->C 0x0b09 ZC_INVENTORY_ITEMLIST_NORMAL: opcode.W len.W invType.B + NORMALITEM_INFO[34] list
  function parseZCInventoryNormalList(b) {
    const items = [];
    const len = Math.min(b.length, u16(b, 2));
    for (let off = 5; off + 34 <= len; off += 34) {
      items.push({
        index: u16(b, off), itemId: u32(b, off + 2), type: b[off + 6], count: i16(b, off + 7),
        wearState: u32(b, off + 9), cards: [u32(b, off + 13), u32(b, off + 17), u32(b, off + 21), u32(b, off + 25)],
        expire: u32(b, off + 29), flag: b[off + 33],
      });
    }
    return { opcode: 0x0b39, invType: b[4], items };
  }
  // S->C 0x013a ZC_ATTACK_RANGE (4B): opcode.W, range.W
  function parseZCAttackRange(b) {
    return { opcode: 0x013a, range: u16(b, 2) };
  }
  // S->C 0x080e ZC_NOTIFY_HP_TO_GROUPM (14B, old): opcode.W, aid.L, hp.L, maxhp.L
  function parseZCNotifyHpToGroupm(b) {
    return { opcode: 0x080e, aid: u32(b, 2), hp: i32(b, 6), maxhp: i32(b, 10) };
  }
  // S->C 0x0bab ZC_NOTIFY_HP_TO_GROUPM (22B, PACKETVER >= 20141016): opcode.W, aid.L, hp.L, maxhp.L, sp.L, maxsp.L
  function parseZCNotifyHpToGroupm22(b) {
    return { opcode: 0x0bab, aid: u32(b, 2), hp: i32(b, 6), maxhp: i32(b, 10), sp: i32(b, 14), maxsp: i32(b, 18) };
  }
  // S->C 0x0141 ZC_COUPLESTATUS (14B): opcode.W, statusType.L, defaultStatus.L, plusStatus.L
  function parseZCCoupleStatus(b) {
    return { opcode: 0x0141, type: u32(b, 2), base: i32(b, 6), plus: i32(b, 10) };
  }

  // C->S 0x0a39 CH_MAKE_CHAR (36 bytes): opcode.W, name[24], slot.B, hairColor.W, hairStyle.W, job.L, sex.B
  function buildCHMakeChar(opts) {
    const b = new Uint8Array(36);
    b.set(u16le(0x0a39), 0);
    writeStr(b, 2, 24, String(opts.name || ''));
    b[26] = (opts.slot | 0) & 0xff;
    b.set(u16le((opts.hairColor | 0) & 0xffff), 27);
    b.set(u16le((opts.hairStyle | 0) & 0xffff), 29);
    b.set(u32le((opts.job | 0) >>> 0), 31);
    b[35] = (opts.sex | 0) & 0xff;
    return b;
  }

  function buildPing(aid) {
    const b = new Uint8Array(6);
    b.set(u16le(0x0187), 0);
    b.set(u32le(aid >>> 0), 2);
    return b;
  }

  // Packed position (WBUFPOS): x 10 bits, y 10 bits, dir 4 bits -> 3 bytes
  function packPos(x, y, dir) {
    x = x & 0x3ff; y = y & 0x3ff; dir = (dir || 0) & 0x0f;
    return [
      (x >> 2) & 0xff,
      ((x << 6) & 0xc0) | ((y >> 4) & 0x3f),
      ((y << 4) & 0xf0) | dir,
    ];
  }

  function buildCZRequestMove(x, y, dir = 0) {
    const b = new Uint8Array(5);
    b.set(u16le(0x035f), 0);
    b.set(packPos(x, y, dir), 2);
    return b;
  }

  function buildCZNotifyActorInit() {
    return new Uint8Array(u16le(0x007d));
  }

  function buildCZTick(tick) {
    const b = new Uint8Array(6);
    b.set(u16le(0x0360), 0);
    b.set(u32le(tick >>> 0), 2);
    return b;
  }

  // Captured 23-byte variant: op, account_id, char_id, login_id1, pad(4), client_tick, sex
  function buildCZEnter(opts) {
    const b = new Uint8Array(23);
    b.set(u16le(0x0436), 0);
    b.set(u32le(opts.accountId >>> 0), 2);
    b.set(u32le(opts.charId >>> 0), 6);
    b.set(u32le(opts.loginId1 >>> 0), 10);
    b.set(u32le(0), 14);
    b.set(u32le((opts.clientTick !== undefined ? opts.clientTick : Date.now()) >>> 0), 18);
    b[22] = opts.sex & 0xff;
    return b;
  }

  // ---------------------------------------------------------------- parsers
  function parseACAcceptLogin(b) {
    const charServers = [];
    let off = 64;
    while (off + 34 <= b.length) {
      charServers.push({
        ip: b[off] + '.' + b[off + 1] + '.' + b[off + 2] + '.' + b[off + 3],
        port: u16(b, off + 4),
        name: readStr(b, off + 6, 20),
        users: u16(b, off + 26),
        type: u16(b, off + 28),
        new_: u16(b, off + 30),
      });
      off += 160;
    }
    return {
      opcode: 0x0ac4,
      packetLength: u16(b, 2),
      loginId1: u32(b, 4),
      aid: u32(b, 8),
      loginId2: u32(b, 12),
      lastIp: u32(b, 16),
      sex: b[46],
      token: readStr(b, 47, 17),
      charServers,
    };
  }

  function parseACRefuseLogin(b) {
    return { opcode: 0x083e, error: u32(b, 2), unblockTime: readStr(b, 6, 20) };
  }

  function parseCHEnter(b) {
    return { opcode: 0x0065, aid: u32(b, 2), loginId1: u32(b, 6), loginId2: u32(b, 10), sex: b[16] };
  }

  function parseHCAcceptEnter2(b) {
    return { opcode: 0x082d, length: u16(b, 2), normal: b[4], premium: b[5], billing: b[6], producible: b[7], total: b[8] };
  }

  function parseCharacterInfo(b, off) {
    return {
      gid: u32(b, off),
      exp: u32(b, off + 4),
      money: i32(b, off + 12),
      jobexp: u32(b, off + 16),
      joblevel: i32(b, off + 24),
      hp: u32(b, off + 50),
      maxhp: u32(b, off + 58),
      sp: u32(b, off + 66),
      maxsp: u32(b, off + 74),
      speed: u16(b, off + 82),
      job: u16(b, off + 84),
      head: u16(b, off + 86),
      body: u16(b, off + 88),
      weapon: u16(b, off + 90),
      level: u16(b, off + 92),
      name: readStr(b, off + 108, 24),
      slot: b[off + 138],
      hairColor: b[off + 139],
      map: readStr(b, off + 142, 16),
      sex: b[off + 174],
    };
  }

  function parseHCAcceptEnter(b) {
    const chars = [];
    for (let off = 27; off + 175 <= b.length; off += 175) chars.push(parseCharacterInfo(b, off));
    return { opcode: 0x006b, total: b[4], premiumStart: b[5], premiumEnd: b[6], chars };
  }

  function parseHCCharInfoPerPage(b) {
    const chars = [];
    for (let off = 4; off + 175 <= b.length; off += 175) chars.push(parseCharacterInfo(b, off));
    return { opcode: 0x0b72, chars };
  }

  function parseHCCharlistNotify(b) {
    return { opcode: 0x09a0, total: u32(b, 2) };
  }

  // S->C 0x0b6f HC_ACCEPT_MAKECHAR: opcode.W + CHARACTER_INFO (175 bytes, same layout as char list)
  function parseHCAcceptMakeChar(b) {
    return { opcode: 0x0b6f, char: parseCharacterInfo(b, 2) };
  }

  // S->C 0x006e HC_REFUSE_MAKECHAR: opcode.W, error.B
  //   0x00 name already exists, 0x01 underaged, 0x02 forbidden symbols, 0xFF creation denied, 0x03 slot not eligible
  function parseHCRefuseMakeChar(b) {
    return { opcode: 0x006e, error: b[2] };
  }

  function parseHCSecondPasswdLogin(b) {
    return { opcode: 0x08b9, seed: u32(b, 2), aid: u32(b, 6), result: u16(b, 10) };
  }

  function parseHCNotifyZonesvr(b) {
    return {
      opcode: 0x0ac5,
      cid: u32(b, 2),
      map: readStr(b, 6, 16),
      ip: b[22] + '.' + b[23] + '.' + b[24] + '.' + b[25],
      port: u16(b, 26),
      domain: readStr(b, 28, 128),
    };
  }

  function parseZCNotifyPlayerMove(b) {
    const p0 = b[6], p1 = b[7], p2 = b[8], p3 = b[9], p4 = b[10], p5 = b[11];
    return {
      opcode: 0x0087,
      moveStartTime: u32(b, 2),
      x0: ((p0 & 0xff) << 2) | (p1 >> 6),
      y0: ((p1 & 0x3f) << 4) | (p2 >> 4),
      x1: ((p2 & 0x0f) << 6) | (p3 >> 2),
      y1: ((p3 & 0x03) << 8) | p4,
      sx0: (p5 & 0xf0) >> 4,
      sy0: p5 & 0x0f,
    };
  }

  function parseZCNotifyTime(b) {
    return { opcode: 0x007f, time: u32(b, 2) };
  }

  function parseZCAcceptEnter2(b) {
    const p0 = b[6], p1 = b[7], p2 = b[8];
    return {
      opcode: 0x02eb,
      startTime: u32(b, 2),
      x: ((p0 & 0xff) << 2) | (p1 >> 6),
      y: ((p1 & 0x3f) << 4) | (p2 >> 4),
      dir: p2 & 0x0f,
      xSize: b[9],
      ySize: b[10],
      font: u16(b, 11),
    };
  }

  function readStrUtf8(b, off, len) {
    const end = Math.min(b.length, off + Math.max(0, len));
    let cut = end;
    for (let i = off; i < end; i++) if (b[i] === 0) { cut = i; break; }
    const bytes = b.subarray(off, cut);
    try { return new TextDecoder('utf-8').decode(bytes); }
    catch (_) { return readStr(b, off, len); }
  }

  function parseZCMsg(b) {
    return { opcode: 0x008e, msg: readStrUtf8(b, 4, b.length - 4) };
  }

  // 0x008e ZC_NOTIFY_PLAYERCHAT: opcode, len, text ; 0x008d ZC_NOTIFY_CHAT: opcode, len, gid, text
  function parseZCNotifyChat(b) {
    const op = u16(b, 0);
    const len = u16(b, 2);
    if (op === 0x008d) return { opcode: op, gid: u32(b, 4), text: readStrUtf8(b, 8, len - 8) };
    return { opcode: op, gid: 0, text: readStrUtf8(b, 4, len - 4) };
  }

  // 0x01c3 ZC_BROADCAST2: opcode, len, fontColor, fontType, fontSize, fontAlign, fontY, message
  function parseZCBroadcast2(b) {
    const len = u16(b, 2);
    return { opcode: 0x01c3, fontColor: u32(b, 4), fontType: u16(b, 8), fontSize: u16(b, 10), text: readStrUtf8(b, 16, len - 16) };
  }

  // 0x00b0 ZC_PAR_CHANGE / 0x00b1 ZC_LONGPAR_CHANGE: opcode, varId, value(int32)
  function parseZCParChange(b) {
    return { opcode: u16(b, 0), varId: u16(b, 2), value: i32(b, 4) };
  }

  // 0x00f3 CZ_REQUEST_CHAT (PACKETVER >= 2013): opcode, len, "<name> : <message>\0"
  function buildCZRequestChat(name, message) {
    const enc = new TextEncoder();
    const tb = enc.encode(String(name) + ' : ' + String(message));
    const total = 4 + tb.length + 1;
    const b = new Uint8Array(total);
    b.set(u16le(0x00f3), 0);
    b.set(u16le(total), 2);
    b.set(tb, 4);
    b[total - 1] = 0;
    return b;
  }

  function parseZCNotifyMapName(b) {
    return { opcode: 0x0091, map: readStr(b, 2, 16) };
  }

  // ---------- warp / map change ----------
  // 0x0091 ZC_NPCACK_MAPMOVE: opcode, mapName[16], x.W, y.W
  function parseZCNpcackMapMove(b) {
    return { opcode: 0x0091, map: readStr(b, 2, 16).trim(), x: u16(b, 18), y: u16(b, 20) };
  }

  // 0x0092 (old) / 0x0ac7 (domain) ZC_NPCACK_SERVERMOVE: opcode, mapName[16], x.W, y.W, ip.L, port.W [, domain[128]]
  function parseZCNpcackServerMove(b) {
    return {
      opcode: u16(b, 0), map: readStr(b, 2, 16).trim(), x: u16(b, 18), y: u16(b, 20),
      ip: b[22] + '.' + b[23] + '.' + b[24] + '.' + b[25], port: u16(b, 26),
    };
  }

  // ---------- other units (PACKETVER 20211103 layouts) ----------
  // WBUFPOS2 (move data 6 bytes): x0, y0, x1, y1, sx0, sy0
  function decodeWbufPos2(b, o) {
    const p0 = b[o], p1 = b[o + 1], p2 = b[o + 2], p3 = b[o + 3], p4 = b[o + 4], p5 = b[o + 5];
    return {
      x0: ((p0 & 0xff) << 2) | (p1 >> 6),
      y0: ((p1 & 0x3f) << 4) | (p2 >> 4),
      x1: ((p2 & 0x0f) << 6) | (p3 >> 2),
      y1: ((p3 & 0x03) << 8) | p4,
      sx0: (p5 & 0xf0) >> 4,
      sy0: p5 & 0x0f,
    };
  }

  function decodeName(bytes) {
    let end = bytes.length;
    for (let i = 0; i < bytes.length; i++) if (bytes[i] === 0) { end = i; break; }
    const sub = bytes.subarray(0, end);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(sub); }
    catch (_) {
      try { return new TextDecoder('euc-kr').decode(sub); } catch (__) { return readStr(bytes, 0, bytes.length); }
    }
  }

  // 0x09ff ZC_NOTIFY_STANDENTRY11 (108B), 0x09fe ZC_NOTIFY_NEWENTRY11 (107B), 0x09fd ZC_NOTIFY_MOVEENTRY11 (114B)
  function parseEntitySpawn(b) {
    const op = u16(b, 0);
    const walking = op === 0x09fd;
    const p = {
      opcode: op, objecttype: b[4], aid: u32(b, 5), gid: u32(b, 9), speed: i16(b, 13),
      bodyState: i16(b, 15), healthState: i16(b, 17), effectState: i32(b, 19),
      job: i16(b, 23), head: u16(b, 25), weapon: u32(b, 27), shield: u32(b, 31),
      accessory: u16(b, 35), accessory2: 0, accessory3: 0, headpalette: 0, bodypalette: 0,
      headDir: 0, robe: 0, guildId: 0, sex: 0, x: 0, y: 0, dir: 0, x1: 0, y1: 0,
      walking: false, xSize: 0, ySize: 0, state: 0, clevel: 1, font: 0,
      maxhp: -1, hp: -1, isBoss: 0, body: 0, name: '', moveStartTime: 0,
    };
    if (walking) {
      p.moveStartTime = u32(b, 37);
      p.accessory2 = u16(b, 41); p.accessory3 = u16(b, 43);
      p.headpalette = i16(b, 45); p.bodypalette = i16(b, 47); p.headDir = i16(b, 49);
      p.robe = u16(b, 51); p.guildId = u32(b, 53); p.sex = b[66];
      const m = decodeWbufPos2(b, 67);
      p.x = m.x0; p.y = m.y0; p.x1 = m.x1; p.y1 = m.y1; p.sx = m.sx0; p.sy = m.sy0;
      p.walking = true;
      p.xSize = b[73]; p.ySize = b[74];
      const n = 75;
      p.clevel = i16(b, n); p.font = i16(b, n + 2); p.maxhp = i32(b, n + 4); p.hp = i32(b, n + 8);
      p.isBoss = b[n + 12]; p.body = u16(b, n + 13);
      p.name = decodeName(b.subarray(n + 15, n + 39));
      return p;
    }
    p.accessory2 = u16(b, 37); p.accessory3 = u16(b, 39);
    p.headpalette = i16(b, 41); p.bodypalette = i16(b, 43); p.headDir = i16(b, 45);
    p.robe = u16(b, 47); p.guildId = u32(b, 49); p.sex = b[62];
    const p0 = b[63], p1 = b[64], p2 = b[65];
    p.x = ((p0 & 0xff) << 2) | (p1 >> 6);
    p.y = ((p1 & 0x3f) << 4) | (p2 >> 4);
    p.dir = p2 & 0x0f;
    p.xSize = b[66]; p.ySize = b[67];
    let n = 68;
    if (op === 0x09ff) { p.state = b[68]; n = 69; }
    p.clevel = i16(b, n); p.font = i16(b, n + 2); p.maxhp = i32(b, n + 4); p.hp = i32(b, n + 8);
    p.isBoss = b[n + 12]; p.body = u16(b, n + 13);
    p.name = decodeName(b.subarray(n + 15, n + 39));
    return p;
  }

  // 0x0086 ZC_NOTIFY_MOVE (other unit): opcode, gid.L, moveData.6B, moveStartTime.L
  function parseZCNotifyMove(b) {
    const m = decodeWbufPos2(b, 6);
    return { opcode: 0x0086, gid: u32(b, 2), moveStartTime: u32(b, 12), x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1, sx0: m.sx0, sy0: m.sy0 };
  }

  // 0x0088 ZC_STOPMOVE: opcode, gid.L, x.W, y.W
  function parseZCStopMove(b) {
    return { opcode: 0x0088, gid: u32(b, 2), x: u16(b, 6), y: u16(b, 8) };
  }

  // 0x0080 ZC_NOTIFY_VANISH: opcode, gid.L, type.B
  function parseZCNotifyVanish(b) {
    return { opcode: 0x0080, gid: u32(b, 2), type: b[6] };
  }

  // 0x009c ZC_CHANGE_DIRECTION: opcode, srcId.L, headDir.W, dir.B
  function parseZCChangeDirection(b) {
    return { opcode: 0x009c, gid: u32(b, 2), headDir: u16(b, 6), dir: b[8] };
  }

  // 0x01d7 ZC_SPRITE_CHANGE: opcode, aid.L, type.B, val.L, val2.L
  function parseZCSpriteChange(b) {
    return { opcode: 0x01d7, aid: u32(b, 2), type: b[6], val: u32(b, 7), val2: u32(b, 11) };
  }

  // 0x0acb ZC_LONGLONGPAR_CHANGE: opcode, varId.W, value.Q
  function parseZCLongLongParChange(b) {
    return { opcode: 0x0acb, varId: u16(b, 2), value: u32(b, 4) + u32(b, 8) * 4294967296 };
  }

  // 0x0acc ZC_NOTIFY_EXP2: opcode, accountId.L, amount.Q (signed), varId.W, expType.W
  // 0x07f6 ZC_NOTIFY_EXP (legacy): opcode, accountId.L, amount.L (signed), varId.W, expType.W
  function parseZCNotifyExp(b) {
    const opcode = u16(b, 0);
    if (opcode === 0x07f6) {
      return { opcode, accountId: u32(b, 2), amount: i32(b, 6), varId: u16(b, 10), expType: u16(b, 12) };
    }
    const lo = u32(b, 6), hi = u32(b, 10);
    let amount = hi * 4294967296 + lo;
    if (hi >= 0x80000000) amount -= 18446744073709551616; // signed int64
    return { opcode, accountId: u32(b, 2), amount, varId: u16(b, 14), expType: u16(b, 16) };
  }

  // 0x00bd ZC_STATUS (44B): point.W, str,stdStr,agi,stdAgi,vit,stdVit,int,stdInt,dex,stdDex,luk,stdLuk (12B), 14 x int16 battle stats
  function parseZCStatus(b) {
    return {
      opcode: 0x00bd, point: u16(b, 2),
      str: b[4], agi: b[6], vit: b[8], int: b[10], dex: b[12], luk: b[14],
      cost: { str: b[5], agi: b[7], vit: b[9], int: b[11], dex: b[13], luk: b[15] },
      attPower: i16(b, 16), refiningPower: i16(b, 18), maxMatk: i16(b, 20), minMatk: i16(b, 22),
      itemDef: i16(b, 24), plusDef: i16(b, 26), mdef: i16(b, 28), plusMdef: i16(b, 30),
      hit: i16(b, 32), flee: i16(b, 34), plusFlee: i16(b, 36), critical: i16(b, 38),
      aspd: i16(b, 40), plusAspd: i16(b, 42),
    };
  }

  // 0x00bc ZC_STATUS_CHANGE_ACK (6B): opcode.W, statusId.W, ok.B (1 = success), value.B
  function parseZCStatusUpAck(b) {
    return { opcode: 0x00bc, statId: u16(b, 2), ok: b[4], value: b[5] };
  }

  // 0x00be ZC_STATUS_CHANGE (5B): opcode.W, statusId.W (SP_USTR..SP_ULUK = 32..37), value.B (next-point cost)
  function parseZCStatusChange(b) {
    return { opcode: 0x00be, statusId: u16(b, 2), value: b[4] };
  }

  // 0x0b20 ZC_SHORTCUT_KEY_LIST: opcode, rotate.B, tab.W, hotkey[38] { isSkill.B, id.L, count.W }
  function parseZCShortcutKeyList(b) {
    const entries = [];
    for (let i = 0; i < 38; i++) {
      const o = 5 + i * 7;
      entries.push({ isSkill: b[o], id: u32(b, o + 1), count: i16(b, o + 5) });
    }
    return { opcode: 0x0b20, rotate: b[2], tab: u16(b, 3), entries };
  }

  // ---------- NPC dialog ----------
  // C->S 0x0090 CZ_CONTACTNPC: opcode, AID.L, type.B (1 = click)
  function buildCZContactNpc(aid) {
    const b = new Uint8Array(7);
    b.set(u16le(0x0090), 0);
    b.set(u32le(aid >>> 0), 2);
    b[6] = 1;
    return b;
  }
  // C->S 0x00b8 CZ_CHOOSE_MENU: opcode, npcId.L, choice.B (1..254, 255 = cancel)
  function buildCZChooseMenu(npcId, choice) {
    const b = new Uint8Array(7);
    b.set(u16le(0x00b8), 0);
    b.set(u32le(npcId >>> 0), 2);
    b[6] = choice & 0xff;
    return b;
  }
  // C->S 0x00b9 CZ_REQ_NEXT_SCRIPT: opcode, npcId.L
  function buildCZReqNextScript(npcId) {
    const b = new Uint8Array(6);
    b.set(u16le(0x00b9), 0);
    b.set(u32le(npcId >>> 0), 2);
    return b;
  }
  // C->S 0x0146 CZ_CLOSE_DIALOG: opcode, npcId.L
  function buildCZCloseDialog(npcId) {
    const b = new Uint8Array(6);
    b.set(u16le(0x0146), 0);
    b.set(u32le(npcId >>> 0), 2);
    return b;
  }
  // C->S 0x0143 CZ_INPUT_EDITDLG: opcode, npcId.L, value.L
  function buildCZInputEditDlg(npcId, value) {
    const b = new Uint8Array(10);
    b.set(u16le(0x0143), 0);
    b.set(u32le(npcId >>> 0), 2);
    b.set(u32le((value | 0) >>> 0), 6);
    return b;
  }
  // C->S 0x01d5 CZ_INPUT_EDITDLGSTR: opcode, len.W, npcId.L, text utf8 + NUL
  function buildCZInputEditDlgStr(npcId, text) {
    const tb = new TextEncoder().encode(String(text));
    const total = 8 + tb.length + 1;
    const b = new Uint8Array(total);
    b.set(u16le(0x01d5), 0);
    b.set(u16le(total), 2);
    b.set(u32le(npcId >>> 0), 4);
    b.set(tb, 8);
    b[total - 1] = 0;
    return b;
  }
  // S->C 0x00b4 ZC_SAY_DIALOG: opcode, len.W, npcId.L, message
  function parseZCSayDialog(b) {
    const len = u16(b, 2);
    return { opcode: 0x00b4, npcId: u32(b, 4), text: readStrUtf8(b, 8, len - 8) };
  }
  // S->C 0x00b7 ZC_MENU_LIST: opcode, len.W, npcId.L, menu items separated by ':'
  function parseZCMenuList(b) {
    const len = u16(b, 2);
    return { opcode: 0x00b7, npcId: u32(b, 4), menu: readStrUtf8(b, 8, len - 8) };
  }
  // S->C 0x00b5/0x00b6/0x08d6/0x0142/0x01d4/0x00c4: opcode, npcId.L
  function parseZCDialogNpc(b) {
    return { opcode: u16(b, 0), npcId: u32(b, 2) };
  }

  global.ROProtocol = {
    FIXED_LENGTH, LEN_AT_2,
    ROPacketStream,
    buildCZContactNpc, buildCZChooseMenu, buildCZReqNextScript, buildCZCloseDialog,
    buildCZInputEditDlg, buildCZInputEditDlgStr,
    parseZCSayDialog, parseZCMenuList, parseZCDialogNpc,
    buildCALogin, buildCHEnter, buildCHSelectChar, buildCHMakeChar, buildPing, buildCZEnter,
    buildCZActionRequest, buildCZUseItem, buildCZReqWearEquip, buildCZReqTakeoffEquip,
    buildCZStatusUp, buildCZSkillUp,
    buildCZUseSkill, buildCZUseSkillToGround, buildCZShortcutKeyChange,
    buildCZMoveItemToStorage, buildCZMoveItemFromStorage, buildCZCloseStore,
    parseZCSkillInfoList, parseZCAddSkill, parseZCSkillInfoUpdate, parseZCSkillInfoUpdate2,
    parseZCSkillInfoDelete, parseZCUseSkillAck, parseSkillData,
    buildCZRestart, buildCZSelectDealType, parseZCPurchaseItemList, buildCZPurchaseItems,
    parseZCPurchaseResult, parseZCSellItemList, buildCZSellItems, parseZCSellResult, parseZCItemPickupAck,
    buildCZItemPickup, parseZCItemEntry, parseZCItemDisappear,
    parseZCAttackFailureForDistance,
    parseZCNotifyAct, parseZCHpInfo, parseZCWearEquipAck, parseZCTakeoffEquipAck,
    parseZCInventoryStart, parseZCInventoryEnd, parseZCInventoryEquipList, parseZCInventoryNormalList,
    parseZCAttackRange, parseZCNotifyHpToGroupm, parseZCNotifyHpToGroupm22, parseZCCoupleStatus,
    packPos, buildCZRequestMove, buildCZNotifyActorInit, buildCZTick,
    parseACAcceptLogin, parseACRefuseLogin, parseCHEnter,
    parseHCAcceptEnter2, parseHCAcceptEnter, parseHCCharInfoPerPage,
    parseHCAcceptMakeChar, parseHCRefuseMakeChar,
    parseHCCharlistNotify, parseHCSecondPasswdLogin, parseHCNotifyZonesvr,
    parseZCAcceptEnter2, parseZCMsg, parseZCNotifyMapName,
    parseZCNotifyPlayerMove, parseZCNotifyTime,
    buildCZRequestChat, parseZCNotifyChat, parseZCBroadcast2, parseZCParChange,
    parseZCNpcackMapMove, parseZCNpcackServerMove, decodeWbufPos2, parseEntitySpawn,
    parseZCNotifyMove, parseZCStopMove, parseZCNotifyVanish, parseZCChangeDirection,
    parseZCSpriteChange, parseZCLongLongParChange, parseZCNotifyExp, parseZCShortcutKeyList, parseZCStatus,
    parseZCStatusUpAck, parseZCStatusChange,
    readStr, u16, u32,
  };
})(window);
