import React, { useMemo, useState } from 'react';
import { Link2, Phone, Plus, Truck } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtMoney, includesText, initials, toneFromId } from '../lib/format';
import { Badge, EmptyState, Field, FormModal, PageHeader, SearchInput } from '../components/ui';
import RfcField from '../components/RfcField';

const EMPTY_PROV = { razon_social: '', rfc: '', telefono: '' };
const EMPTY_LINK = { proveedor_id: '', producto_id: '', precio_compra: '', codigo_proveedor: '' };

function Margen({ compra, venta }) {
  if (!venta) return null;
  const m = ((Number(venta) - Number(compra)) / Number(venta)) * 100;
  const tone = m < 10 ? 'danger' : m < 25 ? 'warning' : 'success';
  return <Badge tone={tone}>{m.toFixed(0)}% margen</Badge>;
}

export default function ProveedoresView({ proveedores, productos, notify, reload }) {
  const [search, setSearch] = useState('');
  const [provForm, setProvForm] = useState(null);
  const [linkForm, setLinkForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const rows = useMemo(
    () => proveedores.filter((p) => includesText(p.razon_social, search) || includesText(p.rfc, search)),
    [proveedores, search]
  );

  async function run(fn, ok) {
    setSaving(true);
    try {
      await fn();
      notify('success', ok);
      await reload();
      return true;
    } catch (err) {
      notify('error', err.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function saveProv(e) {
    e.preventDefault();
    const done = await run(
      () => apiRequest('/proveedores', { method: 'POST', body: JSON.stringify(provForm) }),
      `Proveedor ${provForm.razon_social} registrado.`
    );
    if (done) setProvForm(null);
  }

  async function saveLink(e) {
    e.preventDefault();
    const done = await run(
      () => apiRequest(`/proveedores/${linkForm.proveedor_id}/productos`, { method: 'POST', body: JSON.stringify(linkForm) }),
      'Precio de compra asignado.'
    );
    if (done) setLinkForm(null);
  }

  const productoSel = linkForm && productos.find((p) => String(p.id_producto) === String(linkForm.producto_id));

  return (
    <>
      <PageHeader
        title="Proveedores"
        subtitle="Precios de compra por proveedor y margen contra el precio de venta."
        actions={
          <>
            <button className="btn btn-secondary" onClick={() => setLinkForm(EMPTY_LINK)}>
              <Link2 size={16} /> Asignar precio de compra
            </button>
            <button className="btn btn-primary" onClick={() => setProvForm(EMPTY_PROV)}>
              <Plus size={17} /> Nuevo proveedor
            </button>
          </>
        }
      />

      <div className="card">
        <div className="toolbar">
          <div className="grow">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar por razón social o RFC…" />
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Truck} title="Sin proveedores" text="Registra un proveedor para asignarle precios de compra." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Proveedor</th>
                  <th>RFC</th>
                  <th style={{ width: '45%' }}>Productos que surte</th>
                  <th className="right"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id_proveedor}>
                    <td>
                      <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'center' }}>
                        <span className={`avatar ${toneFromId(p.id_proveedor + 2)}`}>{initials(p.razon_social)}</span>
                        <div>
                          <div className="cell-main">{p.razon_social}</div>
                          <div className="cell-sub" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            {p.telefono ? <><Phone size={12} /> {p.telefono}</> : 'Sin teléfono'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td><span className="mono">{p.rfc}</span></td>
                    <td>
                      {p.productos.length === 0 ? (
                        <span className="muted">Sin productos asignados</span>
                      ) : (
                        <div className="supply">
                          {p.productos.map((pp) => (
                            <div className="supply-item" key={pp.id_prov_prod}>
                              <span>
                                {pp.producto_nombre}
                                {pp.codigo_proveedor && <span className="code-pill" style={{ marginLeft: 6 }}>{pp.codigo_proveedor}</span>}
                              </span>
                              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <span className="num cell-main">{fmtMoney(pp.precio_compra)}</span>
                                <Margen compra={pp.precio_compra} venta={pp.precio_venta} />
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => setLinkForm({ ...EMPTY_LINK, proveedor_id: String(p.id_proveedor) })}
                        >
                          <Plus size={14} /> Producto
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormModal
        open={!!provForm}
        title="Nuevo proveedor"
        onClose={() => setProvForm(null)}
        onSubmit={saveProv}
        submitting={saving}
        submitLabel="Guardar proveedor"
      >
        {provForm && (
          <>
            <Field label="Razón social" className="span-2">
              <input className="input" value={provForm.razon_social} onChange={(e) => setProvForm({ ...provForm, razon_social: e.target.value })} required />
            </Field>
            <RfcField value={provForm.rfc} onChange={(rfc) => setProvForm({ ...provForm, rfc })} />
            <Field label="Teléfono">
              <input className="input" type="tel" value={provForm.telefono} onChange={(e) => setProvForm({ ...provForm, telefono: e.target.value })} />
            </Field>
          </>
        )}
      </FormModal>

      <FormModal
        open={!!linkForm}
        title="Asignar precio de compra"
        subtitle="Vincula un producto con el proveedor que lo surte."
        onClose={() => setLinkForm(null)}
        onSubmit={saveLink}
        submitting={saving}
        submitLabel="Vincular precio"
      >
        {linkForm && (
          <>
            <Field label="Proveedor" className="span-2">
              <select className="input" value={linkForm.proveedor_id} onChange={(e) => setLinkForm({ ...linkForm, proveedor_id: e.target.value })} required>
                <option value="">Seleccionar…</option>
                {proveedores.map((p) => (
                  <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>
                ))}
              </select>
            </Field>
            <Field label="Producto" className="span-2">
              <select className="input" value={linkForm.producto_id} onChange={(e) => setLinkForm({ ...linkForm, producto_id: e.target.value })} required>
                <option value="">Seleccionar…</option>
                {productos.map((p) => (
                  <option key={p.id_producto} value={p.id_producto}>{p.nombre}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Precio de compra"
              hint={
                productoSel && linkForm.precio_compra
                  ? <>Venta {fmtMoney(productoSel.precio_venta)} · <Margen compra={linkForm.precio_compra} venta={productoSel.precio_venta} /></>
                  : productoSel ? `Precio de venta: ${fmtMoney(productoSel.precio_venta)}` : null
              }
            >
              <div className="input-prefix">
                <span>$</span>
                <input className="input num" type="number" min="0.01" step="0.01" value={linkForm.precio_compra} onChange={(e) => setLinkForm({ ...linkForm, precio_compra: e.target.value })} required />
              </div>
            </Field>
            <Field label="Código del proveedor" hint="Opcional">
              <input className="input mono" value={linkForm.codigo_proveedor} onChange={(e) => setLinkForm({ ...linkForm, codigo_proveedor: e.target.value })} />
            </Field>
          </>
        )}
      </FormModal>
    </>
  );
}
