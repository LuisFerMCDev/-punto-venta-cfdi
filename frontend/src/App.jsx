import React, { useEffect, useState } from 'react';
import { apiRequest } from './api';

const MODULES = [
  { id: 'pos', label: '🛒 Punto de Venta' },
  { id: 'ventas', label: '🧾 Ventas y CFDI (XML)' },
  { id: 'productos', label: '📦 Productos / Servicios' },
  { id: 'clientes', label: '👥 Clientes (RFC)' },
  { id: 'proveedores', label: '🚚 Proveedores' },
  { id: 'catalogos', label: '📚 Catálogos SAT' },
  { id: 'empleados', label: '🪪 Empleados', roles: ['ADMIN'] },
  { id: 'bitacora', label: '📝 Bitácora' }
];

const EMPTY_EMP = { nombre: '', usuario: '', password: '', rol: 'CAJERO', estatus: 'ACTIVO' };

export default function App() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('pos_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [activeTab, setActiveTab] = useState('pos');
  const [loginForm, setLoginForm] = useState({ usuario: '', password: '' });
  const [authError, setAuthError] = useState('');

  // Shared state
  const [productos, setProductos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [ventas, setVentas] = useState([]);
  const [bitacora, setBitacora] = useState([]);
  const [regimenes, setRegimenes] = useState([]);
  const [unidades, setUnidades] = useState([]);
  const [formasPago, setFormasPago] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [metodosPago, setMetodosPago] = useState([]);
  const [clavesSat, setClavesSat] = useState([]);
  const [empleados, setEmpleados] = useState([]);

  const [banner, setBanner] = useState({ type: '', text: '' });
  const [xmlModal, setXmlModal] = useState(null);

  // POS cart state
  const [searchProd, setSearchProd] = useState('');
  const [cart, setCart] = useState([]);
  const [selectedCliente, setSelectedCliente] = useState('');
  const [selectedFormaPago, setSelectedFormaPago] = useState('');
  const [selectedMetodoPago, setSelectedMetodoPago] = useState('');

  // Forms
  const [newProd, setNewProd] = useState({
    clave_sat_id: '', categoria_id: '', unidad_medida_id: '', nombre: '', precio_venta: '', stock: ''
  });
  const [newClient, setNewClient] = useState({
    nombre_razon_social: '', rfc: '', regimen_fiscal_id: '', email: ''
  });
  const [newProv, setNewProv] = useState({ razon_social: '', rfc: '', telefono: '' });
  const [newProvProd, setNewProvProd] = useState({ proveedor_id: '', producto_id: '', precio_compra: '', codigo_proveedor: '' });
  const [empForm, setEmpForm] = useState(EMPTY_EMP);
  const [editingEmpId, setEditingEmpId] = useState(null);

  function notify(type, text) {
    setBanner({ type, text });
    setTimeout(() => setBanner({ type: '', text: '' }), 4500);
  }

  async function loadAllData() {
    try {
      const isAdmin = user?.rol === 'ADMIN';
      const [prods, clis, provs, vts, regs, unis, fps, cats, bits, mps, claves, emps] = await Promise.all([
        apiRequest('/productos'),
        apiRequest('/clientes'),
        apiRequest('/proveedores'),
        apiRequest('/ventas'),
        apiRequest('/catalogos/regimenes'),
        apiRequest('/catalogos/unidades'),
        apiRequest('/catalogos/formas-pago'),
        apiRequest('/catalogos/categorias'),
        apiRequest('/bitacora'),
        apiRequest('/catalogos/metodos-pago'),
        apiRequest('/catalogos/claves-productos'),
        isAdmin ? apiRequest('/empleados') : Promise.resolve([])
      ]);
      setProductos(prods);
      setClientes(clis);
      setProveedores(provs);
      setVentas(vts);
      setRegimenes(regs);
      setUnidades(unis);
      setFormasPago(fps);
      setCategorias(cats);
      setBitacora(bits);
      setMetodosPago(mps);
      setClavesSat(claves);
      setEmpleados(emps);

      if (!selectedCliente && clis.length > 0) setSelectedCliente(String(clis[0].id_cliente));
      if (!selectedFormaPago && fps.length > 0) setSelectedFormaPago(String(fps[0].id_forma_pago));
      if (!selectedMetodoPago) {
        const pue = mps.find((m) => m.clave_sat === 'PUE');
        if (pue) setSelectedMetodoPago(String(pue.id_metodo_pago));
      }
    } catch (err) {
      notify('error', err.message);
    }
  }

  useEffect(() => {
    if (user) {
      loadAllData();
    }
  }, [user]);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify(loginForm)
      });
      localStorage.setItem('pos_token', res.token);
      localStorage.setItem('pos_user', JSON.stringify(res.empleado));
      setUser(res.empleado);
    } catch (err) {
      setAuthError(err.message);
    }
  }

  function handleLogout() {
    localStorage.removeItem('pos_token');
    localStorage.removeItem('pos_user');
    setUser(null);
    setCart([]);
  }

  function addToCart(prod) {
    setCart((prev) => {
      const existing = prev.find((i) => i.id_producto === prod.id_producto);
      if (existing) {
        if (existing.cantidad + 1 > Number(prod.stock)) {
          notify('error', `Stock máximo alcanzado para ${prod.nombre}`);
          return prev;
        }
        return prev.map((i) =>
          i.id_producto === prod.id_producto ? { ...i, cantidad: i.cantidad + 1 } : i
        );
      }
      if (Number(prod.stock) < 1) {
        notify('error', `${prod.nombre} sin stock disponible`);
        return prev;
      }
      return [...prev, { ...prod, cantidad: 1 }];
    });
  }

  function updateQty(idProducto, delta) {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id_producto !== idProducto) return item;
          const nextQty = item.cantidad + delta;
          if (nextQty > Number(item.stock)) {
            notify('error', 'No hay suficiente stock');
            return item;
          }
          return { ...item, cantidad: nextQty };
        })
        .filter((item) => item.cantidad > 0)
    );
  }

  // Regla SAT: forma 99 (Por definir) va con PPD; cualquier otra forma, con PUE
  function handleFormaPagoChange(idForma) {
    setSelectedFormaPago(idForma);
    const forma = formasPago.find((f) => String(f.id_forma_pago) === idForma);
    const clave = forma && forma.clave_sat === '99' ? 'PPD' : 'PUE';
    const metodo = metodosPago.find((m) => m.clave_sat === clave);
    if (metodo) setSelectedMetodoPago(String(metodo.id_metodo_pago));
  }

  const cartSubtotal = cart.reduce((sum, i) => sum + Number(i.precio_venta) * i.cantidad, 0);
  const cartIva = cartSubtotal * 0.16;
  const cartTotal = cartSubtotal + cartIva;

  async function handleCheckout(timbrarDespues = false) {
    if (cart.length === 0) return notify('error', 'Agrega productos al carrito.');
    try {
      const sale = await apiRequest('/ventas', {
        method: 'POST',
        body: JSON.stringify({
          cliente_id: Number(selectedCliente),
          metodo_pago_id: Number(selectedMetodoPago),
          items: cart.map((c) => ({ producto_id: c.id_producto, cantidad: c.cantidad })),
          formas_pago: [{ forma_pago_id: Number(selectedFormaPago), monto: Number(cartTotal.toFixed(2)) }]
        })
      });

      if (timbrarDespues) {
        const cfdi = await apiRequest(`/ventas/${sale.id_venta}/timbrar`, { method: 'POST' });
        notify('success', `Venta ${sale.folio} cobrada y timbrada. UUID: ${cfdi.uuid_folio_fiscal}`);
      } else {
        notify('success', `Venta ${sale.folio} registrada por $${sale.total.toFixed(2)}`);
      }
      setCart([]);
      await loadAllData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function handleTimbrar(idVenta) {
    try {
      const cfdi = await apiRequest(`/ventas/${idVenta}/timbrar`, { method: 'POST' });
      notify('success', `CFDI Timbrado con UUID: ${cfdi.uuid_folio_fiscal}`);
      await loadAllData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function handleViewXml(idVenta, folio) {
    try {
      const xml = await apiRequest(`/ventas/${idVenta}/xml`, { raw: true });
      setXmlModal({ folio, xml, idVenta });
    } catch (err) {
      notify('error', err.message);
    }
  }

  function downloadXml(xml, folio) {
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CFDI_${folio}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreateProduct(e) {
    e.preventDefault();
    try {
      await apiRequest('/productos', { method: 'POST', body: JSON.stringify(newProd) });
      notify('success', 'Producto registrado correctamente.');
      setNewProd({ clave_sat_id: '', categoria_id: '', unidad_medida_id: '', nombre: '', precio_venta: '', stock: '' });
      await loadAllData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function handleCreateClient(e) {
    e.preventDefault();
    try {
      await apiRequest('/clientes', { method: 'POST', body: JSON.stringify(newClient) });
      notify('success', 'Cliente registrado y RFC validado.');
      setNewClient({ nombre_razon_social: '', rfc: '', regimen_fiscal_id: '', email: '' });
      await loadAllData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function handleCreateProveedor(e) {
    e.preventDefault();
    try {
      await apiRequest('/proveedores', { method: 'POST', body: JSON.stringify(newProv) });
      notify('success', 'Proveedor registrado.');
      setNewProv({ razon_social: '', rfc: '', telefono: '' });
      await loadAllData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function handleAssignProvProd(e) {
    e.preventDefault();
    try {
      await apiRequest(`/proveedores/${newProvProd.proveedor_id}/productos`, {
        method: 'POST',
        body: JSON.stringify(newProvProd)
      });
      notify('success', 'Precio de compra asignado al proveedor.');
      setNewProvProd({ proveedor_id: '', producto_id: '', precio_compra: '', codigo_proveedor: '' });
      await loadAllData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function handleSaveEmpleado(e) {
    e.preventDefault();
    try {
      if (editingEmpId) {
        await apiRequest(`/empleados/${editingEmpId}`, { method: 'PUT', body: JSON.stringify(empForm) });
        notify('success', 'Empleado actualizado.');
      } else {
        await apiRequest('/empleados', { method: 'POST', body: JSON.stringify(empForm) });
        notify('success', 'Empleado registrado.');
      }
      cancelEditEmpleado();
      await loadAllData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  function startEditEmpleado(emp) {
    setEditingEmpId(emp.id_empleado);
    setEmpForm({ nombre: emp.nombre, usuario: emp.usuario, password: '', rol: emp.rol, estatus: emp.estatus });
  }

  function cancelEditEmpleado() {
    setEditingEmpId(null);
    setEmpForm(EMPTY_EMP);
  }

  async function toggleEstatusEmpleado(emp) {
    try {
      const estatus = emp.estatus === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
      await apiRequest(`/empleados/${emp.id_empleado}`, {
        method: 'PUT',
        body: JSON.stringify({ nombre: emp.nombre, usuario: emp.usuario, rol: emp.rol, estatus })
      });
      notify('success', `Empleado ${emp.usuario} ahora está ${estatus}.`);
      await loadAllData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  if (!user) {
    return (
      <div className="login-wrapper">
        <div className="login-card">
          <h1>Punto de Venta CFDI</h1>
          <p className="subtitle">Acceso de Empleados • Facturación XML SAT</p>
          {authError && <div className="alert alert-error">{authError}</div>}
          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label>Usuario</label>
              <input
                value={loginForm.usuario}
                onChange={(e) => setLoginForm({ ...loginForm, usuario: e.target.value })}
                placeholder="admin"
                required
              />
            </div>
            <div className="form-group">
              <label>Contraseña</label>
              <input
                type="password"
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                placeholder="••••••••"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              Iniciar Sesión
            </button>
          </form>
          <div style={{ marginTop: '1rem', fontSize: '0.8rem', color: '#64748b' }}>
            Demo rápida:{' '}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setLoginForm({ usuario: 'admin', password: 'admin123' })}
            >
              Admin
            </button>{' '}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setLoginForm({ usuario: 'cajero1', password: 'cajero123' })}
            >
              Cajero
            </button>
          </div>
        </div>
      </div>
    );
  }

  const filteredProducts = productos.filter(
    (p) =>
      p.estatus === 'ACTIVO' &&
      (p.nombre.toLowerCase().includes(searchProd.toLowerCase()) ||
        p.clave_sat_id.includes(searchProd))
  );

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <h2>POS • CFDI 4.0</h2>
          <span>MySQL + Express + React</span>
        </div>
        {MODULES.filter((m) => !m.roles || m.roles.includes(user.rol)).map((m) => (
          <button
            key={m.id}
            className={`nav-btn ${activeTab === m.id ? 'active' : ''}`}
            onClick={() => setActiveTab(m.id)}
          >
            {m.label}
          </button>
        ))}
        <div className="sidebar-footer">
          <div><strong>{user.nombre}</strong></div>
          <div style={{ color: '#94a3b8', marginBottom: '0.6rem' }}>Rol: {user.rol}</div>
          <button className="btn btn-danger btn-sm" style={{ width: '100%' }} onClick={handleLogout}>
            Cerrar Sesión
          </button>
        </div>
      </aside>

      <main className="main-content">
        {banner.text && (
          <div className={`alert ${banner.type === 'error' ? 'alert-error' : 'alert-success'}`}>
            {banner.text}
          </div>
        )}

        {activeTab === 'pos' && (
          <>
            <div className="page-header">
              <h1>Punto de Venta</h1>
              <span className="badge badge-blue">{productos.length} Productos en catálogo</span>
            </div>
            <div className="pos-grid">
              <div className="card">
                <div className="form-group">
                  <input
                    placeholder="Buscar producto por nombre o Clave SAT..."
                    value={searchProd}
                    onChange={(e) => setSearchProd(e.target.value)}
                  />
                </div>
                <div className="products-grid">
                  {filteredProducts.map((p) => (
                    <div key={p.id_producto} className="product-tile" onClick={() => addToCart(p)}>
                      <div>
                        <div className="meta">SAT: {p.clave_sat_id} • {p.unidad_clave_sat}</div>
                        <strong>{p.nombre}</strong>
                      </div>
                      <div>
                        <div className="price">${Number(p.precio_venta).toFixed(2)}</div>
                        <div className="meta">Stock: {p.stock}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <h3 style={{ marginBottom: '0.85rem' }}>Ticket Actual</h3>
                <div className="form-group">
                  <label>Cliente (Receptor CFDI)</label>
                  <select value={selectedCliente} onChange={(e) => setSelectedCliente(e.target.value)}>
                    {clientes.map((c) => (
                      <option key={c.id_cliente} value={c.id_cliente}>
                        {c.rfc} — {c.nombre_razon_social}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Forma de Pago (SAT)</label>
                  <select value={selectedFormaPago} onChange={(e) => handleFormaPagoChange(e.target.value)}>
                    {formasPago.map((f) => (
                      <option key={f.id_forma_pago} value={f.id_forma_pago}>
                        {f.clave_sat} — {f.descripcion}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Método de Pago (SAT)</label>
                  <select value={selectedMetodoPago} onChange={(e) => setSelectedMetodoPago(e.target.value)}>
                    {metodosPago.map((m) => (
                      <option key={m.id_metodo_pago} value={m.id_metodo_pago}>
                        {m.clave_sat} — {m.descripcion}
                      </option>
                    ))}
                  </select>
                </div>

                <hr style={{ margin: '0.85rem 0', borderColor: 'var(--border)' }} />

                {cart.length === 0 ? (
                  <p style={{ color: 'var(--muted)', padding: '1.5rem 0', textAlign: 'center' }}>
                    Selecciona productos para iniciar la venta.
                  </p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Producto</th>
                        <th>Cant</th>
                        <th>Importe</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((item) => (
                        <tr key={item.id_producto}>
                          <td>{item.nombre}</td>
                          <td>
                            <button className="btn btn-secondary btn-sm" onClick={() => updateQty(item.id_producto, -1)}>-</button>{' '}
                            <strong>{item.cantidad}</strong>{' '}
                            <button className="btn btn-secondary btn-sm" onClick={() => updateQty(item.id_producto, 1)}>+</button>
                          </td>
                          <td>${(item.precio_venta * item.cantidad).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <div style={{ marginTop: '1rem', fontSize: '0.95rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Subtotal:</span> <span>${cartSubtotal.toFixed(2)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>IVA (16%):</span> <span>${cartIva.toFixed(2)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.2rem', fontWeight: 700, marginTop: '0.4rem' }}>
                    <span>Total:</span> <span>${cartTotal.toFixed(2)}</span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: '1rem' }}>
                  <button className="btn btn-primary" onClick={() => handleCheckout(false)}>
                    Cobrar Venta
                  </button>
                  <button className="btn btn-success" onClick={() => handleCheckout(true)}>
                    Cobrar y Timbrar XML
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'ventas' && (
          <>
            <div className="page-header">
              <h1>Ventas y Comprobantes Fiscales (XML)</h1>
            </div>
            <div className="card">
              <table>
                <thead>
                  <tr>
                    <th>Folio</th>
                    <th>Fecha</th>
                    <th>Cliente</th>
                    <th>Total</th>
                    <th>Método</th>
                    <th>Estado Fiscal</th>
                    <th>Acciones CFDI</th>
                  </tr>
                </thead>
                <tbody>
                  {ventas.map((v) => (
                    <tr key={v.id_venta}>
                      <td><strong>{v.folio}</strong></td>
                      <td>{new Date(v.fecha_hora).toLocaleString()}</td>
                      <td>{v.cliente_rfc} — {v.cliente_nombre}</td>
                      <td><strong>${Number(v.total).toFixed(2)}</strong></td>
                      <td><span className="badge badge-blue">{v.metodo_pago_clave}</span></td>
                      <td>
                        {v.uuid_folio_fiscal ? (
                          <span className="badge badge-green">TIMBRADO</span>
                        ) : (
                          <span className="badge badge-yellow">SIN TIMBRAR</span>
                        )}
                      </td>
                      <td>
                        {v.uuid_folio_fiscal ? (
                          <button className="btn btn-primary btn-sm" onClick={() => handleViewXml(v.id_venta, v.folio)}>
                            Ver / Descargar XML
                          </button>
                        ) : (
                          <button className="btn btn-success btn-sm" onClick={() => handleTimbrar(v.id_venta)}>
                            Timbrar CFDI
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {activeTab === 'productos' && (
          <>
            <div className="page-header">
              <h1>Productos y Servicios</h1>
            </div>
            <div className="card">
              <h3 style={{ marginBottom: '0.85rem' }}>Nuevo Producto / Servicio</h3>
              <form onSubmit={handleCreateProduct}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Clave SAT (catálogo c_ClaveProdServ)</label>
                    <input
                      list="claves-sat"
                      placeholder="Escribe clave o descripción..."
                      value={newProd.clave_sat_id}
                      onChange={(e) => setNewProd({ ...newProd, clave_sat_id: e.target.value })}
                      required
                    />
                    <datalist id="claves-sat">
                      {clavesSat.map((c) => (
                        <option key={c.clave_sat} value={c.clave_sat}>{c.descripcion}</option>
                      ))}
                    </datalist>
                    {newProd.clave_sat_id && (
                      <small style={{ color: 'var(--muted)' }}>
                        {clavesSat.find((c) => c.clave_sat === newProd.clave_sat_id.trim())?.descripcion
                          || '⚠️ Clave no encontrada en el catálogo'}
                      </small>
                    )}
                  </div>
                  <div className="form-group">
                    <label>Nombre</label>
                    <input
                      value={newProd.nombre}
                      onChange={(e) => setNewProd({ ...newProd, nombre: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Categoría</label>
                    <select
                      value={newProd.categoria_id}
                      onChange={(e) => setNewProd({ ...newProd, categoria_id: e.target.value })}
                      required
                    >
                      <option value="">Seleccionar...</option>
                      {categorias.map((c) => (
                        <option key={c.id_categoria} value={c.id_categoria}>{c.nombre_categoria}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Unidad de Medida (SAT)</label>
                    <select
                      value={newProd.unidad_medida_id}
                      onChange={(e) => setNewProd({ ...newProd, unidad_medida_id: e.target.value })}
                      required
                    >
                      <option value="">Seleccionar...</option>
                      {unidades.map((u) => (
                        <option key={u.id_unidad} value={u.id_unidad}>{u.clave_sat} — {u.descripcion}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Precio Venta</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newProd.precio_venta}
                      onChange={(e) => setNewProd({ ...newProd, precio_venta: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Stock Inicial</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newProd.stock}
                      onChange={(e) => setNewProd({ ...newProd, stock: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">Guardar Producto</button>
              </form>
            </div>

            <div className="card">
              <table>
                <thead>
                  <tr>
                    <th>Clave SAT</th>
                    <th>Producto</th>
                    <th>Categoría</th>
                    <th>Unidad</th>
                    <th>Precio Venta</th>
                    <th>Stock</th>
                    <th>Estatus</th>
                  </tr>
                </thead>
                <tbody>
                  {productos.map((p) => (
                    <tr key={p.id_producto}>
                      <td><code>{p.clave_sat_id}</code></td>
                      <td>{p.nombre}</td>
                      <td>{p.nombre_categoria}</td>
                      <td>{p.unidad_clave_sat} ({p.unidad_descripcion})</td>
                      <td>${Number(p.precio_venta).toFixed(2)}</td>
                      <td>{p.stock}</td>
                      <td><span className="badge badge-green">{p.estatus}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {activeTab === 'clientes' && (
          <>
            <div className="page-header">
              <h1>Clientes y Validación RFC</h1>
            </div>
            <div className="card">
              <h3 style={{ marginBottom: '0.85rem' }}>Registrar Cliente</h3>
              <form onSubmit={handleCreateClient}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Nombre o Razón Social</label>
                    <input
                      value={newClient.nombre_razon_social}
                      onChange={(e) => setNewClient({ ...newClient, nombre_razon_social: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>RFC (12 o 13 caracteres)</label>
                    <input
                      placeholder="XAXX010101000"
                      value={newClient.rfc}
                      onChange={(e) => setNewClient({ ...newClient, rfc: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Régimen Fiscal SAT</label>
                    <select
                      value={newClient.regimen_fiscal_id}
                      onChange={(e) => setNewClient({ ...newClient, regimen_fiscal_id: e.target.value })}
                      required
                    >
                      <option value="">Seleccionar...</option>
                      {regimenes.map((r) => (
                        <option key={r.id_regimen} value={r.id_regimen}>{r.clave_sat} — {r.descripcion}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Correo Electrónico</label>
                    <input
                      type="email"
                      value={newClient.email}
                      onChange={(e) => setNewClient({ ...newClient, email: e.target.value })}
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">Registrar Cliente</button>
              </form>
            </div>

            <div className="card">
              <table>
                <thead>
                  <tr>
                    <th>RFC</th>
                    <th>Razón Social</th>
                    <th>Régimen Fiscal</th>
                    <th>Email</th>
                    <th>Estatus</th>
                  </tr>
                </thead>
                <tbody>
                  {clientes.map((c) => (
                    <tr key={c.id_cliente}>
                      <td><strong>{c.rfc}</strong></td>
                      <td>{c.nombre_razon_social}</td>
                      <td>{c.regimen_clave_sat} — {c.regimen_descripcion}</td>
                      <td>{c.email || '-'}</td>
                      <td><span className="badge badge-green">{c.estatus}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {activeTab === 'proveedores' && (
          <>
            <div className="page-header">
              <h1>Proveedores y Precios de Compra</h1>
            </div>
            <div className="pos-grid">
              <div className="card">
                <h3 style={{ marginBottom: '0.85rem' }}>Nuevo Proveedor</h3>
                <form onSubmit={handleCreateProveedor}>
                  <div className="form-group">
                    <label>Razón Social</label>
                    <input value={newProv.razon_social} onChange={(e) => setNewProv({ ...newProv, razon_social: e.target.value })} required />
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>RFC</label>
                      <input value={newProv.rfc} onChange={(e) => setNewProv({ ...newProv, rfc: e.target.value })} required />
                    </div>
                    <div className="form-group">
                      <label>Teléfono</label>
                      <input value={newProv.telefono} onChange={(e) => setNewProv({ ...newProv, telefono: e.target.value })} />
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary">Guardar Proveedor</button>
                </form>
              </div>

              <div className="card">
                <h3 style={{ marginBottom: '0.85rem' }}>Asignar Precio de Compra</h3>
                <form onSubmit={handleAssignProvProd}>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Proveedor</label>
                      <select value={newProvProd.proveedor_id} onChange={(e) => setNewProvProd({ ...newProvProd, proveedor_id: e.target.value })} required>
                        <option value="">Seleccionar...</option>
                        {proveedores.map((p) => (
                          <option key={p.id_proveedor} value={p.id_proveedor}>{p.razon_social}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Producto</label>
                      <select value={newProvProd.producto_id} onChange={(e) => setNewProvProd({ ...newProvProd, producto_id: e.target.value })} required>
                        <option value="">Seleccionar...</option>
                        {productos.map((p) => (
                          <option key={p.id_producto} value={p.id_producto}>{p.nombre}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Precio Compra</label>
                      <input type="number" step="0.01" value={newProvProd.precio_compra} onChange={(e) => setNewProvProd({ ...newProvProd, precio_compra: e.target.value })} required />
                    </div>
                    <div className="form-group">
                      <label>Código Proveedor</label>
                      <input value={newProvProd.codigo_proveedor} onChange={(e) => setNewProvProd({ ...newProvProd, codigo_proveedor: e.target.value })} />
                    </div>
                  </div>
                  <button type="submit" className="btn btn-success">Vincular Precio</button>
                </form>
              </div>
            </div>

            <div className="card">
              <table>
                <thead>
                  <tr>
                    <th>RFC</th>
                    <th>Razón Social</th>
                    <th>Teléfono</th>
                    <th>Productos y Precio Compra</th>
                  </tr>
                </thead>
                <tbody>
                  {proveedores.map((p) => (
                    <tr key={p.id_proveedor}>
                      <td><strong>{p.rfc}</strong></td>
                      <td>{p.razon_social}</td>
                      <td>{p.telefono}</td>
                      <td>
                        {p.productos.length === 0
                          ? 'Sin productos asignados'
                          : p.productos.map((pp) => (
                              <div key={pp.id_prov_prod}>
                                {pp.producto_nombre} — <strong>${Number(pp.precio_compra).toFixed(2)}</strong> ({pp.codigo_proveedor || 'S/C'})
                              </div>
                            ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {activeTab === 'catalogos' && (
          <>
            <div className="page-header">
              <h1>Catálogos SAT (Servidor de Validación)</h1>
            </div>
            <div className="pos-grid">
              <div className="card">
                <h3>Regímenes Fiscales</h3>
                <table>
                  <thead><tr><th>Clave SAT</th><th>Descripción</th></tr></thead>
                  <tbody>
                    {regimenes.map((r) => (
                      <tr key={r.id_regimen}><td><strong>{r.clave_sat}</strong></td><td>{r.descripcion}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card">
                <h3>Formas de Pago</h3>
                <table>
                  <thead><tr><th>Clave SAT</th><th>Descripción</th></tr></thead>
                  <tbody>
                    {formasPago.map((f) => (
                      <tr key={f.id_forma_pago}><td><strong>{f.clave_sat}</strong></td><td>{f.descripcion}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card">
                <h3>Métodos de Pago</h3>
                <table>
                  <thead><tr><th>Clave SAT</th><th>Descripción</th></tr></thead>
                  <tbody>
                    {metodosPago.map((m) => (
                      <tr key={m.id_metodo_pago}><td><strong>{m.clave_sat}</strong></td><td>{m.descripcion}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card">
                <h3>Claves de Productos / Servicios</h3>
                <table>
                  <thead><tr><th>Clave SAT</th><th>Descripción</th></tr></thead>
                  <tbody>
                    {clavesSat.map((c) => (
                      <tr key={c.clave_sat}><td><strong>{c.clave_sat}</strong></td><td>{c.descripcion}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card">
                <h3>Unidades de Medida</h3>
                <table>
                  <thead><tr><th>Clave SAT</th><th>Descripción</th></tr></thead>
                  <tbody>
                    {unidades.map((u) => (
                      <tr key={u.id_unidad}><td><strong>{u.clave_sat}</strong></td><td>{u.descripcion}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card">
                <h3>Categorías de Productos</h3>
                <table>
                  <thead><tr><th>Categoría</th><th>Descripción</th></tr></thead>
                  <tbody>
                    {categorias.map((c) => (
                      <tr key={c.id_categoria}><td><strong>{c.nombre_categoria}</strong></td><td>{c.descripcion}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {activeTab === 'empleados' && user.rol === 'ADMIN' && (
          <>
            <div className="page-header">
              <h1>Empleados</h1>
              <span className="badge badge-blue">{empleados.length} registrados</span>
            </div>
            <div className="card">
              <h3 style={{ marginBottom: '0.85rem' }}>
                {editingEmpId ? `Editar empleado #${editingEmpId}` : 'Nuevo Empleado'}
              </h3>
              <form onSubmit={handleSaveEmpleado}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Nombre completo</label>
                    <input value={empForm.nombre} onChange={(e) => setEmpForm({ ...empForm, nombre: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>Usuario (login)</label>
                    <input value={empForm.usuario} onChange={(e) => setEmpForm({ ...empForm, usuario: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label>{editingEmpId ? 'Nueva contraseña (opcional)' : 'Contraseña'}</label>
                    <input
                      type="password"
                      minLength={6}
                      value={empForm.password}
                      onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })}
                      required={!editingEmpId}
                    />
                  </div>
                  <div className="form-group">
                    <label>Rol</label>
                    <select value={empForm.rol} onChange={(e) => setEmpForm({ ...empForm, rol: e.target.value })}>
                      <option value="CAJERO">CAJERO</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Estatus</label>
                    <select value={empForm.estatus} onChange={(e) => setEmpForm({ ...empForm, estatus: e.target.value })}>
                      <option value="ACTIVO">ACTIVO</option>
                      <option value="INACTIVO">INACTIVO</option>
                    </select>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button type="submit" className="btn btn-primary">
                    {editingEmpId ? 'Guardar Cambios' : 'Registrar Empleado'}
                  </button>
                  {editingEmpId && (
                    <button type="button" className="btn btn-secondary" onClick={cancelEditEmpleado}>Cancelar</button>
                  )}
                </div>
              </form>
            </div>

            <div className="card">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Nombre</th>
                    <th>Usuario</th>
                    <th>Rol</th>
                    <th>Estatus</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {empleados.map((emp) => (
                    <tr key={emp.id_empleado}>
                      <td>{emp.id_empleado}</td>
                      <td>{emp.nombre}</td>
                      <td><code>{emp.usuario}</code></td>
                      <td><span className="badge badge-blue">{emp.rol}</span></td>
                      <td>
                        <span className={`badge ${emp.estatus === 'ACTIVO' ? 'badge-green' : 'badge-yellow'}`}>{emp.estatus}</span>
                      </td>
                      <td style={{ display: 'flex', gap: '0.4rem' }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => startEditEmpleado(emp)}>Editar</button>
                        {emp.id_empleado !== user.id_empleado && (
                          <button
                            className={`btn btn-sm ${emp.estatus === 'ACTIVO' ? 'btn-danger' : 'btn-success'}`}
                            onClick={() => toggleEstatusEmpleado(emp)}
                          >
                            {emp.estatus === 'ACTIVO' ? 'Desactivar' : 'Activar'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {activeTab === 'bitacora' && (
          <>
            <div className="page-header">
              <h1>Bitácora del Sistema</h1>
            </div>
            <div className="card">
              <table>
                <thead>
                  <tr>
                    <th>Fecha / Hora</th>
                    <th>Empleado</th>
                    <th>Módulo</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {bitacora.map((b) => (
                    <tr key={b.id_bitacora}>
                      <td>{new Date(b.fecha_hora).toLocaleString()}</td>
                      <td>{b.empleado_nombre} ({b.usuario})</td>
                      <td><span className="badge badge-blue">{b.modulo}</span></td>
                      <td>{b.accion}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      {xmlModal && (
        <div className="modal-backdrop" onClick={() => setXmlModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>CFDI XML Timbrado — Venta {xmlModal.folio}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setXmlModal(null)}>Cerrar</button>
            </div>
            <pre className="xml-pre">{xmlModal.xml}</pre>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button className="btn btn-primary" onClick={() => downloadXml(xmlModal.xml, xmlModal.folio)}>
                Descargar .XML
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
