import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  LogOut,
  Moon,
  Package,
  ReceiptText,
  ScrollText,
  ShoppingCart,
  Store,
  Sun,
  Truck,
  UserCog,
  Users
} from 'lucide-react';
import { apiRequest, reiniciarAvisoSesion } from './api';
import { initials } from './lib/format';
import { Toasts } from './components/ui';
import Login from './views/Login';
import PosView from './views/PosView';
import VentasView from './views/VentasView';
import ProductosView from './views/ProductosView';
import ClientesView from './views/ClientesView';
import ProveedoresView from './views/ProveedoresView';
import CatalogosView from './views/CatalogosView';
import EmpleadosView from './views/EmpleadosView';
import BitacoraView from './views/BitacoraView';
import CorteView from './views/CorteView';
// Visor de XML desactivado: la factura se entrega en PDF/XML por correo y se descarga en PDF.
// import XmlModal from './views/XmlModal';

const NAV = [
  {
    group: 'Operación',
    items: [
      { id: 'pos', label: 'Vender', icon: ShoppingCart },
      { id: 'ventas', label: 'Ventas', icon: ReceiptText },
      { id: 'corte', label: 'Corte', icon: BarChart3 }
    ]
  },
  {
    group: 'Catálogo',
    items: [
      { id: 'productos', label: 'Productos', icon: Package },
      { id: 'clientes', label: 'Clientes', icon: Users },
      { id: 'proveedores', label: 'Proveedores', icon: Truck, roles: ['ADMIN'] }
    ]
  },
  {
    group: 'Administración',
    items: [
      { id: 'catalogos', label: 'Catálogos', icon: BookOpen },
      { id: 'empleados', label: 'Empleados', icon: UserCog, roles: ['ADMIN'] },
      { id: 'bitacora', label: 'Bitácora', icon: ScrollText, roles: ['ADMIN'] }
    ]
  }
];
const ALL_IDS = NAV.flatMap((g) => g.items.map((i) => i.id));

const EMPTY_DATA = {
  productos: [],
  clientes: [],
  proveedores: [],
  ventas: [],
  bitacora: [],
  regimenes: [],
  unidades: [],
  formasPago: [],
  categorias: [],
  metodosPago: [],
  clavesSat: [],
  usosCfdi: [],
  empleados: []
};

function readSession() {
  try {
    const saved = localStorage.getItem('pos_user');
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

function tabFromHash() {
  const h = window.location.hash.replace('#', '');
  return ALL_IDS.includes(h) ? h : 'pos';
}

function currentTheme() {
  const set = document.documentElement.dataset.theme;
  if (set) return set;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

let toastSeq = 0;

export default function App() {
  const [user, setUser] = useState(readSession);
  const [tab, setTab] = useState(tabFromHash);
  const [data, setData] = useState(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);
  // const [xml, setXml] = useState(null); // visor de XML desactivado
  const [theme, setTheme] = useState(currentTheme);
  const mainRef = useRef(null);

  const notify = useCallback((type, text) => {
    const id = ++toastSeq;
    setToasts((t) => (t.some((x) => x.text === text) ? t : [...t.slice(-3), { id, type, text }]));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 6500 : 4000);
  }, []);
  const dismiss = (id) => setToasts((t) => t.filter((x) => x.id !== id));

  const logout = useCallback(() => {
    localStorage.removeItem('pos_token');
    localStorage.removeItem('pos_user');
    try {
      sessionStorage.removeItem('pos_ticket');
    } catch {
      /* sin almacenamiento */
    }
    setUser(null);
    setData(EMPTY_DATA);
  }, []);

  const loadAll = useCallback(async () => {
    if (!user) return;
    try {
      const isAdmin = user.rol === 'ADMIN';
      // Lo que el cajero no tiene permitido no se pide (la API respondería 403)
      const soloAdmin = (path) => (isAdmin ? apiRequest(path) : Promise.resolve([]));
      const [productos, clientes, proveedores, ventas, regimenes, unidades, formasPago, categorias, bitacora, metodosPago, clavesSat, usosCfdi, empleados] =
        await Promise.all([
          apiRequest('/productos'),
          apiRequest('/clientes'),
          soloAdmin('/proveedores'),
          apiRequest('/ventas'),
          apiRequest('/catalogos/regimenes'),
          apiRequest('/catalogos/unidades'),
          apiRequest('/catalogos/formas-pago'),
          apiRequest('/catalogos/categorias'),
          soloAdmin('/bitacora'),
          apiRequest('/catalogos/metodos-pago'),
          apiRequest('/catalogos/claves-productos'),
          apiRequest('/catalogos/usos-cfdi'),
          soloAdmin('/empleados')
        ]);
      setData({ productos, clientes, proveedores, ventas, regimenes, unidades, formasPago, categorias, bitacora, metodosPago, clavesSat, usosCfdi, empleados });
    } catch (err) {
      if (!err.sesionExpirada) notify('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [user, notify]);

  useEffect(() => {
    if (user) {
      setLoading(true);
      loadAll();
    }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sesión expirada (401 desde la API)
  useEffect(() => {
    const onExpired = (e) => {
      logout();
      notify('info', e.detail || 'Tu sesión expiró. Vuelve a iniciar sesión.');
    };
    window.addEventListener('pos:session-expired', onExpired);
    return () => window.removeEventListener('pos:session-expired', onExpired);
  }, [logout, notify]);

  // Navegación con el hash de la URL (#ventas, #productos, …)
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function go(id) {
    window.location.hash = id;
    setTab(id);
    mainRef.current?.scrollTo({ top: 0 });
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('pos_theme', next);
    } catch {
      /* almacenamiento no disponible */
    }
    setTheme(next);
  }

  /*
  async function viewXml(idVenta, folio) {
    try {
      const text = await apiRequest(`/ventas/${idVenta}/xml`, { raw: true });
      setXml({ folio, xml: text });
    } catch (err) {
      notify('error', err.message);
    }
  }
  */

  function handleLogin(res) {
    reiniciarAvisoSesion();
    localStorage.setItem('pos_token', res.token);
    localStorage.setItem('pos_user', JSON.stringify(res.empleado));
    setUser(res.empleado);
    go('pos');
  }

  if (!user) {
    return (
      <>
        <Login onLogin={handleLogin} />
        <Toasts toasts={toasts} onDismiss={dismiss} />
      </>
    );
  }

  const canSee = (item) => !item.roles || item.roles.includes(user.rol);
  const activeTab = NAV.flatMap((g) => g.items).find((i) => i.id === tab && canSee(i)) ? tab : 'pos';
  const pendientes = data.ventas.filter((v) => !v.uuid_folio_fiscal && v.estatus !== 'CANCELADA').length;
  const isAdmin = user.rol === 'ADMIN';
  const common = { notify, reload: loadAll, isAdmin };

  return (
    <div className="app-layout">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Store size={17} />
          </div>
          <div className="brand-name">Caja CFDI</div>
        </div>

        <nav className="nav" aria-label="Módulos">
          {NAV.map((g) => {
            const items = g.items.filter(canSee);
            if (!items.length) return null;
            return (
              <div className="nav-group" key={g.group} role="group" aria-label={g.group}>
                {items.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    className={`nav-btn ${activeTab === id ? 'active' : ''}`}
                    onClick={() => go(id)}
                    aria-current={activeTab === id ? 'page' : undefined}
                    title={label}
                  >
                    <Icon size={17} />
                    <span className="nav-label">{label}</span>
                    {id === 'ventas' && pendientes > 0 && (
                      <span className="nav-count" title={`${pendientes} ventas sin timbrar`}>{pendientes}</span>
                    )}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="user-card">
          <div className="who">
            <div className="name">{user.nombre}</div>
            <div className="role">{user.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</div>
          </div>
          <span className="avatar" aria-hidden="true">{initials(user.nombre)}</span>
          <button className="icon-btn-dark" onClick={toggleTheme} title={theme === 'dark' ? 'Usar modo claro' : 'Usar modo oscuro'} aria-label="Cambiar tema">
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button className="icon-btn-dark" onClick={logout} title="Cerrar sesión" aria-label="Cerrar sesión">
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <main className="main" ref={mainRef}>
        <div className="main-inner">
          {loading ? (
            <div style={{ display: 'grid', gap: '1rem' }}>
              <div className="skeleton" style={{ height: 44, width: 280 }} />
              <div className="skeleton" style={{ height: 96 }} />
              <div className="skeleton" style={{ height: 360 }} />
            </div>
          ) : (
            <>
              {activeTab === 'pos' && <PosView {...common} {...data} user={user} />}
              {activeTab === 'ventas' && <VentasView {...common} ventas={data.ventas} goPos={() => go('pos')} />}
              {activeTab === 'productos' && <ProductosView {...common} {...data} />}
              {activeTab === 'clientes' && <ClientesView {...common} clientes={data.clientes} regimenes={data.regimenes} usosCfdi={data.usosCfdi} />}
              {activeTab === 'proveedores' && <ProveedoresView {...common} proveedores={data.proveedores} productos={data.productos} />}
              {activeTab === 'catalogos' && <CatalogosView {...common} {...data} />}
              {activeTab === 'empleados' && <EmpleadosView {...common} empleados={data.empleados} user={user} />}
              {activeTab === 'bitacora' && <BitacoraView bitacora={data.bitacora} />}
              {activeTab === 'corte' && <CorteView {...common} empleados={data.empleados} user={user} />}
            </>
          )}
        </div>
      </main>

      {/* Visor de XML desactivado: se conserva el componente en views/XmlModal.jsx. */}
      {/* {xml && <XmlModal data={xml} onClose={() => setXml(null)} />} */}
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
