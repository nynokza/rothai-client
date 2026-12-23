'use strict';

/**
 * Scan the active NPC scripts (Renewal scripts_main.conf imports) and build:
 *  - assets/maps/<map>/entities.json  (static NPC + monster spawn list per map)
 *  - tools/entity_sprites.json        (all NPC/monster sprite names needed for assets/entities)
 *  - assets/maps/npc-mob-scan.json    (scan summary / missing sprites / unknown ids)
 *
 * Usage: node tools/build-map-data.js [rawSpriteDir] [assetsRoot]
 *   rawSpriteDir default: D:/GAME/RO/tmp/grf/raw/data/sprite
 */

const fs = require('fs');
const path = require('path');
const { scanNpcScripts, EMU_DEFAULT } = require('./npc-scripts.js');

const ROOT = path.join(__dirname, '..');
const RAW_SPRITE = process.argv[2] || 'D:/GAME/RO/tmp/grf/raw/data/sprite';
const ASSETS = process.argv[3] || path.join(ROOT, 'assets');
const MAPS_ROOT = path.join(ASSETS, 'maps');

const identity = JSON.parse(fs.readFileSync(path.join(__dirname, 'npc_identity.json'), 'utf8'));
const jtToName = (jt) => String(jt || '').replace(/^JT_/i, '').trim().toLowerCase();

// mob_db fallback (AegisName) for IDs missing from npc_identity.json
const mobDb = new Map();
for (const f of [path.join(EMU_DEFAULT, 'db', 're', 'mob_db.yml'), path.join(EMU_DEFAULT, 'db', 'import', 'mob_db.yml')]) {
  if (!fs.existsSync(f)) continue;
  let cur = null;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    let m = /^\s*-\s*Id:\s*(\d+)/.exec(line);
    if (m) { cur = { id: +m[1], aegis: '', name: '' }; mobDb.set(cur.id, cur); continue; }
    if (!cur) continue;
    m = /^\s*AegisName:\s*(.+?)\s*$/.exec(line);
    if (m) { cur.aegis = m[1].replace(/['"]/g, ''); continue; }
    m = /^\s*Name:\s*(.+?)\s*$/.exec(line);
    if (m) { cur.name = m[1]; continue; }
  }
}

// index raw sprite files (lowercase basename -> paths)
const sprIndex = new Map(); // name -> { npc: path|null, mob: path|null }
if (fs.existsSync(RAW_SPRITE)) {
  (function walk(d, isNpc) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, isNpc || e.name.toLowerCase() === 'npc');
      else if (/\.spr$/i.test(e.name)) {
        const nm = e.name.slice(0, -4).toLowerCase();
        let ent = sprIndex.get(nm);
        if (!ent) { ent = { npc: null, mob: null }; sprIndex.set(nm, ent); }
        if (isNpc && !ent.npc) ent.npc = p;
        if (!isNpc && !ent.mob) ent.mob = p;
      }
    }
  })(RAW_SPRITE, false);
}

const scan = scanNpcScripts(EMU_DEFAULT);
const unknownNpcIds = new Map(); // id -> count
const unknownMobIds = new Map();
const missingNpcs = new Map();
const missingMobs = new Map();
const npcNames = new Set();
const mobNames = new Set();

function resolveNpcSprite(token) {
  token = String(token || '').trim();
  if (!token) return null;
  if (/^-?\d+$/.test(token)) {
    const id = +token;
    if (id <= 0) return null;
    const jt = identity[String(id)];
    if (!jt) { unknownNpcIds.set(id, (unknownNpcIds.get(id) || 0) + 1); return null; }
    return jtToName(jt);
  }
  const nm = token.replace(/^JT[_]?/i, '').replace(/^"+|"+$/g, '').trim().toLowerCase();
  if (!nm || nm === '-' || nm.startsWith('-')) return null;
  return nm;
}

const mobAliasUsed = new Map();
const mobJobMap = {}; // job/mob id -> resolved sprite name (written to tools/entity_job_map.json)
function resolveMobSprite(mobId) {
  let base = null;
  const jt = identity[String(mobId)];
  if (jt) base = jtToName(jt);
  else {
    const db = mobDb.get(mobId);
    if (db && db.aegis) base = db.aegis.toLowerCase();
  }
  if (!base) { unknownMobIds.set(mobId, (unknownMobIds.get(mobId) || 0) + 1); return null; }
  if (sprIndex.has(base)) { mobJobMap[mobId] = base; return base; }
  // rAthena summon/guild/event variants share the base monster sprite under a different name
  const cands = [];
  const push = (x) => { if (x && x !== base && !cands.includes(x)) cands.push(x); };
  if (/^g_/.test(base)) push(base.slice(2));
  if (/^e_/.test(base)) push(base.slice(2));
  if (/^ng_/.test(base)) push(base.slice(3));
  if (/^c\d_/.test(base)) push(base.replace(/^c\d_/, ''));
  if (/^g\d_/.test(base)) push(base.replace(/^g\d_/, ''));
  if (/_$/.test(base)) { push(base + 'boss'); push(base.slice(0, -1)); }
  for (const c of cands) {
    if (sprIndex.has(c)) { mobAliasUsed.set(base + '->' + c, (mobAliasUsed.get(base + '->' + c) || 0) + 1); mobJobMap[mobId] = c; return c; }
  }
  mobJobMap[mobId] = base;
  return base; // keep the resolved name even if missing (reported as missing later)
}

const mapData = new Map(); // map -> { npcs, mobs }
function mapEntry(map) {
  if (!mapData.has(map)) mapData.set(map, { npcs: [], mobs: [] });
  return mapData.get(map);
}

for (const n of scan.npcs) {
  const sprite = resolveNpcSprite(n.sprite);
  const resolved = sprite || n.sprite;
  mapEntry(n.map).npcs.push({ x: n.x, y: n.y, dir: n.dir, name: n.name, sprite: resolved, kind: n.kind });
  if (sprite) {
    if (sprIndex.has(sprite) && (sprIndex.get(sprite).npc || sprIndex.get(sprite).mob)) npcNames.add(sprite);
    else missingNpcs.set(sprite, (missingNpcs.get(sprite) || 0) + 1);
  }
}
for (const s of scan.mobs) {
  const sprite = resolveMobSprite(s.mobId);
  const resolved = sprite || ('#' + s.mobId);
  mapEntry(s.map).mobs.push({ x: s.x, y: s.y, dir: s.dir, name: s.name, mobId: s.mobId, sprite: resolved, count: s.count });
  if (sprite) {
    if (sprIndex.has(sprite) && (sprIndex.get(sprite).npc || sprIndex.get(sprite).mob)) mobNames.add(sprite);
    else missingMobs.set(sprite, (missingMobs.get(sprite) || 0) + 1);
  }
}

// write per-map entities.json (only maps that exist in assets/maps with gnd)
let mapsWritten = 0, npcCount = 0, mobCount = 0;
if (fs.existsSync(MAPS_ROOT)) {
  for (const e of fs.readdirSync(MAPS_ROOT, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const map = e.name;
    const data = mapData.get(map);
    const md = path.join(MAPS_ROOT, map);
    if (!fs.existsSync(path.join(md, map + '.gnd'))) continue;
    if (!data || (!data.npcs.length && !data.mobs.length)) continue;
    fs.writeFileSync(path.join(md, 'entities.json'), JSON.stringify({ map, npcs: data.npcs, mobs: data.mobs }));
    mapsWritten++; npcCount += data.npcs.length; mobCount += data.mobs.length;
  }
}

// update entity sprite list (keep sorted, only names resolvable to a raw sprite file)
const entityList = { npcs: [...npcNames].sort(), mobs: [...mobNames].sort() };
fs.writeFileSync(path.join(__dirname, 'entity_sprites.json'), JSON.stringify(entityList, null, 2));
fs.writeFileSync(path.join(__dirname, 'entity_job_map.json'), JSON.stringify(mobJobMap));

const summary = {
  generatedAt: new Date().toISOString(),
  scripts: scan.files.length,
  npcDeclarations: scan.npcs.length,
  mobSpawns: scan.mobs.length,
  warpLines: scan.warps.length,
  mapsWithData: mapData.size,
  mapsWritten, npcCount, mobCount,
  uniqueNpcSprites: entityList.npcs.length,
  uniqueMobSprites: entityList.mobs.length,
  mobAliasUsed: [...mobAliasUsed.entries()].sort((a, b) => b[1] - a[1]),
  missingNpcSprites: [...missingNpcs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200),
  missingMobSprites: [...missingMobs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200),
  unknownNpcIds: [...unknownNpcIds.entries()].slice(0, 60),
  unknownMobIds: [...unknownMobIds.entries()].slice(0, 60),
};
fs.mkdirSync(MAPS_ROOT, { recursive: true });
fs.writeFileSync(path.join(MAPS_ROOT, 'npc-mob-scan.json'), JSON.stringify(summary, null, 2));
console.log('scripts=' + scan.files.length + ' npcs=' + scan.npcs.length + ' spawns=' + scan.mobs.length + ' warps=' + scan.warps.length);
console.log('mapsWithData=' + mapData.size + ' entities.json written=' + mapsWritten + ' (npcs=' + npcCount + ' mobs=' + mobCount + ')');
console.log('unique sprites: npcs=' + entityList.npcs.length + ' mobs=' + entityList.mobs.length +
  ' | missing: npc=' + missingNpcs.size + ' mob=' + missingMobs.size +
  ' | unknownIds: npc=' + unknownNpcIds.size + ' mob=' + unknownMobIds.size);
console.log('mob sprite aliases used:', mobAliasUsed.size);
if (missingNpcs.size) console.log('missing npc sprites top:', [...missingNpcs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => k + '×' + v).join(', '));
if (missingMobs.size) console.log('missing mob sprites top:', [...missingMobs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => k + '×' + v).join(', '));
if (unknownNpcIds.size) console.log('unknown npc ids:', [...unknownNpcIds.entries()].slice(0, 20).map(([k, v]) => k + '×' + v).join(', '));
if (unknownMobIds.size) console.log('unknown mob ids:', [...unknownMobIds.entries()].slice(0, 20).map(([k, v]) => k + '×' + v).join(', '));
