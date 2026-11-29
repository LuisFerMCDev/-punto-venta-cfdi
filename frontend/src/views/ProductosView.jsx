import React, { useMemo, useState } from 'react';
import { AlertTriangle, Boxes, CheckCircle2, Package, PackagePlus, PackageX, Pencil, Plus, Tag } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtMoney, includesText, toneFromId } from '../lib/format';
import { Badge, EmptyState, Field, FormModal, NameInput, PageHeader, SearchInput, Stat, StatusBadge } from '../components/ui';

const LOW_STOCK = 5;
const EMPTY = { clave_sat_id: '', categoria_id: '', unidad_medida_id: '', nombre: '', precio_venta: '', tasa_iva: '0.16', stock: '', estatus: 'ACTIVO' };
const EMPTY_ENTRADA = { cantidad: '', proveedor_id: '', costo_unitario: '', nota: '' };

export default function ProductosView({ productos, categorias, unidades, clavesSat, proveedores = [], notify, reload, isAdmin }) {
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [form, setForm] = useState(null); // null = cerrado
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [entrada, setEntrada] = useState(null); // { producto, form }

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
      tasa_iva: String(Number(p.tasa_iva)),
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

  async function saveEntrada(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest(`/productos/${entrada.producto.id_producto}/entradas`, {
        method: 'POST',
        body: JSON.stringify(entrada.form)
      });
      notify('success', `Entrada registrada. "${entrada.producto.nombre}" ahora tiene ${res.stock}.`);
      setEntrada(null);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  }
  const setE = (k) => (e) => setEntrada({ ...entrada, form: { ...entrada.form, [k]: e.target.value } });
  const unidadSel = form && unidades.find((u) => String(u.id_unidad) === String(form.unidad_medida_id));

  return (
    <>
      <PageHeader
        title="Productos y servicios"
        subtitle="Catálogo de venta con clave SAT, unidad de medida y existencias."
        actions={
          isAdmin && (
            <button className="btn btn-primary" onClick={openNew}>
              <Plus size={17} /> Nuevo producto
            </button>
          )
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
                      <td className="right num">
                        <div className="cell-main">{fmtMoney(p.precio_venta)}</div>
                        <div className="cell-sub">{Number(p.tasa_iva) === 0 ? 'IVA 0%' : '+ IVA 16%'}</div>
                      </td>
                      <td className="right num">
                        {s <= 0 ? (
                          <Badge tone="danger">Agotado</Badge>
                        ) : s <= LOW_STOCK ? (
                          <Badge tone="warning" dot>{s}, bajo</Badge>
                        ) : (
                          <span className="cell-main">{s}</span>
                        )}
                      </td>
                      <td><StatusBadge estatus={p.estatus} /></td>
                      <td>
                        <div className="row-actions">
                          {isAdmin && (
                            <>
                              <button
                                className="icon-btn"
                                onClick={() => setEntrada({ producto: p, form: EMPTY_ENTRADA })}
                                aria-label={`Registrar entrada de ${p.nombre}`}
                                title="Registrar entrada de inventario"
                              >
                                <PackagePlus size={15} />
                              </button>
                              <button className="icon-btn" onClick={() => openEdit(p)} aria-label={`Editar ${p.nombre}`} title="Editar">
                                <Pencil size={15} />
                              </button>
                            </>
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
            <Field label="Nombre" className="span-2" hint="Sin caracteres especiales como @, # o $. Los números y medidas sí se permiten.">
              <NameInput
                campo="El nombre del producto"
                tipo="producto"
                maxLength={150}
                value={form.nombre}
                onChange={set('nombre')}
                required
              />
            </Field>
            <Field
              label="Clave SAT de producto/servicio"
              className="span-2"
              hint={
                form.clave_sat_id
                  ? claveInfo
                    ? <><CheckCircle2 size={13} /> {claveInfo.descripcion}</>
                    : <><AlertTriangle size={13} /> No existe en el catálogo SAT</>
                  : 'Escribe los 8 dígitos de la clave o parte de la descripción para buscar.'
              }
              hintTone={form.clave_sat_id ? (claveInfo ? 'ok' : 'bad') : ''}
            >
              <div className="input-icon">
                <Tag size={16} />
                <input
                  className={`input mono ${form.clave_sat_id && !claveInfo ? 'invalid' : ''}`}
                  list="claves-sat"
                  value={form.clave_sat_id}
                  onChange={(e) => setForm({ ...form, clave_sat_id: e.target.value.replace(/\D/g, '').slice(0, 8) })}
                  placeholder="43211708"
                  inputMode="numeric"
                  maxLength={8}
                  minLength={8}
                  pattern="[0-9]{8}"
                  title="La clave SAT debe tener exactamente 8 dígitos"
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
                  <option key={u.id_unidad} value={u.id_unidad}>{u.descripcion} ({u.clave_sat})</option>
                ))}
              </select>
            </Field>
            <Field label="Precio de venta (sin IVA)">
              <div className="input-prefix">
                <span>$</span>
                <input className="input num" type="number" min="0.01" step="0.01" value={form.precio_venta} onChange={set('precio_venta')} required />
              </div>
            </Field>
            <Field label="IVA" hint="Alimentos básicos y medicinas llevan tasa 0%">
              <select className="input" value={form.tasa_iva} onChange={set('tasa_iva')}>
                <option value="0.16">16%, tasa general</option>
                <option value="0">0%, alimentos y medicinas</option>
              </select>
            </Field>
            <Field
              label="Existencia"
              hint={editId ? 'Para compras usa «Registrar entrada»: queda registrada en el historial.' : null}
            >
              <input
                className="input num"
                type="number"
                min="0"
                step={unidadSel?.permite_fraccion ? '0.01' : '1'}
                value={form.stock}
                onChange={set('stock')}
                required
              />
            </Field>
            {editId && (
              <Field label="Estatus" className="span-2">
                <select className="input" value={form.estatus} onChange={set('estatus')}>
                  <option value="ACTIVO">Activo: se vende en caja</option>
                  <option value="INACTIVO">Inactivo: oculto en caja</option>
                </select>
              </Field>
            )}
          </>
        )}
      </FormModal>

      <FormModal
        open={!!entrada}
        title="Registrar entrada de inventario"
        subtitle={entrada ? `${entrada.producto.nombre}. Existencia actual: ${Number(entrada.producto.stock)}` : ''}
        onClose={() => setEntrada(null)}
        onSubmit={saveEntrada}
        submitting={saving}
        submitLabel="Registrar entrada"
      >
        {entrada && (
          <>
            <Field
              label="Cantidad que entra"
              hint={
                entrada.form.cantidad && Number(entrada.form.cantidad) > 0
                  ? `Nueva existencia: ${Number(entrada.producto.stock) + Number(entrada.form.cantidad)}`
                  : entrada.producto.permite_fraccion ? 'Admite decimales' : 'Solo números enteros'
              }
            >
              <input
                className="input num"
                type="number"
                min={entrada.producto.permite_fraccion ? '0.01' : '1'}
                step={entrada.producto.permite_fraccion ? '0.01' : '1'}
                value={entrada.form.cantidad}
                onChange={setE('cantidad')}
                required
              />
            </Field>
            <Field label="Proveedor" hint="Opcional">
              <select className="input" value={entrada.form.proveedor_id} onChange={setE('proveedor_id')}>
                <option value="">Sin proveedor (ajuste)</option>
                {proveedores.filter((p) => p.estatus === 'ACTIVO').map((p) => (
                  <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Costo unitario"
              hint={entrada.form.proveedor_id ? 'Si lo capturas, se actualiza el precio de compra del proveedor' : 'Opcional'}
            >
              <div className="input-prefix">
                <span>$</span>
                <input className="input num" type="number" min="0.01" step="0.01" value={entrada.form.costo_unitario} onChange={setE('costo_unitario')} />
              </div>
            </Field>
            <Field label="Nota" hint="Ej. número de factura del proveedor">
              <input className="input" maxLength={255} value={entrada.form.nota} onChange={setE('nota')} required />
            </Field>
          </>
        )}
      </FormModal>
    </>
  );
}
