'use strict';

/**
 * Bundle real job/sex weapon overlay sprites (SPR+ACT) from the raw GRF sprite extraction.
 * Raw source: data/sprite/인간족/<jobKor>/<jobKor>_<남|여>_<suffix>.spr/.act
 * Output    : assets/weapons/<jobPrefix>_<male|female>/<key>.spr/.act + assets/weapons/index.json
 *   key = numeric weapon item id (e.g. "1116") or a generic category key (dagger, sword, bow, ...)
 *
 * Usage: node tools/prepare-weapons.js [rawSpriteRoot]
 *   default rawSpriteRoot = D:/GAME/RO/tmp/grf/raw/data/sprite
 */

const fs = require('fs');
const path = require('path');
const { cp874 } = require('./prepare-models.js');

const ROOT = path.join(__dirname, '..');
const RAW_SPRITE = process.argv[2] || 'D:/GAME/RO/tmp/grf/raw/data/sprite';
const OUT_ROOT = path.join(ROOT, 'assets', 'weapons');

const eucDec = new TextDecoder('euc-kr');
const rev = new Map();
for (let b = 0; b < 256; b++) { const ch = cp874(Uint8Array.of(b)); if (ch && !rev.has(ch)) rev.set(ch, b); }
function unm(name) {
  const out = [];
  for (const ch of name) {
    const b = rev.get(ch);
    if (b === undefined) { if (ch.codePointAt(0) < 128) out.push(ch.codePointAt(0)); else return null; }
    else out.push(b);
  }
  return eucDec.decode(Uint8Array.from(out));
}

const JOB_DIRS = {
  '초보자': 'novice', '검사': 'swordman', '마법사': 'mage', '궁수': 'archer',
  '성직자': 'acolyte', '상인': 'merchant', '도둑': 'thief',
};
const SEX_DIRS = { '남': 'male', '여': 'female' };
const GENERIC_KEYS = {
  '단검': 'dagger', '검': 'sword', '양손검': '2hsword', '창': 'spear', '양손창': '2hspear',
  '도끼': 'axe', '양손도끼': '2haxe', '클럽': 'club', '롯드': 'rod', '캔디케인롯드': 'candyrod',
  '활': 'bow',
};

const hRoot = path.join(RAW_SPRITE, 'ภฮฐฃมท'); // 인간족
if (!fs.existsSync(hRoot)) { console.error('raw 인간족 sprite dir not found: ' + hRoot); process.exit(1); }
fs.mkdirSync(OUT_ROOT, { recursive: true });

const index = { generatedAt: new Date().toISOString(), jobs: {} };
let copied = 0, totalBytes = 0, skipped = 0;
const skippedNames = [];

for (const rawDir of fs.readdirSync(hRoot)) {
  const jobKor = unm(rawDir);
  const jobPrefix = JOB_DIRS[jobKor];
  if (!jobPrefix) continue;
  const dirPath = path.join(hRoot, rawDir);
  const groups = new Map(); // "<prefix>_<sex>|<key>" -> { rawBase, sex, key }
  for (const f of fs.readdirSync(dirPath)) {
    const u = unm(f);
    if (!u) continue;
    const m = new RegExp('^' + jobKor + '_(남|여)_(.+)\\.(spr|act)$').exec(u);
    if (!m) continue;
    const sexKey = SEX_DIRS[m[1]];
    const suffix = m[2];
    if (/_검광$/.test(suffix) || suffix === '스킬') { skipped++; continue; }
    let key = null;
    if (/^\d+$/.test(suffix)) key = suffix;
    else if (GENERIC_KEYS[suffix]) key = GENERIC_KEYS[suffix];
    if (!key) { skipped++; if (skippedNames.length < 30) skippedNames.push(jobPrefix + '_' + sexKey + ':' + suffix); continue; }
    const jobSex = jobPrefix + '_' + sexKey;
    const ent = groups.get(jobSex + '|' + key) || { jobSex, key, suffix, rawBase: f.slice(0, -4), rawDir: dirPath };
    groups.set(jobSex + '|' + key, ent);
  }
  for (const ent of groups.values()) {
    const outDir = path.join(OUT_ROOT, ent.jobSex);
    const srcSpr = path.join(ent.rawDir, ent.rawBase + '.spr');
    const srcAct = path.join(ent.rawDir, ent.rawBase + '.act');
    if (!fs.existsSync(srcSpr) || !fs.existsSync(srcAct)) { skipped++; continue; }
    fs.mkdirSync(outDir, { recursive: true });
    const dstSpr = path.join(outDir, ent.key + '.spr');
    const dstAct = path.join(outDir, ent.key + '.act');
    fs.copyFileSync(srcSpr, dstSpr);
    fs.copyFileSync(srcAct, dstAct);
    totalBytes += fs.statSync(dstSpr).size + fs.statSync(dstAct).size;
    copied++;
    if (!index.jobs[ent.jobSex]) index.jobs[ent.jobSex] = {};
    index.jobs[ent.jobSex][ent.key] = true;
  }
}
for (const k of Object.keys(index.jobs)) index.jobs[k] = Object.keys(index.jobs[k]).sort();
fs.writeFileSync(path.join(OUT_ROOT, 'index.json'), JSON.stringify(index));
console.log('weapon sprites copied:', copied, 'skipped:', skipped, 'MB:', (totalBytes / 1048576).toFixed(1));
for (const [k, arr] of Object.entries(index.jobs)) {
  const generic = arr.filter(x => !/^\d+$/.test(x));
  console.log('  ' + k + ': ' + arr.length + ' keys (generic: ' + generic.join(', ') + ')');
}
if (skippedNames.length) console.log('  skipped sample:', skippedNames.slice(0, 12).join(', '));
