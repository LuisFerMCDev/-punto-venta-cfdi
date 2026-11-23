import React, { useMemo, useState } from 'react';
import { Mail, Pencil, Plus, Users } from 'lucide-react';
import { apiRequest } from '../api';
import { includesText, initials, tipoRFC, toneFromId } from '../lib/format';
import RfcField from '../components/RfcField';
import { EmptyState, Field, FormModal, PageHeader, SearchInput, StatusBadge } from '../components/ui';

const EMPTY = { nombre_razon_social: '', rfc: '', regimen_fiscal_id: '', email: '', estatus: 'ACTIVO' };

export default function ClientesView({ clientes, regimenes, notify, reload }) {
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);

  const rows = useMemo(
    () =>
      clientes.filter(
        (c) => includesText(c.nombre_razon_social, search) || includesText(c.rfc, search) || includesText(c.email, search)
      ),
    [clientes, search]
  );

  function openEdit(c) {
    setEditId(c.id_cliente);
    setForm({
      nombre_razon_social: c.nombre_razon_social,
      rfc: c.rfc,
      regimen_fiscal_id: String(c.regimen_fiscal_id),
      email: c.email || '',
      estatus: c.estatus
    });
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editId) {
        await apiRequest(`/clientes/${editId}`, { method: 'PUT', body: JSON.stringify(form) });
        notify('success', 'Cliente actualizado.');
      } else {
        await apiRequest('/clientes', { method: 'POST', body: JSON.stringify(form) });
        notify('success', `Cliente ${form.rfc.toUpperCase()} registrado.`);
      }
      setForm(null);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle="Receptores del CFDI con RFC y régimen fiscal validados."
        actions={
          <button className="btn btn-primary" onClick={() => { setEditId(null); setForm(EMPTY); }}>
            <Plus size={17} /> Nuevo cliente
          </button>
        }
      />

      <div className="card">
        <div className="toolbar">
          <div className="grow">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar por nombre, RFC o correo…" />
          </div>
          <span className="muted" style={{ fontSize: '0.82rem' }}>{rows.length} de {clientes.length}</span>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Users} title="Sin clientes" text="No hay clientes que coincidan con la búsqueda." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>RFC</th>
                  <th>Régimen fiscal</th>
                  <th>Estatus</th>
                  <th className="right"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id_cliente}>
                    <td>
                      <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'center' }}>
                        <span className={`avatar ${toneFromId(c.id_cliente)}`}>{initials(c.nombre_razon_social)}</span>
                        <div>
                          <div className="cell-main">{c.nombre_razon_social}</div>
                          <div className="cell-sub" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            {c.email ? <><Mail size={12} /> {c.email}</> : 'Sin correo'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="mono cell-main">{c.rfc}</div>
                      <div className="cell-sub">{tipoRFC(c.rfc) || '—'}</div>
                    </td>
                    <td>
                      <span className="code-pill">{c.regimen_clave_sat}</span>{' '}
                      <span className="text-2">{c.regimen_descripcion}</span>
                    </td>
                    <td><StatusBadge estatus={c.estatus} /></td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-btn" onClick={() => openEdit(c)} aria-label={`Editar ${c.nombre_razon_social}`} title="Editar">
                          <Pencil size={15} />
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
        open={!!form}
        title={editId ? 'Editar cliente' : 'Nuevo cliente'}
        subtitle="El RFC se valida con el formato oficial del SAT."
        onClose={() => setForm(null)}
        onSubmit={save}
        submitting={saving}
        submitLabel={editId ? 'Guardar cambios' : 'Registrar cliente'}
      >
        {form && (
          <>
            <Field label="Nombre o razón social" className="span-2">
              <input className="input" value={form.nombre_razon_social} onChange={set('nombre_razon_social')} required />
            </Field>
            <RfcField className="span-2" value={form.rfc} onChange={(rfc) => setForm({ ...form, rfc })} />
            <Field label="Correo electrónico" hint="Para enviar la factura">
              <input className="input" type="email" value={form.email} onChange={set('email')} />
            </Field>
            <Field label="Régimen fiscal (SAT)" className="span-2">
              <select className="input" value={form.regimen_fiscal_id} onChange={set('regimen_fiscal_id')} required>
                <option value="">Seleccionar…</option>
                {regimenes.map((r) => (
                  <option key={r.id_regimen} value={r.id_regimen}>{r.clave_sat} · {r.descripcion}</option>
                ))}
              </select>
            </Field>
            {editId && (
              <Field label="Estatus" className="span-2">
                <select className="input" value={form.estatus} onChange={set('estatus')}>
                  <option value="ACTIVO">Activo</option>
                  <option value="INACTIVO">Inactivo</option>
                </select>
              </Field>
            )}
          </>
        )}
      </FormModal>
    </>
  );
}
