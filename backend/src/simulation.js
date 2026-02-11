/**
 * SimulationEngine: manages 100 trucks moving on the grid.
 * Each truck picks up cargo at a warehouse and delivers to a delivery point.
 */
const { astar } = require('./pathfinding');

class SimulationEngine {
  constructor(grid, truckCount) {
    this.grid = grid;
    this.truckCount = truckCount;
    this.trucks = [];
    this.tickCount = 0;
  }

  initTrucks() {
    this.trucks = [];
    const warehouses = this.grid.warehouses;

    for (let i = 0; i < this.truckCount; i++) {
      const wh = warehouses[i % warehouses.length];
      const truck = {
        id: i,
        x: wh.x,
        y: wh.y,
        prevX: wh.x,
        prevY: wh.y,
        cargo: 0,
        maxCargo: 80 + Math.floor(Math.random() * 40), // 80-120
        destX: null,
        destY: null,
        originX: wh.x,
        originY: wh.y,
        status: 'idle', // idle, toDelivery, toWarehouse, blocked
        path: [],
        pathIndex: 0,
        waitTicks: Math.floor(Math.random() * 20), // stagger start
      };
      this.trucks.push(truck);
    }
  }

  loadTrucks(rows) {
    this.trucks = rows.map(r => ({
      id: r.truck_id,
      x: r.x,
      y: r.y,
      prevX: r.x,
      prevY: r.y,
      cargo: r.cargo,
      maxCargo: r.max_cargo,
      destX: r.dest_x,
      destY: r.dest_y,
      originX: r.origin_x,
      originY: r.origin_y,
      status: r.status,
      path: r.path || [],
      pathIndex: 0,
      waitTicks: 0,
    }));
  }

  step() {
    this.tickCount++;
    const moved = [];

    for (const truck of this.trucks) {
      if (truck.waitTicks > 0) {
        truck.waitTicks--;
        continue;
      }

      switch (truck.status) {
        case 'idle':
          this._assignDeliveryMission(truck);
          break;
        case 'toDelivery':
        case 'toWarehouse':
          this._moveTruck(truck, moved);
          break;
        case 'blocked':
          // Try to recalculate path
          this._tryRecalculate(truck);
          break;
      }
    }

    return moved;
  }

  _assignDeliveryMission(truck) {
    const dps = this.grid.deliveryPoints;
    // Pick a random delivery point
    const dp = dps[Math.floor(Math.random() * dps.length)];

    truck.cargo = 20 + Math.floor(Math.random() * (truck.maxCargo - 20));
    truck.destX = dp.x;
    truck.destY = dp.y;

    const path = astar(this.grid, Math.round(truck.x), Math.round(truck.y), dp.x, dp.y);
    if (path && path.length > 1) {
      truck.path = path;
      truck.pathIndex = 1; // skip start position
      truck.status = 'toDelivery';
    } else {
      // No path available, wait and retry
      truck.waitTicks = 10;
    }
  }

  _assignReturnMission(truck) {
    const warehouses = this.grid.warehouses;
    // Find nearest warehouse
    let best = null;
    let bestDist = Infinity;
    const tx = Math.round(truck.x);
    const ty = Math.round(truck.y);

    for (const wh of warehouses) {
      const d = Math.abs(wh.x - tx) + Math.abs(wh.y - ty);
      if (d < bestDist) {
        bestDist = d;
        best = wh;
      }
    }

    truck.destX = best.x;
    truck.destY = best.y;
    truck.originX = best.x;
    truck.originY = best.y;
    truck.cargo = 0;

    const path = astar(this.grid, tx, ty, best.x, best.y);
    if (path && path.length > 1) {
      truck.path = path;
      truck.pathIndex = 1;
      truck.status = 'toWarehouse';
    } else {
      truck.waitTicks = 10;
      truck.status = 'idle';
    }
  }

  _moveTruck(truck, moved) {
    if (truck.pathIndex >= truck.path.length) {
      // Arrived at destination
      if (truck.status === 'toDelivery') {
        truck.x = truck.destX;
        truck.y = truck.destY;
        truck.waitTicks = 5; // unloading
        this._assignReturnMission(truck);
      } else if (truck.status === 'toWarehouse') {
        truck.x = truck.destX;
        truck.y = truck.destY;
        truck.waitTicks = 8; // loading
        truck.status = 'idle';
      }
      moved.push(truck);
      return;
    }

    const next = truck.path[truck.pathIndex];

    // Check if next cell is blocked
    if (this.grid.isBlocked(next.x, next.y)) {
      truck.status = 'blocked';
      this._tryRecalculate(truck);
      moved.push(truck);
      return;
    }

    truck.prevX = truck.x;
    truck.prevY = truck.y;
    truck.x = next.x;
    truck.y = next.y;
    truck.pathIndex++;
    moved.push(truck);
  }

  _tryRecalculate(truck) {
    const tx = Math.round(truck.x);
    const ty = Math.round(truck.y);
    const path = astar(this.grid, tx, ty, truck.destX, truck.destY);

    if (path && path.length > 1) {
      truck.path = path;
      truck.pathIndex = 1;
      truck.status = truck.cargo > 0 ? 'toDelivery' : 'toWarehouse';
    } else {
      // Completely stuck, wait and retry
      truck.waitTicks = 20;
    }
  }

  recalculateAffected(bx, by, isBlocked) {
    const affected = [];

    for (const truck of this.trucks) {
      if (truck.status !== 'toDelivery' && truck.status !== 'toWarehouse' && truck.status !== 'blocked') continue;

      // Check if the blocked/unblocked cell is in this truck's remaining path
      let needsRecalc = false;

      if (isBlocked) {
        for (let i = truck.pathIndex; i < truck.path.length; i++) {
          if (truck.path[i].x === bx && truck.path[i].y === by) {
            needsRecalc = true;
            break;
          }
        }
      } else {
        // Unblocked - recalculate blocked trucks as they might have a new route
        if (truck.status === 'blocked') {
          needsRecalc = true;
        }
      }

      if (needsRecalc) {
        const tx = Math.round(truck.x);
        const ty = Math.round(truck.y);
        const newPath = astar(this.grid, tx, ty, truck.destX, truck.destY);

        if (newPath && newPath.length > 1) {
          truck.path = newPath;
          truck.pathIndex = 1;
          if (truck.status === 'blocked') {
            truck.status = truck.cargo > 0 ? 'toDelivery' : 'toWarehouse';
          }
          affected.push(truck);
        } else {
          truck.status = 'blocked';
          affected.push(truck);
        }
      }
    }

    return affected;
  }

  getTrucksData() {
    return this.trucks.map(t => ({
      id: t.id,
      x: t.x,
      y: t.y,
      cargo: t.cargo,
      maxCargo: t.maxCargo,
      destX: t.destX,
      destY: t.destY,
      originX: t.originX,
      originY: t.originY,
      status: t.status,
      path: t.path,
    }));
  }

  getTrucksCompact() {
    return this.trucks.map(t => ({
      id: t.id,
      x: t.x,
      y: t.y,
      px: t.prevX,
      py: t.prevY,
      c: t.cargo,
      s: t.status === 'toDelivery' ? 'd' : t.status === 'toWarehouse' ? 'w' : t.status === 'blocked' ? 'b' : 'i',
      dx: t.destX,
      dy: t.destY,
    }));
  }
}

module.exports = { SimulationEngine };
