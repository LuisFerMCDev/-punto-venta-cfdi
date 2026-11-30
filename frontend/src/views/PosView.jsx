import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, FileCode2, Mail, Minus, PackageSearch, Plus, X } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtMoney, includesText, toneFromId } from '../lib/format';
import { Badge, EmptyState, Modal, SearchInput, Spinner } from '../components/ui';

const fechaTicket = new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const LOW_STOCK = 5;

export default function PosView({ productos, clientes, formasPago, metodosPago, categorias, notify, reload, user }) {
  const [search, setSearch] = useState('');
  const [categoria, setCategoria] = useState('all');
  // El ticket sobrevive a una recarga de la página (F5) dentro de la misma pestaña
  const [cart, setCart] = useState(() => {
    try {
      const guardado = JSON.parse(sessionStorage.getItem('pos_ticket') || '[]');
      return Array.isArray(guardado) ? guardado : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem('pos_ticket', JSON.stringify(cart));
    } catch {
      /* almacenamiento no disponible */
    }
  }, [cart]);

  // Cuando se recargan los productos (otra pestaña cambió precio, existencia o estatus),
  // el ticket se actualiza con los datos vigentes en lugar de cobrar con datos viejos.
  useEffect(() => {
    setCart((prev) => {
      if (!prev.length) return prev;
      const quitados = [];
      const next = prev
        .map((i) => {
          const p = productos.find((x) => x.id_producto === i.id_producto);
          if (!p || p.estatus !== 'ACTIVO' || Number(p.stock) <= 0) {
            quitados.push(i.nombre);
            return null;
          }
          return { ...p, cantidad: Math.min(i.cantidad, Number(p.stock)) };
        })
        .filter(Boolean);
      if (quitados.length) notify('info', `Se quitó del ticket por no estar disponible: ${quitados.join(', ')}.`);
      return next;
    });
  }, [productos]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cliente, setCliente] = useState('');
  const [forma, setForma] = useState('');
  const [metodo, setMetodo] = useState('');
  const [recibido, setRecibido] = useState('');
  const [submitting, setSubmitting] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const searchRef = useRef(null);
  const [ahora, setAhora] = useState(() => new Date());

  // Reloj del ticket
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  // Valores por defecto al cargar catálogos
  useEffect(() => {
    // Cliente por defecto: Público en general (o el primer cliente activo).
    // Si el cliente elegido se desactiva, se cambia a uno válido.
    const activos = clientes.filter((c) => c.estatus === 'ACTIVO');
    if (!activos.some((c) => String(c.id_cliente) === cliente)) {
      const porDefecto = activos.find((c) => c.rfc === 'XAXX010101000') || activos[0];
      setCliente(porDefecto ? String(porDefecto.id_cliente) : '');
    }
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
      let cfdiInfo = null;
      if (timbrar) {
        try {
          cfdiInfo = await apiRequest(`/ventas/${sale.id_venta}/timbrar`, { method: 'POST' });
        } catch (err) {
          notify('error', `La venta se registró, pero no se pudo timbrar: ${err.message}`);
        }
      }
      const cli = clientes.find((c) => String(c.id_cliente) === cliente);
      setReceipt({
        ...sale,
        uuid: cfdiInfo?.uuid_folio_fiscal || null,
        envio: cfdiInfo?.estatus_envio || null,
        buzon: Boolean(cfdiInfo?.buzon_prueba),
        correo: cfdiInfo?.correo_enviado_a || null,
        piezas,
        fecha: new Date(),
        lineas: cart.map((i) => ({ id: i.id_producto, nombre: i.nombre, cantidad: i.cantidad, precio: Number(i.precio_venta) })),
        cliente: cli ? cli.nombre_razon_social : '',
        rfc: cli ? cli.rfc : '',
        forma: formaSel ? formaSel.descripcion : '',
        recibido: esEfectivo && recibido !== '' ? Number(recibido) : null,
        cambio: esEfectivo && recibido !== '' ? cambio : null
      });
      setCart([]);
      setRecibido('');
      reload();
    } catch (err) {
      // Si cambió un precio, la existencia o un producto se desactivó, se recargan los datos
      // y el ticket se actualiza solo para que el cajero vea el total correcto.
      if (/no coincide con el total|Stock insuficiente|inactivo|no existe/i.test(err.message)) {
        await reload();
        notify('error', `${err.message} El ticket se actualizó con los datos vigentes; revisa el total y cobra de nuevo.`);
      } else {
        notify('error', err.message);
      }
    } finally {
      setSubmitting(null);
    }
  }

  function closeReceipt() {
    setReceipt(null);
    setTimeout(() => searchRef.current?.focus(), 50);
  }

  async function descargarPdf() {
    if (!receipt) return;
    try {
      const blob = await apiRequest(`/ventas/${receipt.id_venta}/pdf`, { blob: true });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CFDI_${receipt.folio}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify('error', err.message);
    }
  }

  const metodoSel = metodosPago.find((m) => String(m.id_metodo_pago) === metodo);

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
              placeholder="Busca por nombre o clave SAT y presiona Enter"
              shortcut="/"
              autoFocus
            />
            <div className="chips" role="tablist" aria-label="Filtrar por categoría">
              <button className={`chip ${categoria === 'all' ? 'on' : ''}`} onClick={() => setCategoria('all')}>
                Todos ({activos.length})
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
                text={search ? `Ningún producto activo coincide con "${search.length > 40 ? `${search.slice(0, 40)}…` : search}". Revisa la clave o búscalo por nombre.` : 'No hay productos activos en esta categoría.'}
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
                    {qty > 0 && <span className="qty-bubble" aria-label={`${qty} en el ticket`}>{qty}</span>}
                    <div className="p-top">
                      <Badge className={`badge-tone ${toneFromId(p.categoria_id)}`}>{p.nombre_categoria}</Badge>
                      {Number(p.tasa_iva) === 0 && <span className="muted">IVA 0%</span>}
                    </div>
                    <div className="p-name">{p.nombre}</div>
                    <div className="p-bottom">
                      <span className="p-price">{fmtMoney(p.precio_venta)}</span>
                      <span className={`p-stock ${stockClass}`}>
                        {stock === 0 ? 'Agotado' : `Quedan ${disponible}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className="pos-side" aria-label="Ticket de venta">
          <div className="printer">
            <div className="paper">
              <div className="paper-head">
                <strong>CAJA CFDI</strong>
                <span className="paper-faint">{fechaTicket.format(ahora)}</span>
                <br />
                <span className="paper-faint">Atiende {user?.nombre}</span>
              </div>
              <hr className="paper-rule" />

              <div className="ticket-lines" aria-live="polite">
                {cart.length === 0 ? (
                  <div className="ticket-empty">
                    Ticket vacío.
                    <br />
                    Toca un producto o escribe su nombre y presiona <kbd>Enter</kbd>.
                  </div>
                ) : (
                  cart.map((i) => (
                    <div className="line" key={i.id_producto}>
                      <div className="line-name">{i.nombre}</div>
                      <div className="line-calc">
                        <div className="stepper">
                          <button onClick={() => setQty(i.id_producto, i.cantidad - 1)} aria-label={`Quitar uno de ${i.nombre}`}>
                            <Minus size={13} />
                          </button>
                          <span className="qty">{i.cantidad}</span>
                          <button
                            onClick={() => setQty(i.id_producto, i.cantidad + 1)}
                            disabled={i.cantidad >= Number(i.stock)}
                            aria-label={`Agregar uno de ${i.nombre}`}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                        <span className="paper-faint">x {fmtMoney(i.precio_venta)}</span>
                        <span>{fmtMoney(Number(i.precio_venta) * i.cantidad)}</span>
                        <span className="stepper">
                          <button className="remove" onClick={() => setQty(i.id_producto, 0)} aria-label={`Eliminar ${i.nombre} del ticket`}>
                            <X size={13} />
                          </button>
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <hr className="paper-rule" />
              <div className="paper-row">
                <span>Subtotal, {piezas} {piezas === 1 ? 'artículo' : 'artículos'}</span>
                <span>{fmtMoney(subtotal)}</span>
              </div>
              <div className="paper-row">
                <span>IVA{exentos ? ' (16% y 0%)' : ' 16%'}</span>
                <span>{fmtMoney(iva)}</span>
              </div>
              <div className="paper-row paper-total">
                <span>Total</span>
                <span>{fmtMoney(total)}</span>
              </div>
            </div>
          </div>

          <div className="card counter">
            <div className="pay-grid">
              <label className="field full">
                <span className="field-label">Cliente</span>
                <select className="input" value={cliente} onChange={(e) => setCliente(e.target.value)}>
                  {clientes
                    .filter((c) => c.estatus === 'ACTIVO')
                    .map((c) => (
                      <option key={c.id_cliente} value={c.id_cliente}>
                        {c.nombre_razon_social} ({c.rfc})
                      </option>
                    ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Forma de pago</span>
                <select className="input" value={forma} onChange={(e) => changeForma(e.target.value)}>
                  {formasPago.map((f) => (
                    <option key={f.id_forma_pago} value={f.id_forma_pago}>
                      {f.descripcion} ({f.clave_sat})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Método</span>
                <select className="input" value={metodo} onChange={(e) => setMetodo(e.target.value)} title={metodoSel?.descripcion}>
                  {metodosPago.map((m) => (
                    <option key={m.id_metodo_pago} value={m.id_metodo_pago}>
                      {m.clave_sat}, {m.descripcion.toLowerCase()}
                    </option>
                  ))}
                </select>
              </label>
              {esEfectivo && (
                <label className={`field ${recibido !== '' && cart.length > 0 ? '' : 'full'}`}>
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
              {esEfectivo && recibido !== '' && cart.length > 0 && (
                <div className={`change ${faltaEfectivo ? 'bad' : 'ok'}`} role="status">
                  <span>{faltaEfectivo ? 'Faltan' : 'Cambio'}</span>
                  <span>{fmtMoney(Math.abs(cambio))}</span>
                </div>
              )}
            </div>

            <div className="checkout-actions">
              <button
                className="btn btn-primary btn-lg"
                onClick={() => checkout(false)}
                disabled={!cart.length || !cliente || !!submitting || faltaEfectivo}
              >
                {submitting === 'cobrar' ? <Spinner size={18} /> : <CheckCircle2 size={18} />}
                Cobrar {cart.length > 0 && fmtMoney(total)}
              </button>
              <button
                className="btn btn-secondary btn-lg"
                onClick={() => checkout(true)}
                disabled={!cart.length || !cliente || !!submitting || faltaEfectivo}
                title="Cobrar y generar la factura (CFDI)"
              >
                {submitting === 'timbrar' ? <Spinner size={18} /> : <FileCode2 size={18} />}
                Cobrar y facturar
              </button>
            </div>
            {cart.length > 0 && (
              <button className="btn btn-ghost btn-sm" onClick={() => setCart([])} style={{ justifySelf: 'start' }}>
                Vaciar ticket
              </button>
            )}
          </div>
        </aside>
      </div>

      {cart.length > 0 && (
        <button
          className="btn btn-primary btn-lg mobile-cart-bar"
          onClick={() => document.querySelector('.pos-side')?.scrollIntoView({ behavior: 'smooth' })}
        >
          <span>Ver ticket ({piezas})</span>
          <span>{fmtMoney(total)}</span>
        </button>
      )}

      <Modal
        open={!!receipt}
        title={receipt ? `Venta ${receipt.folio} cobrada` : ''}
        onClose={closeReceipt}
        footer={
          <>
            {receipt?.envio === 'ENVIADO' && receipt?.buzon && (
              <a
                className="btn btn-secondary"
                href={`${window.location.protocol}//${window.location.hostname}:8025`}
                target="_blank"
                rel="noreferrer"
              >
                <Mail size={16} /> Ver correo enviado
              </a>
            )}
            {receipt?.uuid && (
              <button className="btn btn-secondary" onClick={descargarPdf}>
                <Download size={16} /> Descargar PDF
              </button>
            )}
            <button className="btn btn-primary" onClick={closeReceipt}>
              Nueva venta
            </button>
          </>
        }
      >
        {receipt && (
          <div className="receipt-wrap">
            <div className="printer">
              <div className="paper">
                <div className="paper-head">
                  <strong>CAJA CFDI</strong>
                  <span className="paper-faint">{fechaTicket.format(receipt.fecha)}</span>
                  <br />
                  Folio <span className="folio">{receipt.folio}</span>
                </div>
                <hr className="paper-rule" />
                {receipt.lineas.map((l) => (
                  <div key={l.id} className="line">
                    <div className="line-name">{l.nombre}</div>
                    <div className="paper-row">
                      <span className="paper-faint">{l.cantidad} x {fmtMoney(l.precio)}</span>
                      <span>{fmtMoney(l.cantidad * l.precio)}</span>
                    </div>
                  </div>
                ))}
                <hr className="paper-rule" />
                <div className="paper-row"><span>Subtotal</span><span>{fmtMoney(receipt.subtotal)}</span></div>
                <div className="paper-row"><span>IVA</span><span>{fmtMoney(receipt.iva)}</span></div>
                <div className="paper-row paper-total"><span>Total</span><span>{fmtMoney(receipt.total)}</span></div>
                <div className="stamp-row">
                  <div className="stamp" aria-label={receipt.uuid ? 'Pagado y facturado' : 'Pagado'}>
                    PAGADO
                    {receipt.uuid && <small>CFDI TIMBRADO</small>}
                  </div>
                </div>
                <hr className="paper-rule" />
                <div className="paper-row"><span>{receipt.forma}</span><span>{receipt.metodo_pago}</span></div>
                {receipt.recibido !== null && (
                  <>
                    <div className="paper-row"><span>Recibido</span><span>{fmtMoney(receipt.recibido)}</span></div>
                    <div className="paper-row"><span>Cambio</span><span>{fmtMoney(receipt.cambio)}</span></div>
                  </>
                )}
                <hr className="paper-rule" />
                <div className="paper-faint">
                  Cliente: {receipt.cliente}
                  <br />
                  RFC {receipt.rfc}
                  {receipt.uuid && (
                    <>
                      <br />
                      UUID {receipt.uuid}
                      <br />
                      {receipt.envio === 'ENVIADO'
                        ? `PDF y XML enviados a ${receipt.correo}`
                        : receipt.envio === 'NO_APLICA'
                          ? 'Público en general: sin envío por correo'
                          : receipt.envio === 'SIN_CORREO'
                            ? 'Cliente sin correo registrado'
                            : 'Correo no enviado; descarga el PDF'}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
