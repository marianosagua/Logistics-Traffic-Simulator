/**
 * A* pathfinding with binary heap priority queue for performance.
 * Handles 50x50 grid with blocked cells efficiently.
 */

class MinHeap {
  constructor() {
    this.data = [];
  }

  push(item) {
    this.data.push(item);
    this._bubbleUp(this.data.length - 1);
  }

  pop() {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0) {
      this.data[0] = last;
      this._sinkDown(0);
    }
    return top;
  }

  get size() {
    return this.data.length;
  }

  _bubbleUp(i) {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.data[i].f < this.data[parent].f) {
        [this.data[i], this.data[parent]] = [this.data[parent], this.data[i]];
        i = parent;
      } else break;
    }
  }

  _sinkDown(i) {
    const n = this.data.length;
    while (true) {
      let smallest = i;
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      if (l < n && this.data[l].f < this.data[smallest].f) smallest = l;
      if (r < n && this.data[r].f < this.data[smallest].f) smallest = r;
      if (smallest !== i) {
        [this.data[i], this.data[smallest]] = [this.data[smallest], this.data[i]];
        i = smallest;
      } else break;
    }
  }
}

/**
 * A* search on the grid.
 * @param {GridManager} grid
 * @param {number} sx start x
 * @param {number} sy start y
 * @param {number} ex end x
 * @param {number} ey end y
 * @returns {Array<{x,y}>|null} path from start to end, or null if unreachable
 */
function astar(grid, sx, sy, ex, ey) {
  if (sx === ex && sy === ey) return [{ x: sx, y: sy }];
  if (!grid.isWalkable(ex, ey)) return null;

  const size = grid.size;
  const key = (x, y) => y * size + x;

  const gScore = new Float32Array(size * size).fill(Infinity);
  const cameFrom = new Int32Array(size * size).fill(-1);
  const closed = new Uint8Array(size * size);

  const startKey = key(sx, sy);
  gScore[startKey] = 0;

  const heap = new MinHeap();
  heap.push({ x: sx, y: sy, f: heuristic(sx, sy, ex, ey) });

  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];

  while (heap.size > 0) {
    const curr = heap.pop();
    const ck = key(curr.x, curr.y);

    if (curr.x === ex && curr.y === ey) {
      return reconstructPath(cameFrom, size, sx, sy, ex, ey);
    }

    if (closed[ck]) continue;
    closed[ck] = 1;

    for (const [dx, dy] of dirs) {
      const nx = curr.x + dx;
      const ny = curr.y + dy;

      if (!grid.isWalkable(nx, ny)) continue;

      const nk = key(nx, ny);
      if (closed[nk]) continue;

      const tentG = gScore[ck] + 1;
      if (tentG < gScore[nk]) {
        gScore[nk] = tentG;
        cameFrom[nk] = ck;
        const f = tentG + heuristic(nx, ny, ex, ey);
        heap.push({ x: nx, y: ny, f });
      }
    }
  }

  return null; // no path
}

function heuristic(x1, y1, x2, y2) {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2);
}

function reconstructPath(cameFrom, size, sx, sy, ex, ey) {
  const path = [];
  let ck = ey * size + ex;
  const startKey = sy * size + sx;

  while (ck !== startKey) {
    const x = ck % size;
    const y = (ck - x) / size;
    path.push({ x, y });
    ck = cameFrom[ck];
    if (ck === -1) return null; // broken path
  }
  path.push({ x: sx, y: sy });
  path.reverse();
  return path;
}

module.exports = { astar };
