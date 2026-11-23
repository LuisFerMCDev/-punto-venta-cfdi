import React, { useMemo, useState } from 'react';
import { AlertTriangle, Boxes, CheckCircle2, Package, PackageX, Pencil, Plus, Tag } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtMoney, includesText, toneFromId } from '../lib/format';
import { Badge, EmptyState, Field, FormModal, PageHeader, SearchInput, Stat, StatusBadge } from '../components/ui';

const LOW_STOCK = 5;
const EMPTY = { clave_sat_id: '', categoria_id: '', unidad_medida_id: '', nombre: '', precio_venta: '', stock: '', estatus: 'ACTIVO' };

export default function ProductosView({ productos, categorias, unidades, clavesSat, notify, reload }) {
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [form, setForm] = useState(null); // null = cerrado
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);

  const bajos = productos.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= LOW_STOCK);
  const agotados = productos.filter((p) => Number(p.stock) <= 0);
  const valorInventario = productos.reduce((s, p) => s + Number(p.precio_venta) * Number(p.stock), 0);

  const rows = useMemo(
    () =>
      productos.filter((p) => {
        const s = Number(p.stock);
        if (stockFilter === 'low' && !(s > 0 && s <= LOW_STOCK)) return false;
        if (stockFilter === 'out' && s > 0) return false;
        if (cat !== 'all' && String(p.categoria_id) !== cat) return false;
        return includesText(p.nombre, search) || String(p.clave_sat_id).includes(search.trim());
      }),
    [productos, search, cat, stockFilter]
  );

  const claveInfo = form && clavesSat.find((c) => c.clave_sat === String(form.clave_sat_id).trim());

  function openNew() {
    setEditId(null);
    setForm(EMPTY);
  }

  function openEdit(p) {
    setEditId(p.id_producto);
    setForm({
      clave_sat_id: p.clave_sat_id,
      categoria_id: String(p.categoria_id),
      unidad_medida_id: String(p.unidad_medida_id),
      nombre: p.nombre,
      precio_venta: p.precio_venta,
      stock: p.stock,
      estatus: p.estatus
    });
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editId) {
        await apiRequest(`/productos/${editId}`, { method: 'PUT', body: JSON.stringify(form) });
        notify('success', `"${form.nombre}" actualizado.`);
      } else {
        await apiRequest('/productos', { method: 'POST', body: JSON.stringify(form) });
        notify('success', `"${form.nombre}" agregado al catálogo.`);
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
        title="Productos y servicios"
        subtitle="Catálogo de venta con clave SAT, unidad de medida y existencias."
        actions={
          <button className="btn btn-primary" onClick={openNew}>
            <Plus size={17} /> Nuevo producto
          </button>
        }
      />

      <div className="stats">
        <Stat icon={Package} label="Productos" value={productos.length} sub={`${productos.filter((p) => p.estatus === 'ACTIVO').length} activos`} tone="tone-1" />
        <Stat icon={Boxes} label="Valor de inventario" value={fmtMoney(valorInventario)} sub="a precio de venta" tone="tone-5" />
        <Stat icon={AlertTriangle} label="Stock bajo" value={bajos.length} sub={`${LOW_STOCK} piezas o menos`} tone="tone-2" />
        <Stat icon={PackageX} label="Agotados" value={agotados.length} sub="sin existencias" tone="tone-4" />
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="grow">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar por nombre o clave SAT…" />
          </div>
          <select className="input" style={{ width: 190 }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoría">
            <option value="all">Todas las categorías</option>
            {categorias.map((c) => (
              <option key={c.id_categoria} value={c.id_categoria}>{c.nombre_categoria}</option>
            ))}
          </select>
          <div className="segmented">
            {[['all', 'Todos'], ['low', 'Stock bajo'], ['out', 'Agotados']].map(([id, l]) => (
              <button key={id} className={stockFilter === id ? 'on' : ''} onClick={() => setStockFilter(id)}>{l}</button>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Package} title="Sin productos" text="No hay productos que coincidan con los filtros." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Categoría</th>
                  <th>Unidad</th>
                  <th className="right">Precio</th>
                  <th className="right">Existencia</th>
                  <th>Estatus</th>
                  <th className="right"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const s = Number(p.stock);
                  return (
                    <tr key={p.id_producto}>
                      <td>
                        <div className="cell-main">{p.nombre}</div>
                        <div className="cell-sub"><span className="code-pill">{p.clave_sat_id}</span></div>
                      </td>
                      <td><Badge className={`badge-tone ${toneFromId(p.categoria_id)}`}>{p.nombre_categoria}</Badge></td>
                      <td>
                        <span className="code-pill">{p.unidad_clave_sat}</span>{' '}
                        <span className="muted">{p.unidad_descripcion}</span>
                      </td>
                      <td className="right num cell-main">{fmtMoney(p.precio_venta)}</td>
                      <td className="right num">
                        {s <= 0 ? (
                          <Badge tone="danger">Agotado</Badge>
                        ) : s <= LOW_STOCK ? (
                          <Badge tone="warning">{s} · bajo</Badge>
                        ) : (
                          <span className="cell-main">{s}</span>
                        )}
                      </td>
                      <td><StatusBadge estatus={p.estatus} /></td>
                      <td>
                        <div className="row-actions">
                          <button className="icon-btn" onClick={() => openEdit(p)} aria-label={`Editar ${p.nombre}`} title="Editar">
                            <Pencil size={15} />
                          </button>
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
        open={!!form}
        title={editId ? 'Editar producto' : 'Nuevo producto o servicio'}
        subtitle="La clave SAT se valida contra el catálogo c_ClaveProdServ."
        onClose={() => setForm(null)}
        onSubmit={save}
        submitting={saving}
        submitLabel={editId ? 'Guardar cambios' : 'Agregar producto'}
      >
        {form && (
          <>
            <Field label="Nombre" className="span-2">
              <input className="input" value={form.nombre} onChange={set('nombre')} required />
            </Field>
            <Field
              label="Clave SAT de producto/servicio"
              className="span-2"
              hint={
                form.clave_sat_id
                  ? claveInfo
                    ? <><CheckCircle2 size={13} /> {claveInfo.descripcion}</>
                    : <><AlertTriangle size={13} /> No existe en el catálogo SAT</>
                  : 'Escribe la clave o parte de la descripción para buscar.'
              }
              hintTone={form.clave_sat_id ? (claveInfo ? 'ok' : 'bad') : ''}
            >
              <div className="input-icon">
                <Tag size={16} />
                <input
                  className={`input mono ${form.clave_sat_id && !claveInfo ? 'invalid' : ''}`}
                  list="claves-sat"
                  value={form.clave_sat_id}
                  onChange={set('clave_sat_id')}
                  placeholder="43211708"
                  required
                />
              </div>
              <datalist id="claves-sat">
                {clavesSat.map((c) => (
                  <option key={c.clave_sat} value={c.clave_sat}>{c.descripcion}</option>
                ))}
              </datalist>
            </Field>
            <Field label="Categoría">
              <select className="input" value={form.categoria_id} onChange={set('categoria_id')} required>
                <option value="">Seleccionar…</option>
                {categorias.map((c) => (
                  <option key={c.id_categoria} value={c.id_categoria}>{c.nombre_categoria}</option>
                ))}
              </select>
            </Field>
            <Field label="Unidad de medida (SAT)">
              <select className="input" value={form.unidad_medida_id} onChange={set('unidad_medida_id')} required>
                <option value="">Seleccionar…</option>
                {unidades.map((u) => (
                  <option key={u.id_unidad} value={u.id_unidad}>{u.clave_sat} · {u.descripcion}</option>
                ))}
              </select>
            </Field>
            <Field label="Precio de venta (sin IVA)">
              <div className="input-prefix">
                <span>$</span>
                <input className="input num" type="number" min="0.01" step="0.01" value={form.precio_venta} onChange={set('precio_venta')} required />
              </div>
            </Field>
            <Field label="Existencia">
              <input className="input num" type="number" min="0" step="1" value={form.stock} onChange={set('stock')} required />
            </Field>
            {editId && (
              <Field label="Estatus" className="span-2">
                <select className="input" value={form.estatus} onChange={set('estatus')}>
                  <option value="ACTIVO">Activo · disponible para venta</option>
                  <option value="INACTIVO">Inactivo · oculto en el punto de venta</option>
                </select>
              </Field>
            )}
          </>
        )}
      </FormModal>
    </>
  );
}
