'use strict';
/**
 * Stage a deployable copy of the web client (and optionally the gateway) into <outDir>.
 *
 * Usage:
 *   node deploy/stage-deploy.js <outDir> [--maps=all|id1,id2,...] [--gateway]
 *
 *   --maps=all            copy every map under assets/maps (default; ~20 GB, 1000+ maps)
 *   --maps=id1,id2,...    copy only the listed maps and rewrite assets/maps/index.json to match
 *                         (useful for a quick test deployment: e.g. prt_fild08,prontera,izlude_b)
 *   --gateway             stage the ws-gateway runtime (server.js, package*.json, node_modules) instead
 *                         of the web client
 *
 * Runtime-only: docs/, tools/, reference/, README.md, start-*.bat/vbs are NOT copied for the web client.
 * Upload the staged folder with deploy/upload-to-main.ps1 (robocopy).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'web-client-poc');
const GATEWAY = path.join(ROOT, 'ws-gateway');

const args = process.argv.slice(2);
const outArg = args.find(a => !a.startsWith('--'));
if (!outArg) {
  console.error('Usage: node deploy/stage-deploy.js <outDir> [--maps=all|id1,id2,...] [--gateway]');
  process.exit(1);
}
const OUT = path.resolve(outArg);
const mapsArg = (args.find(a => a.startsWith('--maps=')) || '--maps=all').slice('--maps='.length).trim();
const gatewayMode = args.includes('--gateway');

function copyFile(rel, srcRoot, dstRoot) {
  const src = path.join(srcRoot, rel);
  const dst = path.join(dstRoot, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}
function copyDir(rel, srcRoot, dstRoot) {
  const src = path.join(srcRoot, rel);
  const dst = path.join(dstRoot, rel);
  if (!fs.existsSync(src)) return;
  fs.cpSync(src, dst, { recursive: true, force: true });
}

if (gatewayMode) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of ['server.js', 'package.json', 'package-lock.json', 'start-gateway.bat']) {
    if (fs.existsSync(path.join(GATEWAY, f))) copyFile(f, GATEWAY, OUT);
  }
  copyDir('node_modules', GATEWAY, OUT);
  console.log('Gateway staged to ' + OUT);
  console.log('On the main machine run: node server.js --host <game-server-ip> --bind 127.0.0.1');
  console.log('  (public/LAN test without a reverse proxy: --bind 0.0.0.0, then allow TCP 8096 in the firewall)');
  process.exit(0);
}

// ---------------------------------------------------------------- web client
const SKIP_TOP = new Set(['docs', 'tools', 'reference', 'README.md', 'start-server.bat', 'start-hidden.vbs']);
fs.mkdirSync(OUT, { recursive: true });
for (const ent of fs.readdirSync(WEB, { withFileTypes: true })) {
  if (SKIP_TOP.has(ent.name)) continue;
  if (ent.name === 'assets') continue;
  if (ent.isDirectory()) copyDir(ent.name, WEB, OUT);
  else copyFile(ent.name, WEB, OUT);
}

// assets: everything except maps first (maps handled separately)
for (const ent of fs.readdirSync(path.join(WEB, 'assets'), { withFileTypes: true })) {
  if (ent.name === 'maps') continue;
  if (ent.isDirectory()) copyDir(path.join('assets', ent.name), WEB, OUT);
  else copyFile(path.join('assets', ent.name), WEB, OUT);
}

const mapsSrc = path.join(WEB, 'assets', 'maps');
const mapsDst = path.join(OUT, 'assets', 'maps');
fs.mkdirSync(mapsDst, { recursive: true });
const manifestPath = path.join(mapsSrc, 'index.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

if (mapsArg === 'all' || mapsArg === '') {
  fs.cpSync(mapsSrc, mapsDst, { recursive: true, force: true });
  console.log('Maps: all (' + Object.keys(manifest.maps || {}).length + ')');
} else {
  const wanted = mapsArg.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const allMaps = manifest.maps || {};
  const keep = {};
  const missing = [];
  for (const id of wanted) {
    if (!allMaps[id]) { missing.push(id); continue; }
    const srcDir = path.join(mapsSrc, id);
    if (!fs.existsSync(srcDir)) { missing.push(id); continue; }
    keep[id] = allMaps[id];
    fs.cpSync(srcDir, path.join(mapsDst, id), { recursive: true, force: true });
  }
  if (missing.length) console.warn('WARNING: maps not found in manifest/disk: ' + missing.join(', '));
  if (!Object.keys(keep).length) {
    console.error('No valid maps selected — aborting (check --maps=...).');
    process.exit(1);
  }
  const newManifest = { ...manifest, count: Object.keys(keep).length, maps: keep };
  if (manifest.summary) {
    const vals = Object.values(keep);
    newManifest.summary = {
      ...manifest.summary,
      maps: vals.length,
      withModels: vals.filter(m => m.models).length,
      withMinimap: vals.filter(m => m.minimap).length,
      withWarps: vals.filter(m => (m.warps || 0) > 0).length,
      withEntities: vals.filter(m => (m.npcs || 0) + (m.mobs || 0) > 0).length,
      withWarpsOrEntities: vals.filter(m => (m.warps || 0) + (m.npcs || 0) + (m.mobs || 0) > 0).length,
    };
  }
  fs.writeFileSync(path.join(mapsDst, 'index.json'), JSON.stringify(newManifest));
  console.log('Maps: ' + Object.keys(keep).length + ' selected (' + Object.keys(keep).join(', ') + ')');
}

console.log('Web client staged to ' + OUT);
console.log('Check js/config.js (gatewayUrl) on the main machine — default "" auto-detects ws(s)://<same host>[:8096 or /ws].');
