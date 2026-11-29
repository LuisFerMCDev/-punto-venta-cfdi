import React, { useMemo, useState } from 'react';
import { BookOpen, Pencil, Plus } from 'lucide-react';
import { apiRequest } from '../api';
import { includesText } from '../lib/format';
import { Badge, EmptyState, Field, FormModal, NameInput, PageHeader, SearchInput, StatusBadge } from '../components/ui';

const aplica = (r) =>
  r.aplica_fisica && r.aplica_moral ? 'Física y moral' : r.aplica_fisica ? 'Persona física' : 'Persona moral';

export default function CatalogosView({ clavesSat, unidades, regimenes, usosCfdi, formasPago, metodosPago, categorias, notify, reload, isAdmin }) {
  const [tab, setTab] = useState('claves');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null); // { tipo: 'unidad' | 'categoria', id, form }
  const [saving, setSaving] = useState(false);

  const TABS = [
    { id: 'claves', label: 'Claves de producto', sat: 'c_ClaveProdServ', rows: clavesSat.map((c) => ({ key: c.clave_sat, k: c.clave_sat, d: c.descripcion })) },
    {
      id: 'unidades', label: 'Unidades de medida', sat: 'c_ClaveUnidad', editable: true,
      rows: unidades.map((u) => ({
        key: u.id_unidad, k: u.clave_sat, d: u.descripcion, raw: u,
        extra: (
          <span style={{ display: 'inline-flex', gap: 6 }}>
            <Badge tone="neutral">{u.permite_fraccion ? 'Admite decimales' : 'Solo enteros'}</Badge>
            <StatusBadge estatus={u.estatus} />
          </span>
        )
      }))
    },
    { id: 'regimenes', label: 'Regímenes fiscales', sat: 'c_RegimenFiscal', rows: regimenes.map((r) => ({ key: r.id_regimen, k: r.clave_sat, d: r.descripcion, extra: <Badge tone="neutral">{aplica(r)}</Badge> })) },
    { id: 'usos', label: 'Uso del CFDI', sat: 'c_UsoCFDI', rows: usosCfdi.map((u) => ({ key: u.clave_sat, k: u.clave_sat, d: u.descripcion, extra: <Badge tone="neutral">{aplica(u)}</Badge> })) },
    { id: 'formas', label: 'Formas de pago', sat: 'c_FormaPago', rows: formasPago.map((f) => ({ key: f.id_forma_pago, k: f.clave_sat, d: f.descripcion })) },
    { id: 'metodos', label: 'Métodos de pago', sat: 'c_MetodoPago', rows: metodosPago.map((m) => ({ key: m.id_metodo_pago, k: m.clave_sat, d: m.descripcion })) },
    { id: 'categorias', label: 'Categorías', sat: 'Interno', editable: true, rows: categorias.map((c) => ({ key: c.id_categoria, k: c.nombre_categoria, d: c.descripcion || '—', raw: c })) }
  ];
  const current = TABS.find((t) => t.id === tab);
  const hasExtra = current.rows.some((r) => r.extra);
  const canEdit = isAdmin && current.editable;

  const rows = useMemo(
    () => current.rows.filter((r) => includesText(r.k, search) || includesText(r.d, search)),
    [current, search]
  );

  function openNew() {
    setModal(
      tab === 'unidades'
        ? { tipo: 'unidad', form: { clave_sat: '', descripcion: '', permite_fraccion: false, estatus: 'ACTIVO' } }
        : { tipo: 'categoria', form: { nombre_categoria: '', descripcion: '' } }
    );
  }

  function openEdit(raw) {
    setModal(
      tab === 'unidades'
        ? { tipo: 'unidad', id: raw.id_unidad, form: { clave_sat: raw.clave_sat, descripcion: raw.descripcion, permite_fraccion: !!raw.permite_fraccion, estatus: raw.estatus } }
        : { tipo: 'categoria', id: raw.id_categoria, form: { nombre_categoria: raw.nombre_categoria, descripcion: raw.descripcion || '' } }
    );
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    const base = modal.tipo === 'unidad' ? '/catalogos/unidades' : '/catalogos/categorias';
    try {
      const r = await apiRequest(modal.id ? `${base}/${modal.id}` : base, {
        method: modal.id ? 'PUT' : 'POST',
        body: JSON.stringify(modal.form)
      });
      notify('success', r.mensaje);
      setModal(null);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  }

  const setF = (k, val) => setModal({ ...modal, form: { ...modal.form, [k]: val } });

  return (
    <>
      <PageHeader
        title="Catálogos SAT"
        subtitle="Catálogos con los que el servidor valida productos, clientes y comprobantes."
        actions={
          canEdit && (
            <button className="btn btn-primary" onClick={openNew}>
              <Plus size={17} /> {tab === 'unidades' ? 'Nueva unidad' : 'Nueva categoría'}
            </button>
          )
        }
      />

      <div className="card">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={`tab ${tab === t.id ? 'on' : ''}`}
              onClick={() => { setTab(t.id); setSearch(''); }}
            >
              {t.label} <span className="count">{t.rows.length}</span>
            </button>
          ))}
        </div>
        <div className="toolbar">
          <div className="grow">
            <SearchInput value={search} onChange={setSearch} placeholder={`Buscar en ${current.label.toLowerCase()}…`} />
          </div>
          <span className="code-pill">{current.sat}</span>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={BookOpen} title="Sin resultados" text="Ningún registro coincide con la búsqueda." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 200 }}>{tab === 'categorias' ? 'Nombre' : 'Clave'}</th>
                  <th>Descripción</th>
                  {hasExtra && <th>Detalle</th>}
                  {canEdit && <th className="right"><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td>{tab === 'categorias' ? <span className="cell-main">{r.k}</span> : <span className="code-pill">{r.k}</span>}</td>
                    <td className="text-2">{r.d}</td>
                    {hasExtra && <td>{r.extra}</td>}
                    {canEdit && (
                      <td>
                        <div className="row-actions">
                          <button className="icon-btn" onClick={() => openEdit(r.raw)} title="Editar" aria-label={`Editar ${r.k}`}>
                            <Pencil size={15} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormModal
        open={!!modal}
        title={modal ? `${modal.id ? 'Editar' : 'Nueva'} ${modal.tipo === 'unidad' ? 'unidad de medida' : 'categoría'}` : ''}
        subtitle={modal?.tipo === 'unidad' ? 'Clave del catálogo c_ClaveUnidad del SAT (ej. H87, KGM, LTR).' : undefined}
        onClose={() => setModal(null)}
        onSubmit={save}
        submitting={saving}
        submitLabel={modal?.id ? 'Guardar cambios' : 'Crear'}
      >
        {modal?.tipo === 'unidad' && (
          <>
            <Field label="Clave SAT">
              <input
                className="input mono"
                maxLength={3}
                value={modal.form.clave_sat}
                onChange={(e) => setF('clave_sat', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                required
              />
            </Field>
            <Field label="Descripción" hint="Solo letras y un espacio entre palabras.">
              <NameInput campo="La descripción" maxLength={50} value={modal.form.descripcion} onChange={(e) => setF('descripcion', e.target.value)} required />
            </Field>
            <Field label="Cantidades" hint="Kilos y litros admiten decimales; piezas y cajas no.">
              <select className="input" value={modal.form.permite_fraccion ? '1' : '0'} onChange={(e) => setF('permite_fraccion', e.target.value === '1')}>
                <option value="0">Solo enteros</option>
                <option value="1">Admite decimales</option>
              </select>
            </Field>
            {modal.id && (
              <Field label="Estatus">
                <select className="input" value={modal.form.estatus} onChange={(e) => setF('estatus', e.target.value)}>
                  <option value="ACTIVO">Activo</option>
                  <option value="INACTIVO">Inactivo</option>
                </select>
              </Field>
            )}
          </>
        )}
        {modal?.tipo === 'categoria' && (
          <>
            <Field label="Nombre" className="span-2" hint="Solo letras y un espacio entre palabras.">
              <NameInput campo="El nombre de la categoría" maxLength={100} value={modal.form.nombre_categoria} onChange={(e) => setF('nombre_categoria', e.target.value)} required />
            </Field>
            <Field label="Descripción" className="span-2" hint="Obligatoria.">
              <textarea className="input" rows={3} maxLength={500} value={modal.form.descripcion} onChange={(e) => setF('descripcion', e.target.value)} required />
            </Field>
          </>
        )}
      </FormModal>
    </>
  );
}
