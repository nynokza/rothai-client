'use strict';

/**
 * Resolve the NPC scripts actually loaded by the Renewal map-server (starting from
 * npc/re/scripts_main.conf and following import:/npc: lines) and scan them for
 * NPC declarations, monster spawns and warp portals.
 */

const fs = require('fs');
const path = require('path');

const EMU_DEFAULT = 'D:/GAME/RO/Ragnarok-Portable/Ragnarok/Emulator';

function resolveScriptFiles(emuRoot, mainConf) {
  emuRoot = emuRoot || EMU_DEFAULT;
  mainConf = mainConf || 'npc/re/scripts_main.conf';
  const files = [];
  const seenConf = new Set();
  const seenNpc = new Set();
  function loadConf(confPath) {
    const abs = path.isAbsolute(confPath) ? confPath : path.join(emuRoot, confPath);
    if (seenConf.has(abs)) return;
    seenConf.add(abs);
    if (!fs.existsSync(abs)) return;
    const txt = fs.readFileSync(abs, 'utf8');
    for (let raw of txt.split(/\r?\n/)) {
      const h = raw.indexOf('//');
      if (h >= 0) raw = raw.slice(0, h);
      const line = raw.trim();
      if (!line) continue;
      let m = /^import:\s*(.+?)\s*$/.exec(line);
      if (m) { loadConf(m[1]); continue; }
      m = /^npc:\s*(.+?)\s*$/.exec(line);
      if (m) {
        const p = path.join(emuRoot, m[1]);
        if (fs.existsSync(p) && !seenNpc.has(p)) { seenNpc.add(p); files.push(p); }
      }
    }
  }
  loadConf(mainConf);
  return files;
}

// map,x,y[,dir] followed by tab-separated columns
const HEAD_RE = /^([A-Za-z0-9_@-]+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)(?:\s*,\s*(-?\d+))?/;

function scanNpcScripts(emuRoot) {
  emuRoot = emuRoot || EMU_DEFAULT;
  const files = resolveScriptFiles(emuRoot);
  const npcs = [], mobs = [], warps = [];
  for (const f of files) {
    const rel = path.relative(emuRoot, f).replace(/\\/g, '/');
    let txt;
    try { txt = fs.readFileSync(f, 'utf8'); } catch (_) { continue; }
    const lines = txt.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      if (raw.indexOf('\t') < 0) continue;
      if (/^\s*\/\//.test(raw)) continue;
      const cols = raw.split('\t');
      const head = cols[0].trim();
      const cm = HEAD_RE.exec(head);
      if (!cm) continue;
      const map = cm[1].toLowerCase();
      if (map === '-') continue;
      const x = +cm[2], y = +cm[3], dir = cm[4] != null ? +cm[4] : 0;
      const kind = (cols[1] || '').trim();
      if (!kind) continue;
      if (kind === 'monster') {
        const name = (cols[2] || '').trim();
        const rest = (cols[3] || '').trim();
        const mm = /^(\d+)\s*,\s*(\d+)/.exec(rest);
        if (mm) mobs.push({ map, x, y, dir, name, mobId: +mm[1], count: +mm[2], file: rel, line: i + 1 });
        continue;
      }
      if (kind === 'warp') {
        const wname = (cols[2] || '').trim();
        const wm = /^(\d+)\s*,\s*(\d+)\s*,\s*([A-Za-z0-9_@-]+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)/.exec((cols[3] || '').trim());
        if (wm) warps.push({ map, x, y, dir, name: wname, w: +wm[1], h: +wm[2], to: wm[3].toLowerCase(), tx: +wm[4], ty: +wm[5], file: rel, line: i + 1 });
        continue;
      }
      // NPC declaration: script / duplicate(x) / shop / cashshop / etc.
      const sprite = ((cols[3] || '').split(',')[0] || '').trim();
      if (!sprite) continue;
      npcs.push({ map, x, y, dir, kind: kind.split('(')[0], name: (cols[2] || '').trim(), sprite, file: rel, line: i + 1 });
    }
  }
  return { files, npcs, mobs, warps };
}

module.exports = { EMU_DEFAULT, resolveScriptFiles, scanNpcScripts };
