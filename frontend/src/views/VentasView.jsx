import React, { useMemo, useState } from 'react';
import { CircleDollarSign, FileCheck2, FileClock, FileCode2, Receipt, ReceiptText, Stamp } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtDate, fmtMoney, includesText } from '../lib/format';
import { Badge, EmptyState, PageHeader, SearchInput, Spinner, Stat } from '../components/ui';

export default function VentasView({ ventas, notify, reload, onViewXml, goPos }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(null);

  const timbradas = ventas.filter((v) => v.uuid_folio_fiscal);
  const pendientes = ventas.filter((v) => !v.uuid_folio_fiscal);
  const ingresos = ventas.reduce((s, v) => s + Number(v.total), 0);
  const hoy = new Date().toDateString();
  const ventasHoy = ventas.filter((v) => new Date(v.fecha_hora).toDateString() === hoy);

  const rows = useMemo(() => {
    const base = filter === 'timbradas' ? timbradas : filter === 'pendientes' ? pendientes : ventas;
    return base.filter(
      (v) => includesText(v.folio, search) || includesText(v.cliente_nombre, search) || includesText(v.cliente_rfc, search)
    );
  }, [ventas, filter, search]); // eslint-disable-line react-hooks/exhaustive-deps

  async function timbrar(v) {
    setBusy(v.id_venta);
    try {
      const cfdi = await apiRequest(`/ventas/${v.id_venta}/timbrar`, { method: 'POST' });
      notify('success', `CFDI de ${v.folio} timbrado · UUID ${cfdi.uuid_folio_fiscal.slice(0, 8)}…`);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Ventas y CFDI" subtitle="Historial de ventas y comprobantes fiscales emitidos." />

      <div className="stats">
        <Stat icon={CircleDollarSign} label="Ingresos totales" value={fmtMoney(ingresos)} sub={`${ventas.length} ventas registradas`} tone="tone-1" />
        <Stat icon={Receipt} label="Ventas de hoy" value={ventasHoy.length} sub={fmtMoney(ventasHoy.reduce((s, v) => s + Number(v.total), 0))} tone="tone-5" />
        <Stat icon={FileCheck2} label="CFDI timbrados" value={timbradas.length} sub={ventas.length ? `${Math.round((timbradas.length / ventas.length) * 100)}% de las ventas` : '—'} tone="tone-0" />
        <Stat icon={FileClock} label="Por timbrar" value={pendientes.length} sub={fmtMoney(pendientes.reduce((s, v) => s + Number(v.total), 0))} tone="tone-2" />
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="segmented" role="tablist">
            {[
              ['all', 'Todas', ventas.length],
              ['timbradas', 'Timbradas', timbradas.length],
              ['pendientes', 'Sin timbrar', pendientes.length]
            ].map(([id, label, n]) => (
              <button key={id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>
                {label} <span className="count">{n}</span>
              </button>
            ))}
          </div>
          <div className="grow">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar por folio, cliente o RFC…" />
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title={ventas.length ? 'Sin coincidencias' : 'Aún no hay ventas'}
            text={ventas.length ? 'Prueba con otro filtro o búsqueda.' : 'Las ventas que cobres en el punto de venta aparecerán aquí.'}
            action={!ventas.length && <button className="btn btn-primary" onClick={goPos}>Ir al punto de venta</button>}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Folio</th>
                  <th>Fecha</th>
                  <th>Cliente</th>
                  <th>Pago</th>
                  <th className="right">Total</th>
                  <th>CFDI</th>
                  <th className="right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.id_venta}>
                    <td><span className="mono cell-main">{v.folio}</span></td>
                    <td>
                      <div>{fmtDate(v.fecha_hora)}</div>
                      <div className="cell-sub">por {v.empleado_nombre}</div>
                    </td>
                    <td>
                      <div className="cell-main">{v.cliente_nombre}</div>
                      <div className="cell-sub mono">{v.cliente_rfc}</div>
                    </td>
                    <td><Badge tone="neutral">{v.metodo_pago_clave}</Badge></td>
                    <td className="right num cell-main">{fmtMoney(v.total)}</td>
                    <td>
                      {v.uuid_folio_fiscal ? (
                        <Badge tone="success" dot>Timbrado</Badge>
                      ) : (
                        <Badge tone="warning" dot>Pendiente</Badge>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        {v.uuid_folio_fiscal ? (
                          <button className="btn btn-secondary btn-sm" onClick={() => onViewXml(v.id_venta, v.folio)}>
                            <FileCode2 size={14} /> Ver XML
                          </button>
                        ) : (
                          <button className="btn btn-primary btn-sm" onClick={() => timbrar(v)} disabled={busy === v.id_venta}>
                            {busy === v.id_venta ? <Spinner size={14} /> : <Stamp size={14} />} Timbrar
                          </button>
                        )}
                      </div>
                    </td>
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
