'use strict';

/**
 * Bulk map asset pipeline: copy GND/GAT/RSW + minimap from a raw data.grf extraction and run
 * prepare-models for every map, writing assets/maps/<map>/ + assets/maps/index.json.
 *
 * Usage:
 *   node tools/build-all-maps.js [--raw <rawDataDir>] [--force] [--only a,b] [--limit N]
 *                                [--verbose] [--skip-warps] [--skip-entities]
 * Defaults:
 *   rawDataDir = D:/GAME/RO/tmp/grf/raw/data  (must contain <map>.gnd/.gat/.rsw, model/, texture/)
 * Map scope = maps in conf/maps_athena.conf + db/map_index.txt + raw GND root files + existing asset dirs,
 * restricted to maps that have .gnd/.gat/.rsw in raw.
 */

const fs = require('fs');
const path = require('path');
const { prepareMap, buildBaseIndex } = require('./prepare-models.js');
const { buildManifest } = require('./build-map-manifest.js');

const ROOT = path.join(__dirname, '..');
const EMU = 'D:/GAME/RO/Ragnarok-Portable/Ragnarok/Emulator';
const argv = process.argv.slice(2);
function argValue(flag, fallback) {
  const i = argv.indexOf(flag);
  return (i >= 0 && argv[i + 1]) ? argv[i + 1] : fallback;
}
const RAW = path.resolve(argValue('--raw', 'D:/GAME/RO/tmp/grf/raw/data'));
const ASSETS = path.resolve(argValue('--assets', path.join(ROOT, 'assets')));
const FORCE = argv.includes('--force');
const VERBOSE = argv.includes('--verbose');
const ONLY = argValue('--only', '') ? argValue('--only', '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : null;
const LIMIT = Number(argValue('--limit', '0')) || 0;
const MAPS_ROOT = path.join(ASSETS, 'maps');
const STATUS_FILE = path.join(MAPS_ROOT, 'build-status.json');

function log(s) { console.log(new Date().toISOString().slice(11, 19) + ' ' + s); }

function collectTargetMaps() {
  const set = new Set();
  // maps_athena.conf
  try {
    const txt = fs.readFileSync(path.join(EMU, 'conf', 'maps_athena.conf'), 'utf8');
    for (let line of txt.split(/\r?\n/)) {
      const h = line.indexOf('//'); if (h >= 0) line = line.slice(0, h);
      const m = /^\s*map:\s*([A-Za-z0-9_@-]+)/.exec(line);
      if (m) set.add(m[1].toLowerCase());
    }
  } catch (_) {}
  // db/map_index.txt
  try {
    const txt = fs.readFileSync(path.join(EMU, 'db', 'map_index.txt'), 'utf8');
    for (let line of txt.split(/\r?\n/)) {
      const h = line.indexOf('//'); if (h >= 0) line = line.slice(0, h);
      line = line.trim(); if (!line) continue;
      set.add(line.split(/\s+/)[0].toLowerCase());
    }
  } catch (_) {}
  // existing asset dirs
  if (fs.existsSync(MAPS_ROOT)) {
    for (const e of fs.readdirSync(MAPS_ROOT, { withFileTypes: true })) if (e.isDirectory()) set.add(e.name.toLowerCase());
  }
  // raw gnd root files
  for (const f of fs.readdirSync(RAW)) {
    if (/\.gnd$/i.test(f)) set.add(f.slice(0, -4).toLowerCase());
  }
  const withAll = [...set].filter(m => fs.existsSync(path.join(RAW, m + '.gnd')) && fs.existsSync(path.join(RAW, m + '.gat')) && fs.existsSync(path.join(RAW, m + '.rsw'))).sort();
  return withAll;
}

function buildMinimapIndex(rawTexDir) {
  const idx = new Map();
  function walk(d, inMap) {
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of es) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, inMap || e.name.toLowerCase() === 'map');
      else if (/\.bmp$/i.test(e.name)) {
        const k = e.name.toLowerCase();
        const cur = idx.get(k);
        // prefer files inside a "map" folder (official minimaps)
        if (!cur || (inMap && !cur.inMap)) idx.set(k, { path: p, inMap });
      }
    }
  }
  walk(rawTexDir, false);
  return idx;
}

function copyIfNeeded(src, dest) {
  try {
    const ss = fs.statSync(src);
    if (fs.existsSync(dest)) {
      const ds = fs.statSync(dest);
      if (ds.size === ss.size && ds.mtimeMs >= ss.mtimeMs) return false;
    }
  } catch (_) {}
  fs.copyFileSync(src, dest);
  return true;
}

function main() {
  log('raw=' + RAW + ' assets=' + ASSETS);
  const targets = collectTargetMaps();
  log('target maps with gnd+gat+rsw in raw: ' + targets.length);
  let work = targets;
  if (ONLY) work = work.filter(m => ONLY.includes(m));
  if (LIMIT) work = work.slice(0, LIMIT);

  let status = { startedAt: new Date().toISOString(), raw: RAW, total: targets.length, perMap: {} };
  if (fs.existsSync(STATUS_FILE)) {
    try {
      const prev = JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8'));
      if (prev && prev.perMap) status = prev; // keep per-map history across --force / --only runs
    } catch (_) {}
  }
  status.raw = RAW; status.total = targets.length; status.perMap = status.perMap || {};

  fs.mkdirSync(MAPS_ROOT, { recursive: true });
  const modelIndex = buildBaseIndex(path.join(RAW, 'model'));
  const texIndex = buildBaseIndex(path.join(RAW, 'texture'));
  log('indexed raw: models=' + modelIndex.exact.size + ' textures=' + texIndex.exact.size);
  const minimapIndex = buildMinimapIndex(path.join(RAW, 'texture'));
  log('minimap candidates: ' + minimapIndex.size);

  const pending = work.filter(m => FORCE || !status.perMap[m] || status.perMap[m].status !== 'ok');
  log('to process: ' + pending.length + ' (skipping ' + (work.length - pending.length) + ' already ok)');

  let done = 0, failed = 0, totalBytes = 0;
  const tStart = Date.now();
  for (const map of pending) {
    const t0 = Date.now();
    const mapDir = path.join(MAPS_ROOT, map);
    const entry = { status: 'error' };
    try {
      fs.mkdirSync(mapDir, { recursive: true });
      // clean old outputs for a fresh build
      for (const f of fs.readdirSync(mapDir)) {
        if (/^tex\d+\.bmp$/i.test(f) || /^models\.(json|bin)$/i.test(f)) { try { fs.unlinkSync(path.join(mapDir, f)); } catch (_) {} }
      }
      for (const ext of ['gnd', 'gat', 'rsw']) {
        const src = path.join(RAW, map + '.' + ext);
        copyIfNeeded(src, path.join(mapDir, map + '.' + ext));
      }
      const mm = minimapIndex.get(map + '.bmp');
      if (mm) { try { fs.mkdirSync(mapDir, { recursive: true }); copyIfNeeded(mm.path, path.join(mapDir, 'minimap.bmp')); entry.minimap = true; } catch (_) {} }
      const res = prepareMap(map, {
        assetsRoot: ASSETS, mapDir, rawModel: path.join(RAW, 'model'), rawTex: path.join(RAW, 'texture'),
        modelIndex, texIndex, cleanModels: true, verbose: false,
      });
      entry.status = 'ok';
      entry.ms = Date.now() - t0;
      Object.assign(entry, {
        rswModels: res.rswModels, uniqueModels: res.uniqueModels, missingModels: res.missingModels,
        parseErrors: res.parseErrors, groups: res.groups, modelBytes: res.modelBytes,
        groundTextures: res.groundTextures, missingGroundTex: res.missingGroundTex, missingTex: res.missingTex,
        warnings: res.warnings.slice(0, 4),
      });
      entry.sizeBytes = fs.readdirSync(mapDir).reduce((s, f) => { try { const p = path.join(mapDir, f); const st = fs.statSync(p); return s + (st.isFile() ? st.size : 0); } catch (_) { return s; } }, 0);
      const mdir = path.join(mapDir, 'models');
      if (fs.existsSync(mdir)) for (const f of fs.readdirSync(mdir)) { try { entry.sizeBytes += fs.statSync(path.join(mdir, f)).size; } catch (_) {} }
      totalBytes += entry.sizeBytes;
      done++;
      if (VERBOSE || done % 25 === 0 || done <= 3) {
        log('[' + (done + failed) + '/' + pending.length + '] ' + map + ' ok ' + entry.ms + 'ms rsw=' + entry.rswModels + ' parsed=' + entry.uniqueModels + '/' + (entry.uniqueModels - entry.missingModels - entry.parseErrors) + ' groups=' + entry.groups + ' size=' + (entry.sizeBytes / 1048576).toFixed(1) + 'MB' + (entry.parseErrors || entry.missingModels || entry.missingGroundTex || entry.missingTex ? ' miss[m=' + entry.missingModels + ' pe=' + entry.parseErrors + ' gt=' + entry.missingGroundTex + ' mt=' + entry.missingTex + ']' : ''));
      }
    } catch (e) {
      entry.status = 'error';
      entry.error = String(e && e.message ? e.message : e).slice(0, 300);
      entry.ms = Date.now() - t0;
      failed++;
      log('[' + (done + failed) + '/' + pending.length + '] ' + map + ' FAILED: ' + entry.error);
    }
    status.perMap[map] = entry;
    status.updatedAt = new Date().toISOString();
    if ((done + failed) % 10 === 0 || done + failed === pending.length) {
      try { fs.writeFileSync(STATUS_FILE, JSON.stringify(status)); } catch (_) {}
    }
  }
  // summary
  const all = Object.entries(status.perMap);
  const ok = all.filter(([, v]) => v.status === 'ok');
  status.summary = {
    targets: targets.length, processed: all.length, ok: ok.length, failed: all.length - ok.length,
    totalModelBytes: ok.reduce((s, [, v]) => s + (v.modelBytes || 0), 0),
    mapsWithMissingModels: ok.filter(([, v]) => v.missingModels > 0).length,
    mapsWithParseErrors: ok.filter(([, v]) => v.parseErrors > 0).length,
    mapsWithMissingGroundTex: ok.filter(([, v]) => v.missingGroundTex > 0).length,
    mapsWithMissingModelTex: ok.filter(([, v]) => v.missingTex > 0).length,
    elapsedSec: Math.round((Date.now() - tStart) / 1000),
  };
  try { fs.writeFileSync(STATUS_FILE, JSON.stringify(status)); } catch (_) {}
  log('BUILD DONE ok=' + status.summary.ok + ' failed=' + status.summary.failed + ' in ' + status.summary.elapsedSec + 's ' +
    'missingModelMaps=' + status.summary.mapsWithMissingModels + ' parseErrMaps=' + status.summary.mapsWithParseErrors +
    ' missingGndTexMaps=' + status.summary.mapsWithMissingGroundTex + ' missingModelTexMaps=' + status.summary.mapsWithMissingModelTex);
  buildManifest(ASSETS, log);
}

if (require.main === module) main();
