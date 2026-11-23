import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileCode2, Minus, PackageSearch, Plus, Receipt, ShoppingBag, Trash2, X } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtMoney, includesText, toneFromId } from '../lib/format';
import { Badge, EmptyState, Modal, SearchInput, Spinner } from '../components/ui';

const LOW_STOCK = 5;

export default function PosView({ productos, clientes, formasPago, metodosPago, categorias, notify, reload, onViewXml }) {
  const [search, setSearch] = useState('');
  const [categoria, setCategoria] = useState('all');
  const [cart, setCart] = useState([]);
  const [cliente, setCliente] = useState('');
  const [forma, setForma] = useState('');
  const [metodo, setMetodo] = useState('');
  const [recibido, setRecibido] = useState('');
  const [submitting, setSubmitting] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const searchRef = useRef(null);

  // Valores por defecto al cargar catálogos
  useEffect(() => {
    if (!cliente && clientes.length) setCliente(String(clientes[0].id_cliente));
  }, [clientes, cliente]);
  useEffect(() => {
    if (!forma && formasPago.length) setForma(String(formasPago[0].id_forma_pago));
  }, [formasPago, forma]);
  useEffect(() => {
    const pue = metodosPago.find((m) => m.clave_sat === 'PUE');
    if (!metodo && pue) setMetodo(String(pue.id_metodo_pago));
  }, [metodosPago, metodo]);

  // Atajo "/" para buscar
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (e.key === '/' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const formaSel = formasPago.find((f) => String(f.id_forma_pago) === forma);
  const esEfectivo = formaSel?.clave_sat === '01';

  function changeForma(id) {
    setForma(id);
    const f = formasPago.find((x) => String(x.id_forma_pago) === id);
    const clave = f?.clave_sat === '99' ? 'PPD' : 'PUE';
    const m = metodosPago.find((x) => x.clave_sat === clave);
    if (m) setMetodo(String(m.id_metodo_pago));
    if (f?.clave_sat !== '01') setRecibido('');
  }

  const activos = useMemo(() => productos.filter((p) => p.estatus === 'ACTIVO'), [productos]);
  const filtered = useMemo(
    () =>
      activos.filter(
        (p) =>
          (categoria === 'all' || String(p.categoria_id) === categoria) &&
          (includesText(p.nombre, search) || String(p.clave_sat_id).startsWith(search.trim()))
      ),
    [activos, categoria, search]
  );

  const qtyOf = (id) => cart.find((i) => i.id_producto === id)?.cantidad || 0;

  function add(prod) {
    const current = qtyOf(prod.id_producto);
    if (current + 1 > Number(prod.stock)) {
      notify('error', `Solo hay ${prod.stock} de "${prod.nombre}" en existencia.`);
      return;
    }
    setCart((prev) =>
      current
        ? prev.map((i) => (i.id_producto === prod.id_producto ? { ...i, cantidad: i.cantidad + 1 } : i))
        : [...prev, { ...prod, cantidad: 1 }]
    );
  }

  function setQty(id, qty) {
    setCart((prev) =>
      prev
        .map((i) => (i.id_producto === id ? { ...i, cantidad: Math.min(qty, Number(i.stock)) } : i))
        .filter((i) => i.cantidad > 0)
    );
  }

  function onSearchKey(e) {
    if (e.key === 'Enter' && filtered.length > 0) {
      add(filtered[0]);
      setSearch('');
    }
    if (e.key === 'Escape') setSearch('');
  }

  // Mismo cálculo que el servidor: importe e IVA redondeados por renglón con la tasa de cada producto
  const r2 = (n) => Math.round(n * 100) / 100;
  const subtotal = cart.reduce((s, i) => r2(s + r2(Number(i.precio_venta) * i.cantidad)), 0);
  const iva = cart.reduce((s, i) => r2(s + r2(r2(Number(i.precio_venta) * i.cantidad) * Number(i.tasa_iva ?? 0.16))), 0);
  const exentos = cart.some((i) => Number(i.tasa_iva) === 0);
  const total = r2(subtotal + iva);
  const piezas = cart.reduce((s, i) => s + i.cantidad, 0);
  const recibidoNum = Number(recibido);
  const cambio = recibidoNum - total;
  const faltaEfectivo = esEfectivo && recibido !== '' && cambio < 0;

  async function checkout(timbrar) {
    if (!cart.length || submitting) return;
    setSubmitting(timbrar ? 'timbrar' : 'cobrar');
    try {
      const sale = await apiRequest('/ventas', {
        method: 'POST',
        body: JSON.stringify({
          cliente_id: Number(cliente),
          metodo_pago_id: Number(metodo),
          items: cart.map((c) => ({ producto_id: c.id_producto, cantidad: c.cantidad })),
          formas_pago: [{ forma_pago_id: Number(forma), monto: total }]
        })
      });
      let uuid = null;
      if (timbrar) {
        try {
          const cfdi = await apiRequest(`/ventas/${sale.id_venta}/timbrar`, { method: 'POST' });
          uuid = cfdi.uuid_folio_fiscal;
        } catch (err) {
          notify('error', `La venta se registró, pero no se pudo timbrar: ${err.message}`);
        }
      }
      const cli = clientes.find((c) => String(c.id_cliente) === cliente);
      setReceipt({
        ...sale,
        uuid,
        piezas,
        cliente: cli ? `${cli.nombre_razon_social}` : '',
        forma: formaSel ? `${formaSel.clave_sat} · ${formaSel.descripcion}` : '',
        cambio: esEfectivo && recibido !== '' ? cambio : null
      });
      setCart([]);
      setRecibido('');
      reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSubmitting(null);
    }
  }

  function closeReceipt() {
    setReceipt(null);
    setTimeout(() => searchRef.current?.focus(), 50);
  }

  return (
    <>
      <div className="pos">
        <div className="pos-catalog">
          <div className="card pos-search">
            <SearchInput
              inputRef={searchRef}
              value={search}
              onChange={setSearch}
              onKeyDown={onSearchKey}
              placeholder="Buscar producto o clave SAT… (Enter agrega el primero)"
              shortcut="/"
              autoFocus
            />
            <div className="chips" role="tablist" aria-label="Filtrar por categoría">
              <button className={`chip ${categoria === 'all' ? 'on' : ''}`} onClick={() => setCategoria('all')}>
                Todos · {activos.length}
              </button>
              {categorias.map((c) => (
                <button
                  key={c.id_categoria}
                  className={`chip ${categoria === String(c.id_categoria) ? 'on' : ''}`}
                  onClick={() => setCategoria(String(c.id_categoria))}
                >
                  {c.nombre_categoria}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={PackageSearch}
                title="Sin resultados"
                text={search ? `No hay productos que coincidan con "${search}".` : 'No hay productos activos en esta categoría.'}
              />
            </div>
          ) : (
            <div className="products-grid">
              {filtered.map((p) => {
                const qty = qtyOf(p.id_producto);
                const stock = Number(p.stock);
                const disponible = stock - qty;
                const stockClass = stock === 0 ? 'out' : stock <= LOW_STOCK ? 'low' : '';
                return (
                  <button
                    key={p.id_producto}
                    className={`product ${qty ? 'in-cart' : ''}`}
                    onClick={() => add(p)}
                    disabled={disponible <= 0 && !qty}
                    title={`Agregar ${p.nombre}`}
                  >
                    {qty > 0 && <span className="qty-bubble">{qty}</span>}
                    <div className="p-top">
                      <Badge className={`badge-tone ${toneFromId(p.categoria_id)}`}>{p.nombre_categoria}</Badge>
                      <span className="code-pill">{Number(p.tasa_iva) === 0 ? 'IVA 0%' : p.clave_sat_id}</span>
                    </div>
                    <div className="p-name">{p.nombre}</div>
                    <div className="p-bottom">
                      <span className="p-price">{fmtMoney(p.precio_venta)}</span>
                      <span className={`p-stock ${stockClass}`}>
                        {stock === 0 ? 'Agotado' : `${disponible} ${p.unidad_clave_sat === 'E48' ? 'disp.' : 'pzas'}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className="card ticket" aria-label="Ticket de venta">
          <div className="ticket-head">
            <h3>
              <ShoppingBag size={18} /> Ticket
            </h3>
            {cart.length > 0 ? (
              <button className="btn btn-ghost btn-sm" onClick={() => setCart([])}>
                <X size={14} /> Vaciar
              </button>
            ) : (
              <span className="muted" style={{ fontSize: '0.8rem' }}>Nueva venta</span>
            )}
          </div>

          <div className="ticket-body">
            {cart.length === 0 ? (
              <div className="ticket-empty">
                <Receipt size={40} />
                <div>Toca un producto o búscalo y presiona <kbd>Enter</kbd> para agregarlo.</div>
              </div>
            ) : (
              cart.map((i) => (
                <div className="line" key={i.id_producto}>
                  <div>
                    <div className="line-name">{i.nombre}</div>
                    <div className="line-unit">{fmtMoney(i.precio_venta)} c/u</div>
                  </div>
                  <div className="line-total">{fmtMoney(i.precio_venta * i.cantidad)}</div>
                  <div className="line-controls">
                    <div className="stepper">
                      <button onClick={() => setQty(i.id_producto, i.cantidad - 1)} aria-label="Quitar uno">
                        <Minus size={14} />
                      </button>
                      <span>{i.cantidad}</span>
                      <button
                        onClick={() => setQty(i.id_producto, i.cantidad + 1)}
                        disabled={i.cantidad >= Number(i.stock)}
                        aria-label="Agregar uno"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <button className="icon-btn danger" onClick={() => setQty(i.id_producto, 0)} aria-label={`Eliminar ${i.nombre}`}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="ticket-foot">
            <div className="pay-grid">
              <label className="field full">
                <span className="field-label">Cliente (receptor del CFDI)</span>
                <select className="input" value={cliente} onChange={(e) => setCliente(e.target.value)}>
                  {clientes
                    .filter((c) => c.estatus === 'ACTIVO')
                    .map((c) => (
                      <option key={c.id_cliente} value={c.id_cliente}>
                        {c.nombre_razon_social} · {c.rfc}
                      </option>
                    ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Forma de pago</span>
                <select className="input" value={forma} onChange={(e) => changeForma(e.target.value)}>
                  {formasPago.map((f) => (
                    <option key={f.id_forma_pago} value={f.id_forma_pago}>
                      {f.clave_sat} · {f.descripcion}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Método de pago</span>
                <select className="input" value={metodo} onChange={(e) => setMetodo(e.target.value)}>
                  {metodosPago.map((m) => (
                    <option key={m.id_metodo_pago} value={m.id_metodo_pago}>
                      {m.clave_sat} · {m.descripcion}
                    </option>
                  ))}
                </select>
              </label>
              {esEfectivo && (
                <label className="field full">
                  <span className="field-label">Efectivo recibido</span>
                  <div className="input-prefix">
                    <span>$</span>
                    <input
                      className="input num"
                      type="number"
                      min="0"
                      step="0.5"
                      inputMode="decimal"
                      placeholder={total ? total.toFixed(2) : '0.00'}
                      value={recibido}
                      onChange={(e) => setRecibido(e.target.value)}
                    />
                  </div>
                </label>
              )}
            </div>

            <div className="totals">
              <div className="row">
                <span>Subtotal · {piezas} {piezas === 1 ? 'artículo' : 'artículos'}</span>
                <span>{fmtMoney(subtotal)}</span>
              </div>
              <div className="row">
                <span>IVA{exentos ? ' (16% y 0%)' : ' 16%'}</span>
                <span>{fmtMoney(iva)}</span>
              </div>
              <div className="row grand">
                <span>Total</span>
                <span>{fmtMoney(total)}</span>
              </div>
            </div>

            {esEfectivo && recibido !== '' && cart.length > 0 && (
              <div className={`change ${faltaEfectivo ? 'bad' : 'ok'}`}>
                <span>{faltaEfectivo ? 'Faltan' : 'Cambio'}</span>
                <span>{fmtMoney(Math.abs(cambio))}</span>
              </div>
            )}

            <div className="checkout-actions">
              <button
                className="btn btn-primary btn-lg"
                onClick={() => checkout(false)}
                disabled={!cart.length || !!submitting || faltaEfectivo}
              >
                {submitting === 'cobrar' ? <Spinner size={18} /> : <CheckCircle2 size={18} />}
                Cobrar {cart.length > 0 && fmtMoney(total)}
              </button>
              <button
                className="btn btn-secondary btn-lg"
                onClick={() => checkout(true)}
                disabled={!cart.length || !!submitting || faltaEfectivo}
                title="Cobrar y generar el XML del CFDI"
              >
                {submitting === 'timbrar' ? <Spinner size={18} /> : <FileCode2 size={18} />}
                + CFDI
              </button>
            </div>
          </div>
        </aside>
      </div>

      <Modal
        open={!!receipt}
        title=""
        onClose={closeReceipt}
        footer={
          <>
            {receipt?.uuid && (
              <button className="btn btn-secondary" onClick={() => { onViewXml(receipt.id_venta, receipt.folio); closeReceipt(); }}>
                <FileCode2 size={16} /> Ver XML
              </button>
            )}
            <button className="btn btn-primary" onClick={closeReceipt}>
              Nueva venta
            </button>
          </>
        }
      >
        {receipt && (
          <div className="receipt">
            <div className="receipt-icon">
              <CheckCircle2 size={30} />
            </div>
            <h3>Venta registrada</h3>
            <div className="receipt-amount">{fmtMoney(receipt.total)}</div>
            <dl className="receipt-rows">
              <div><dt>Folio</dt><dd className="mono">{receipt.folio}</dd></div>
              <div><dt>Cliente</dt><dd>{receipt.cliente}</dd></div>
              <div><dt>Pago</dt><dd>{receipt.forma} · {receipt.metodo_pago}</dd></div>
              <div><dt>Artículos</dt><dd>{receipt.piezas}</dd></div>
              {receipt.cambio !== null && (
                <div><dt>Cambio</dt><dd style={{ color: 'var(--success)' }}>{fmtMoney(receipt.cambio)}</dd></div>
              )}
              <div>
                <dt>CFDI</dt>
                <dd>{receipt.uuid ? <span className="mono">{receipt.uuid}</span> : <Badge tone="warning">Sin timbrar</Badge>}</dd>
              </div>
            </dl>
          </div>
        )}
      </Modal>
    </>
  );
}
