import React, { useMemo, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { fmtDate, fmtRelative, includesText, initials } from '../lib/format';
import { Badge, EmptyState, PageHeader, SearchInput } from '../components/ui';

const MODULE_TONE = {
  AUTH: 'tone-5',
  VENTAS: 'tone-1',
  CFDI: 'tone-0',
  PRODUCTOS: 'tone-2',
  CLIENTES: 'tone-3',
  PROVEEDORES: 'tone-4',
  EMPLEADOS: 'tone-3',
  CATALOGOS: 'tone-5'
};

export default function BitacoraView({ bitacora }) {
  const [mod, setMod] = useState('all');
  const [search, setSearch] = useState('');

  const modulos = useMemo(() => [...new Set(bitacora.map((b) => b.modulo))].sort(), [bitacora]);
  const rows = bitacora.filter(
    (b) =>
      (mod === 'all' || b.modulo === mod) &&
      (includesText(b.accion, search) || includesText(b.empleado_nombre, search) || includesText(b.usuario, search))
  );

  return (
    <>
      <PageHeader title="Bitácora" subtitle="Registro de auditoría de las últimas 100 operaciones." />

      <div className="card">
        <div className="toolbar" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar acción o empleado…" />
          <div className="chips">
            <button className={`chip ${mod === 'all' ? 'on' : ''}`} onClick={() => setMod('all')}>Todos</button>
            {modulos.map((m) => (
              <button key={m} className={`chip ${mod === m ? 'on' : ''}`} onClick={() => setMod(m)}>
                {m.charAt(0) + m.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={ScrollText} title="Sin registros" text="No hay operaciones que coincidan." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cuándo</th>
                  <th>Empleado</th>
                  <th>Módulo</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id_bitacora}>
                    <td className="log-time" title={fmtDate(b.fecha_hora)}>
                      <div className="cell-main">{fmtRelative(b.fecha_hora)}</div>
                      <div className="cell-sub">{fmtDate(b.fecha_hora)}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
                        <span className="avatar tone-1" style={{ width: 28, height: 28, fontSize: '0.68rem' }}>
                          {initials(b.empleado_nombre || '?')}
                        </span>
                        <div>
                          <div>{b.empleado_nombre || '—'}</div>
                          <div className="cell-sub mono">{b.usuario}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Badge className={`badge-tone ${MODULE_TONE[b.modulo] || 'tone-1'}`}>{b.modulo}</Badge>
                    </td>
                    <td className="text-2">{b.accion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
