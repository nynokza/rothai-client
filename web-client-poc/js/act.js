// ACT (.act action) loader — ported from roBrowserLegacy Loaders/Action.js
class ACT {
  constructor(buffer) {
    this.load(buffer);
  }

  load(buffer) {
    const r = new Reader(buffer);
    const header = r.str(2);
    if (header !== 'AC') throw new Error('ACT: invalid header ' + header);

    this.version = r.u8() / 10 + r.u8();
    const count = r.u16();
    r.seek(10);
    this.actions = new Array(count);

    for (let i = 0; i < count; ++i) {
      const frameCount = r.u32();
      const animations = new Array(frameCount);
      for (let f = 0; f < frameCount; ++f) {
        r.seek(32); // range info
        animations[f] = this.readLayers(r);
      }
      this.actions[i] = { animations, speed: 4.0, delay: 96 };
    }

    if (this.version >= 2.1) {
      const sCount = r.i32();
      this.sounds = [];
      for (let i = 0; i < sCount; ++i) this.sounds.push(r.str(40));
      if (this.version >= 2.2) {
        for (const a of this.actions) {
          const speed = r.f32();
          a.speed = speed;
          a.delay = speed * 24;
        }
      }
    }
  }

  readLayers(r) {
    const count = r.u32();
    const layers = new Array(count);
    for (let i = 0; i < count; ++i) {
      const layer = {
        pos: [r.i32(), r.i32()],
        index: r.i32(),
        mirror: r.i32(),
        scale: [1, 1],
        color: [1, 1, 1, 1],
        angle: 0,
        sprType: 0,
        width: 0,
        height: 0
      };
      if (this.version >= 2.0) {
        layer.color = [r.u8() / 255, r.u8() / 255, r.u8() / 255, r.u8() / 255];
        layer.scale[0] = r.f32();
        layer.scale[1] = this.version <= 2.3 ? layer.scale[0] : r.f32();
        layer.angle = r.i32();
        layer.sprType = r.i32();
        if (this.version >= 2.5) {
          layer.width = r.i32();
          layer.height = r.i32();
        }
      }
      layers[i] = layer;
    }
    const sound = this.version >= 2.0 ? r.i32() : -1;
    const pos = [];
    if (this.version >= 2.3) {
      const pCount = r.i32();
      for (let i = 0; i < pCount; ++i) {
        r.seek(4);
        const x = r.i32();
        const y = r.i32();
        r.seek(4);
        pos.push({ x, y });
      }
    }
    return { layers, sound, pos };
  }
}
