/**
 * GridManager: Generates and manages a 50x50 grid with roads, warehouses, and delivery points.
 * Roads form a realistic street network. Non-road cells are "buildings" (not traversable).
 */
class GridManager {
  constructor(size) {
    this.size = size;
    // Each cell: 0=building, 1=road, 2=warehouse, 3=delivery
    this.cells = new Uint8Array(size * size);
    this.warehouses = [];
    this.deliveryPoints = [];
    this.blockedCells = [];
    this.roads = [];
  }

  idx(x, y) {
    return y * this.size + x;
  }

  getCell(x, y) {
    if (x < 0 || x >= this.size || y < 0 || y >= this.size) return -1;
    return this.cells[this.idx(x, y)];
  }

  setCell(x, y, val) {
    this.cells[this.idx(x, y)] = val;
  }

  isRoad(x, y) {
    const c = this.getCell(x, y);
    return c === 1 || c === 2 || c === 3;
  }

  isWarehouse(x, y) {
    return this.warehouses.some(w => w.x === x && w.y === y);
  }

  isDeliveryPoint(x, y) {
    return this.deliveryPoints.some(d => d.x === x && d.y === y);
  }

  isBlocked(x, y) {
    return this.blockedCells.some(b => b.x === x && b.y === y);
  }

  isWalkable(x, y) {
    if (x < 0 || x >= this.size || y < 0 || y >= this.size) return false;
    if (this.isBlocked(x, y)) return false;
    return this.isRoad(x, y);
  }

  toggleBlock(x, y) {
    const existingIdx = this.blockedCells.findIndex(b => b.x === x && b.y === y);
    if (existingIdx >= 0) {
      this.blockedCells.splice(existingIdx, 1);
      return false; // unblocked
    } else {
      this.blockedCells.push({ x, y });
      return true; // blocked
    }
  }

  generate() {
    this.cells.fill(0);
    this.warehouses = [];
    this.deliveryPoints = [];
    this.blockedCells = [];
    this.roads = [];

    // Create main grid roads every 4-5 cells
    const hRoads = [];
    const vRoads = [];

    // Horizontal roads
    for (let y = 2; y < this.size; y += 4) {
      hRoads.push(y);
      for (let x = 0; x < this.size; x++) {
        this.setCell(x, y, 1);
      }
    }

    // Vertical roads
    for (let x = 2; x < this.size; x += 4) {
      vRoads.push(x);
      for (let y = 0; y < this.size; y++) {
        this.setCell(x, y, 1);
      }
    }

    // Add some connecting roads for variety
    const rng = this._seededRng(42);
    for (let i = 0; i < 20; i++) {
      const isHoriz = rng() > 0.5;
      if (isHoriz) {
        const y = Math.floor(rng() * this.size);
        const xStart = Math.floor(rng() * (this.size - 10));
        for (let x = xStart; x < xStart + 8 + Math.floor(rng() * 10); x++) {
          if (x >= 0 && x < this.size) this.setCell(x, y, 1);
        }
      } else {
        const x = Math.floor(rng() * this.size);
        const yStart = Math.floor(rng() * (this.size - 10));
        for (let y = yStart; y < yStart + 8 + Math.floor(rng() * 10); y++) {
          if (y >= 0 && y < this.size) this.setCell(x, y, 1);
        }
      }
    }

    // Collect road list
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (this.getCell(x, y) === 1) {
          this.roads.push({ x, y });
        }
      }
    }

    // Place warehouses at intersections
    const intersections = [];
    for (const h of hRoads) {
      for (const v of vRoads) {
        intersections.push({ x: v, y: h });
      }
    }

    // Pick 8 warehouses spread around the grid
    const warehouseCount = 8;
    const shuffled = this._shuffle(intersections, rng);
    for (let i = 0; i < Math.min(warehouseCount, shuffled.length); i++) {
      const pos = shuffled[i];
      this.setCell(pos.x, pos.y, 2);
      this.warehouses.push({ x: pos.x, y: pos.y, id: i });
    }

    // Place 30 delivery points on roads (not on warehouses)
    const deliveryCount = 30;
    const roadCells = this.roads.filter(
      r => !this.warehouses.some(w => w.x === r.x && w.y === r.y)
    );
    const shuffledRoads = this._shuffle(roadCells, rng);
    for (let i = 0; i < Math.min(deliveryCount, shuffledRoads.length); i++) {
      const pos = shuffledRoads[i];
      this.setCell(pos.x, pos.y, 3);
      this.deliveryPoints.push({ x: pos.x, y: pos.y, id: i });
    }
  }

  loadState(blocked, warehouses, deliveryPoints) {
    this.blockedCells = blocked || [];
    this.warehouses = warehouses || [];
    this.deliveryPoints = deliveryPoints || [];

    // Rebuild cells from warehouses/delivery/roads
    this.cells.fill(0);
    this.roads = [];

    // Regenerate road pattern (deterministic)
    for (let y = 2; y < this.size; y += 4) {
      for (let x = 0; x < this.size; x++) {
        this.setCell(x, y, 1);
      }
    }
    for (let x = 2; x < this.size; x += 4) {
      for (let y = 0; y < this.size; y++) {
        this.setCell(x, y, 1);
      }
    }

    const rng = this._seededRng(42);
    for (let i = 0; i < 20; i++) {
      const isHoriz = rng() > 0.5;
      if (isHoriz) {
        const y = Math.floor(rng() * this.size);
        const xStart = Math.floor(rng() * (this.size - 10));
        for (let x = xStart; x < xStart + 8 + Math.floor(rng() * 10); x++) {
          if (x >= 0 && x < this.size) this.setCell(x, y, 1);
        }
      } else {
        const x = Math.floor(rng() * this.size);
        const yStart = Math.floor(rng() * (this.size - 10));
        for (let y = yStart; y < yStart + 8 + Math.floor(rng() * 10); y++) {
          if (y >= 0 && y < this.size) this.setCell(x, y, 1);
        }
      }
    }

    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (this.getCell(x, y) === 1) this.roads.push({ x, y });
      }
    }

    for (const w of this.warehouses) this.setCell(w.x, w.y, 2);
    for (const d of this.deliveryPoints) this.setCell(d.x, d.y, 3);
  }

  getNeighbors(x, y) {
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    const result = [];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (this.isWalkable(nx, ny)) {
        result.push({ x: nx, y: ny });
      }
    }
    return result;
  }

  _seededRng(seed) {
    let s = seed;
    return () => {
      s = (s * 1664525 + 1013904223) & 0xFFFFFFFF;
      return (s >>> 0) / 0xFFFFFFFF;
    };
  }

  _shuffle(arr, rng) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

module.exports = { GridManager };
