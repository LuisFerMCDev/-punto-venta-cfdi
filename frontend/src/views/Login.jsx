import React, { useEffect, useState } from 'react';
import { AlertTriangle, Store } from 'lucide-react';
import { apiRequest } from '../api';
import { onInputLimpiarValidez, onInvalidEspanol } from '../lib/formValidation';
import { Field, Spinner } from '../components/ui';

const DEMOS = [
  { usuario: 'admin', password: 'admin123', nombre: 'Administrador', desc: 'Acceso completo' },
  { usuario: 'cajero1', password: 'cajero123', nombre: 'Cajero', desc: 'Vender y facturar' }
];

const fecha = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const hora = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' });

export default function Login({ onLogin }) {
  const [form, setForm] = useState({ usuario: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [ahora, setAhora] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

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
    <main className="login">
      <div className="login-box">
        <div className="login-brand">
          <span className="brand-mark">
            <Store size={17} />
          </span>
          Caja CFDI
        </div>

        <div className="printer">
          <div className="paper">
            <div className="paper-head">
              <strong>INICIO DE TURNO</strong>
              <span className="paper-faint">{fecha.format(ahora)}</span>
              <br />
              <span className="paper-faint">{hora.format(ahora)}</span>
            </div>
            <hr className="paper-rule" />

            <form onSubmit={submit} onInvalidCapture={onInvalidEspanol} onInputCapture={onInputLimpiarValidez} onChangeCapture={onInputLimpiarValidez}>
              {error && (
                <div className="alert alert-error" role="alert">
                  <AlertTriangle size={16} />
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
                {loading && <Spinner />}
                {loading ? 'Verificando' : 'Abrir caja'}
              </button>
            </form>
          </div>
        </div>

        <div className="demo-access">
          <div className="label">Cuentas de prueba</div>
          <div className="demo-grid">
            {DEMOS.map((d) => (
              <button
                key={d.usuario}
                type="button"
                className="demo-btn"
                onClick={() => setForm({ usuario: d.usuario, password: d.password })}
              >
                <strong>{d.nombre}</strong>
                <span>{d.desc}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
