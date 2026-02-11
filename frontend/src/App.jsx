import React, { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { CanvasRenderer } from './components/CanvasRenderer.js';
import StatsPanel from './components/StatsPanel.jsx';

const SOCKET_URL = window.location.hostname === 'localhost'
  ? 'http://localhost:3001'
  : `http://${window.location.hostname}:3001`;

export default function App() {
  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const socketRef = useRef(null);
  const stateRef = useRef({ grid: null, trucks: [], tick: 0, selectedTruck: null });
  const [stats, setStats] = useState({ trucks: 0, blocked: 0, delivering: 0, returning: 0, idle: 0, blockedTrucks: 0, tick: 0, fps: 0 });
  const [connected, setConnected] = useState(false);
  const [selectedTruck, setSelectedTruck] = useState(null);

  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('fullState', (data) => {
      stateRef.current.grid = data.grid;
      stateRef.current.trucks = data.trucks;
      stateRef.current.tick = data.tick;
      if (rendererRef.current) {
        rendererRef.current.setGrid(data.grid);
        rendererRef.current.setTrucks(data.trucks);
      }
    });

    socket.on('truckUpdates', (data) => {
      const compact = data.trucks;
      const existing = stateRef.current.trucks;

      for (const ct of compact) {
        const truck = existing.find(t => t.id === ct.id);
        if (truck) {
          truck.prevX = ct.px;
          truck.prevY = ct.py;
          truck.x = ct.x;
          truck.y = ct.y;
          truck.cargo = ct.c;
          truck.status = ct.s === 'd' ? 'toDelivery' : ct.s === 'w' ? 'toWarehouse' : ct.s === 'b' ? 'blocked' : 'idle';
          truck.destX = ct.dx;
          truck.destY = ct.dy;
        }
      }
      stateRef.current.tick = data.tick;

      if (rendererRef.current) {
        rendererRef.current.setTrucks(existing);
      }
    });

    socket.on('blockUpdate', (data) => {
      if (!stateRef.current.grid) return;
      const grid = stateRef.current.grid;

      if (data.blocked) {
        grid.blockedCells.push({ x: data.x, y: data.y });
      } else {
        grid.blockedCells = grid.blockedCells.filter(b => b.x !== data.x || b.y !== data.y);
      }

      for (const at of data.affectedTrucks) {
        const truck = stateRef.current.trucks.find(t => t.id === at.id);
        if (truck) {
          truck.path = at.path;
        }
      }

      if (rendererRef.current) {
        rendererRef.current.setGrid(grid);
      }
    });

    return () => socket.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new CanvasRenderer(canvas);
    rendererRef.current = renderer;

    if (stateRef.current.grid) {
      renderer.setGrid(stateRef.current.grid);
      renderer.setTrucks(stateRef.current.trucks);
    }

    let animId;
    let lastTime = performance.now();
    let frameCount = 0;
    let fpsTime = 0;
    let currentFps = 0;

    const loop = (now) => {
      const dt = now - lastTime;
      lastTime = now;
      frameCount++;
      fpsTime += dt;

      if (fpsTime >= 1000) {
        currentFps = frameCount;
        frameCount = 0;
        fpsTime = 0;

        const trucks = stateRef.current.trucks;
        setStats({
          trucks: trucks.length,
          blocked: stateRef.current.grid?.blockedCells?.length || 0,
          delivering: trucks.filter(t => t.status === 'toDelivery').length,
          returning: trucks.filter(t => t.status === 'toWarehouse').length,
          idle: trucks.filter(t => t.status === 'idle').length,
          blockedTrucks: trucks.filter(t => t.status === 'blocked').length,
          tick: stateRef.current.tick,
          fps: currentFps,
        });
      }

      renderer.render(dt, stateRef.current.selectedTruck);
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    const handleResize = () => renderer.resize();
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const handleCanvasClick = useCallback((e) => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer || !stateRef.current.grid) return;

    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const cell = renderer.screenToGrid(mx, my);
    if (!cell) return;

    // Check if clicking on a truck
    const clickedTruck = stateRef.current.trucks.find(t =>
      Math.round(t.x) === cell.x && Math.round(t.y) === cell.y
    );

    if (clickedTruck) {
      stateRef.current.selectedTruck = clickedTruck.id;
      setSelectedTruck(clickedTruck);
      return;
    }

    // God Mode: block/unblock road
    const grid = stateRef.current.grid;
    const isRoad = grid.roads.some(r => r.x === cell.x && r.y === cell.y);
    const isWarehouse = grid.warehouses.some(w => w.x === cell.x && w.y === cell.y);
    const isDelivery = grid.deliveryPoints.some(d => d.x === cell.x && d.y === cell.y);

    if (isRoad && !isWarehouse && !isDelivery) {
      socketRef.current?.emit('blockCell', { x: cell.x, y: cell.y });
    }

    // Deselect truck
    stateRef.current.selectedTruck = null;
    setSelectedTruck(null);
  }, []);

  const handleReset = useCallback(() => {
    fetch(`${SOCKET_URL}/api/reset`, { method: 'POST' });
    stateRef.current.selectedTruck = null;
    setSelectedTruck(null);
  }, []);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#0a0e17' }}>
      <header style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '8px 20px',
        background: '#111827',
        borderBottom: '1px solid #1e293b',
        height: '48px',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <h1 style={{ fontSize: '18px', fontWeight: 700, color: '#38bdf8' }}>LogiSim-Local</h1>
          <span style={{
            fontSize: '11px',
            padding: '2px 8px',
            borderRadius: '4px',
            background: connected ? '#065f46' : '#7f1d1d',
            color: connected ? '#6ee7b7' : '#fca5a5',
          }}>
            {connected ? 'ONLINE' : 'OFFLINE'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '12px', color: '#94a3b8' }}>
            Clic en calle = bloquear/desbloquear | Clic en camion = inspeccionar
          </span>
          <button
            onClick={handleReset}
            style={{
              padding: '4px 14px',
              borderRadius: '4px',
              border: '1px solid #374151',
              background: '#1e293b',
              color: '#e2e8f0',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Reset
          </button>
        </div>
      </header>

      <div style={{ flex: 1, display: 'flex', position: 'relative', overflow: 'hidden' }}>
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          style={{ flex: 1, cursor: 'crosshair' }}
        />
        <StatsPanel stats={stats} selectedTruck={selectedTruck} />
      </div>
    </div>
  );
}
