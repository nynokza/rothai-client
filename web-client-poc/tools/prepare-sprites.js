'use strict';

/**
 * Bundle NPC / monster SPR+ACT sprites from a raw GRF sprite extraction.
 *
 * Usage: node tools/prepare-sprites.js [npcSpriteDir] [mobExtractDir]
 *   npcSpriteDir  : extracted "data/sprite/npc" folder (<name>.spr/.act)
 *   mobExtractDir : extracted "data/sprite" folder (contains monster subfolders + npc/)
 *   defaults      : D:/GAME/RO/tmp/grf/raw/data/sprite/npc and .../sprite
 *
 * Reads : tools/npc_identity.json (job id -> JT_* name, generated from npcidentity.lub)
 *         tools/entity_sprites.json (names to bundle, produced by build-map-data.js)
 * Writes: assets/entities/<name>.spr/.act, assets/entities/index.json, tools/entity_bundle_report.json
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'assets', 'entities');
const identity = JSON.parse(fs.readFileSync(path.join(__dirname, 'npc_identity.json'), 'utf8'));
const list = JSON.parse(fs.readFileSync(path.join(__dirname, 'entity_sprites.json'), 'utf8'));

const DEFAULT_RAW = 'D:/GAME/RO/tmp/grf/raw/data/sprite';
const npcDir = process.argv[2] || (DEFAULT_RAW + '/npc');
const mobDir = process.argv[3] || DEFAULT_RAW;

// Build one index of all .spr/.act files (lowercase basename -> paths); avoids repeated tree walks
const sprIndex = new Map(); // name -> [{ p, isNpc }]
function addIndex(dir, isNpc) {
  if (!dir || !fs.existsSync(dir)) return;
  (function walk(d) {
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of es) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (isNpc && e.name.toLowerCase() === 'npc') continue;
        walk(p);
      } else if (/\.(spr|act)$/i.test(e.name)) {
        const nm = e.name.slice(0, -4).toLowerCase();
        const ext = e.name.slice(-3).toLowerCase();
        let ent = sprIndex.get(nm);
        if (!ent) { ent = { spr: [], act: [] }; sprIndex.set(nm, ent); }
        ent[ext].push({ p, isNpc });
      }
    }
  })(dir);
}
// npcDir first (classified as npc), then mob root (skip npc subfolder)
addIndex(npcDir, true);
addIndex(mobDir, false);

// reverse: JT_NAME -> job ids
const byName = new Map();
for (const [id, jt] of Object.entries(identity)) {
  const nm = String(jt).replace(/^JT_/, '').toLowerCase();
  if (!byName.has(nm)) byName.set(nm, []);
  byName.get(nm).push(Number(id));
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const bundled = new Set();
const byJob = {};
const missing = [];
let copied = 0;

function pick(paths, preferNpc) {
  if (!paths || !paths.length) return null;
  if (preferNpc) {
    const a = paths.find(x => x.isNpc);
    if (a) return a.p;
  } else {
    const b = paths.find(x => !x.isNpc);
    if (b) return b.p;
  }
  return paths[0].p;
}

function bundle(name, kind) {
  const lower = name.toLowerCase();
  const ent = sprIndex.get(lower);
  const preferNpc = kind === 'npc';
  let spr = ent ? pick(ent.spr, preferNpc) : null;
  let act = ent ? pick(ent.act, preferNpc) : null;
  // make sure spr and act come from the same pool when possible
  if (spr && act) {
    const sIsNpc = spr.toLowerCase().includes('\\npc\\') || spr.toLowerCase().includes('/npc/');
    const cand = (preferNpc ? ent.act.find(x => x.isNpc) : ent.act.find(x => !x.isNpc)) || ent.act[0];
    if (cand) act = cand.p;
  }
  if (!spr || !act) {
    // keep previously bundled files (old 172 sprites) when raw sources are absent
    const es = path.join(OUT_DIR, lower + '.spr'), ea = path.join(OUT_DIR, lower + '.act');
    if (fs.existsSync(es) && fs.existsSync(ea)) { spr = es; act = ea; }
  }
  if (!spr || !act) {
    missing.push({ name: lower, kind });
    return;
  }
  fs.copyFileSync(spr, path.join(OUT_DIR, lower + '.spr'));
  fs.copyFileSync(act, path.join(OUT_DIR, lower + '.act'));
  bundled.add(lower);
  for (const id of (byName.get(lower) || [])) byJob[id] = lower;
  copied++;
}

for (const n of list.npcs || []) bundle(n, 'npc');
for (const n of list.mobs || []) bundle(n, 'mob');

// Extra mob id -> sprite mappings (summon/guild/event variants that reuse a base sprite via alias)
try {
  const jobMap = JSON.parse(fs.readFileSync(path.join(__dirname, 'entity_job_map.json'), 'utf8'));
  for (const [id, sprite] of Object.entries(jobMap)) {
    const nm = String(sprite).toLowerCase();
    if (bundled.has(nm)) byJob[id] = nm;
  }
} catch (_) {}

fs.writeFileSync(path.join(OUT_DIR, 'index.json'), JSON.stringify({ byJob, sprites: [...bundled].sort() }));
fs.writeFileSync(path.join(__dirname, 'entity_bundle_report.json'), JSON.stringify({
  generatedAt: new Date().toISOString(), requested: { npcs: (list.npcs || []).length, mobs: (list.mobs || []).length },
  bundled: copied, missing: missing.length, missingNames: missing.slice(0, 200), jobMappings: Object.keys(byJob).length,
}, null, 2));
console.log('bundled sprites:', copied, 'missing:', missing.length, 'job mappings:', Object.keys(byJob).length);
if (missing.length) console.log('missing sample:', missing.slice(0, 20).map(m => m.name + '(' + m.kind + ')').join(', '));
console.log('index.json size:', fs.statSync(path.join(OUT_DIR, 'index.json')).size);
