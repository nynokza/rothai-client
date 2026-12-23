'use strict';

/**
 * Build per-map warps.json from the NPC scripts actually loaded by the map-server
 * (Renewal: npc/re/scripts_main.conf -> imports). Writes warps.json into every
 * assets/maps/<map>/ folder that has <map>.gnd (empty list when the map has no warp).
 *
 * Usage: node tools/build-warps.js [npcRoot] [outRoot]
 *   npcRoot default: D:/GAME/RO/Ragnarok-Portable/Ragnarok/Emulator/npc
 *   outRoot default: web-client-poc/assets
 */

const fs = require('fs');
const path = require('path');
const { scanNpcScripts } = require('./npc-scripts.js');

const ROOT = path.join(__dirname, '..');
const NPC_ROOT = process.argv[2] || 'D:/GAME/RO/Ragnarok-Portable/Ragnarok/Emulator/npc';
const ASSET_ROOT = process.argv[3] || path.join(ROOT, 'assets');
const EMU_ROOT = path.dirname(NPC_ROOT);

const scan = scanNpcScripts(EMU_ROOT);
const byMap = new Map();
for (const w of scan.warps) {
  if (!w.to) continue;
  if (!byMap.has(w.map)) byMap.set(w.map, new Map());
  const entry = { x: w.x, y: w.y, dir: w.dir, name: w.name, w: w.w, h: w.h, to: w.to, tx: w.tx, ty: w.ty };
  const key = w.x + ',' + w.y + ',' + w.name;
  if (!byMap.get(w.map).has(key)) byMap.get(w.map).set(key, entry);
}

let written = 0, total = 0, mapsDirs = 0;
const mapsRoot = path.join(ASSET_ROOT, 'maps');
if (fs.existsSync(mapsRoot)) {
  for (const e of fs.readdirSync(mapsRoot, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const map = e.name;
    const mapDir = path.join(mapsRoot, map);
    if (!fs.existsSync(path.join(mapDir, map + '.gnd'))) continue;
    const warps = [...(byMap.get(map) || new Map()).values()].sort((a, b) => a.y - b.y || a.x - b.x);
    fs.writeFileSync(path.join(mapDir, 'warps.json'), JSON.stringify({ map, warps }));
    mapsDirs++; written++; total += warps.length;
  }
}
// legacy flat folder (assets/map/<map>.gnd): single warps.json
const flatDir = path.join(ASSET_ROOT, 'map');
if (fs.existsSync(flatDir)) {
  const all = [];
  for (const [map, wm] of byMap) {
    if (!fs.existsSync(path.join(flatDir, map + '.gnd'))) continue;
    for (const w of wm.values()) all.push({ map, ...w });
  }
  if (all.length) fs.writeFileSync(path.join(flatDir, 'warps.json'), JSON.stringify({ warps: all }));
}
console.log('scripts=' + scan.files.length + ' warpScripts=' + scan.warps.length + ' maps with warps=' + byMap.size +
  ' assetMaps=' + mapsDirs + ' warps written=' + total + ' maps written=' + written);
