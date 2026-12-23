'use strict';

/**
 * Static smoke test for every map asset folder listed in assets/maps/index.json.
 * Checks GND/GAT, ground textures (tex0..texN.bmp), models.json/models.bin + model textures,
 * warps.json validity, entities.json validity and warp destination coverage.
 *
 * Usage: node tools/verify-maps.js [assetsRoot]
 * Writes assets/maps/verify-report.json; exits 1 when hard failures are found.
 */

const fs = require('fs');
const path = require('path');
const { parseGndTextureNames } = require('./prepare-models.js');

const ROOT = path.join(__dirname, '..');
const ASSETS = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'assets');
const MAPS_ROOT = path.join(ASSETS, 'maps');
const manifest = JSON.parse(fs.readFileSync(path.join(MAPS_ROOT, 'index.json'), 'utf8'));
const mapIds = Object.keys(manifest.maps).sort();
const mapSet = new Set(mapIds);

const report = { generatedAt: new Date().toISOString(), maps: mapIds.length, ok: 0, withIssues: 0, failures: [], warnings: [], stats: {} };
const warnCounts = {};
function warn(map, kind, detail) {
  warnCounts[kind] = (warnCounts[kind] || 0) + 1;
  if (report.warnings.length < 500) report.warnings.push({ map, kind, detail });
}

let totalWarps = 0, totalWarpDestMissing = 0, totalNpcs = 0, totalMobs = 0, totalModelGroups = 0, totalTex = 0, totalTga = 0, totalBytes = 0;

for (const map of mapIds) {
  const md = path.join(MAPS_ROOT, map);
  const fails = [];
  const gndPath = path.join(md, map + '.gnd');
  const gatPath = path.join(md, map + '.gat');
  if (!fs.existsSync(gndPath)) fails.push('missing gnd');
  if (!fs.existsSync(gatPath)) fails.push('missing gat');
  let gndTexCount = 0;
  if (fs.existsSync(gndPath)) {
    try {
      const names = parseGndTextureNames(fs.readFileSync(gndPath));
      gndTexCount = names.length;
      let miss = 0;
      for (let i = 0; i < gndTexCount; i++) if (!fs.existsSync(path.join(md, 'tex' + i + '.bmp'))) miss++;
      if (miss) warn(map, 'missingGroundTex', miss + '/' + gndTexCount);
    } catch (e) { fails.push('bad gnd: ' + e.message); }
  }
  // models
  let groups = 0;
  try {
    const mj = JSON.parse(fs.readFileSync(path.join(md, 'models.json'), 'utf8'));
    if (!fs.existsSync(path.join(md, 'models.bin'))) fails.push('missing models.bin');
    groups = (mj.groups || []).length;
    let missModelTex = 0, tga = 0;
    for (const g of mj.groups || []) {
      if (/\.tga$/i.test(g.texture)) { tga++; continue; }
      if (!fs.existsSync(path.join(md, g.texture))) missModelTex++;
    }
    if (missModelTex) warn(map, 'missingModelTex', missModelTex + '/' + groups);
    if (tga) warn(map, 'tgaModelTex', tga);
    totalTga += tga;
    totalModelGroups += groups;
  } catch (e) { fails.push('models: ' + e.message); }
  // warps
  let warps = 0;
  try {
    const wj = JSON.parse(fs.readFileSync(path.join(md, 'warps.json'), 'utf8'));
    warps = (wj.warps || []).length;
    for (const w of wj.warps || []) {
      if (!mapSet.has(w.to)) { totalWarpDestMissing++; warn(map, 'warpDestNotInManifest', w.to); }
    }
  } catch (e) { warn(map, 'missingWarpsJson', e.message); }
  totalWarps += warps;
  // entities
  const ep = path.join(md, 'entities.json');
  if (fs.existsSync(ep)) {
    try {
      const ej = JSON.parse(fs.readFileSync(ep, 'utf8'));
      totalNpcs += (ej.npcs || []).length;
      totalMobs += (ej.mobs || []).length;
    } catch (e) { warn(map, 'badEntitiesJson', e.message); }
  }
  totalTex += gndTexCount;
  const size = manifest.maps[map].sizeBytes || 0;
  totalBytes += size;
  if (fails.length) { report.failures.push({ map, fails }); report.withIssues++; }
  else report.ok++;
}

report.stats = {
  maps: mapIds.length, ok: report.ok, failures: report.failures.length,
  totalGroundTextures: totalTex, totalModelGroups, tgaModelTextures: totalTga,
  totalWarps, warpDestNotInManifest: totalWarpDestMissing, totalNpcs, totalMobs,
  totalAssetBytes: totalBytes,
  warningCounts: warnCounts,
};
fs.writeFileSync(path.join(MAPS_ROOT, 'verify-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.stats, null, 2));
if (report.failures.length) {
  console.log('failures:');
  for (const f of report.failures.slice(0, 30)) console.log('  ' + f.map + ': ' + f.fails.join(', '));
  process.exitCode = 1;
}
