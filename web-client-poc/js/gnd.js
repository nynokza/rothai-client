// GND (.gnd ground) loader — ported from roBrowserLegacy Loaders/Ground.js (MIT/GPL, Vincent Thibault)
class GND {
  constructor(buffer) {
    this.load(buffer);
  }

  load(buffer) {
    const r = new Reader(buffer);
    const header = r.str(4);
    if (header !== 'GRGN') throw new Error('GND: invalid header ' + header);

    this.version = r.u8() + r.u8() / 10;
    this.width = r.u32();
    this.height = r.u32();
    this.zoom = r.f32();

    this.parseTextures(r);
    this.parseLightmaps(r);
    this.tiles = this.parseTiles(r);
    this.surfaces = this.parseSurfaces(r);
  }

  parseTextures(r) {
    const count = r.u32();
    const length = r.u32();
    const dec = new TextDecoder('euc-kr');
    const indexes = new Array(count);
    const textures = [];
    const seen = new Map();

    for (let i = 0; i < count; ++i) {
      const bytes = r.bytes(length);
      let end = bytes.indexOf(0);
      if (end === -1) end = bytes.length;
      const name = dec.decode(bytes.subarray(0, end));
      let pos = seen.get(name);
      if (pos === undefined) {
        pos = textures.length;
        seen.set(name, pos);
        textures.push(name);
      }
      indexes[i] = pos;
    }
    this.textureNames = textures;
    this.textureIndexes = indexes;
  }

  parseLightmaps(r) {
    const count = r.i32();
    const perX = r.i32();
    const perY = r.i32();
    const sizeCell = r.i32();
    const perCell = perX * perY * sizeCell;
    const offset = r.tell();
    this.lightmap = { count, perCell, offset };
    this.lightmapData = new Uint8Array(r.buffer, offset, count * perCell * 4);
    r.seek(count * perCell * 4);
  }

  parseTiles(r) {
    const count = r.u32();
    const tiles = new Array(count);
    for (let i = 0; i < count; ++i) {
      tiles[i] = {
        u1: r.f32(), u2: r.f32(), u3: r.f32(), u4: r.f32(),
        v1: r.f32(), v2: r.f32(), v3: r.f32(), v4: r.f32(),
        texture: this.textureIndexes[r.u16()],
        light: r.u16(),
        color: [r.u8(), r.u8(), r.u8(), r.u8()]
      };
    }
    return tiles;
  }

  parseSurfaces(r) {
    const count = this.width * this.height;
    const surfaces = new Array(count);
    for (let i = 0; i < count; ++i) {
      surfaces[i] = {
        height: [r.f32() / 5, r.f32() / 5, r.f32() / 5, r.f32() / 5],
        tile_up: r.i32(),
        tile_front: r.i32(),
        tile_right: r.i32()
      };
    }
    return surfaces;
  }
}
