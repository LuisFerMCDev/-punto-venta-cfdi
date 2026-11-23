import React, { useState } from 'react';
import { AlertTriangle, FileCheck2, Receipt, ShieldCheck, Store, Zap } from 'lucide-react';
import { apiRequest } from '../api';
import { Field, Spinner } from '../components/ui';

const DEMOS = [
  { usuario: 'admin', password: 'admin123', nombre: 'Administrador', desc: 'Acceso total' },
  { usuario: 'cajero1', password: 'cajero123', nombre: 'Cajero', desc: 'Ventas y consulta' }
];

export default function Login({ onLogin }) {
  const [form, setForm] = useState({ usuario: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(form) });
      onLogin(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login">
      <section className="login-hero">
        <div className="brand" style={{ padding: 0 }}>
          <div className="brand-mark">
            <Store size={18} />
          </div>
          <div>
            <div className="brand-name">Caja CFDI</div>
            <div className="brand-sub">Punto de venta · Facturación 4.0</div>
          </div>
        </div>

        <div style={{ position: 'relative', zIndex: 1 }}>
          <h2>
            Vende rápido.
            <br />
            <em>Factura sin errores.</em>
          </h2>
          <p className="lead">
            Cobra en segundos y genera el XML del CFDI 4.0 validado contra los catálogos del SAT desde la misma pantalla.
          </p>
          <div className="feature-list">
            <div className="feature">
              <div className="feature-ic"><Zap size={17} /></div>
              <div>
                <strong>Caja ágil</strong>
                <span>Búsqueda por nombre o clave SAT, atajos de teclado y cálculo de cambio.</span>
              </div>
            </div>
            <div className="feature">
              <div className="feature-ic"><FileCheck2 size={17} /></div>
              <div>
                <strong>Catálogos SAT</strong>
                <span>Claves de producto, unidades, regímenes, formas y métodos de pago.</span>
              </div>
            </div>
            <div className="feature">
              <div className="feature-ic"><ShieldCheck size={17} /></div>
              <div>
                <strong>Control y bitácora</strong>
                <span>Roles por empleado y registro de cada operación.</span>
              </div>
            </div>
          </div>
        </div>

        <div className="brand-sub" style={{ position: 'relative', zIndex: 1 }}>
          React · Node.js + Express · MySQL
        </div>
      </section>

      <section className="login-panel">
        <div className="login-box">
          <h1>Iniciar sesión</h1>
          <p>Ingresa con tu usuario de empleado.</p>

          <form onSubmit={submit}>
            {error && (
              <div className="alert alert-error" role="alert">
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                {error}
              </div>
            )}
            <Field label="Usuario">
              <input
                className="input"
                autoComplete="username"
                autoFocus
                value={form.usuario}
                onChange={(e) => setForm({ ...form, usuario: e.target.value })}
                required
              />
            </Field>
            <Field label="Contraseña">
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </Field>
            <button className="btn btn-primary btn-lg btn-block" disabled={loading}>
              {loading ? <Spinner /> : <Receipt size={18} />}
              {loading ? 'Verificando…' : 'Entrar a la caja'}
            </button>
          </form>

          <div className="demo-access">
            <div className="label">Cuentas de demostración</div>
            <div className="demo-grid">
              {DEMOS.map((d, i) => (
                <button
                  key={d.usuario}
                  type="button"
                  className="demo-btn"
                  onClick={() => setForm({ usuario: d.usuario, password: d.password })}
                >
                  <span className={`avatar tone-${i + 1}`} style={{ width: 30, height: 30 }}>
                    {d.nombre[0]}
                  </span>
                  <div>
                    <strong>{d.nombre}</strong>
                    <span>{d.desc}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
