const API_BASE = '/api';

export async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('pos_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  // Sesión expirada: la app regresa al login
  if (res.status === 401 && token && path !== '/auth/login') {
    window.dispatchEvent(new Event('pos:session-expired'));
  }

  if (options.raw) {
    if (!res.ok) throw new Error(await res.text());
    return res.text();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Error en la petición');
  }
  return data;
}
