const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { Pool } = require('pg');
const { GridManager } = require('./grid');
const { SimulationEngine } = require('./simulation');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  user: process.env.DB_USER || 'logisim',
  password: process.env.DB_PASSWORD || 'logisim_pass',
  database: process.env.DB_NAME || 'logisim',
});

const GRID_SIZE = 50;
const TRUCK_COUNT = 100;
const PERSIST_INTERVAL = 5000;

let grid = null;
let simulation = null;

async function initializeState() {
  const client = await pool.connect();
  try {
    const res = await client.query('SELECT * FROM grid_state ORDER BY id DESC LIMIT 1');
    const existing = res.rows[0];

    grid = new GridManager(GRID_SIZE);

    if (existing && existing.warehouses && existing.warehouses.length > 0) {
      grid.loadState(existing.blocked_cells, existing.warehouses, existing.delivery_points);
      console.log('Restored grid state from DB');
    } else {
      grid.generate();
      if (existing) {
        await client.query(
          'UPDATE grid_state SET warehouses = $1, delivery_points = $2, blocked_cells = $3, updated_at = NOW() WHERE id = $4',
          [JSON.stringify(grid.warehouses), JSON.stringify(grid.deliveryPoints), JSON.stringify(grid.blockedCells), existing.id]
        );
      } else {
        await client.query(
          'INSERT INTO grid_state (warehouses, delivery_points, blocked_cells) VALUES ($1, $2, $3)',
          [JSON.stringify(grid.warehouses), JSON.stringify(grid.deliveryPoints), JSON.stringify(grid.blockedCells)]
        );
      }
      console.log('Generated new grid, saved to DB');
    }

    simulation = new SimulationEngine(grid, TRUCK_COUNT);

    const truckRes = await client.query('SELECT * FROM truck_state ORDER BY truck_id');
    if (truckRes.rows.length === TRUCK_COUNT) {
      simulation.loadTrucks(truckRes.rows);
      console.log('Restored truck state from DB');
    } else {
      simulation.initTrucks();
      await persistTrucks(client);
      console.log('Initialized new truck fleet');
    }
  } finally {
    client.release();
  }
}

async function persistTrucks(client) {
  const shouldRelease = !client;
  if (!client) client = await pool.connect();
  try {
    const trucks = simulation.getTrucksData();
    await client.query('DELETE FROM truck_state');
    for (const t of trucks) {
      await client.query(
        `INSERT INTO truck_state (truck_id, x, y, cargo, max_cargo, dest_x, dest_y, origin_x, origin_y, status, path, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())`,
        [t.id, t.x, t.y, t.cargo, t.maxCargo, t.destX, t.destY, t.originX, t.originY, t.status, JSON.stringify(t.path)]
      );
    }
  } finally {
    if (shouldRelease) client.release();
  }
}

async function persistGrid() {
  const client = await pool.connect();
  try {
    await client.query(
      'UPDATE grid_state SET blocked_cells = $1, updated_at = NOW() WHERE id = (SELECT id FROM grid_state ORDER BY id DESC LIMIT 1)',
      [JSON.stringify(grid.blockedCells)]
    );
  } finally {
    client.release();
  }
}

async function saveSnapshot() {
  try {
    const trucks = simulation.getTrucksData();
    await pool.query(
      'INSERT INTO simulation_snapshot (trucks, blocked_cells, tick) VALUES ($1, $2, $3)',
      [JSON.stringify(trucks), JSON.stringify(grid.blockedCells), simulation.tickCount]
    );
    await persistTrucks();
    await persistGrid();
  } catch (err) {
    console.error('Persist error:', err.message);
  }
}

// REST endpoints
app.get('/api/state', (req, res) => {
  res.json({
    grid: {
      size: GRID_SIZE,
      warehouses: grid.warehouses,
      deliveryPoints: grid.deliveryPoints,
      blockedCells: grid.blockedCells,
      roads: grid.roads,
    },
    trucks: simulation.getTrucksData(),
    tick: simulation.tickCount,
  });
});

app.post('/api/reset', async (req, res) => {
  grid.generate();
  simulation = new SimulationEngine(grid, TRUCK_COUNT);
  simulation.initTrucks();
  await persistGrid();
  await persistTrucks();
  io.emit('fullState', {
    grid: {
      size: GRID_SIZE,
      warehouses: grid.warehouses,
      deliveryPoints: grid.deliveryPoints,
      blockedCells: grid.blockedCells,
      roads: grid.roads,
    },
    trucks: simulation.getTrucksData(),
    tick: simulation.tickCount,
  });
  res.json({ ok: true });
});

// WebSocket
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.emit('fullState', {
    grid: {
      size: GRID_SIZE,
      warehouses: grid.warehouses,
      deliveryPoints: grid.deliveryPoints,
      blockedCells: grid.blockedCells,
      roads: grid.roads,
    },
    trucks: simulation.getTrucksData(),
    tick: simulation.tickCount,
  });

  socket.on('blockCell', (data) => {
    const { x, y } = data;
    if (x < 0 || x >= GRID_SIZE || y < 0 || y >= GRID_SIZE) return;
    if (grid.isWarehouse(x, y) || grid.isDeliveryPoint(x, y)) return;

    const wasBlocked = grid.toggleBlock(x, y);
    const affectedTrucks = simulation.recalculateAffected(x, y, wasBlocked);

    io.emit('blockUpdate', {
      x, y,
      blocked: wasBlocked,
      affectedTrucks: affectedTrucks.map(t => ({
        id: t.id,
        path: t.path,
      })),
    });
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Simulation loop
const SIM_TICK_MS = 50; // 20 ticks/sec server-side
let simInterval = null;

function startSimulation() {
  simInterval = setInterval(() => {
    const updates = simulation.step();
    if (updates.length > 0 || simulation.tickCount % 4 === 0) {
      io.volatile.emit('truckUpdates', {
        trucks: simulation.getTrucksCompact(),
        tick: simulation.tickCount,
      });
    }
  }, SIM_TICK_MS);
}

// Persistence loop
setInterval(saveSnapshot, PERSIST_INTERVAL);

// Boot
const PORT = parseInt(process.env.PORT || '3001');

(async () => {
  await initializeState();
  startSimulation();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LogiSim backend running on port ${PORT}`);
    console.log(`Grid: ${GRID_SIZE}x${GRID_SIZE}, Trucks: ${TRUCK_COUNT}`);
  });
})();
