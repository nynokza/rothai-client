'use strict';

/**
 * One-shot runner for the full map/NPC/monster/warp asset pipeline (steps A-E).
 * Assumes raw GRF data was extracted first with tools/extract-grf.js.
 *
 * Usage: node tools/build-all-assets.js [--raw <rawDataDir>] [--force] [--verbose]
 * Steps:
 *   1. build-all-maps.js     GND/GAT/RSW/minimap + models (RSM1 + RSM2) -> assets/maps/<map>/
 *   2. build-warps.js        warps.json for every map (active Renewal NPC scripts)
 *   3. build-map-data.js     entities.json per map (NPCs + monster spawns) + entity_sprites.json
 *   4. prepare-sprites.js    bundle all NPC/monster sprites -> assets/entities/
 *   5. prepare-weapons.js    bundle job/sex weapon overlay sprites -> assets/weapons/
 *   6. build-map-manifest.js assets/maps/index.json
 *   7. verify-maps.js        static validation of every map
 */

const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = __dirname;
const argv = process.argv.slice(2);
const rawIdx = argv.indexOf('--raw');
const RAW = rawIdx >= 0 && argv[rawIdx + 1] ? argv[rawIdx + 1] : 'D:/GAME/RO/tmp/grf/raw/data';
const FORCE = argv.includes('--force');
const VERBOSE = argv.includes('--verbose');

function run(script, args) {
  console.log('\n=== ' + script + ' ' + args.join(' ') + ' ===');
  execFileSync(process.execPath, [path.join(ROOT, script), ...args], { stdio: 'inherit', cwd: path.join(ROOT, '..') });
}

const mapArgs = ['--raw', RAW];
if (FORCE) mapArgs.push('--force');
if (VERBOSE) mapArgs.push('--verbose');

run('build-all-maps.js', mapArgs);
run('build-warps.js', []);
run('build-map-data.js', [path.join(RAW, 'sprite')]);
run('prepare-sprites.js', [path.join(RAW, 'sprite', 'npc'), path.join(RAW, 'sprite')]);
run('prepare-weapons.js', [path.join(RAW, 'sprite')]);
run('build-map-manifest.js', []);
run('verify-maps.js', []);
console.log('\nALL ASSET PIPELINE STEPS COMPLETE');
