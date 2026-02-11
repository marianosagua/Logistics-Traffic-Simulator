import React from 'react';

const statStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '4px 0',
  fontSize: '13px',
};

const labelStyle = { color: '#94a3b8' };
const valStyle = { fontWeight: 600, fontVariantNumeric: 'tabular-nums' };

const dot = (color) => ({
  display: 'inline-block',
  width: 8,
  height: 8,
  borderRadius: '50%',
  background: color,
  marginRight: 6,
});

export default function StatsPanel({ stats, selectedTruck }) {
  return (
    <div style={{
      width: 240,
      background: '#111827',
      borderLeft: '1px solid #1e293b',
      padding: '16px',
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      overflowY: 'auto',
      flexShrink: 0,
    }}>
      <h2 style={{ fontSize: '14px', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        Dashboard
      </h2>

      <Section title="Rendimiento">
        <Stat label="FPS" value={stats.fps} color={stats.fps >= 50 ? '#34d399' : stats.fps >= 30 ? '#fbbf24' : '#f87171'} />
        <Stat label="Tick" value={stats.tick} />
      </Section>

      <Section title="Flota">
        <Stat label="Total camiones" value={stats.trucks} />
        <Stat label={<><span style={dot('#22d3ee')} />Entregando</>} value={stats.delivering} />
        <Stat label={<><span style={dot('#34d399')} />Retornando</>} value={stats.returning} />
        <Stat label={<><span style={dot('#64748b')} />Inactivos</>} value={stats.idle} />
        <Stat label={<><span style={dot('#f87171')} />Bloqueados</>} value={stats.blockedTrucks} />
      </Section>

      <Section title="Mapa">
        <Stat label="Calles bloqueadas" value={stats.blocked} />
      </Section>

      {selectedTruck && (
        <Section title={`Camion #${selectedTruck.id}`}>
          <Stat label="Posicion" value={`(${Math.round(selectedTruck.x)}, ${Math.round(selectedTruck.y)})`} />
          <Stat label="Carga" value={`${selectedTruck.cargo}/${selectedTruck.maxCargo}`} />
          <Stat label="Estado" value={selectedTruck.status} />
          {selectedTruck.destX != null && (
            <Stat label="Destino" value={`(${selectedTruck.destX}, ${selectedTruck.destY})`} />
          )}
        </Section>
      )}

      <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid #1e293b' }}>
        <h3 style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: 6, textTransform: 'uppercase' }}>
          Leyenda
        </h3>
        <Legend color="#f59e0b" label="Almacen (W)" />
        <Legend color="#a78bfa" label="Punto de entrega" />
        <Legend color="#ef4444" label="Calle bloqueada" />
        <Legend color="#22d3ee" label="Camion entregando" />
        <Legend color="#34d399" label="Camion retornando" />
        <Legend color="#f87171" label="Camion bloqueado" />
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <h3 style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {title}
      </h3>
      {children}
    </div>
  );
}

function Stat({ label, value, color }) {
  return (
    <div style={statStyle}>
      <span style={labelStyle}>{label}</span>
      <span style={{ ...valStyle, color: color || '#e2e8f0' }}>{value}</span>
    </div>
  );
}

function Legend({ color, label }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '11px', color: '#94a3b8', marginBottom: 3 }}>
      <span style={{ ...dot(color), marginRight: 0 }} />
      {label}
    </div>
  );
}
