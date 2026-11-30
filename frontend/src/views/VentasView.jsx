import React, { useMemo, useState } from 'react';
import { Ban, CircleDollarSign, Download, FileCheck2, FileClock, Mail, Receipt, ReceiptText, Stamp } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtDate, fmtMoney, includesText } from '../lib/format';
import { Badge, EmptyState, Field, FormModal, PageHeader, SearchInput, Spinner, Stat } from '../components/ui';

export default function VentasView({ ventas: todas, notify, reload, goPos, isAdmin }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(null);
  const [enviando, setEnviando] = useState(null);
  const [correoModal, setCorreoModal] = useState(null); // { venta, correo }
  const [cancelar, setCancelar] = useState(null); // { venta, motivo }
  const [saving, setSaving] = useState(false);

  // Las canceladas no cuentan en ingresos ni pendientes
  const ventas = todas.filter((v) => v.estatus !== 'CANCELADA');
  const canceladas = todas.filter((v) => v.estatus === 'CANCELADA');

  const timbradas = ventas.filter((v) => v.uuid_folio_fiscal);
  const pendientes = ventas.filter((v) => !v.uuid_folio_fiscal);
  const ingresos = ventas.reduce((s, v) => s + Number(v.total), 0);
  const hoy = new Date().toDateString();
  const ventasHoy = ventas.filter((v) => new Date(v.fecha_hora).toDateString() === hoy);

  const rows = useMemo(() => {
    const base =
      filter === 'timbradas' ? timbradas : filter === 'pendientes' ? pendientes : filter === 'canceladas' ? canceladas : todas;
    return base.filter(
      (v) => includesText(v.folio, search) || includesText(v.cliente_nombre, search) || includesText(v.cliente_rfc, search)
    );
  }, [todas, filter, search]); // eslint-disable-line react-hooks/exhaustive-deps

  async function timbrar(v) {
    setBusy(v.id_venta);
    try {
      const cfdi = await apiRequest(`/ventas/${v.id_venta}/timbrar`, { method: 'POST' });
      const envio =
        cfdi.estatus_envio === 'ENVIADO'
          ? ` PDF y XML enviados a ${cfdi.correo_enviado_a}.`
          : cfdi.estatus_envio === 'NO_APLICA'
            ? ' Público en general: no se envía correo.'
            : '';
      notify('success', `Factura de ${v.folio} timbrada. UUID ${cfdi.uuid_folio_fiscal}.${envio}`);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(null);
    }
  }

  // Descarga PDF o XML. El XML ya no se muestra en pantalla: solo se descarga o se envía por correo.
  async function descargar(v, tipo) {
    setBusy(`${tipo}-${v.id_venta}`);
    try {
      const blob = await apiRequest(`/ventas/${v.id_venta}/${tipo}`, { blob: true });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CFDI_${v.folio}.${tipo}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(null);
    }
  }

  // Enviar o reenviar la factura: se puede cambiar el correo destino (p. ej. al del profesor)
  async function confirmarEnvio(e) {
    e.preventDefault();
    const v = correoModal.venta;
    setEnviando(v.id_venta);
    try {
      const r = await apiRequest(`/ventas/${v.id_venta}/enviar-correo`, {
        method: 'POST',
        body: JSON.stringify({ correo: correoModal.correo.trim() })
      });
      notify('success', `${r.mensaje || 'Factura enviada por correo.'}${r.buzon_prueba ? ` Puedes verlo en el buzón de prueba: ${window.location.hostname}:8025` : ''}`);
      setCorreoModal(null);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setEnviando(null);
    }
  }

  function textoEnvio(v) {
    if (v.estatus_envio === 'ENVIADO') return `Correo enviado a ${v.correo_enviado_a}`;
    if (v.estatus_envio === 'NO_APLICA') return 'Público general: sin correo';
    if (v.estatus_envio === 'SIN_CORREO') return 'Cliente sin correo registrado';
    if (v.estatus_envio === 'ERROR') return 'Correo no enviado';
    return null;
  }

  async function confirmarCancelacion(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await apiRequest(`/ventas/${cancelar.venta.id_venta}/cancelar`, {
        method: 'POST',
        body: JSON.stringify({ motivo: cancelar.motivo })
      });
      notify('success', r.mensaje + (r.cfdi_cancelado ? ' El CFDI quedó cancelado.' : ''));
      setCancelar(null);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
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
              ['pendientes', 'Sin timbrar', pendientes.length],
              ['canceladas', 'Canceladas', canceladas.length]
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
            title={todas.length ? 'Sin coincidencias' : 'Aún no hay ventas'}
            text={todas.length ? 'Prueba con otro filtro o búsqueda.' : 'Las ventas que cobres en el punto de venta aparecerán aquí.'}
            action={!todas.length && <button className="btn btn-primary" onClick={goPos}>Ir al punto de venta</button>}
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
                {rows.map((v) => {
                  const cancelada = v.estatus === 'CANCELADA';
                  return (
                  <tr key={v.id_venta} style={cancelada ? { opacity: 0.62 } : undefined}>
                    <td><span className="folio">{v.folio}</span></td>
                    <td>
                      <div>{fmtDate(v.fecha_hora)}</div>
                      <div className="cell-sub">por {v.empleado_nombre}</div>
                    </td>
                    <td>
                      <div className="cell-main">{v.cliente_nombre}</div>
                      <div className="cell-sub mono">{v.cliente_rfc}</div>
                    </td>
                    <td><Badge tone="neutral">{v.metodo_pago_clave}</Badge></td>
                    <td className="right num cell-main" style={cancelada ? { textDecoration: 'line-through' } : undefined}>
                      {fmtMoney(v.total)}
                    </td>
                    <td>
                      {cancelada ? (
                        <span title={`${v.motivo_cancelacion || ''}${v.cancelada_por_nombre ? ` (canceló ${v.cancelada_por_nombre})` : ''}`}>
                          <Badge tone="danger" dot>{v.uuid_folio_fiscal ? 'CFDI cancelado' : 'Venta cancelada'}</Badge>
                        </span>
                      ) : v.uuid_folio_fiscal ? (
                        <>
                          <Badge tone="success" dot>Timbrado</Badge>
                          {textoEnvio(v) && <div className="cell-sub">{textoEnvio(v)}</div>}
                        </>
                      ) : (
                        <Badge tone="warning" dot>Pendiente</Badge>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        {v.uuid_folio_fiscal ? (
                          <>
                            {['pdf', 'xml'].map((tipo) => (
                              <button
                                key={tipo}
                                className="btn btn-secondary btn-sm"
                                onClick={() => descargar(v, tipo)}
                                disabled={busy === `${tipo}-${v.id_venta}`}
                                title={`Descargar ${tipo.toUpperCase()}`}
                              >
                                {busy === `${tipo}-${v.id_venta}` ? <Spinner size={14} /> : <Download size={14} />} {tipo.toUpperCase()}
                              </button>
                            ))}
                            {v.cliente_rfc !== 'XAXX010101000' && !cancelada && (
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => setCorreoModal({ venta: v, correo: v.correo_enviado_a || v.cliente_email || '' })}
                                disabled={enviando === v.id_venta}
                                title="Enviar o reenviar PDF y XML al cliente"
                              >
                                {enviando === v.id_venta ? <Spinner size={14} /> : <Mail size={14} />} Correo
                              </button>
                            )}
                          </>
                        ) : !cancelada ? (
                          <button className="btn btn-primary btn-sm" onClick={() => timbrar(v)} disabled={busy === v.id_venta}>
                            {busy === v.id_venta ? <Spinner size={14} /> : <Stamp size={14} />} Timbrar
                          </button>
                        ) : null}
                        {isAdmin && !cancelada && (
                          <button
                            className="icon-btn danger"
                            onClick={() => setCancelar({ venta: v, motivo: '' })}
                            title="Cancelar venta"
                            aria-label={`Cancelar venta ${v.folio}`}
                          >
                            <Ban size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormModal
        open={!!correoModal}
        title={correoModal ? `Enviar factura ${correoModal.venta.folio}` : ''}
        subtitle={correoModal ? `Se enviarán el PDF y el XML de la venta a ${correoModal.venta.cliente_nombre}.` : ''}
        onClose={() => setCorreoModal(null)}
        onSubmit={confirmarEnvio}
        submitting={!!enviando}
        submitLabel="Enviar PDF y XML"
      >
        {correoModal && (
          <Field
            label="Correo destino"
            className="span-2"
            hint={
              correoModal.venta.cliente_email && correoModal.correo.trim().toLowerCase() !== correoModal.venta.cliente_email
                ? `Se enviará a este correo en lugar del registrado (${correoModal.venta.cliente_email}).`
                : 'Por defecto es el correo registrado del cliente; puedes escribir otro.'
            }
          >
            <input
              className="input"
              type="email"
              maxLength={100}
              value={correoModal.correo}
              onChange={(e) => setCorreoModal({ ...correoModal, correo: e.target.value })}
              required
            />
          </Field>
        )}
      </FormModal>

      <FormModal
        open={!!cancelar}
        title={cancelar ? `Cancelar venta ${cancelar.venta.folio}` : ''}
        subtitle={
          cancelar
            ? `${fmtMoney(cancelar.venta.total)} de ${cancelar.venta.cliente_nombre}. Se regresará el stock${cancelar.venta.uuid_folio_fiscal ? ' y se cancelará el CFDI' : ''}. No se puede deshacer.`
            : ''
        }
        onClose={() => setCancelar(null)}
        onSubmit={confirmarCancelacion}
        submitting={saving}
        submitLabel="Cancelar venta"
      >
        {cancelar && (
          <Field label="Motivo de la cancelación" className="span-2" hint="Mínimo 5 caracteres. Queda registrado en la bitácora.">
            <textarea
              className="input"
              rows={3}
              minLength={5}
              maxLength={255}
              value={cancelar.motivo}
              onChange={(e) => setCancelar({ ...cancelar, motivo: e.target.value })}
              required
            />
          </Field>
        )}
      </FormModal>
    </>
  );
}
