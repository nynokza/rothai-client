// GAT (.gat altitude / walkability) loader — ported from roBrowserLegacy Loaders/Altitude.js
class GAT {
  static TYPE_NONE = 1 << 0;
  static TYPE_WALKABLE = 1 << 1;
  static TYPE_WATER = 1 << 2;
  static TYPE_SNIPABLE = 1 << 3;

  static TYPE_TABLE = {
    0: 1 << 1 | 1 << 3, // walkable + snipable
    1: 1 << 0,          // none
    2: 1 << 1 | 1 << 3,
    3: 1 << 1 | 1 << 3 | 1 << 2, // water
    4: 1 << 1 | 1 << 3,
    5: 1 << 3,          // snipable only (not walkable)
    6: 1 << 1 | 1 << 3,
    [-1]: 1 << 0,
    [0x80000000]: 1 << 1 | 1 << 3,
    [0x80000001]: 1 << 0,
    [0x80000002]: 1 << 1 | 1 << 3,
    [0x80000003]: 1 << 1 | 1 << 3 | 1 << 2,
    [0x80000004]: 1 << 0,
    [0x80000005]: 1 << 1 | 1 << 3,
    [0x80000006]: 1 << 1 | 1 << 3,
    [0x80000007]: 1 << 0,
    [0x80000008]: 1 << 0,
    [0x80000009]: 1 << 0
  };

  constructor(buffer) {
    this.load(buffer);
  }

  load(buffer) {
    const r = new Reader(buffer);
    const header = r.str(4);
    if (header !== 'GRAT') throw new Error('GAT: invalid header ' + header);
    this.version = r.u8() + r.u8() / 10;
    this.width = r.u32();
    this.height = r.u32();

    const n = this.width * this.height;
    this.heights = new Float32Array(n * 4);
    this.walkable = new Uint8Array(n);

    for (let i = 0; i < n; ++i) {
      this.heights[i * 4 + 0] = r.f32() * 0.2;
      this.heights[i * 4 + 1] = r.f32() * 0.2;
      this.heights[i * 4 + 2] = r.f32() * 0.2;
      this.heights[i * 4 + 3] = r.f32() * 0.2;
      const type = r.u32();
      const flags = GAT.TYPE_TABLE[type] || GAT.TYPE_TABLE[0];
      this.walkable[i] = (flags & GAT.TYPE_WALKABLE) ? 1 : 0;
    }
  }

  idx(x, y) {
    return x + y * this.width;
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  isWalkable(x, y) {
    return this.inBounds(x, y) && this.walkable[this.idx(x, y)] === 1;
  }

  // world coordinates (1 unit = 1 GAT cell) -> cell index
  worldToCell(wx, wy) {
    return [Math.floor(wx), Math.floor(wy)];
  }

  cellCenter(cx, cy) {
    return [cx + 0.5, cy + 0.5];
  }

  // nearest walkable cell around (cx, cy), search radius grows in rings
  nearestWalkable(cx, cy, maxRadius = 15) {
    if (this.isWalkable(cx, cy)) return [cx, cy];
    for (let rad = 1; rad <= maxRadius; ++rad) {
      let best = null, bestD = Infinity;
      for (let dy = -rad; dy <= rad; ++dy) {
        for (let dx = -rad; dx <= rad; ++dx) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const x = cx + dx, y = cy + dy;
          if (!this.isWalkable(x, y)) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = [x, y]; }
        }
      }
      if (best) return best;
    }
    return null;
  }
}

// A* pathfinding on GAT walkable grid (8 directions, no corner cutting)
function findPathGAT(gat, sx, sy, tx, ty, maxNodes = 120000, rawCells = false) {
  if (!gat.isWalkable(sx, sy) || !gat.isWalkable(tx, ty)) return null;
  if (sx === tx && sy === ty) return rawCells ? [] : [[tx + 0.5, ty + 0.5]];

  const W = gat.width, H = gat.height, N = W * H;
  const walk = gat.walkable;
  const gScore = new Float32Array(N).fill(Infinity);
  const fScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);

  const start = sx + sy * W;
  const goal = tx + ty * W;

  const heap = [];
  function heapPush(idx) {
    heap.push(idx);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fScore[heap[p]] <= fScore[heap[i]]) break;
      const t = heap[p]; heap[p] = heap[i]; heap[i] = t;
      i = p;
    }
  }
  function heapPop() {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let l = i * 2 + 1, r = l + 1, m = i;
        if (l < heap.length && fScore[heap[l]] < fScore[heap[m]]) m = l;
        if (r < heap.length && fScore[heap[r]] < fScore[heap[m]]) m = r;
        if (m === i) break;
        const t = heap[m]; heap[m] = heap[i]; heap[i] = t;
        i = m;
      }
    }
    return top;
  }
  function heuristic(x, y) {
    const dx = Math.abs(x - tx), dy = Math.abs(y - ty);
    return (Math.max(dx, dy) + 0.4142 * Math.min(dx, dy));
  }

  gScore[start] = 0;
  fScore[start] = heuristic(sx, sy);
  heapPush(start);

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]
  ];

  let expanded = 0, found = false;
  while (heap.length && expanded < maxNodes) {
    const cur = heapPop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) { found = true; break; }
    expanded++;

    const cx = cur % W, cy = (cur / W) | 0;
    for (let k = 0; k < 8; ++k) {
      const dx = dirs[k][0], dy = dirs[k][1], cost = dirs[k][2];
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = nx + ny * W;
      if (!walk[ni] || closed[ni]) continue;
      if (dx && dy) {
        // avoid cutting corners
        if (!walk[cx + dx + cy * W] || !walk[cx + (cy + dy) * W]) continue;
      }
      const ng = gScore[cur] + cost;
      if (ng < gScore[ni]) {
        gScore[ni] = ng;
        fScore[ni] = ng + heuristic(nx, ny);
        came[ni] = cur;
        heapPush(ni);
      }
    }
  }
  if (!found) return null;

  const cells = [];
  let cur = goal;
  while (cur !== -1) {
    cells.push(cur);
    if (cur === start) break;
    cur = came[cur];
  }
  cells.reverse();
  // raw cell path (excluding start cell): [[cx,cy], ...] -> goal cell last
  if (rawCells) return cells.slice(1).map(i => [ i % W, (i / W) | 0 ]);

  // convert to world cells (skip start cell center, we start from the player's current position)
  let pts = cells.slice(1).map(i => [ (i % W) + 0.5, ((i / W) | 0) + 0.5 ]);
  if (!pts.length) pts = [[tx + 0.5, ty + 0.5]];

  // simple smoothing: keep only furthest visible waypoint (line of walkable cells)
  if (pts.length > 2) {
    const smoothed = [];
    let anchorX = sx, anchorY = sy, idx = 0;
    while (idx < pts.length) {
      let furthest = idx;
      for (let j = pts.length - 1; j > idx; --j) {
        if (lineWalkable(gat, anchorX, anchorY, pts[j][0] - 0.5, pts[j][1] - 0.5)) {
          furthest = j;
          break;
        }
      }
      smoothed.push(pts[furthest]);
      anchorX = Math.floor(pts[furthest][0]);
      anchorY = Math.floor(pts[furthest][1]);
      idx = furthest + 1;
    }
    pts = smoothed;
  }
  return pts;
}

function lineWalkable(gat, x0, y0, x1, y1) {
  let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  let guard = 0;
  while (guard++ < 2000) {
    if (!gat.isWalkable(x, y)) return false;
    if (x === x1 && y === y1) return true;
    const e2 = err * 2;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return false;
}

// BFS up to `budget` walkable steps from (sx,sy); returns the reachable cell closest to (tx,ty).
// Used to clamp long clicks / minimap clicks to the server's max_walk_path without sending an unwalkable target.
function findBudgetedTarget(gat, sx, sy, tx, ty, budget = 15) {
  const W = gat.width, H = gat.height, walk = gat.walkable;
  if (!gat.isWalkable(sx, sy)) return [sx, sy];
  const seen = new Set([sx + sy * W]);
  let frontier = [[sx, sy]];
  let best = [sx, sy], bestD = Math.hypot(tx - sx, ty - sy);
  for (let step = 1; step <= budget && frontier.length; step++) {
    const next = [];
    for (const [cx, cy] of frontier) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || !walk[nx + ny * W]) continue;
          if (dx && dy && (!walk[cx + dx + cy * W] || !walk[cx + (cy + dy) * W])) continue;
          const k = nx + ny * W;
          if (seen.has(k)) continue;
          seen.add(k);
          next.push([nx, ny]);
          const d = Math.hypot(tx - nx, ty - ny);
          if (d < bestD) { bestD = d; best = [nx, ny]; }
        }
      }
    }
    frontier = next;
  }
  return best;
}
