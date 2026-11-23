import React, { useMemo, useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import { apiRequest } from '../api';
import { includesText } from '../lib/format';
import { EmptyState, Field, FormModal, PageHeader, SearchInput } from '../components/ui';

export default function CatalogosView({ clavesSat, unidades, regimenes, formasPago, metodosPago, categorias, notify, reload }) {
  const [tab, setTab] = useState('claves');
  const [search, setSearch] = useState('');
  const [catForm, setCatForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const TABS = [
    { id: 'claves', label: 'Claves de producto', sat: 'c_ClaveProdServ', rows: clavesSat.map((c) => ({ k: c.clave_sat, d: c.descripcion })) },
    { id: 'unidades', label: 'Unidades de medida', sat: 'c_ClaveUnidad', rows: unidades.map((u) => ({ k: u.clave_sat, d: u.descripcion })) },
    { id: 'regimenes', label: 'Regímenes fiscales', sat: 'c_RegimenFiscal', rows: regimenes.map((r) => ({ k: r.clave_sat, d: r.descripcion })) },
    { id: 'formas', label: 'Formas de pago', sat: 'c_FormaPago', rows: formasPago.map((f) => ({ k: f.clave_sat, d: f.descripcion })) },
    { id: 'metodos', label: 'Métodos de pago', sat: 'c_MetodoPago', rows: metodosPago.map((m) => ({ k: m.clave_sat, d: m.descripcion })) },
    { id: 'categorias', label: 'Categorías', sat: 'Interno', rows: categorias.map((c) => ({ k: c.nombre_categoria, d: c.descripcion || '—' })) }
  ];
  const current = TABS.find((t) => t.id === tab);

  const rows = useMemo(
    () => current.rows.filter((r) => includesText(r.k, search) || includesText(r.d, search)),
    [current, search]
  );

  async function saveCategoria(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/catalogos/categorias', { method: 'POST', body: JSON.stringify(catForm) });
      notify('success', `Categoría "${catForm.nombre_categoria}" creada.`);
      setCatForm(null);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Catálogos SAT"
        subtitle="Catálogos con los que el servidor valida productos, clientes y comprobantes."
        actions={
          tab === 'categorias' && (
            <button className="btn btn-primary" onClick={() => setCatForm({ nombre_categoria: '', descripcion: '' })}>
              <Plus size={17} /> Nueva categoría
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
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.k}>
                    <td>{tab === 'categorias' ? <span className="cell-main">{r.k}</span> : <span className="code-pill">{r.k}</span>}</td>
                    <td className="text-2">{r.d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormModal
        open={!!catForm}
        title="Nueva categoría"
        onClose={() => setCatForm(null)}
        onSubmit={saveCategoria}
        submitting={saving}
        submitLabel="Crear categoría"
      >
        {catForm && (
          <>
            <Field label="Nombre" className="span-2">
              <input className="input" value={catForm.nombre_categoria} onChange={(e) => setCatForm({ ...catForm, nombre_categoria: e.target.value })} required />
            </Field>
            <Field label="Descripción" className="span-2">
              <textarea className="input" rows={3} value={catForm.descripcion} onChange={(e) => setCatForm({ ...catForm, descripcion: e.target.value })} />
            </Field>
          </>
        )}
      </FormModal>
    </>
  );
}
