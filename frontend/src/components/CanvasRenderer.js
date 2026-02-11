/**
 * High-performance Canvas renderer for the logistics grid.
 * Renders 50x50 grid + 500+ entities at 60FPS using HTML5 Canvas API.
 * No DOM nodes for entities — pure pixel rendering.
 */

const COLORS = {
  background: '#0a0e17',
  building: '#151c2c',
  road: '#1e293b',
  roadLine: '#2a3a52',
  warehouse: '#f59e0b',
  warehouseGlow: 'rgba(245, 158, 11, 0.3)',
  delivery: '#a78bfa',
  deliveryGlow: 'rgba(167, 139, 250, 0.25)',
  blocked: '#ef4444',
  blockedGlow: 'rgba(239, 68, 68, 0.4)',
  truckIdle: '#64748b',
  truckDelivering: '#22d3ee',
  truckReturning: '#34d399',
  truckBlocked: '#f87171',
  truckSelected: '#fbbf24',
  pathLine: 'rgba(56, 189, 248, 0.2)',
  gridLine: '#0f172a',
};

export class CanvasRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.grid = null;
    this.trucks = [];
    this.cellSize = 0;
    this.offsetX = 0;
    this.offsetY = 0;
    this.gridSize = 50;

    // Pre-built lookup tables for fast rendering
    this._roadSet = new Set();
    this._blockedSet = new Set();
    this._warehouseSet = new Set();
    this._deliverySet = new Set();

    // Interpolation state
    this._truckPositions = new Map(); // id -> {x, y, tx, ty}
    this._animTime = 0;

    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;

    const dpr = window.devicePixelRatio || 1;
    const w = parent.clientWidth - 240; // subtract stats panel
    const h = parent.clientHeight;

    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.displayWidth = w;
    this.displayHeight = h;

    // Calculate cell size to fit grid in view with padding
    const padding = 20;
    this.cellSize = Math.floor(Math.min(
      (w - padding * 2) / this.gridSize,
      (h - padding * 2) / this.gridSize
    ));
    this.offsetX = Math.floor((w - this.cellSize * this.gridSize) / 2);
    this.offsetY = Math.floor((h - this.cellSize * this.gridSize) / 2);
  }

  setGrid(grid) {
    this.grid = grid;
    this.gridSize = grid.size;

    this._roadSet.clear();
    this._blockedSet.clear();
    this._warehouseSet.clear();
    this._deliverySet.clear();

    for (const r of grid.roads) this._roadSet.add(this._key(r.x, r.y));
    for (const b of grid.blockedCells) this._blockedSet.add(this._key(b.x, b.y));
    for (const w of grid.warehouses) this._warehouseSet.add(this._key(w.x, w.y));
    for (const d of grid.deliveryPoints) this._deliverySet.add(this._key(d.x, d.y));

    this.resize();
  }

  setTrucks(trucks) {
    // Update interpolation targets
    for (const t of trucks) {
      const existing = this._truckPositions.get(t.id);
      if (existing) {
        existing.px = existing.x;
        existing.py = existing.y;
        existing.tx = t.x;
        existing.ty = t.y;
        existing.t = 0;
        existing.status = t.status;
        existing.cargo = t.cargo;
        existing.destX = t.destX;
        existing.destY = t.destY;
        existing.path = t.path;
      } else {
        this._truckPositions.set(t.id, {
          x: t.x, y: t.y,
          px: t.x, py: t.y,
          tx: t.x, ty: t.y,
          t: 1,
          status: t.status,
          cargo: t.cargo,
          destX: t.destX,
          destY: t.destY,
          path: t.path,
        });
      }
    }
    this.trucks = trucks;
  }

  screenToGrid(sx, sy) {
    const gx = Math.floor((sx - this.offsetX) / this.cellSize);
    const gy = Math.floor((sy - this.offsetY) / this.cellSize);
    if (gx < 0 || gx >= this.gridSize || gy < 0 || gy >= this.gridSize) return null;
    return { x: gx, y: gy };
  }

  render(dt, selectedTruckId) {
    const ctx = this.ctx;
    const cs = this.cellSize;
    const ox = this.offsetX;
    const oy = this.offsetY;

    // Advance interpolation
    const interpSpeed = 0.15;
    for (const [, tp] of this._truckPositions) {
      tp.t = Math.min(1, tp.t + interpSpeed);
      tp.x = tp.px + (tp.tx - tp.px) * tp.t;
      tp.y = tp.py + (tp.ty - tp.py) * tp.t;
    }

    // Clear
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, this.displayWidth, this.displayHeight);

    if (!this.grid) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '16px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Connecting...', this.displayWidth / 2, this.displayHeight / 2);
      return;
    }

    // Draw grid background (buildings)
    ctx.fillStyle = COLORS.building;
    ctx.fillRect(ox, oy, cs * this.gridSize, cs * this.gridSize);

    // Draw roads (batch)
    ctx.fillStyle = COLORS.road;
    for (const key of this._roadSet) {
      const [x, y] = this._fromKey(key);
      ctx.fillRect(ox + x * cs, oy + y * cs, cs, cs);
    }

    // Grid lines (subtle)
    if (cs > 6) {
      ctx.strokeStyle = COLORS.gridLine;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (let i = 0; i <= this.gridSize; i++) {
        const px = ox + i * cs;
        const py = oy + i * cs;
        ctx.moveTo(px, oy);
        ctx.lineTo(px, oy + this.gridSize * cs);
        ctx.moveTo(ox, py);
        ctx.lineTo(ox + this.gridSize * cs, py);
      }
      ctx.stroke();
    }

    // Draw blocked cells with glow
    for (const key of this._blockedSet) {
      const [x, y] = this._fromKey(key);
      const px = ox + x * cs;
      const py = oy + y * cs;
      ctx.fillStyle = COLORS.blockedGlow;
      ctx.fillRect(px - 2, py - 2, cs + 4, cs + 4);
      ctx.fillStyle = COLORS.blocked;
      ctx.fillRect(px, py, cs, cs);
      // X mark
      if (cs > 6) {
        ctx.strokeStyle = '#1a0000';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + 2, py + 2);
        ctx.lineTo(px + cs - 2, py + cs - 2);
        ctx.moveTo(px + cs - 2, py + 2);
        ctx.lineTo(px + 2, py + cs - 2);
        ctx.stroke();
      }
    }

    // Draw warehouses with glow
    for (const key of this._warehouseSet) {
      const [x, y] = this._fromKey(key);
      const px = ox + x * cs;
      const py = oy + y * cs;
      ctx.fillStyle = COLORS.warehouseGlow;
      ctx.fillRect(px - 3, py - 3, cs + 6, cs + 6);
      ctx.fillStyle = COLORS.warehouse;
      ctx.fillRect(px, py, cs, cs);
      // W label
      if (cs > 8) {
        ctx.fillStyle = '#000';
        ctx.font = `bold ${Math.max(8, cs * 0.55)}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('W', px + cs / 2, py + cs / 2);
      }
    }

    // Draw delivery points
    for (const key of this._deliverySet) {
      const [x, y] = this._fromKey(key);
      const px = ox + x * cs;
      const py = oy + y * cs;
      ctx.fillStyle = COLORS.deliveryGlow;
      ctx.fillRect(px - 2, py - 2, cs + 4, cs + 4);
      ctx.fillStyle = COLORS.delivery;
      ctx.fillRect(px + 1, py + 1, cs - 2, cs - 2);
    }

    // Draw selected truck's path
    if (selectedTruckId != null) {
      const tp = this._truckPositions.get(selectedTruckId);
      if (tp && tp.path && tp.path.length > 0) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        for (let i = 0; i < tp.path.length; i++) {
          const p = tp.path[i];
          const px = ox + p.x * cs + cs / 2;
          const py = oy + p.y * cs + cs / 2;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Draw trucks
    const truckRadius = Math.max(2, cs * 0.35);
    for (const [id, tp] of this._truckPositions) {
      const px = ox + tp.x * cs + cs / 2;
      const py = oy + tp.y * cs + cs / 2;

      let color;
      switch (tp.status) {
        case 'toDelivery': color = COLORS.truckDelivering; break;
        case 'toWarehouse': color = COLORS.truckReturning; break;
        case 'blocked': color = COLORS.truckBlocked; break;
        default: color = COLORS.truckIdle;
      }

      const isSelected = id === selectedTruckId;
      if (isSelected) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.3)';
        ctx.beginPath();
        ctx.arc(px, py, truckRadius + 4, 0, Math.PI * 2);
        ctx.fill();
        color = COLORS.truckSelected;
      }

      // Truck body
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, truckRadius, 0, Math.PI * 2);
      ctx.fill();

      // Cargo indicator (darker core proportional to cargo)
      if (tp.cargo > 0 && truckRadius > 3) {
        const cargoRatio = tp.cargo / 100;
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.arc(px, py, truckRadius * cargoRatio * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw truck IDs for selected truck
    if (selectedTruckId != null) {
      const tp = this._truckPositions.get(selectedTruckId);
      if (tp) {
        const px = ox + tp.x * cs + cs / 2;
        const py = oy + tp.y * cs + cs / 2;
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`#${selectedTruckId}`, px, py - truckRadius - 4);
      }
    }
  }

  _key(x, y) {
    return y * 1000 + x;
  }

  _fromKey(key) {
    const x = key % 1000;
    const y = (key - x) / 1000;
    return [x, y];
  }
}
