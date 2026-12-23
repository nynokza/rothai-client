'use strict';

/**
 * Step A of the map asset pipeline: extract raw data from the client GRF with GrfCL.
 *
 * Usage: node tools/extract-grf.js [--grf data.grf] [--out rawDir]
 * Defaults:
 *   grf = D:/GAME/RO/Ragnarok-Portable/Ragnarok/Game/data.grf
 *   out = D:/GAME/RO/tmp/grf/raw   (creates <out>/data/...)
 *
 * Extracts: map files (data\*.gnd/.gat/.rsw), models (data\model\*),
 *           textures/minimaps (data\texture\*), sprites (data\sprite\*).
 * GrfCL decodes Korean names as CP874 (mangled); prepare-models handles this via
 * normalized basename fallback, and the raw map files have ASCII names.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const argv = process.argv.slice(2);
function argValue(flag, fallback) {
  const i = argv.indexOf(flag);
  return (i >= 0 && argv[i + 1]) ? argv[i + 1] : fallback;
}
const GRF = argValue('--grf', 'D:/GAME/RO/Ragnarok-Portable/Ragnarok/Game/data.grf');
const GRFCL = argValue('--grfcl', 'D:/GAME/RO/Ragnarok-Portable/Ragnarok/Game/.GRF Editor/GrfCL.exe');
const OUT = path.resolve(argValue('--out', 'D:/GAME/RO/tmp/grf/raw'));
const patterns = ['data\\*.gnd', 'data\\*.gat', 'data\\*.rsw', 'data\\model\\*', 'data\\texture\\*', 'data\\sprite\\*'];

fs.mkdirSync(OUT, { recursive: true });
function count() {
  let n = 0, sz = 0;
  (function walk(d) {
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of es) {
      const p = d + '/' + e.name;
      if (e.isDirectory()) walk(p);
      else { n++; try { sz += fs.statSync(p).size; } catch (_) {} }
    }
  })(OUT);
  return { n, sz };
}
console.log('GRF=' + GRF + ' -> ' + OUT);
for (const pat of patterns) {
  const t0 = Date.now();
  let before = count();
  console.log('extract ' + pat + ' ...');
  try {
    execFileSync(GRFCL, ['-open', GRF, '-extractFiles', pat, OUT], { windowsHide: true, stdio: 'ignore', timeout: 3600000 });
  } catch (e) {
    console.log('  GrfCL exit: ' + (e.message || e));
  }
  const after = count();
  console.log('  done ' + ((Date.now() - t0) / 1000).toFixed(1) + 's  files +' + (after.n - before.n) + '  total=' + after.n + ' (' + (after.sz / 1048576).toFixed(1) + 'MB)');
}
console.log('raw extraction complete');
