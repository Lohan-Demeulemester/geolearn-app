// Client unique pour parler au backend : ajoute le jeton, gère les erreurs.
import { session, clearSession } from './session';

export const API_URL = import.meta.env.VITE_API_URL || 'https://geolearn-backend-bj65.onrender.com';

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export const api = async (path, { method = 'GET', body } = {}) => {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session.token) headers.Authorization = `Bearer ${session.token}`;

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError('Impossible de joindre le serveur. Vérifie ta connexion.', 0, null);
  }

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    // Jeton expiré ou révoqué : on déconnecte proprement.
    if (res.status === 401 && session.token) clearSession();
    throw new ApiError(data?.error || 'Une erreur est survenue.', res.status, data);
  }
  return data;
};
