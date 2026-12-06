// Session de l'utilisateur : le jeton signé par le serveur + son profil public.
// Le profil sert seulement à l'affichage ; c'est le serveur qui décide des droits.
import { reactive } from 'vue';

const USER_KEY = 'geolearn_user';
const TOKEN_KEY = 'geolearn_token';

const read = () => {
  const token = localStorage.getItem(TOKEN_KEY);
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    user = null;
  }
  // Ancienne session (avant les jetons) : on la vide, il faut se reconnecter.
  if (!token || !user) {
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(TOKEN_KEY);
    return { token: null, user: null };
  }
  return { token, user };
};

export const session = reactive(read());

const notify = () => window.dispatchEvent(new Event('auth-change'));

export const setSession = (token, user) => {
  session.token = token;
  session.user = user;
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  notify();
};

export const updateSessionUser = (user) => {
  session.user = { ...session.user, ...user };
  localStorage.setItem(USER_KEY, JSON.stringify(session.user));
  notify();
};

export const clearSession = () => {
  session.token = null;
  session.user = null;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  notify();
};

export const getUser = () => session.user;
export const isLoggedIn = () => Boolean(session.token && session.user);
