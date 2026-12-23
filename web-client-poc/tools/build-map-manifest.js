'use strict';

/**
 * Build assets/maps/index.json manifest from assets/maps/<map>/ folders.
 * Usage: node tools/build-map-manifest.js [assetsRoot]
 * Also usable as module: const { buildManifest } = require('./build-map-manifest.js');
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function countFiles(dir, re) {
  let n = 0;
  try { for (const f of fs.readdirSync(dir)) if (re.test(f)) n++; } catch (_) {}
  return n;
}
function dirSize(dir) {
  let sz = 0;
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) sz += dirSize(p);
      else { try { sz += fs.statSync(p).size; } catch (_) {} }
    }
  } catch (_) {}
  return sz;
}

function buildManifest(assetsRoot, log) {
  assetsRoot = assetsRoot || path.join(ROOT, 'assets');
  const logFn = log || console.log;
  const mapsRoot = path.join(assetsRoot, 'maps');
  const maps = {};
  let total = 0, withModels = 0, withMinimap = 0, withWarps = 0, withEntities = 0;
  const dirs = fs.readdirSync(mapsRoot, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort();
  for (const map of dirs) {
    const md = path.join(mapsRoot, map);
    if (!fs.existsSync(path.join(md, map + '.gnd')) || !fs.existsSync(path.join(md, map + '.gat'))) continue;
    const hasRsw = fs.existsSync(path.join(md, map + '.rsw'));
    const hasModels = fs.existsSync(path.join(md, 'models.json')) && fs.existsSync(path.join(md, 'models.bin'));
    let groups = 0, water = null;
    if (hasModels) {
      try {
        const mj = JSON.parse(fs.readFileSync(path.join(md, 'models.json'), 'utf8'));
        groups = Array.isArray(mj.groups) ? mj.groups.length : 0;
        water = mj.water || null;
      } catch (_) {}
    }
    let warps = 0;
    const wp = path.join(md, 'warps.json');
    if (fs.existsSync(wp)) {
      try { warps = (JSON.parse(fs.readFileSync(wp, 'utf8')).warps || []).length; } catch (_) {}
    }
    let npcs = 0, mobs = 0;
    const ep = path.join(md, 'entities.json');
    if (fs.existsSync(ep)) {
      try {
        const ej = JSON.parse(fs.readFileSync(ep, 'utf8'));
        npcs = (ej.npcs || []).length;
        mobs = (ej.mobs || []).length;
      } catch (_) {}
    }
    const minimap = fs.existsSync(path.join(md, 'minimap.bmp'));
    const textures = countFiles(md, /^tex\d+\.bmp$/i);
    const sizeBytes = dirSize(md);
    maps[map] = {
      gnd: true, gat: true, rsw: hasRsw,
      textures, models: hasModels, modelGroups: groups,
      minimap, warps, npcs, mobs,
      water: water ? water.level : null,
      sizeBytes,
    };
    total++;
    if (hasModels) withModels++;
    if (minimap) withMinimap++;
    if (warps) withWarps++;
    if (npcs || mobs) withEntities++;
  }
  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    count: total,
    summary: { maps: total, withModels, withMinimap, withWarps, withEntities, withWarpsOrEntities: withWarps },
    maps,
  };
  const out = path.join(assetsRoot, 'maps', 'index.json');
  fs.writeFileSync(out, JSON.stringify(manifest));
  logFn('manifest: maps=' + total + ' models=' + withModels + ' minimap=' + withMinimap + ' warps=' + withWarps +
    ' entities=' + withEntities + ' -> ' + out + ' (' + fs.statSync(out).size + 'B)');
  return manifest;
}

module.exports = { buildManifest };

if (require.main === module) {
  buildManifest(process.argv[2] || path.join(ROOT, 'assets'));
}
