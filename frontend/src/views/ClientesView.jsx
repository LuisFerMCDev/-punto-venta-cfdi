import React, { useMemo, useState } from 'react';
import { Mail, Pencil, Plus, Users } from 'lucide-react';
import { apiRequest } from '../api';
import { includesText, initials, tipoRFC, toneFromId } from '../lib/format';
import RfcField from '../components/RfcField';
import { analizarRFC, validarInicialesRFC } from '../lib/rfc';
import { EmptyState, Field, FormModal, NameInput, PageHeader, SearchInput, StatusBadge } from '../components/ui';

const EMPTY = {
  nombre_razon_social: '',
  nombre: '',
  apellido_paterno: '',
  apellido_materno: '',
  rfc: '',
  regimen_fiscal_id: '',
  codigo_postal: '',
  uso_cfdi: 'G03',
  email: '',
  estatus: 'ACTIVO'
};

export default function ClientesView({ clientes, regimenes, usosCfdi, notify, reload, isAdmin }) {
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
      nombre_razon_social: c.nombre_razon_social || '',
      nombre: c.nombre || '',
      apellido_paterno: c.apellido_paterno || '',
      apellido_materno: c.apellido_materno || '',
      rfc: c.rfc,
      regimen_fiscal_id: String(c.regimen_fiscal_id),
      codigo_postal: c.codigo_postal || '',
      uso_cfdi: c.uso_cfdi || 'G03',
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

  // Régimen y uso de CFDI disponibles según el tipo de RFC (regla CFDI 4.0)
  const rfcInfo = form?.rfc ? analizarRFC(form.rfc) : null;
  const tipo = rfcInfo?.valido ? rfcInfo.tipo : null;
  const generico = tipo === 'Genérico';
  const fisica = tipo === 'Persona física';
  const moral = tipo === 'Persona moral';
  const regimenesValidos = regimenes.filter((r) =>
    generico ? r.clave_sat === '616' : fisica ? r.aplica_fisica : moral ? r.aplica_moral : true
  );
  const usosValidos = usosCfdi.filter((u) =>
    generico ? u.clave_sat === 'S01' : fisica ? u.aplica_fisica : moral ? u.aplica_moral : true
  );

  // Las iniciales del RFC deben corresponder con el nombre o razón social.
  const iniciales = form?.rfc && rfcInfo?.valido && !generico
    ? validarInicialesRFC({
        rfc: form.rfc,
        tipo,
        nombre: form.nombre,
        apellido_paterno: form.apellido_paterno,
        apellido_materno: form.apellido_materno,
        nombre_razon_social: form.nombre_razon_social
      })
    : null;
  const inicialesError = iniciales && !iniciales.valido ? iniciales.mensaje : '';

  function changeRfc(rfc) {
    const a = analizarRFC(rfc);
    const next = { ...form, rfc };
    if (a.valido) {
      // Si el régimen o uso elegidos ya no aplican al nuevo tipo de RFC, se ajustan
      const esGen = a.tipo === 'Genérico';
      const esFis = a.tipo === 'Persona física';
      const regOk = (r) => (esGen ? r.clave_sat === '616' : esFis ? r.aplica_fisica : r.aplica_moral);
      const usoOk = (u) => (esGen ? u.clave_sat === 'S01' : esFis ? u.aplica_fisica : u.aplica_moral);
      const reg = regimenes.find((r) => String(r.id_regimen) === String(form.regimen_fiscal_id));
      if (!reg || !regOk(reg)) next.regimen_fiscal_id = esGen ? String(regimenes.find((r) => r.clave_sat === '616')?.id_regimen || '') : '';
      const uso = usosCfdi.find((u) => u.clave_sat === form.uso_cfdi);
      if (!uso || !usoOk(uso)) next.uso_cfdi = esGen ? 'S01' : 'G03';
      if (a.rfc === 'XAXX010101000') {
        // Público en general no recibe correo
        next.email = '';
        if (!next.nombre_razon_social) next.nombre_razon_social = 'PÚBLICO EN GENERAL';
      }
    }
    setForm(next);
  }

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle="Receptores del CFDI con RFC, nombre y régimen fiscal validados."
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
                  <th>CFDI</th>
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
                    <td>
                      <div className="cell-sub">CP <span className="mono">{c.codigo_postal}</span></div>
                      <div className="cell-sub" title={c.uso_cfdi_descripcion}>Uso <span className="mono">{c.uso_cfdi}</span></div>
                    </td>
                    <td><StatusBadge estatus={c.estatus} /></td>
                    <td>
                      <div className="row-actions">
                        {isAdmin && (
                          <button className="icon-btn" onClick={() => openEdit(c)} aria-label={`Editar ${c.nombre_razon_social}`} title="Editar">
                            <Pencil size={15} />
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

      <FormModal
        open={!!form}
        title={editId ? 'Editar cliente' : 'Nuevo cliente'}
        subtitle="El RFC se valida con el formato oficial del SAT y sus iniciales deben corresponder al nombre."
        onClose={() => setForm(null)}
        onSubmit={save}
        submitting={saving}
        submitLabel={editId ? 'Guardar cambios' : 'Registrar cliente'}
      >
        {form && (
          <>
            <RfcField className="span-2" value={form.rfc} onChange={changeRfc} extraError={inicialesError} />

            {fisica ? (
              <>
                <Field label="Nombre(s)" className="span-2" hint="Tal como aparece en el RFC. Sin números ni caracteres especiales.">
                  <NameInput
                    campo="El nombre"
                    maxLength={60}
                    value={form.nombre}
                    onChange={set('nombre')}
                    required
                  />
                </Field>
                <Field label="Apellido paterno">
                  <NameInput
                    campo="El apellido paterno"
                    maxLength={60}
                    value={form.apellido_paterno}
                    onChange={set('apellido_paterno')}
                    required
                  />
                </Field>
                <Field label="Apellido materno">
                  <NameInput
                    campo="El apellido materno"
                    maxLength={60}
                    value={form.apellido_materno}
                    onChange={set('apellido_materno')}
                    required
                  />
                </Field>
              </>
            ) : (
              <Field
                label="Nombre o razón social"
                className="span-2"
                hint={
                  generico
                    ? 'Público en general se registra como PÚBLICO EN GENERAL.'
                    : moral
                      ? 'Razón social sin puntos ni caracteres especiales (ej. EMPRESA SA DE CV).'
                      : 'Ingresa el RFC para saber si es persona física o moral.'
                }
              >
                <NameInput
                  campo="El nombre o razón social"
                  maxLength={150}
                  value={form.nombre_razon_social}
                  onChange={set('nombre_razon_social')}
                  required
                />
              </Field>
            )}

            <Field
              label="Régimen fiscal (SAT)"
              className="span-2"
              hint={tipo ? `Solo se muestran los regímenes que aplican a ${generico ? 'público en general' : tipo.toLowerCase()}.` : null}
            >
              <select className="input" value={form.regimen_fiscal_id} onChange={set('regimen_fiscal_id')} required>
                <option value="">Seleccionar…</option>
                {regimenesValidos.map((r) => (
                  <option key={r.id_regimen} value={r.id_regimen}>{r.clave_sat} {r.descripcion}</option>
                ))}
              </select>
            </Field>
            <Field label="Código postal fiscal" hint="Del domicilio fiscal del cliente (5 dígitos)">
              <input
                className="input mono"
                inputMode="numeric"
                autoComplete="cajacfdi-sin-autocompletar"
                maxLength={5}
                pattern="[0-9]{5}"
                title="5 dígitos"
                value={form.codigo_postal}
                onChange={(e) => setForm({ ...form, codigo_postal: e.target.value.replace(/\D/g, '').slice(0, 5) })}
                required
              />
            </Field>
            <Field label="Uso del CFDI">
              <select className="input" value={form.uso_cfdi} onChange={set('uso_cfdi')} required>
                {usosValidos.map((u) => (
                  <option key={u.clave_sat} value={u.clave_sat}>{u.clave_sat} {u.descripcion}</option>
                ))}
              </select>
            </Field>

            {form.rfc === 'XAXX010101000' ? (
              <div className="field span-2">
                <span className="field-label">Correo electrónico</span>
                <span className="field-hint">Público en general no recibe correo; el CFDI se entrega en mostrador.</span>
              </div>
            ) : (
              <Field
                label="Correo electrónico"
                hint={tipo ? 'Obligatorio: aquí se envían el PDF y el XML de la factura.' : 'Se pedirá al validar el RFC.'}
                className="span-2"
              >
                <input
                  className="input"
                  type="email"
                  autoComplete="cajacfdi-sin-autocompletar"
                  value={form.email}
                  onChange={set('email')}
                  required={Boolean(tipo)}
                />
              </Field>
            )}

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
