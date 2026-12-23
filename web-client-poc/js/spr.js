// SPR (.spr sprite) loader — ported from roBrowserLegacy Loaders/Sprite.js
class SPR {
  static TYPE_PAL = 0;
  static TYPE_RGBA = 1;

  constructor(buffer, paletteBuffer) {
    this.load(buffer);
    // optional external 1024-byte palette (256 × RGBA entries, e.g. hair .pal from data.grf):
    // replaces the embedded palette so indexed frames are recoloured through real palette swapping
    // (hair colours change while shared skin tones in the palette stay identical).
    if (paletteBuffer && paletteBuffer.byteLength >= 1024) {
      this.palette = new Uint8Array(paletteBuffer, 0, 1024);
    }
  }

  load(buffer) {
    this.buffer = buffer;
    const r = new Reader(buffer);
    const header = r.str(2);
    if (header !== 'SP') throw new Error('SPR: invalid header ' + header);

    this.version = r.u8() / 10 + r.u8();
    this.indexedCount = r.u16();
    this.rgbaCount = this.version > 1.1 ? r.u16() : 0;
    this.frames = new Array(this.indexedCount + this.rgbaCount);

    if (this.version < 2.1) {
      this.readIndexed(r);
    } else {
      this.readIndexedRLE(r);
    }
    this.readRGBA(r);

    // Palette = last 1024 bytes (256 * BGRA-ish, index 0 transparent)
    if (this.version > 1.0) {
      this.palette = new Uint8Array(buffer, buffer.byteLength - 1024, 1024);
    }
    this._canvases = new Array(this.frames.length);
  }

  readIndexed(r) {
    for (let i = 0; i < this.indexedCount; ++i) {
      const width = r.u16();
      const height = r.u16();
      const data = r.bytes(width * height);
      this.frames[i] = { type: SPR.TYPE_PAL, width, height, data };
    }
  }

  readIndexedRLE(r) {
    for (let i = 0; i < this.indexedCount; ++i) {
      const width = r.u16();
      const height = r.u16();
      const size = width * height;
      const data = new Uint8Array(size);
      let index = 0;
      const blockSize = r.u16();
      const end = r.tell() + blockSize;
      while (r.tell() < end && r.tell() < r.buffer.byteLength) {
        const c = r.u8();
        if (index < size) data[index++] = c;
        if (c === 0) {
          const count = r.u8();
          if (count === 0) {
            if (index < size) data[index++] = 0;
          } else {
            for (let j = 1; j < count && index < size; ++j) data[index++] = 0;
          }
        }
      }
      this.frames[i] = { type: SPR.TYPE_PAL, width, height, data };
    }
  }

  readRGBA(r) {
    const index = this.indexedCount;
    for (let i = 0; i < this.rgbaCount; ++i) {
      const width = r.i16();
      const height = r.i16();
      const data = r.bytes(Math.max(0, width * height * 4));
      this.frames[index + i] = { type: SPR.TYPE_RGBA, width, height, data };
    }
  }

  frameToCanvas(index) {
    if (this._canvases[index]) return this._canvases[index];
    const frame = this.frames[index];
    if (!frame || frame.width <= 0 || frame.height <= 0) return null;

    const canvas = document.createElement('canvas');
    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = canvas.getContext('2d');
    const imageData = ctx.createImageData(frame.width, frame.height);
    const out32 = new Uint32Array(imageData.data.buffer);
    const w = frame.width, h = frame.height;

    if (frame.type === SPR.TYPE_PAL) {
      const pal = this.palette;
      const pal32 = new Uint32Array(256);
      for (let i = 0; i < 256; ++i) {
        const r = pal[i * 4 + 0];
        const g = pal[i * 4 + 1];
        const b = pal[i * 4 + 2];
        const a = i === 0 ? 0 : 255;
        // little endian: bytes [R,G,B,A]
        pal32[i] = (a << 24) | (b << 16) | (g << 8) | r;
      }
      for (let i = 0, n = w * h; i < n; ++i) out32[i] = pal32[frame.data[i]];
    } else {
      // RGBA frames (roBrowser: flip Y + reverse byte order)
      const src = new Uint32Array(frame.data.buffer, frame.data.byteOffset, w * h);
      for (let y = 0; y < h; ++y) {
        const srcRow = y * w;
        const dstRow = (h - y - 1) * w;
        for (let x = 0; x < w; ++x) {
          const p = src[srcRow + x];
          out32[dstRow + x] =
            ((p & 0x000000ff) << 24) |
            ((p & 0x0000ff00) << 8) |
            ((p & 0x00ff0000) >> 8) |
            ((p & 0xff000000) >>> 24);
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);
    this._canvases[index] = canvas;
    return canvas;
  }
}
