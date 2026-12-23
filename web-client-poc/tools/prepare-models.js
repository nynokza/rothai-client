'use strict';

/**
 * Preprocess a map's RSW + RSM models + textures into compact web assets.
 * Reads  : assets/maps/<map>/<map>.rsw + <map>.gnd, raw model dir, raw texture dir
 * Writes : assets/maps/<map>/models.json, models.bin, models/tex_<n>.<ext>
 * Usage  : node tools/prepare-models.js <mapId> [--raw-model DIR] [--raw-tex DIR]
 *   defaults: mapId=izlude_b, raw-model=raw_model/data/model, raw-tex=raw_tex2/data/texture
 *   raw dirs are searched by relative path then by basename (case-insensitive), so flat
 *   folders extracted from GRF with wildcards also work.
 *
 * Also usable as a module from tools/build-all-maps.js:
 *   const { prepareMap, buildBaseIndex } = require('./prepare-models.js');
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const dec = new TextDecoder('euc-kr');
const TEX_EXT_RE = /\.(bmp|tga|jpg|jpeg|png)$/i;

function cp874(bytes) {
  const sp = { 0x80: 0x20AC, 0x85: 0x2026, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201C, 0x94: 0x201D, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0xA0: 0x00A0, 0xDB: 0xF8C1, 0xDC: 0xF8C2, 0xDD: 0xF8C3, 0xDE: 0xF8C4, 0xFC: 0xF8C5, 0xFD: 0xF8C6, 0xFE: 0xF8C7, 0xFF: 0xF8C8 };
  let s = '';
  for (const b of bytes) {
    if (sp[b]) s += String.fromCharCode(sp[b]);
    else if (b >= 0xA1 && b <= 0xFB) s += String.fromCharCode(b + 0x0D60);
    else s += String.fromCharCode(b);
  }
  return s;
}

// Normalize a basename for fuzzy matching against GrfCL-extracted filenames (non-ASCII bytes
// that GrfCL turns into '?' because CP874 has no mapping for them).
function normName(name) {
  return String(name).toLowerCase().replace(/[^\x00-\x7f]/g, '?');
}

// recursive basename index for raw dirs ({ exact, norm, dir })
function buildBaseIndex(dir) {
  const exact = new Map();
  const norm = new Map();
  if (dir && fs.existsSync(dir)) {
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else {
          const k = e.name.toLowerCase();
          if (!exact.has(k)) exact.set(k, []);
          exact.get(k).push(p);
          const nk = normName(e.name);
          if (nk !== k) {
            if (!norm.has(nk)) norm.set(nk, []);
            norm.get(nk).push(p);
          }
        }
      }
    })(dir);
  }
  return { dir: dir || '', exact, norm };
}

function resolveRaw(idx, relPath) {
  if (!idx || !idx.dir) return null;
  const rel = String(relPath || '').replace(/\//g, '\\');
  if (rel) {
    const direct = path.join(idx.dir, rel);
    try { if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct; } catch (_) {}
  }
  const base = rel.split('\\').pop().toLowerCase();
  const cands = idx.exact.get(base) || idx.norm.get(normName(base));
  return cands && cands.length ? cands[0] : null;
}

// GND texture table: header(4) version(2) width(4) height(4) zoom(4) count(4) nameLen(4) names...
function parseGndTextureNames(buf) {
  let p = 18;
  const count = buf.readUInt32LE(p); p += 4;
  const len = buf.readUInt32LE(p); p += 4;
  const decG = new TextDecoder('euc-kr');
  const out = [];
  const seen = new Set();
  for (let i = 0; i < count; i++) {
    const b = buf.subarray(p, p + len); p += len;
    let e = b.indexOf(0); if (e < 0) e = b.length;
    const raw = Buffer.from(b.subarray(0, e));
    const key = raw.toString('hex');
    if (raw.length && !seen.has(key)) { seen.add(key); out.push({ raw, name: decG.decode(raw) }); }
  }
  return out;
}

const M4 = {
  ident: () => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    return o;
  },
  translate(x, y, z) { const m = M4.ident(); m[12]=x; m[13]=y; m[14]=z; return m; },
  scale(x, y, z) { const m = M4.ident(); m[0]=x; m[5]=y; m[10]=z; return m; },
  rotAxis(angle, ax, ay, az) {
    let l = Math.hypot(ax, ay, az);
    if (!l || !angle) return M4.ident();
    ax/=l; ay/=l; az/=l;
    const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
    return new Float32Array([
      t*ax*ax + c, t*ax*ay + s*az, t*ax*az - s*ay, 0,
      t*ax*ay - s*az, t*ay*ay + c, t*ay*az + s*ax, 0,
      t*ax*az + s*ay, t*ay*az - s*ax, t*az*az + c, 0,
      0, 0, 0, 1,
    ]);
  },
  rotQuat(q) {
    let [x, y, z, w] = q;
    const l = Math.hypot(x, y, z, w) || 1;
    x/=l; y/=l; z/=l; w/=l;
    return new Float32Array([
      1-2*(y*y+z*z), 2*(x*y+z*w), 2*(x*z-y*w), 0,
      2*(x*y-z*w), 1-2*(x*x+z*z), 2*(y*z+x*w), 0,
      2*(x*z+y*w), 2*(y*z-x*w), 1-2*(x*x+y*y), 0,
      0, 0, 0, 1,
    ]);
  },
  transformPoint(m, x, y, z) {
    return [
      m[0]*x + m[4]*y + m[8]*z + m[12],
      m[1]*x + m[5]*y + m[9]*z + m[13],
      m[2]*x + m[6]*y + m[10]*z + m[14],
    ];
  },
  mat3ToMat4(a) {
    return new Float32Array([a[0],a[1],a[2],0, a[3],a[4],a[5],0, a[6],a[7],a[8],0, 0,0,0,1]);
  },
};

// ---------------------------------------------------------------- RSW
function parseRSW(buf) {
  let pos = 0;
  const s = n => { const b = buf.subarray(pos, pos+n); pos += n; let e = b.indexOf(0); if (e < 0) e = b.length; return dec.decode(b.subarray(0, e)); };
  const raw = n => { const b = Buffer.from(buf.subarray(pos, pos+n)); pos += n; let e = b.indexOf(0); if (e < 0) e = b.length; return b.subarray(0, e); };
  const u8 = () => buf[pos++];
  const i32 = () => { const v = buf.readInt32LE(pos); pos += 4; return v; };
  const f32 = () => { const v = buf.readFloatLE(pos); pos += 4; return v; };
  if (s(6) !== 'GRSW\u0002\u0001') { /* version read below */ }
  // reset because s(6) consumed; parse properly
  pos = 4;
  const major = u8(), minor = u8();
  const version = major + minor / 10;
  let buildnumber = 0;
  if (version >= 2.5) buildnumber = i32();
  if (version >= 2.2) u8();
  s(40); s(40); s(40);
  if (version >= 1.4) s(40);
  const water = { level: 0, type: 0, waveHeight: 1, waveSpeed: 2, wavePitch: 50, animSpeed: 3 };
  if (version < 2.6) {
    if (version >= 1.3) water.level = f32() / 5;
    if (version >= 1.8) { water.type = i32(); water.waveHeight = f32() / 5; water.waveSpeed = f32(); water.wavePitch = f32(); }
    if (version >= 1.9) water.animSpeed = i32();
  }
  const light = { longitude: 45, latitude: 45, diffuse: [1,1,1], ambient: [0.3,0.3,0.3], opacity: 1 };
  if (version >= 1.5) {
    light.longitude = i32(); light.latitude = i32();
    light.diffuse = [f32(), f32(), f32()];
    light.ambient = [f32(), f32(), f32()];
    if (version >= 1.7) light.opacity = f32();
  }
  if (version >= 1.6) { i32(); i32(); i32(); i32(); }
  if (version >= 2.7 && buildnumber >= 221) { const c = i32(); pos += 4 * c; }
  const count = i32();
  const models = [], lights = [], sounds = [], effects = [];
  for (let n = 0; n < count; n++) {
    const type = i32();
    if (type === 1) {
      const mName = s(40), animType = i32(), animSpeed = f32(), blockType = i32();
      // RSW >= 2.6 build 162+: one extra byte (unknown flag) after the collision/block flags
      if (version >= 2.6 && buildnumber >= 162) u8();
      // RSW >= 2.7: placement colour (int32, -1 = white) before the model filename
      if (version >= 2.7) i32();
      models.push({ name: mName, animType, animSpeed, blockType, filenameRaw: raw(80), nodename: s(80),
        position: [f32()/5, f32()/5, f32()/5], rotation: [f32(), f32(), f32()], scale: [f32()/5, f32()/5, f32()/5] });
    } else if (type === 2) {
      lights.push({ name: s(80), pos: [f32()/5, f32()/5, f32()/5], color: [i32(), i32(), i32()], range: f32() });
    } else if (type === 3) {
      sounds.push({ name: s(80), file: s(80), pos: [f32()/5, f32()/5, f32()/5], vol: f32(), width: i32(), height: i32(), range: f32(), cycle: version >= 2.0 ? f32() : 0 });
    } else if (type === 4) {
      effects.push({ name: s(80), pos: [f32()/5, f32()/5, f32()/5], id: i32(), delay: f32()*10, param: [f32(), f32(), f32(), f32()] });
    } else throw new Error('unknown RSW object type ' + type);
  }
  return { version, water, light, models, lights, sounds, effects };
}

// ---------------------------------------------------------------- RSM (legacy 1.x)
function parseRSM1(buf) {
  if (buf.subarray(0, 4).toString('latin1') !== 'GRSM') throw new Error('not legacy RSM');
  let p = 4;
  const u8 = () => buf[p++];
  const i32 = () => { const v = buf.readInt32LE(p); p += 4; return v; };
  const u16 = () => { const v = buf.readUInt16LE(p); p += 2; return v; };
  const f32 = () => { const v = buf.readFloatLE(p); p += 4; return v; };
  const sRaw = n => { const b = buf.subarray(p, p+n); p += n; let e = b.indexOf(0); if (e < 0) e = b.length; return b.subarray(0, e); };
  const major = u8(), minor = u8();
  const version = major + minor / 10;
  if (major !== 1) throw new Error('unsupported RSM major ' + major);
  const animLen = i32(), shadeType = i32();
  const alpha = version >= 1.4 ? u8() / 255 : 1;
  p += 16;
  const extraCount = i32();
  const textures = [];
  for (let i = 0; i < extraCount; i++) { const raw = Buffer.from(sRaw(40)); textures.push({ name: dec.decode(raw), raw }); }
  const mainRaw = Buffer.from(sRaw(40));
  const mainNodeName = dec.decode(mainRaw);
  textures.push({ name: mainNodeName, raw: mainRaw });
  const nodeCount = i32();
  const nodes = [];
  for (let ni = 0; ni < nodeCount; ni++) {
    const node = { name: dec.decode(sRaw(40)), parentname: dec.decode(sRaw(40)), textures: [], mat3: [], offset: [], pos: [], rotangle: 0, rotaxis: [0,0,1], scale: [1,1,1], vertices: [], tvertices: [], faces: [], rotKeyframes: [], is_only: nodeCount === 1 };
    const tc = i32();
    for (let i = 0; i < tc; i++) node.textures.push(i32());
    for (let i = 0; i < 9; i++) node.mat3.push(f32());
    for (let i = 0; i < 3; i++) node.offset.push(f32());
    node.pos = [f32(), f32(), f32()];
    node.rotangle = f32();
    node.rotaxis = [f32(), f32(), f32()];
    node.scale = [f32(), f32(), f32()];
    const vc = i32();
    for (let i = 0; i < vc; i++) node.vertices.push([f32(), f32(), f32()]);
    const tvc = i32();
    for (let i = 0; i < tvc; i++) {
      if (version >= 1.2) { u8(); u8(); u8(); u8(); }
      node.tvertices.push([f32(), f32()]);
    }
    const fc = i32();
    for (let i = 0; i < fc; i++) {
      const vertidx = [u16(), u16(), u16()];
      const tvertidx = [u16(), u16(), u16()];
      const texid = u16(); u16(); i32();
      if (version >= 1.2) i32(); // smoothGroup
      node.faces.push({ vertidx, tvertidx, texid });
    }
    const rc = i32();
    for (let i = 0; i < rc; i++) node.rotKeyframes.push({ frame: i32(), q: [f32(), f32(), f32(), f32()] });
    nodes.push(node);
  }
  if (version < 1.6) { const pc = i32(); p += pc * 20; }
  const volCount = p >= buf.length ? 0 : i32();
  return { version, animLen, shadeType, alpha, textures, nodes, mainNodeName };
}

// ---------------------------------------------------------------- RSM2 (GRSM 2.x)
// Layout follows rAthena/roBrowser's RSM2 reader (C3dModelResV2): length-prefixed strings,
// absolute 3x4 transform per node, length-prefixed faces for 2.2/2.3.
function parseRSM2(buf, minor) {
  let p = 6;
  const u8 = () => { const v = buf[p]; p += 1; return v; };
  const i32 = () => { const v = buf.readInt32LE(p); p += 4; return v; };
  const u16 = () => { const v = buf.readUInt16LE(p); p += 2; return v; };
  const f32 = () => { const v = buf.readFloatLE(p); p += 4; return v; };
  const readStr = () => {
    const len = i32();
    const b = buf.subarray(p, p + len); p += len;
    let e = b.indexOf(0); if (e < 0) e = b.length;
    const raw = Buffer.from(b.subarray(0, e));
    return { name: dec.decode(raw), raw };
  };
  const animLen = i32();
  const shadeType = i32();
  const alpha = u8() / 255;
  const frameRate = f32();
  const sharedTextures = [];
  if (minor <= 2) {
    const tc = i32();
    for (let i = 0; i < tc; i++) sharedTextures.push(readStr());
  }
  const rootCount = i32();
  const rootNames = [];
  for (let i = 0; i < rootCount; i++) rootNames.push(readStr().name);
  const nodeCount = i32();
  const textures = sharedTextures.slice();
  const texKeys = new Map();
  textures.forEach((t, i) => { if (!texKeys.has(t.raw.toString('hex'))) texKeys.set(t.raw.toString('hex'), i); });
  const addTexture = (t) => {
    const k = t.raw.toString('hex');
    if (texKeys.has(k)) return texKeys.get(k);
    const idx = textures.length;
    textures.push(t);
    texKeys.set(k, idx);
    return idx;
  };
  const nodes = [];
  for (let i = 0; i < nodeCount; i++) {
    const name = readStr().name;
    const parentname = readStr().name;
    const tc = i32();
    const nodeTex = [];
    for (let j = 0; j < tc; j++) {
      const t = minor <= 2 ? sharedTextures[i32()] : readStr();
      nodeTex.push(addTexture(t || { name: '', raw: Buffer.alloc(0) }));
    }
    const transform = [];
    for (let j = 0; j < 12; j++) transform.push(f32());
    const vc = i32();
    const vertices = [];
    for (let j = 0; j < vc; j++) vertices.push([f32(), f32(), f32()]);
    const tvc = i32();
    const tvertices = [];
    for (let j = 0; j < tvc; j++) {
      u8(); u8(); u8(); u8();
      const u = f32(), v = f32();
      tvertices.push([u, v]);
    }
    const fc = i32();
    const faces = [];
    for (let j = 0; j < fc; j++) {
      let faceLen = 24;
      if (minor >= 2) faceLen = i32();
      const vertidx = [u16(), u16(), u16()];
      const tvertidx = [u16(), u16(), u16()];
      const texid = u16(); u16();
      i32(); // twoSide
      i32(); // smoothGroup
      if (minor >= 2 && faceLen > 24) p += faceLen - 24;
      faces.push({ vertidx, tvertidx, texid });
    }
    const sc = i32();
    p += sc * 20;
    const rc = i32();
    const rotKeyframes = [];
    for (let j = 0; j < rc; j++) { const frame = i32(); const q = [f32(), f32(), f32(), f32()]; rotKeyframes.push({ frame, q }); }
    const pc = i32();
    p += pc * 20;
    if (minor === 3) {
      const ua = i32();
      for (let j = 0; j < ua; j++) {
        i32(); // slot
        const typeCount = i32();
        for (let k = 0; k < typeCount; k++) { i32(); const keyCount = i32(); p += keyCount * 8; }
      }
    }
    nodes.push({
      name, parentname, textures: nodeTex, vertices, tvertices, faces,
      transform, rotKeyframes,
      is_only: nodeCount === 1,
      mat3: [1, 0, 0, 0, 1, 0, 0, 0, 1], offset: [0, 0, 0], pos: [0, 0, 0],
      rotangle: 0, rotaxis: [0, 0, 1], scale: [1, 1, 1],
    });
  }
  return { version: 2 + minor / 10, animLen, shadeType, alpha, frameRate, textures, nodes, mainNodeName: rootNames[0] || '' };
}

function parseRSM(buf) {
  if (buf.subarray(0, 4).toString('latin1') !== 'GRSM') throw new Error('not GRSM');
  const major = buf[4], minor = buf[5];
  if (major === 1) return parseRSM1(buf);
  if (major === 2) return parseRSM2(buf, minor);
  throw new Error('unsupported RSM major ' + major);
}

// ---------------------------------------------------------------- model transforms
function buildModel(rsm) {
  const nodes = rsm.nodes;
  const isRsm2 = rsm.version >= 2;
  function computeNodeMatrix(node, parentMatrix, visiting) {
    if (node.matrix) return node.matrix;
    if (visiting.has(node)) return M4.ident();
    visiting.add(node);
    let m = parentMatrix;
    if (node.rotKeyframes.length) {
      m = M4.mul(m, M4.rotQuat(node.rotKeyframes[0].q));
      m = M4.mul(m, M4.translate(node.pos[0], node.pos[1], node.pos[2]));
    } else {
      m = M4.mul(m, M4.translate(node.pos[0], node.pos[1], node.pos[2]));
      m = M4.mul(m, M4.rotAxis(node.rotangle, node.rotaxis[0], node.rotaxis[1], node.rotaxis[2]));
    }
    m = M4.mul(m, M4.scale(node.scale[0], node.scale[1], node.scale[2]));
    node.matrix = m;
    for (const child of nodes) {
      if (child === node) continue;
      if (child.parentname === node.name && child.name !== node.parentname) computeNodeMatrix(child, m, visiting);
    }
    visiting.delete(node);
    return m;
  }
  let main;
  if (isRsm2) {
    // RSM2 nodes carry an absolute 3x4 transform (column-major 3x4 as in roBrowser Model.js)
    for (const n of nodes) {
      const t = n.transform || [1,0,0, 0,1,0, 0,0,1, 0,0,0];
      n.matrix = new Float32Array([
        t[0], t[1], t[2], 0,
        t[3], t[4], t[5], 0,
        t[6], t[7], t[8], 0,
        t[9], t[10], t[11], 1,
      ]);
    }
    main = nodes.find(n => n.name === rsm.mainNodeName) || nodes[0];
  } else {
    main = nodes.find(n => n.name === rsm.mainNodeName) || nodes[0];
    computeNodeMatrix(main, M4.ident(), new Set());
    for (const n of nodes) if (!n.matrix) computeNodeMatrix(n, M4.ident(), new Set());
  }

  function nodeFullMatrix(n) {
    if (isRsm2) return n.matrix;
    let m = n.matrix;
    if (!n.is_only) m = M4.mul(m, M4.translate(n.offset[0], n.offset[1], n.offset[2]));
    m = M4.mul(m, M4.mat3ToMat4(n.mat3));
    return m;
  }
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const n of nodes) {
    const m = nodeFullMatrix(n);
    for (const v of n.vertices) {
      const t = M4.transformPoint(m, v[0], v[1], v[2]);
      for (let k = 0; k < 3; k++) { if (t[k] < min[k]) min[k] = t[k]; if (t[k] > max[k]) max[k] = t[k]; }
    }
  }
  if (!Number.isFinite(min[0])) { min[0] = min[1] = min[2] = 0; max[0] = max[1] = max[2] = 0; }
  const center = [(min[0]+max[0])/2, (min[1]+max[1])/2, (min[2]+max[2])/2];
  const normBase = M4.translate(-center[0], -max[1], -center[2]);
  const flipY = M4.scale(1, -1, 1);
  for (const n of nodes) {
    n.fullMatrix = M4.mul(flipY, M4.mul(normBase, nodeFullMatrix(n)));
  }
  return { rsm, min, max, center, nodes };
}

// ---------------------------------------------------------------- main per-map processor
function prepareMap(mapId, opts) {
  opts = opts || {};
  const assetsRoot = opts.assetsRoot || path.join(ROOT, 'assets');
  const mapDir = opts.mapDir || path.join(assetsRoot, 'maps', mapId);
  const RSW_PATH = opts.rswPath || path.join(mapDir, mapId + '.rsw');
  const GND_PATH = opts.gndPath || path.join(mapDir, mapId + '.gnd');
  const RAW_MODEL = opts.rawModel || path.join(ROOT, 'raw_model', 'data', 'model');
  const RAW_TEX = opts.rawTex || path.join(ROOT, 'raw_tex2', 'data', 'texture');
  const OUT_DIR = path.join(mapDir, 'models');
  const modelIndex = opts.modelIndex || buildBaseIndex(RAW_MODEL);
  const texIndex = opts.texIndex || buildBaseIndex(RAW_TEX);
  const log = opts.log || console.log;
  const res = { map: mapId, warnings: [] };
  const dbg = process.env.PREP_DEBUG ? ((t, label) => { const now = Date.now(); console.log('  [dbg] ' + label + ' ' + (now - t) + 'ms'); return now; }) : null;
  let dt = Date.now();

  const rsw = parseRSW(fs.readFileSync(RSW_PATH));
  if (dbg) dt = dbg(dt, 'parseRSW');
  const gndBuf = fs.readFileSync(GND_PATH);
  if (gndBuf.toString('latin1', 0, 4) !== 'GRGN') throw new Error('invalid GND header');
  const gndW = gndBuf.readUInt32LE(6), gndH = gndBuf.readUInt32LE(10);
  res.rswVersion = rsw.version;
  res.rswModels = rsw.models.length;
  res.ground = [gndW, gndH];
  res.water = rsw.water;

  const modelFiles = new Map();
  for (const m of rsw.models) {
    const key = m.filenameRaw.toString('hex');
    if (!modelFiles.has(key)) {
      const rel = cp874(m.filenameRaw);
      const disk = resolveRaw(modelIndex, rel);
      modelFiles.set(key, { path: disk, exists: !!disk, name: dec.decode(m.filenameRaw) });
    }
  }
  res.uniqueModels = modelFiles.size;
  let missingModels = 0;
  const parsedModels = new Map();
  let parseErrors = 0;
  const parseErrorSamples = [];
  for (const [k, info] of modelFiles) {
    if (!info.exists) { missingModels++; continue; }
    try {
      const rsm = parseRSM(fs.readFileSync(info.path));
      parsedModels.set(k, buildModel(rsm));
    } catch (e) {
      parseErrors++;
      if (parseErrorSamples.length < 5) parseErrorSamples.push((info.name || '?') + ': ' + e.message);
    }
  }
  res.missingModels = missingModels;
  res.parseErrors = parseErrors;
  if (parseErrorSamples.length) res.warnings.push('model parse: ' + parseErrorSamples.join(' | '));
  if (dbg) dt = dbg(dt, 'parseRSM x' + parsedModels.size + ' (uniq=' + modelFiles.size + ')');

  const groups = new Map();
  let totalVerts = 0, skipped = 0;
  for (const m of rsw.models) {
    const key = m.filenameRaw.toString('hex');
    const built = parsedModels.get(key);
    if (!built) { skipped++; continue; }
    let inst = M4.translate(m.position[0] + gndW, -m.position[1], m.position[2] + gndH);
    inst = M4.mul(inst, M4.rotAxis(-m.rotation[2] * Math.PI / 180, 0, 0, 1));
    inst = M4.mul(inst, M4.rotAxis(-m.rotation[0] * Math.PI / 180, 1, 0, 0));
    inst = M4.mul(inst, M4.rotAxis(m.rotation[1] * Math.PI / 180, 0, 1, 0));
    inst = M4.mul(inst, M4.scale(m.scale[0], m.scale[1], m.scale[2]));
    for (const n of built.nodes) {
      const full = M4.mul(inst, n.fullMatrix);
      const verts = n.vertices;
      for (const f of n.faces) {
        if (f.texid < 0 || f.texid >= n.textures.length) continue;
        const texIdx = n.textures[f.texid];
        if (texIdx < 0 || texIdx >= built.rsm.textures.length) continue;
        const texEntry = built.rsm.textures[texIdx];
        if (!texEntry || !TEX_EXT_RE.test(texEntry.name)) continue; // placeholder material names like "Box01" are not files
        const texKey = texEntry.raw.toString('hex');
        let grp = groups.get(texKey);
        if (!grp) { grp = { name: texEntry.name, raw: texEntry.raw, verts: [] }; groups.set(texKey, grp); }
        const P = [], U = [];
        let valid = true;
        for (let k = 0; k < 3; k++) {
          const vi = f.vertidx[k], ti = f.tvertidx[k];
          if (vi < 0 || vi >= verts.length || ti < 0 || ti >= n.tvertices.length) { valid = false; break; }
          P.push(M4.transformPoint(full, verts[vi][0], verts[vi][1], verts[vi][2]));
          U.push(n.tvertices[ti]);
        }
        if (!valid) continue;
        const ax = P[1][0]-P[0][0], ay = P[1][1]-P[0][1], az = P[1][2]-P[0][2];
        const bx = P[2][0]-P[0][0], by = P[2][1]-P[0][1], bz = P[2][2]-P[0][2];
        let nx = ay*bz - az*by, ny = az*bx - ax*bz, nz = ax*by - ay*bx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx/=nl; ny/=nl; nz/=nl;
        for (let k = 0; k < 3; k++) {
          grp.verts.push(P[k][0], P[k][1], P[k][2], nx, ny, nz, U[k][0], U[k][1]);
          totalVerts++;
        }
      }
    }
  }
  res.bakedVerts = totalVerts;
  res.skippedInstances = skipped;
  if (dbg) dt = dbg(dt, 'bake x' + rsw.models.length);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  // remove stale model textures from older builds
  if (opts.cleanModels) {
    for (const f of fs.readdirSync(OUT_DIR)) { try { fs.unlinkSync(path.join(OUT_DIR, f)); } catch (_) {} }
  }
  const texGroups = [...groups.values()];
  const groupsOut = [];
  const missingTex = [];
  const binParts = [];
  let floatOffset = 0;
  let texIdxOut = 0;
  for (const grp of texGroups) {
    const ext = path.extname(grp.name).toLowerCase() || '.bmp';
    const destName = 'tex_' + texIdxOut + ext;
    const fileUrl = 'models/' + destName;
    const rel = cp874(grp.raw).replace(/\//g, '\\');
    const src = resolveRaw(texIndex, rel);
    if (src) { try { fs.copyFileSync(src, path.join(OUT_DIR, destName)); } catch (_) {} }
    else missingTex.push(grp.name);
    groupsOut.push({ texture: fileUrl, vertexOffset: floatOffset / 8, vertexCount: grp.verts.length / 8 });
    binParts.push(grp.verts);
    floatOffset += grp.verts.length;
    texIdxOut++;
  }

  // ground textures: copy in GND texture table order as tex0.bmp, tex1.bmp, ...
  const gndTexNames = parseGndTextureNames(gndBuf);
  let missingGroundTex = 0;
  gndTexNames.forEach((t, i) => {
    const src = resolveRaw(texIndex, cp874(t.raw).replace(/\//g, '\\'));
    if (src) { try { fs.copyFileSync(src, path.join(mapDir, 'tex' + i + '.bmp')); } catch (_) {} }
    else { missingGroundTex++; if (res.warnings.length < 6) res.warnings.push('ground tex: ' + t.name); }
  });
  res.groundTextures = gndTexNames.length;
  res.missingGroundTex = missingGroundTex;
  res.missingTex = missingTex.length;

  const bin = new Float32Array(floatOffset);
  let off = 0;
  for (const part of binParts) { bin.set(part, off); off += part.length; }
  fs.mkdirSync(mapDir, { recursive: true });
  fs.writeFileSync(path.join(mapDir, 'models.bin'), Buffer.from(bin.buffer));
  fs.writeFileSync(path.join(mapDir, 'models.json'), JSON.stringify({
    map: mapId, ground: { width: gndW, height: gndH }, water: rsw.water, light: rsw.light, groups: groupsOut,
  }));
  res.groups = groupsOut.length;
  res.modelBytes = bin.byteLength;
  if (dbg) dt = dbg(dt, 'copy tex + write');
  if (missingTex.length && res.warnings.length < 6) res.warnings.push('missing model tex: ' + missingTex.slice(0, 5).join(' | '));
  if (opts.verbose) {
    log('PREP ' + mapId + ' rsw=' + rsw.models.length + ' uniq=' + modelFiles.size + ' parsed=' + parsedModels.size +
      ' missingModel=' + missingModels + ' parseErr=' + parseErrors + ' groups=' + groupsOut.length +
      ' verts=' + totalVerts + ' texMiss=' + missingTex.length + ' gndTexMiss=' + missingGroundTex);
  }
  return res;
}

module.exports = { prepareMap, buildBaseIndex, resolveRaw, parseRSW, parseRSM, parseRSM1, parseRSM2, buildModel, cp874, normName, parseGndTextureNames };

// ---------------------------------------------------------------- CLI
if (require.main === module) {
  const argv = process.argv.slice(2);
  function argValue(flag, fallback) {
    const i = argv.indexOf(flag);
    return (i >= 0 && argv[i + 1]) ? argv[i + 1] : fallback;
  }
  const MAP_ID = (argv[0] && !argv[0].startsWith('--')) ? argv[0] : 'izlude_b';
  const RAW_MODEL = path.resolve(argValue('--raw-model', path.join(ROOT, 'raw_model', 'data', 'model')));
  const RAW_TEX = path.resolve(argValue('--raw-tex', path.join(ROOT, 'raw_tex2', 'data', 'texture')));
  console.log('map=' + MAP_ID + ' rawModel=' + RAW_MODEL + ' rawTex=' + RAW_TEX);
  try {
    const res = prepareMap(MAP_ID, { rawModel: RAW_MODEL, rawTex: RAW_TEX, verbose: true, cleanModels: true });
    console.log('WROTE models.bin=' + res.modelBytes + 'B groups=' + res.groups + ' missingTex=' + res.missingTex + ' missingGroundTex=' + res.missingGroundTex);
    if (res.warnings.length) console.log('warnings:', res.warnings.join(' ; '));
  } catch (e) {
    console.error('prepare-models failed:', e && e.stack ? e.stack : e);
    process.exitCode = 1;
  }
}
