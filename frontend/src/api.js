const API_BASE = '/api';

// Evita que varias peticiones simultáneas con la sesión vencida disparen varios avisos:
// solo la primera notifica a la app; las demás fallan en silencio.
let sesionExpiradaAvisada = false;

export function reiniciarAvisoSesion() {
  sesionExpiradaAvisada = false;
}

export async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('pos_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  // Sesión vencida o cuenta desactivada: la app regresa al login (una sola vez)
  if (res.status === 401 && token && path !== '/auth/login') {
    const data = await res.json().catch(() => ({}));
    const mensaje = data.error || 'Tu sesión expiró. Inicia sesión de nuevo.';
    if (!sesionExpiradaAvisada) {
      sesionExpiradaAvisada = true;
      window.dispatchEvent(new CustomEvent('pos:session-expired', { detail: mensaje }));
    }
    const err = new Error(mensaje);
    err.sesionExpirada = true;
    throw err;
  }

  if (options.raw) {
    if (!res.ok) throw new Error(await res.text());
    return res.text();
  }

  if (options.blob) {
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'No se pudo descargar el archivo.');
    }
    return res.blob();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Error en la petición');
  }
  return data;
}
