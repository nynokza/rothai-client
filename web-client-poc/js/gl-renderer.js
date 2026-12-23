// WebGL2 terrain renderer + 3D math helpers for RO Web Client POC (Phase 1)
// - renders GND mesh with real heights, tile colors, textures and GND lightmaps
// - simple orbit camera with perspective projection and screen->ground raycast
(function (global) {
  'use strict';

  // ---------------------------------------------------------------- mat4 helpers (column-major)
  const Mat4 = {
    identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); },
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2);
      const nf = 1 / (near - far);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0,
      ]);
    },
    lookAt(eye, target, up) {
      let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
      let len = Math.hypot(zx, zy, zz) || 1;
      zx /= len; zy /= len; zz /= len;
      // x = normalize(cross(up, z))
      let xx = up[1] * zz - up[2] * zy;
      let xy = up[2] * zx - up[0] * zz;
      let xz = up[0] * zy - up[1] * zx;
      len = Math.hypot(xx, xy, xz) || 1;
      xx /= len; xy /= len; xz /= len;
      // y = cross(z, x)
      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;
      return new Float32Array([
        xx, yx, zx, 0,
        xy, yy, zy, 0,
        xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
        -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
        1,
      ]);
    },
    multiply(a, b) {
      const out = new Float32Array(16);
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          out[c * 4 + r] =
            a[0 * 4 + r] * b[c * 4 + 0] +
            a[1 * 4 + r] * b[c * 4 + 1] +
            a[2 * 4 + r] * b[c * 4 + 2] +
            a[3 * 4 + r] * b[c * 4 + 3];
        }
      }
      return out;
    },
  };

  // ---------------------------------------------------------------- Orbit camera
  class Camera3D {
    constructor() {
      this.yaw = 0.0;          // 0 = camera south of target looking north (-z)
      this.pitch = 0.68;       // elevation radians
      this.dist = 13.0;        // world units from target
      this.fov = 50 * Math.PI / 180;
      this.near = 0.3;
      this.far = 700;
      this.target = [0, 0, 0];
      this.eye = [0, 0, 0];
      this.forward = [0, 0, -1];
      this.right = [1, 0, 0];
      this.up = [0, 1, 0];
      this.viewProj = Mat4.identity();
      this.aspect = 1;
    }

    update(aspect) {
      this.aspect = aspect || this.aspect;
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      // Camera sits at target + (sin(yaw)*cos(pitch), sin(pitch), cos(yaw)*cos(pitch)) * dist
      this.eye = [
        this.target[0] + Math.sin(this.yaw) * cp * this.dist,
        this.target[1] + sp * this.dist,
        this.target[2] + Math.cos(this.yaw) * cp * this.dist,
      ];
      let fx = this.target[0] - this.eye[0];
      let fy = this.target[1] - this.eye[1];
      let fz = this.target[2] - this.eye[2];
      let fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      this.forward = [fx, fy, fz];
      // right = normalize(cross(forward, worldUp))
      let rx = -fz, ry = 0, rz = fx;
      let rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; rz /= rl;
      this.right = [rx, 0, rz];
      // up = cross(right, forward)
      const ux = 0 * fz - rz * fy;
      const uy = rz * fx - rx * fz;
      const uz = rx * fy - 0 * fx;
      this.up = [ux, uy, uz];
      const view = Mat4.lookAt(this.eye, this.target, [0, 1, 0]);
      const proj = Mat4.perspective(this.fov, this.aspect, this.near, this.far);
      this.viewProj = Mat4.multiply(proj, view);
    }

    project(wx, wy, wz, width, height) {
      const m = this.viewProj;
      const cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
      const cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
      const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
      if (cw <= 0.0001) return null;
      const ndcX = cx / cw, ndcY = cy / cw;
      const depth = (wx - this.eye[0]) * this.forward[0] + (wy - this.eye[1]) * this.forward[1] + (wz - this.eye[2]) * this.forward[2];
      const focalPx = (height * 0.5) / Math.tan(this.fov * 0.5);
      return {
        x: (ndcX * 0.5 + 0.5) * width,
        y: (1 - (ndcY * 0.5 + 0.5)) * height,
        depth,
        pxPerUnit: depth > 0.001 ? focalPx / depth : 0,
      };
    }

    // screen pixel -> ray; returns { origin, dir }
    screenRay(mx, my, width, height) {
      const ndcX = (mx / width) * 2 - 1;
      const ndcY = 1 - (my / height) * 2;
      const tanHalf = Math.tan(this.fov * 0.5);
      const rx = ndcX * this.aspect * tanHalf;
      const ry = ndcY * tanHalf;
      const dir = [
        this.forward[0] + this.right[0] * rx + this.up[0] * ry,
        this.forward[1] + this.right[1] * rx + this.up[1] * ry,
        this.forward[2] + this.right[2] * rx + this.up[2] * ry,
      ];
      const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      dir[0] /= dl; dir[1] /= dl; dir[2] /= dl;
      return { origin: this.eye.slice(), dir };
    }

    // intersect ray with horizontal plane y = planeY
    static rayPlane(ray, planeY) {
      if (Math.abs(ray.dir[1]) < 1e-5) return null;
      const t = (planeY - ray.origin[1]) / ray.dir[1];
      if (t <= 0) return null;
      return [ray.origin[0] + ray.dir[0] * t, ray.origin[2] + ray.dir[2] * t];
    }
  }

  // ---------------------------------------------------------------- Ground renderer
  const VERT_SRC = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec2 aLightUV;
layout(location=4) in vec3 aColor;
uniform mat4 uViewProj;
uniform vec3 uLightDir;
uniform vec3 uAmbient;
uniform vec3 uLightDiffuse;
out vec2 vUV;
out vec2 vLightUV;
out vec3 vColor;
out float vFogDepth;
void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
  vUV = aUV;
  vLightUV = aLightUV;
  float ndl = max(dot(normalize(aNormal), normalize(uLightDir)), 0.0);
  vec3 light = clamp(uAmbient + uLightDiffuse * ndl, 0.0, 1.0);
  vColor = aColor * light;
  vFogDepth = gl_Position.w;
}`;

  const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vLightUV;
in vec3 vColor;
in float vFogDepth;
uniform sampler2D uTex;
uniform sampler2D uLightmap;
uniform bool uUseLightmap;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
out vec4 fragColor;
void main() {
  vec4 tex = texture(uTex, vUV);
  if (floor(tex.a * 255.0 + 0.5) < 207.0) discard;
  vec3 color = tex.rgb * vColor;
  if (uUseLightmap) {
    vec4 lm = texture(uLightmap, vLightUV);
    color = color * lm.a + lm.rgb;
  }
  float fog = clamp((vFogDepth - uFogNear) / max(uFogFar - uFogNear, 0.0001), 0.0, 1.0);
  color = mix(color, uFogColor, fog * 0.55);
  fragColor = vec4(color, 1.0);
}`;

  const MODEL_VERT_SRC = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
uniform mat4 uViewProj;
uniform vec3 uLightDir;
uniform vec3 uAmbient;
uniform vec3 uLightDiffuse;
out vec2 vUV;
out vec3 vColor;
out float vFogDepth;
void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
  vUV = aUV;
  float ndl = max(dot(normalize(aNormal), normalize(uLightDir)), 0.0);
  vColor = clamp(uAmbient + uLightDiffuse * ndl, 0.0, 1.0) * 0.9 + 0.1;
  vFogDepth = gl_Position.w;
}`;

  const MODEL_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vColor;
in float vFogDepth;
uniform sampler2D uTex;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
out vec4 fragColor;
void main() {
  vec4 tx = texture(uTex, vUV);
  if (tx.a < 0.3) discard;
  if (tx.r > 0.55 && tx.b > 0.55 && tx.g < 0.4 && (tx.r + tx.b) > tx.g * 2.5) discard;
  vec3 color = tx.rgb * vColor;
  float fog = clamp((vFogDepth - uFogNear) / max(uFogFar - uFogNear, 0.0001), 0.0, 1.0);
  color = mix(color, uFogColor, fog * 0.55);
  fragColor = vec4(color, 1.0);
}`;

  const WATER_VERT_SRC = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
uniform float uTime;
uniform float uWaveHeight;
out vec3 vPos;
void main() {
  float wy = sin(uTime * 1.3 + aPos.x * 0.35) * uWaveHeight + cos(uTime * 1.1 + aPos.z * 0.3) * uWaveHeight;
  vPos = vec3(aPos.x, aPos.y + wy, aPos.z);
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;

  const WATER_FRAG_SRC = `#version 300 es
precision highp float;
in vec3 vPos;
uniform float uTime;
uniform vec3 uFogColor;
out vec4 fragColor;
void main() {
  float w1 = sin(vPos.x * 0.45 + uTime * 1.6) * 0.5 + 0.5;
  float w2 = sin(vPos.z * 0.32 - uTime * 1.1) * 0.5 + 0.5;
  float wave = 0.65 + 0.35 * sin((w1 + w2) * 6.28318);
  vec3 deep = vec3(0.06, 0.24, 0.36);
  vec3 shallow = vec3(0.38, 0.72, 0.78);
  vec3 col = mix(deep, shallow, wave * 0.55 + 0.2);
  float rim = smoothstep(0.03, 0.0, abs(fract((vPos.x + vPos.z) * 0.08 + uTime * 0.05) - 0.5));
  col += rim * 0.25;
  fragColor = vec4(col, 0.78);
}`;

  class GLGroundRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL2 is not available in this browser');
      this.gl = gl;
      this.program = this._createProgram(VERT_SRC, FRAG_SRC);
      this.uniform = {};
      for (const name of ['uViewProj', 'uLightDir', 'uAmbient', 'uLightDiffuse', 'uTex', 'uLightmap', 'uUseLightmap', 'uFogColor', 'uFogNear', 'uFogFar']) {
        this.uniform[name] = gl.getUniformLocation(this.program, name);
      }
      this.modelProgram = this._createProgram(MODEL_VERT_SRC, MODEL_FRAG_SRC);
      this.modelUniform = {};
      for (const name of ['uViewProj', 'uLightDir', 'uAmbient', 'uLightDiffuse', 'uTex', 'uFogColor', 'uFogNear', 'uFogFar']) {
        this.modelUniform[name] = gl.getUniformLocation(this.modelProgram, name);
      }
      this.waterProgram = this._createProgram(WATER_VERT_SRC, WATER_FRAG_SRC);
      this.waterUniform = {};
      for (const name of ['uViewProj', 'uTime', 'uWaveHeight', 'uFogColor']) {
        this.waterUniform[name] = gl.getUniformLocation(this.waterProgram, name);
      }
      this.groups = [];
      this.lightmap = null;
      this.textures = [];
      this.hasGround = false;
      this.modelGroups = [];
      this.modelTextures = [];
      this.modelBuffer = null;
      this.water = null;
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0.043, 0.055, 0.078, 1.0);
    }

    _createProgram(vsSrc, fsSrc) {
      const gl = this.gl;
      const compile = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          const log = gl.getShaderInfoLog(sh);
          gl.deleteShader(sh);
          throw new Error('shader compile error: ' + log);
        }
        return sh;
      };
      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog);
        gl.deleteProgram(prog);
        throw new Error('program link error: ' + log);
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return prog;
    }

    resize(width, height) {
      if (this.canvas.width !== width || this.canvas.height !== height) {
        this.canvas.width = width;
        this.canvas.height = height;
      }
      this.gl.viewport(0, 0, width, height);
    }

    _clearModels() {
      const gl = this.gl;
      if (this.modelVAO) { gl.deleteVertexArray(this.modelVAO); this.modelVAO = null; }
      if (this.modelBuffer) { gl.deleteBuffer(this.modelBuffer); this.modelBuffer = null; }
      for (const t of this.modelTextures) { if (t) gl.deleteTexture(t); }
      this.modelTextures = [];
      this.modelGroups = [];
      if (this.waterVAO) { gl.deleteVertexArray(this.waterVAO); this.waterVAO = null; }
      if (this.waterVBO) { gl.deleteBuffer(this.waterVBO); this.waterVBO = null; }
      this.water = null;
    }

    _clearGround() {
      const gl = this.gl;
      this._clearModels();
      for (const g of this.groups) {
        if (g.vao) gl.deleteVertexArray(g.vao);
        if (g.vbo) gl.deleteBuffer(g.vbo);
        if (g.ibo) gl.deleteBuffer(g.ibo);
      }
      this.groups = [];
      for (const t of this.textures) {
        if (t) gl.deleteTexture(t);
      }
      this.textures = [];
      if (this.lightmap && this.lightmap.texture) gl.deleteTexture(this.lightmap.texture);
      this.lightmap = null;
      this.hasGround = false;
    }

    _createTextureFromImage(img) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      return tex;
    }

    _buildLightmap(gnd) {
      const gl = this.gl;
      const lm = gnd.lightmap;
      if (!lm || !lm.count || !gnd.lightmapData) return null;
      const count = lm.count;
      const perCell = lm.perCell;
      const data = gnd.lightmapData;
      const countW = Math.round(Math.sqrt(count));
      const countH = Math.ceil(Math.sqrt(count));
      const width = Math.pow(2, Math.ceil(Math.log2(countW * 8)));
      const height = Math.pow(2, Math.ceil(Math.log2(countH * 8)));
      const out = new Uint8Array(width * height * 4);
      const texel = v => (v >> 4) * 17;
      for (let i = 0; i < count; i++) {
        const pos = i * 4 * perCell;
        const bx = (i % countW) * 8;
        const by = Math.floor(i / countW) * 8;
        for (let x = 0; x < 8; x++) {
          for (let y = 0; y < 8; y++) {
            const idx = ((bx + x) + (by + y) * width) * 4;
            const p = x + y * 8;
            out[idx + 0] = texel(data[pos + perCell + p * 3 + 0]);
            out[idx + 1] = texel(data[pos + perCell + p * 3 + 1]);
            out[idx + 2] = texel(data[pos + perCell + p * 3 + 2]);
            out[idx + 3] = texel(data[pos + p]);
          }
        }
      }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return { texture: tex, count, countW, countH, width, height };
    }

    setGround(gnd, imgs) {
      const gl = this.gl;
      this._clearGround();
      this.textures = imgs.map(img => this._createTextureFromImage(img));
      this.lightmap = this._buildLightmap(gnd);

      const texCount = gnd.textureNames.length;
      const FLOATS = 13; // pos3 normal3 uv2 lightUV2 color3
      const buckets = Array.from({ length: texCount }, () => ({ verts: [], indices: [], vcount: 0 }));

      const lw = this.lightmap ? this.lightmap.countW : 1;
      const lh = this.lightmap ? this.lightmap.countH : 1;
      const lWidth = this.lightmap ? this.lightmap.width : 8;
      const lHeight = this.lightmap ? this.lightmap.height : 8;
      function lightUV(i) {
        const cx = i % lw, cy = Math.floor(i / lw);
        const u1 = (((cx + 0.125) / lw) * ((lw * 8) / lWidth));
        const u2 = (((cx + 0.875) / lw) * ((lw * 8) / lWidth));
        const v1 = (((cy + 0.125) / lh) * ((lh * 8) / lHeight));
        const v2 = (((cy + 0.875) / lh) * ((lh * 8) / lHeight));
        return [u1, v1, u2, v2];
      }

      function pushVertex(arr, x, y, z, nx, ny, nz, u, v, lu, lv, r, g, b) {
        arr.push(x, y, z, nx, ny, nz, u, v, lu, lv, r, g, b);
      }

      for (let y = 0; y < gnd.height; y++) {
        for (let x = 0; x < gnd.width; x++) {
          const cell = gnd.surfaces[x + y * gnd.width];
          if (cell.tile_up < 0) continue;
          const tile = gnd.tiles[cell.tile_up];
          if (!tile || tile.texture < 0 || tile.texture >= texCount) continue;
          const bucket = buckets[tile.texture];

          const x0 = x * 2, x1 = (x + 1) * 2;
          const z0 = y * 2, z1 = (y + 1) * 2;
          const h = cell.height;
          const p0 = [x0, -h[0], z0];
          const p1 = [x1, -h[1], z0];
          const p2 = [x0, -h[2], z1];
          const p3 = [x1, -h[3], z1];
          // normal from diagonals
          const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
          const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
          let nx = ay * bz - az * by;
          let ny = az * bx - ax * bz;
          let nz = ax * by - ay * bx;
          let nl = Math.hypot(nx, ny, nz) || 1;
          nx = -nx / nl; ny = -ny / nl; nz = -nz / nl;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }

          const lm = lightUV(tile.light >= 0 && tile.light < (this.lightmap ? this.lightmap.count : 0) ? tile.light : 0);
          const cr = tile.color[2] / 255, cg = tile.color[1] / 255, cb = tile.color[0] / 255;

          const base = bucket.vcount;
          pushVertex(bucket.verts, p0[0], p0[1], p0[2], nx, ny, nz, tile.u1, tile.v1, lm[0], lm[1], cr, cg, cb);
          pushVertex(bucket.verts, p1[0], p1[1], p1[2], nx, ny, nz, tile.u2, tile.v2, lm[2], lm[1], cr, cg, cb);
          pushVertex(bucket.verts, p2[0], p2[1], p2[2], nx, ny, nz, tile.u3, tile.v3, lm[0], lm[3], cr, cg, cb);
          pushVertex(bucket.verts, p3[0], p3[1], p3[2], nx, ny, nz, tile.u4, tile.v4, lm[2], lm[3], cr, cg, cb);
          bucket.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          bucket.vcount += 4;
        }
      }

      for (let t = 0; t < texCount; t++) {
        const bucket = buckets[t];
        if (!bucket.indices.length) continue;
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(bucket.verts), gl.STATIC_DRAW);
        const stride = FLOATS * 4;
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 8 * 4);
        gl.enableVertexAttribArray(4);
        gl.vertexAttribPointer(4, 3, gl.FLOAT, false, stride, 10 * 4);
        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(bucket.indices), gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        this.groups.push({ vao, vbo, ibo, count: bucket.indices.length, textureIndex: t });
      }
      this.hasGround = true;
    }

    setModels(worldJson, arrayBuffer, imagesMap) {
      const gl = this.gl;
      this._clearModels();
      if (!worldJson || !worldJson.groups || !arrayBuffer) return;
      const data = new Float32Array(arrayBuffer);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const stride = 8 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);
      gl.bindVertexArray(null);
      this.modelBuffer = vbo;
      this.modelVAO = vao;

      for (const grp of worldJson.groups) {
        const img = imagesMap ? imagesMap[grp.texture] : null;
        if (!img) continue;
        let tex;
        try { tex = this._createTextureFromImage(img); } catch (_) { continue; }
        this.modelTextures.push(tex);
        this.modelGroups.push({ tex, vertexOffset: grp.vertexOffset, vertexCount: grp.vertexCount });
      }
      if (worldJson.water) this.setWater(worldJson.water);
    }

    setWater(water) {
      const gl = this.gl;
      const y = -water.level;
      // large water plane around the map
      const x0 = -300, x1 = 600, z0 = -300, z1 = 700;
      const verts = new Float32Array([
        x0, y, z0,
        x1, y, z0,
        x0, y, z1,
        x1, y, z0,
        x1, y, z1,
        x0, y, z1,
      ]);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      gl.bindVertexArray(null);
      this.waterVBO = vbo;
      this.waterVAO = vao;
      this.water = { level: y, waveHeight: water.waveHeight || 0.1, waveSpeed: water.waveSpeed || 1, time: 0 };
    }

    renderModels(camera) {
      if (!this.modelVAO || !this.modelGroups.length) return;
      const gl = this.gl;
      gl.useProgram(this.modelProgram);
      gl.uniformMatrix4fv(this.modelUniform.uViewProj, false, camera.viewProj);
      gl.uniform3f(this.modelUniform.uLightDir, 0.45, 0.82, 0.35);
      gl.uniform3f(this.modelUniform.uAmbient, 0.52, 0.52, 0.52);
      gl.uniform3f(this.modelUniform.uLightDiffuse, 0.62, 0.62, 0.62);
      gl.uniform3f(this.modelUniform.uFogColor, 0.07, 0.10, 0.14);
      gl.uniform1f(this.modelUniform.uFogNear, 25.0);
      gl.uniform1f(this.modelUniform.uFogFar, 95.0);
      gl.uniform1i(this.modelUniform.uTex, 0);
      gl.bindVertexArray(this.modelVAO);
      gl.activeTexture(gl.TEXTURE0);
      for (const g of this.modelGroups) {
        gl.bindTexture(gl.TEXTURE_2D, g.tex);
        gl.drawArrays(gl.TRIANGLES, g.vertexOffset, g.vertexCount);
      }
      gl.bindVertexArray(null);
    }

    renderWater(camera, timeSec) {
      if (!this.waterVAO || !this.water) return;
      const gl = this.gl;
      gl.useProgram(this.waterProgram);
      gl.uniformMatrix4fv(this.waterUniform.uViewProj, false, camera.viewProj);
      gl.uniform1f(this.waterUniform.uTime, timeSec * (this.water.waveSpeed || 1));
      gl.uniform1f(this.waterUniform.uWaveHeight, this.water.waveHeight);
      gl.uniform3f(this.waterUniform.uFogColor, 0.07, 0.10, 0.14);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(this.waterVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    render(camera, timeSec) {
      const gl = this.gl;
      gl.clearColor(0.043, 0.055, 0.078, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!this.hasGround) return;
      gl.useProgram(this.program);
      gl.uniformMatrix4fv(this.uniform.uViewProj, false, camera.viewProj);
      gl.uniform3f(this.uniform.uLightDir, 0.45, 0.82, 0.35);
      gl.uniform3f(this.uniform.uAmbient, 0.58, 0.58, 0.58);
      gl.uniform3f(this.uniform.uLightDiffuse, 0.52, 0.52, 0.52);
      gl.uniform3f(this.uniform.uFogColor, 0.07, 0.10, 0.14);
      gl.uniform1f(this.uniform.uFogNear, 25.0);
      gl.uniform1f(this.uniform.uFogFar, 95.0);
      gl.uniform1i(this.uniform.uTex, 0);
      gl.uniform1i(this.uniform.uLightmap, 1);
      gl.uniform1i(this.uniform.uUseLightmap, this.lightmap ? 1 : 0);

      gl.activeTexture(gl.TEXTURE1);
      if (this.lightmap) gl.bindTexture(gl.TEXTURE_2D, this.lightmap.texture);

      for (const g of this.groups) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.textures[g.textureIndex]);
        gl.bindVertexArray(g.vao);
        gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
      }
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      this.renderModels(camera);
      this.renderWater(camera, timeSec || 0);
    }
  }

  global.GLRenderer = { GLGroundRenderer, Camera3D, Mat4 };
})(window);
