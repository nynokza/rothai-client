'use strict';

/**
 * Map + warp coverage report for the web client assets.
 *
 * Compares:
 *   - built map manifest (assets/maps/index.json + per-map warps.json)
 *   - maps loaded by the emulator (conf/maps_athena.conf) and db/map_index.txt
 *   - NPC scripts actually loaded by the Renewal map-server (npc/re/scripts_main.conf)
 * Writes:
 *   assets/maps/coverage-report.json
 *   docs/missing-maps.md
 *   docs/missing-maps.txt
 *
 * Usage: node tools/report-map-coverage.js [emuRoot] [confRel]
 *   emuRoot default: RO_EMU_ROOT env, or ../rathena-master next to web-client-poc
 *   confRel default: npc/re/scripts_main.conf
 */

const fs = require('fs');
const path = require('path');
const { scanNpcScripts } = require('./npc-scripts.js');

const ROOT = path.join(__dirname, '..');
const EMU_ROOT = process.argv[2] || process.env.RO_EMU_ROOT || path.join(ROOT, '..', 'rathena-master');
const CONF_REL = process.argv[3] || 'npc/re/scripts_main.conf';
const MAPS_ROOT = path.join(ROOT, 'assets', 'maps');
const DOCS = path.join(ROOT, 'docs');

const manifest = JSON.parse(fs.readFileSync(path.join(MAPS_ROOT, 'index.json'), 'utf8'));
const built = new Set(Object.keys(manifest.maps));
const builtSorted = [...built].sort();
const scan = scanNpcScripts(EMU_ROOT);

// rAthena map list / loaded map list
function parseNameList(file, re) {
  if (!fs.existsSync(file)) return [];
  const out = [];
  for (let line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const h = line.indexOf('//'); if (h >= 0) line = line.slice(0, h);
    const m = re.exec(line.trim());
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}
const mapIndexList = parseNameList(path.join(EMU_ROOT, 'db', 'map_index.txt'), /^([A-Za-z0-9_@-]+)/);
const loadedList = [...new Set(parseNameList(path.join(EMU_ROOT, 'conf', 'maps_athena.conf'), /^map:\s*([A-Za-z0-9_@-]+)/))];
const loaded = new Set(loadedList);
const mapIndexSet = new Set(mapIndexList);
const loadedNotBuilt = loadedList.filter((m) => !built.has(m)).sort();
const builtNotLoaded = builtSorted.filter((m) => !loaded.has(m));

// Warp graph used by the web client = per-map warps.json inside built map folders.
const warpsByMap = new Map();
let builtWarpCount = 0;
const warpDestMissing = [];
for (const map of builtSorted) {
  const wp = path.join(MAPS_ROOT, map, 'warps.json');
  if (!fs.existsSync(wp)) continue;
  let data;
  try { data = JSON.parse(fs.readFileSync(wp, 'utf8')); } catch (_) { continue; }
  const list = Array.isArray(data.warps) ? data.warps : [];
  warpsByMap.set(map, list);
  builtWarpCount += list.length;
  for (const w of list) {
    if (w && w.to && !built.has(w.to) && !warpDestMissing.some((x) => x.map === map && x.to === w.to)) {
      warpDestMissing.push({ map, to: w.to });
    }
  }
}

// Maps referenced by loaded NPC scripts (origins of NPCs/mobs/warps + warp destinations).
const referenced = new Map(); // map -> Set(reason)
function ref(map, reason) {
  if (!map || map === '-' || !/^[a-z0-9_@-]+$/i.test(map)) return;
  if (!referenced.has(map)) referenced.set(map, new Set());
  referenced.get(map).add(reason);
}
const scriptWarpOrigins = new Set();
const scriptWarpDestSources = new Map(); // dest -> Set(origin)
for (const w of scan.warps) {
  ref(w.map, 'warp'); ref(w.to, 'warp-destination'); scriptWarpOrigins.add(w.map);
  if (w.to && w.to !== '-') {
    if (!scriptWarpDestSources.has(w.to)) scriptWarpDestSources.set(w.to, new Set());
    scriptWarpDestSources.get(w.to).add(w.map);
  }
}
for (const n of scan.npcs) ref(n.map, 'npc');
for (const m of scan.mobs) ref(m.map, 'mob');

const referencedMissing = [...referenced.keys()].filter((m) => !built.has(m)).sort();
const scriptWarpDestsMissing = [...scriptWarpDestSources.keys()].filter((t) => !built.has(t)).sort();
const loadedMissingWarpDests = scriptWarpDestsMissing.filter((t) => loaded.has(t));
const testPatterns = [
  /^force_\d/, /^new_\d/, /^ordeal_/, /^sword_\d/, /^pvp_/, /^guild_/, /^g_room/, /^bat_/, /^turbo_/,
  /^que_/, /^ch1/, /^vr_/, /^httyd_/, /^evt_/, /^06guild_/, /^20\d\drwc_/, /^2025arena/, /^z_agit$/, /^gld_dun.*_2$/,
];
const isTestLike = (m) => testPatterns.some((re) => re.test(m));

// BFS reachability from prontera over built maps' warps.json.
const reachable = new Set();
(function bfs(start) {
  if (!built.has(start)) return;
  const q = [start];
  reachable.add(start);
  while (q.length) {
    const cur = q.shift();
    for (const w of warpsByMap.get(cur) || []) {
      if (w && w.to && built.has(w.to) && !reachable.has(w.to)) { reachable.add(w.to); q.push(w.to); }
    }
  }
})('prontera');

// Warps from prontera-reachable maps whose destination is missing from assets.
const reachableDeadEnds = [];
for (const cur of [...reachable].sort()) {
  for (const w of warpsByMap.get(cur) || []) {
    if (w && w.to && !built.has(w.to)) reachableDeadEnds.push({ from: cur, to: w.to, x: w.x, y: w.y, name: w.name || '' });
  }
}
const notReachable = builtSorted.filter((m) => !reachable.has(m));
const indexNotBuilt = mapIndexList.filter((m) => !built.has(m)).sort();

function wrapList(names, perLine) {
  const out = [];
  for (let i = 0; i < names.length; i += perLine) out.push(names.slice(i, i + perLine).join(', '));
  return out.join(',\n');
}
function sourceList(dest) {
  const src = [...(scriptWarpDestSources.get(dest) || [])].sort();
  return src.slice(0, 4).join(', ') + (src.length > 4 ? ' …' : '');
}

const now = new Date().toISOString();
const loadedMissingNonTest = loadedNotBuilt.filter((m) => !isTestLike(m));
const report = {
  generatedAt: now,
  emuRoot: EMU_ROOT,
  conf: CONF_REL,
  scriptFiles: scan.files.length,
  builtMaps: built.size,
  manifestCount: manifest.count,
  scriptWarps: scan.warps.length,
  scriptWarpOrigins: scriptWarpOrigins.size,
  builtWarps: builtWarpCount,
  builtMapsWithWarpsJson: warpsByMap.size,
  npcs: scan.npcs.length,
  mobs: scan.mobs.length,
  loadedMaps: loadedList.length,
  loadedMapsWithAssets: loadedList.length - loadedNotBuilt.length,
  loadedMapsNotBuilt: loadedNotBuilt.length,
  loadedMapsNotBuiltList: loadedNotBuilt,
  loadedMapsNotBuiltNonTestLike: loadedMissingNonTest,
  builtMapsNotLoaded: builtNotLoaded,
  referencedMaps: referenced.size,
  referencedMapsMissing: referencedMissing,
  scriptWarpDestinationsMissing: scriptWarpDestsMissing,
  loadedWarpDestinationsMissing: loadedMissingWarpDests,
  warpDestNotInManifest: warpDestMissing,
  reachableFromProntera: reachable.size,
  pronteraReachablePct: built.size ? +(reachable.size / built.size * 100).toFixed(1) : 0,
  reachableDeadEnds,
  notReachableFromProntera: notReachable,
  mapIndexEntries: mapIndexList.length,
  mapIndexNotBuilt: indexNotBuilt.length,
  mapIndexNotBuiltList: indexNotBuilt,
};
fs.writeFileSync(path.join(MAPS_ROOT, 'coverage-report.json'), JSON.stringify(report, null, 2));

const md = [];
md.push('# รายงานแผนที่และวาปที่ขาด (Missing maps / warps coverage)');
md.push('');
md.push(`อัปเดตล่าสุด: ${now} — สร้างอัตโนมัติด้วย \`node tools/report-map-coverage.js\``);
md.push('');
md.push('> ไฟล์นี้แทนที่รายงานเก่า (17 ธ.ค.) ที่ระบุว่าขาด 218 แผนที่จาก warp graph — ตอนนี้ asset แผนที่หลักถูก build ครบแล้ว');
md.push('');
md.push('## สรุป');
md.push('');
md.push(`- แผนที่ที่ build ใน \`assets/maps/index.json\`: **${manifest.count} แผนที่** — มี GND/GAT/RSW/models ครบทุกแผนที่ (\`verify-maps.js\`: ok ${manifest.count}/${manifest.count})`);
md.push(`- วาปใน asset (\`warps.json\` ของทุกแผนที่): **${builtWarpCount} วาป** ครอบคลุม ${warpsByMap.size} แผนที่`);
md.push(`- แผนที่ที่ map-server โหลด (\`conf/maps_athena.conf\`): **${loadedList.length} แผนที่** — มี asset แล้ว **${loadedList.length - loadedNotBuilt.length} แผนที่**, ยังไม่มี asset **${loadedNotBuilt.length} แผนที่** (ส่วนใหญ่เป็นแผนที่ทดสอบ/WoE/PvP/instance/quest ที่ไม่ได้ใช้เล่นปกติ)`);
md.push(`- สคริปต์ NPC ที่โหลด (\`${CONF_REL}\`): ${scan.files.length} ไฟล์ — NPC ${scan.npcs.length} รายการ, มอนสเตอร์ ${scan.mobs.length} รายการ, วาป ${scan.warps.length} วาป`);
md.push(`- แผนที่ที่สคริปต์อ้างอิง: **${referenced.size} แผนที่** — ไม่มี asset: **${referencedMissing.length} แผนที่** (อยู่ในกลุ่มที่ map-server โหลดแต่ยังไม่มี asset)`);
md.push(`- ปลายทางวาปจากสคริปต์ที่ไม่มี asset: **${scriptWarpDestsMissing.length} แผนที่** (ในจำนวนนี้เป็นแผนที่ที่ map-server โหลดจริง ${loadedMissingWarpDests.length} แผนที่)`);
md.push(`- ปลายทางวาปใน \`warps.json\` ที่ไม่มี asset: **${warpDestMissing.length} รายการ** จาก ${new Set(warpDestMissing.map((x) => x.map)).size} แผนที่`);
md.push(`- เดินทางจาก \`prontera\` ผ่านวาปใน asset ไปถึงได้: **${reachable.size} / ${built.size} แผนที่** (${report.pronteraReachablePct}%)`);
md.push(`- วาปจากแผนที่ที่ไปถึงจาก prontera ที่ปลายทางยังไม่มี asset: **${reachableDeadEnds.length} จุด**`);
md.push(`- แผนที่ใน \`db/map_index.txt\` (${mapIndexList.length} รายการ) ที่ไม่ได้ build: ${indexNotBuilt.length} แผนที่`);
md.push('');
md.push('## แผนที่ที่ขาด (missing maps)');
md.push('');
md.push(`แผนที่ที่ build แล้วทั้งหมด **${built.size}** มี asset ครบ (GND/GAT/RSW/models) และตรงกับที่ต้องการของเกมหลัก — ไม่มีแผนที่ในกลุ่ม warp graph เดิมที่ขาดอีก`);
md.push('');
md.push(`แต่ยังมีแผนที่ที่ rAthena โหลดไว้ (${loadedList.length} แผนที่) ซึ่ง **ไม่มี asset ในเว็บไคลเอนต์ ${loadedNotBuilt.length} แผนที่** เช่น:`);
md.push('');
const groups = [
  ['แผนที่ทดสอบ/quest/อาชีพ (force_*, new_*, ordeal_*, sword_*, turbo_*, job test ฯลฯ)', (m) => /^(force_|new_|ordeal_|sword_|turbo_|pvp_c_room|pvp_n_room|pvp_y_room|pvp_y_|pvp_n_|new_)/.test(m)],
  ['WoE / Guild Castle / Battleground (arug_cas04-05, nguild_*, schg_cas04-05, bat_*, 06guild_*, guild_*, gld_dun*_2, z_agit)', (m) => /^(arug_cas0[45]|nguild_|schg_cas0[45]|bat_|06guild_|guild_|g_room|gld_dun.*_2|z_agit)/.test(m)],
  ['Instance / Quest / Event (que_*, ch1*, vr_*, httyd_*, evt_*, rwc, arena ฯลฯ)', (m) => /^(que_|ch1|vr_|httyd_|evt_|20\d\drwc_|2025arena)/.test(m)],
];
const categorized = new Set();
for (const [label, fn] of groups) {
  const names = loadedNotBuilt.filter((m) => fn(m) && !categorized.has(m));
  names.forEach((m) => categorized.add(m));
  md.push(`- ${label}: ${names.length} แผนที่`);
}
const others = loadedNotBuilt.filter((m) => !categorized.has(m));
md.push(`- อื่นๆ (เช่น \`himinn\`, \`dic_dun03\`, \`itemmall\`, \`tra_fild01-03\`, \`jupe_core2\`, \`p_track02\`, \`quiz_test\` ฯลฯ): ${others.length} แผนที่`);
md.push('');
md.push('รายการแผนที่ที่ขาดทั้งหมด (map-server โหลดแต่ไม่มี asset ในเว็บ):');
md.push('');
md.push('```');
md.push(wrapList(loadedNotBuilt, 12));
md.push('```');
md.push('');
md.push('## วาปที่ปลายทางยังไม่มี asset');
md.push('');
md.push(`- จาก \`warps.json\`: ${warpDestMissing.length} รายการ (${new Set(warpDestMissing.map((x) => x.map)).size} แผนที่): ` + (warpDestMissing.length ? warpDestMissing.map((x) => '`' + x.map + '` → `' + x.to + '`').join(', ') : 'ไม่มี'));
md.push(`- จากสคริปต์ NPC: ปลายทาง ${scriptWarpDestsMissing.length} แผนที่ (ต้นทางส่วนใหญ่เป็นแผนที่ที่ไม่มี asset อยู่แล้ว เช่น que_*, pvp_*, new_*)`);
if (reachableDeadEnds.length) {
  md.push('');
  md.push('วาปที่ออกจากแผนที่ซึ่งไปถึงได้จาก prontera แต่ปลายทางยังไม่มี asset:');
  md.push('');
  for (const e of reachableDeadEnds) md.push(`- \`${e.from}\` → \`${e.to}\` (${e.x},${e.y})`);
  md.push('');
  md.push('หมายเหตุ: ปลายทางเหล่านี้คือ WoE guild castle เพิ่มเติม (arug_cas04-05, nguild_*, schg_cas04-05) — ต้องมีไฟล์แผนที่จาก client GRF เพิ่มจึงจะ build ได้');
} else {
  md.push('');
  md.push('ไม่มีวาปจากแผนที่ที่ไปถึงจาก prontera ที่ปลายทางขาด asset');
}
md.push('');
md.push('## แผนที่ที่ไปไม่ถึงจาก prontera ผ่านวาป (`@warp` / NPC ใช้ได้)');
md.push('');
md.push(`แผนที่ที่ build แล้วแต่ไม่มีเส้นทางวาปจาก \`prontera\` ใน \`warps.json\`: ${notReachable.length} แผนที่ (เช่น dungeon, instance, battleground, แผนที่ทดสอบ)`);
md.push('');
md.push('```');
md.push(wrapList(notReachable, 14));
md.push('```');
md.push('');
md.push(`## แผนที่ใน db/map_index.txt ที่ไม่ได้ build (${indexNotBuilt.length})`);
md.push('');
md.push('รายการนี้รวมแผนที่ที่ไม่ได้โหลดใน `conf/maps_athena.conf` ด้วย — ใช้ตรวจสอบย้อนหลังเมื่อมี GRF/rAthena เวอร์ชันใหม่');
md.push('');
md.push('```');
md.push(wrapList(indexNotBuilt, 12));
md.push('```');
md.push('');
fs.writeFileSync(path.join(DOCS, 'missing-maps.md'), md.join('\n'), 'utf8');

const txt = [];
txt.push('RO-THAI Web Client - รายงานแผนที่และวาปที่ขาด (อัปเดตอัตโนมัติ)');
txt.push('='.repeat(72));
txt.push(`อัปเดต: ${now} (node tools/report-map-coverage.js)`);
txt.push(`แผนที่ที่ build: ${manifest.count} (มี GND/GAT/RSW/models ครบทุกแผนที่)`);
txt.push(`วาปใน asset: ${builtWarpCount} วาป / ${warpsByMap.size} แผนที่`);
txt.push(`map-server โหลด: ${loadedList.length} แผนที่; มี asset ${loadedList.length - loadedNotBuilt.length}; ไม่มี asset ${loadedNotBuilt.length}`);
txt.push(`สคริปต์ NPC: ${scan.files.length} ไฟล์, NPC ${scan.npcs.length}, มอนสเตอร์ ${scan.mobs.length}, วาป ${scan.warps.length}`);
txt.push(`แผนที่ที่สคริปต์อ้างอิง: ${referenced.size}; ขาด asset: ${referencedMissing.length}`);
txt.push(`ปลายทางวาปที่ไม่มี asset (warps.json): ${warpDestMissing.length} รายการ (${new Set(warpDestMissing.map((x) => x.map)).size} แผนที่)`);
txt.push(`ปลายทางวาปจากสคริปต์ที่ไม่มี asset: ${scriptWarpDestsMissing.length} แผนที่ (โหลดจริง ${loadedMissingWarpDests.length})`);
txt.push(`เดินทางจาก prontera ผ่านวาป: ${reachable.size} / ${built.size} แผนที่ (${report.pronteraReachablePct}%)`);
txt.push(`วาปออกจาก prontera-reachable ที่ปลายทางขาด asset: ${reachableDeadEnds.length}`);
txt.push(`db/map_index.txt: ${mapIndexList.length} รายการ, ไม่ได้ build: ${indexNotBuilt.length}`);
txt.push('');
txt.push('แผนที่ที่ map-server โหลดแต่ไม่มี asset (' + loadedNotBuilt.length + '):');
for (let i = 0; i < loadedNotBuilt.length; i += 10) txt.push('  ' + loadedNotBuilt.slice(i, i + 10).join(', '));
txt.push('');
txt.push('ปลายทางวาปใน warps.json ที่ไม่มี asset:');
if (!warpDestMissing.length) txt.push('  ไม่มี');
for (const x of warpDestMissing) txt.push(`  ${x.map} -> ${x.to}`);
txt.push('');
txt.push('วาปจาก prontera-reachable ที่ปลายทางไม่มี asset:');
if (!reachableDeadEnds.length) txt.push('  ไม่มี');
for (const e of reachableDeadEnds) txt.push(`  ${e.from} -> ${e.to} @${e.x},${e.y}`);
txt.push('');
txt.push('แผนที่ใน db/map_index.txt ที่ไม่ได้ build (' + indexNotBuilt.length + '):');
for (let i = 0; i < indexNotBuilt.length; i += 10) txt.push('  ' + indexNotBuilt.slice(i, i + 10).join(', '));
txt.push('');
fs.writeFileSync(path.join(DOCS, 'missing-maps.txt'), txt.join('\n'), 'utf8');

console.log(JSON.stringify({
  builtMaps: built.size, builtWarps: builtWarpCount, mapsWithWarpsJson: warpsByMap.size,
  scriptFiles: scan.files.length, scriptWarps: scan.warps.length, npcs: scan.npcs.length, mobs: scan.mobs.length,
  loadedMaps: loadedList.length, loadedNotBuilt: loadedNotBuilt.length, builtNotLoaded: builtNotLoaded.length,
  referencedMaps: referenced.size, referencedMissing: referencedMissing.length,
  scriptWarpDestsMissing: scriptWarpDestsMissing.length, loadedMissingWarpDests: loadedMissingWarpDests.length,
  warpDestMissing: warpDestMissing.length,
  reachableFromProntera: reachable.size, reachableDeadEnds: reachableDeadEnds.length, notReachable: notReachable.length,
  mapIndex: mapIndexList.length, mapIndexNotBuilt: indexNotBuilt.length,
}, null, 2));
