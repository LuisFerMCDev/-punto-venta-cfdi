import React, { useCallback, useEffect, useState } from 'react';
import { Ban, Banknote, CircleDollarSign, Printer, Receipt, TrendingUp } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtDate, fmtMoney } from '../lib/format';
import { EmptyState, PageHeader, Spinner, Stat } from '../components/ui';

// AAAA-MM-DD en la zona horaria de la sucursal (no la del navegador), igual que el servidor
const ymd = (d) => d.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
function rango(preset) {
  const hoy = new Date();
  const d = new Date(hoy);
  if (preset === 'ayer') {
    d.setDate(d.getDate() - 1);
    return [ymd(d), ymd(d)];
  }
  if (preset === '7d') {
    d.setDate(d.getDate() - 6);
    return [ymd(d), ymd(hoy)];
  }
  if (preset === 'mes') return [ymd(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), ymd(hoy)];
  return [ymd(hoy), ymd(hoy)];
}

function Barra({ valor, max }) {
  const pct = max > 0 ? Math.max(2, (valor / max) * 100) : 0;
  return (
    <div className="bar-track" aria-hidden="true">
      <div className="bar-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function CorteView({ empleados, user, notify, isAdmin }) {
  const [preset, setPreset] = useState('hoy');
  const [[desde, hasta], setRango] = useState(rango('hoy'));
  const [empleado, setEmpleado] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ desde, hasta, ...(empleado ? { empleado_id: empleado } : {}) });
      setData(await apiRequest(`/reportes/corte?${q}`));
    } catch (err) {
      notify('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [desde, hasta, empleado, notify]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function elegir(p) {
    setPreset(p);
    setRango(rango(p));
  }

  const t = data?.totales;
  const maxForma = Math.max(0, ...(data?.por_forma_pago || []).map((f) => f.total));
  const maxProd = Math.max(0, ...(data?.top_productos || []).map((p) => p.importe));
  const maxDia = Math.max(0, ...(data?.por_dia || []).map((d) => d.total));
  const periodo = desde === hasta ? desde : `${desde} al ${hasta}`;

  return (
    <div className="corte">
      <PageHeader
        title="Corte de caja"
        subtitle={isAdmin ? 'Resumen de ventas del periodo por forma de pago, cajero y producto.' : `Tus ventas del periodo, ${user.nombre}.`}
        actions={
          <button className="btn btn-secondary no-print" onClick={() => window.print()} disabled={!data}>
            <Printer size={16} /> Imprimir
          </button>
        }
      />

      <div className="card no-print" style={{ marginBottom: '1.25rem' }}>
        <div className="toolbar" style={{ borderBottom: 'none' }}>
          <div className="segmented">
            {[['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7d', '7 días'], ['mes', 'Este mes']].map(([id, l]) => (
              <button key={id} className={preset === id ? 'on' : ''} onClick={() => elegir(id)}>{l}</button>
            ))}
          </div>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <span className="field-label">Del</span>
            <input className="input" type="date" value={desde} max={hasta} onChange={(e) => { setPreset(''); setRango([e.target.value, hasta]); }} style={{ width: 160 }} />
          </label>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <span className="field-label">al</span>
            <input className="input" type="date" value={hasta} min={desde} onChange={(e) => { setPreset(''); setRango([desde, e.target.value]); }} style={{ width: 160 }} />
          </label>
          {isAdmin && (
            <select className="input" style={{ width: 200 }} value={empleado} onChange={(e) => setEmpleado(e.target.value)} aria-label="Cajero">
              <option value="">Todos los cajeros</option>
              {empleados.map((e) => (
                <option key={e.id_empleado} value={e.id_empleado}>{e.nombre}</option>
              ))}
            </select>
          )}
          {loading && <Spinner />}
        </div>
      </div>

      <div className="print-only print-title">
        <h2>Corte de caja del {periodo}</h2>
        <p>Generado {fmtDate(new Date())} por {user.nombre}</p>
      </div>

      {data && (
        <>
          <div className="stats">
            <Stat icon={CircleDollarSign} label="Total vendido" value={fmtMoney(t.total)} sub={`${fmtMoney(t.subtotal)} más ${fmtMoney(t.iva)} de IVA`} tone="tone-1" />
            <Stat icon={Receipt} label="Ventas" value={t.ventas} sub={`Ticket promedio ${fmtMoney(t.ticket_promedio)}`} tone="tone-5" />
            <Stat
              icon={Banknote}
              label="Efectivo en caja"
              value={fmtMoney(data.por_forma_pago.find((f) => f.clave_sat === '01')?.total || 0)}
              sub="Ventas cobradas en efectivo"
              tone="tone-0"
            />
            <Stat icon={Ban} label="Canceladas" value={t.canceladas} sub={t.canceladas ? fmtMoney(t.total_cancelado) : 'Ninguna'} tone="tone-4" />
          </div>

          {t.ventas === 0 && t.canceladas === 0 ? (
            <div className="card">
              <EmptyState icon={TrendingUp} title="Sin ventas en el periodo" text={`No hay ventas registradas ${desde === hasta ? 'en esta fecha' : 'en estas fechas'}.`} />
            </div>
          ) : (
            <div className="corte-grid">
              <section className="card">
                <div className="card-head"><h3>Por forma de pago</h3></div>
                <table>
                  <tbody>
                    {data.por_forma_pago.map((f) => (
                      <tr key={f.clave_sat}>
                        <td style={{ width: '45%' }}>
                          <span className="code-pill">{f.clave_sat}</span> {f.descripcion}
                          <div className="cell-sub">{f.ventas} venta(s)</div>
                        </td>
                        <td><Barra valor={f.total} max={maxForma} /></td>
                        <td className="right num cell-main">{fmtMoney(f.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="card">
                <div className="card-head"><h3>Productos más vendidos</h3></div>
                <table>
                  <tbody>
                    {data.top_productos.map((p) => (
                      <tr key={p.id_producto}>
                        <td style={{ width: '45%' }}>
                          <div className="cell-main">{p.nombre}</div>
                          <div className="cell-sub">{p.cantidad} unidad(es)</div>
                        </td>
                        <td><Barra valor={p.importe} max={maxProd} /></td>
                        <td className="right num cell-main">{fmtMoney(p.importe)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {isAdmin && (
                <section className="card">
                  <div className="card-head"><h3>Por cajero</h3></div>
                  <table>
                    <tbody>
                      {data.por_empleado.map((e) => (
                        <tr key={e.id_empleado}>
                          <td>{e.nombre}<div className="cell-sub">{e.ventas} venta(s)</div></td>
                          <td className="right num cell-main">{fmtMoney(e.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              {data.por_dia.length > 1 && (
                <section className="card">
                  <div className="card-head"><h3>Por día</h3></div>
                  <table>
                    <tbody>
                      {data.por_dia.map((d) => (
                        <tr key={d.dia}>
                          <td className="mono" style={{ width: 120 }}>{d.dia}</td>
                          <td><Barra valor={d.total} max={maxDia} /></td>
                          <td className="right num cell-main">{fmtMoney(d.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              {data.canceladas.length > 0 && (
                <section className="card span-all">
                  <div className="card-head"><h3>Ventas canceladas</h3></div>
                  <table>
                    <thead>
                      <tr><th>Folio</th><th>Motivo</th><th>Canceló</th><th className="right">Total</th></tr>
                    </thead>
                    <tbody>
                      {data.canceladas.map((c) => (
                        <tr key={c.id_venta}>
                          <td><span className="folio">{c.folio}</span></td>
                          <td className="text-2">{c.motivo_cancelacion}</td>
                          <td>{c.cancelada_por || '—'}</td>
                          <td className="right num">{fmtMoney(c.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
