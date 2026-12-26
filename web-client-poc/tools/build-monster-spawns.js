'use strict';

/**
 * Build assets/monster-spawns.json for the web client "random warp to monster" feature.
 *
 * Sources:
 *   - rAthena Renewal mob database (db/re/mob_db.yml + optional db/import/mob_db.yml)
 *   - Monster spawns from the scripts actually loaded by the map-server
 *     (npc/re/scripts_main.conf imports), parsed by tools/npc-scripts.js
 *   - assets/maps/index.json (only maps the web client has GAT/GND assets for)
 *   - Map flags: nowarpto/nowarp/restricted (both the root npc/ and npc/re/ sets are loaded)
 *
 * Output (compact):
 *   {
 *     "version": 1,
 *     "generatedAt": "...",
 *     "source": "...",
 *     "mobs": { "<mobId>": ["Name", level] },
 *     "spawns": [["map", x, y, mobId], ...],
 *     "nowarpto": ["map", ...],
 *     "nowarp": ["map", ...]
 *   }
 * Spawns only include normal monsters (no MVP/boss, no boss_monster spawns, no long-respawn
 * elites), on client-loadable maps that are neither nowarpto/nowarp nor restricted, and
 * x,y = 0,0 is kept for whole-map random spawns (@warp map 0 0 lets the server pick a free cell).
 *
 * Usage: node tools/build-monster-spawns.js [emuRoot] [outFile]
 *   emuRoot default: <repo>/rathena-master (sibling of web-client-poc)
 *   outFile default: <web-client-poc>/assets/monster-spawns.json
 */

const fs = require('fs');
const path = require('path');
const { resolveScriptFiles } = require('./npc-scripts.js');

const WEB_ROOT = path.join(__dirname, '..');
const ROOT = path.join(WEB_ROOT, '..');
const EMU_ROOT = process.argv[2] || path.join(ROOT, 'rathena-master');
const OUT_FILE = process.argv[3] || path.join(WEB_ROOT, 'assets', 'monster-spawns.json');
const INDEX_FILE = path.join(WEB_ROOT, 'assets', 'maps', 'index.json');

function parseMobDb(file) {
  const out = new Map();
  if (!fs.existsSync(file)) return out;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  let cur = null;
  let inModes = false;
  for (const raw of lines) {
    const idm = /^\s*-\s+Id:\s*(\d+)\s*$/.exec(raw);
    if (idm) {
      cur = { id: +idm[1], aegis: '', name: '', level: 1, mvpExp: 0, boss: false, isBossClass: false };
      out.set(cur.id, cur);
      inModes = false;
      continue;
    }
    if (!cur) continue;
    if (/^\s{0,2}\S/.test(raw)) { inModes = false; }
    if (/^\s{4}Modes:\s*$/.test(raw)) { inModes = true; continue; }
    if (/^\s{0,4}\S/.test(raw)) inModes = false;
    let m = /^\s{4}AegisName:\s*(.+?)\s*$/.exec(raw);
    if (m) { cur.aegis = m[1]; continue; }
    m = /^\s{4}Name:\s*(.+?)\s*$/.exec(raw);
    if (m) { cur.name = m[1]; continue; }
    m = /^\s{4}Level:\s*(\d+)\s*$/.exec(raw);
    if (m) { cur.level = +m[1]; continue; }
    m = /^\s{4}MvpExp:\s*(\d+)\s*$/.exec(raw);
    if (m) { cur.mvpExp = +m[1]; continue; }
    m = /^\s{4}Class:\s*(\S+)\s*$/.exec(raw);
    if (m) { if (/^boss$/i.test(m[1])) cur.isBossClass = true; continue; }
    if (inModes && /^\s{6}Mvp:\s*true\s*$/i.test(raw)) { cur.boss = true; continue; }
  }
  return out;
}

function loadMobDb() {
  const mobs = parseMobDb(path.join(EMU_ROOT, 'db/re/mob_db.yml'));
  const imp = parseMobDb(path.join(EMU_ROOT, 'db/import/mob_db.yml'));
  for (const [id, v] of imp) {
    const base = mobs.get(id) || {};
    for (const k of Object.keys(v)) if (v[k] !== '' && v[k] !== 0 && v[k] !== false) base[k] = v[k];
    mobs.set(id, base);
  }
  return mobs;
}

function parseMapFlag(file, flagName) {
  const set = new Set();
  if (!fs.existsSync(file)) return set;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    const p = line.split(/[\t\s]+/);
    if (p[0] && p[1] === 'mapflag' && p[2] === flagName) set.add(p[0].toLowerCase());
  }
  return set;
}

const union = (...sets) => {
  const out = new Set();
  for (const s of sets) for (const v of s) out.add(v);
  return out;
};

const mobs = loadMobDb();
const files = resolveScriptFiles(EMU_ROOT, 'npc/re/scripts_main.conf');
const index = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
const assetMaps = new Set();
for (const [id, v] of Object.entries(index.maps || {})) {
  if (v && v.gat && fs.existsSync(path.join(WEB_ROOT, 'assets/maps', id.toLowerCase(), id.toLowerCase() + '.gat'))) {
    assetMaps.add(id.toLowerCase());
  }
}

const noWarpTo = union(
  parseMapFlag(path.join(EMU_ROOT, 'npc/mapflag/nowarpto.txt'), 'nowarpto'),
  parseMapFlag(path.join(EMU_ROOT, 'npc/re/mapflag/nowarpto.txt'), 'nowarpto')
);
const noWarp = union(
  parseMapFlag(path.join(EMU_ROOT, 'npc/mapflag/nowarp.txt'), 'nowarp'),
  parseMapFlag(path.join(EMU_ROOT, 'npc/re/mapflag/nowarp.txt'), 'nowarp')
);
const restricted = union(
  parseMapFlag(path.join(EMU_ROOT, 'npc/mapflag/restricted.txt'), 'restricted'),
  parseMapFlag(path.join(EMU_ROOT, 'npc/re/mapflag/restricted.txt'), 'restricted')
);

// Quest/event/guild/battleground/instance maps are not normal hunting grounds.
const SPECIAL_MAP_RE = /(^@)|(^gld_)|(^guild)|(^bat_)|(^pvp)|(^jail)|(^sec_)|(^te_)|(^quiz)|(^turbo)|(^job)|(^lob)|(^arena)|(^vs_)|(^xmas)|(^int_land)|(^iz_int)|(^force)|(^tra_)|(^que_)|(^c_tower\d+_)|(^new_)|(^1@)|(^2@)|(^3@)|(^4@)|(^[0-9]+@)/i;
const MAX_RESPAWN_MS = 600000;

const seen = new Set();
const spawns = [];
const usedMobs = new Map();
let linesTotal = 0;
let skippedBoss = 0;
let skippedLongRespawn = 0;
let skippedNoAsset = 0;
let skippedFlag = 0;
let skippedSpecial = 0;
let skippedUnknown = 0;

for (const f of files) {
  let txt;
  try { txt = fs.readFileSync(f, 'utf8'); } catch (_) { continue; }
  const lines = txt.split(/\r?\n/);
  for (const raw of lines) {
    if (raw.indexOf('\t') < 0 || /^\s*\/\//.test(raw)) continue;
    const cols = raw.split('\t');
    if ((cols[1] || '').trim() !== 'monster') continue;
    const hm = /^([A-Za-z0-9_@-]+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)/.exec((cols[0] || '').trim());
    if (!hm) continue;
    linesTotal++;
    const map = hm[1].toLowerCase();
    let x = +hm[2], y = +hm[3];
    if (map === '-' || x < 0 || y < 0) { skippedUnknown++; continue; }
    const parts = (cols[3] || '').trim().split(',').map(s => s.trim());
    const mobId = /^\d+$/.test(parts[0] || '') ? +parts[0] : 0;
    const mob = mobs.get(mobId);
    if (!mob) { skippedUnknown++; continue; }
    const count = parseInt(parts[1], 10);
    const respawn = parseInt(parts[2], 10) || 0;
    if (Number.isFinite(count) && count <= 0) continue;
    if (mob.boss || mob.isBossClass || mob.mvpExp > 0 || mob.level <= 0) { skippedBoss++; continue; }
    if (respawn > MAX_RESPAWN_MS) { skippedLongRespawn++; continue; }
    if (!assetMaps.has(map)) { skippedNoAsset++; continue; }
    if (noWarpTo.has(map) || noWarp.has(map) || restricted.has(map)) { skippedFlag++; continue; }
    if (SPECIAL_MAP_RE.test(map)) { skippedSpecial++; continue; }
    if (x === 0 || y === 0) { x = 0; y = 0; }
    const key = x === 0 && y === 0 ? (map + '|0|0|' + mob.id) : (map + '|' + x + '|' + y + '|' + mob.id);
    if (seen.has(key)) continue;
    seen.add(key);
    spawns.push([map, x, y, mob.id]);
    usedMobs.set(mob.id, [mob.name, mob.level]);
  }
}

spawns.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[3] - b[3] || a[1] - b[1] || a[2] - b[2]));
const mobObj = {};
for (const id of [...usedMobs.keys()].sort((a, b) => a - b)) mobObj[id] = usedMobs.get(id);

const out = {
  version: 1,
  generatedAt: new Date().toISOString(),
  source: 'rAthena Renewal spawn scripts (npc/re/scripts_main.conf) + db/re/mob_db.yml',
  mobs: mobObj,
  spawns,
  nowarpto: [...noWarpTo].sort(),
  nowarp: [...noWarp].sort(),
};
fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(out));

const mapCount = new Set(spawns.map(s => s[0])).size;
const zero = spawns.filter(s => s[1] === 0 && s[2] === 0).length;
console.log('files=' + files.length + ' mobDb=' + mobs.size + ' assetMaps=' + assetMaps.size +
  ' noWarpTo=' + noWarpTo.size + ' noWarp=' + noWarp.size + ' restricted=' + restricted.size);
console.log('monsterLines=' + linesTotal + ' usableSpawns=' + spawns.length + ' maps=' + mapCount +
  ' mobs=' + usedMobs.size + ' randomCells(0,0)=' + zero);
console.log('skipped: boss=' + skippedBoss + ' longRespawn=' + skippedLongRespawn +
  ' noAsset=' + skippedNoAsset + ' flags=' + skippedFlag + ' special=' + skippedSpecial + ' unknown=' + skippedUnknown);
console.log('bytes=' + fs.statSync(OUT_FILE).size + ' -> ' + OUT_FILE);
