// Minimal little-endian binary reader (ref: roBrowserLegacy Utils/BinaryReader.js)
class Reader {
  constructor(buffer) {
    this.buffer = buffer;
    this.view = new DataView(buffer);
    this.pos = 0;
  }
  seek(n) { this.pos += n; }
  tell() { return this.pos; }
  u8() { return this.view.getUint8(this.pos++); }
  i8() { return this.view.getInt8(this.pos++); }
  u16() { const v = this.view.getUint16(this.pos, true); this.pos += 2; return v; }
  i16() { const v = this.view.getInt16(this.pos, true); this.pos += 2; return v; }
  u32() { const v = this.view.getUint32(this.pos, true); this.pos += 4; return v; }
  i32() { const v = this.view.getInt32(this.pos, true); this.pos += 4; return v; }
  f32() { const v = this.view.getFloat32(this.pos, true); this.pos += 4; return v; }
  str(len) {
    const bytes = new Uint8Array(this.buffer, this.pos, len);
    this.pos += len;
    let end = bytes.indexOf(0);
    if (end === -1) end = bytes.length;
    return new TextDecoder('latin1').decode(bytes.subarray(0, end));
  }
  bytes(len) {
    const u = new Uint8Array(this.buffer, this.pos, len);
    this.pos += len;
    return u;
  }
}

function loadBinary(url) {
  return fetch(url).then(r => {
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
    return r.arrayBuffer();
  });
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('failed to load image ' + url));
    img.src = url;
  });
}
