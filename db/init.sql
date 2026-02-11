CREATE TABLE IF NOT EXISTS grid_state (
    id SERIAL PRIMARY KEY,
    blocked_cells JSONB NOT NULL DEFAULT '[]',
    warehouses JSONB NOT NULL DEFAULT '[]',
    delivery_points JSONB NOT NULL DEFAULT '[]',
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS truck_state (
    truck_id INTEGER PRIMARY KEY,
    x REAL NOT NULL,
    y REAL NOT NULL,
    cargo INTEGER NOT NULL DEFAULT 0,
    max_cargo INTEGER NOT NULL DEFAULT 100,
    dest_x INTEGER,
    dest_y INTEGER,
    origin_x INTEGER,
    origin_y INTEGER,
    status VARCHAR(20) NOT NULL DEFAULT 'idle',
    path JSONB DEFAULT '[]',
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS simulation_snapshot (
    id SERIAL PRIMARY KEY,
    trucks JSONB NOT NULL,
    blocked_cells JSONB NOT NULL,
    tick INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO grid_state (blocked_cells, warehouses, delivery_points)
VALUES ('[]', '[]', '[]')
ON CONFLICT DO NOTHING;
