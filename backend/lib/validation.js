const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const cleanEmail = (email) => String(email || '').trim().toLowerCase();

const validateEmail = (email) => {
  if (!email || email.length > 150 || !EMAIL_RE.test(email)) return 'Adresse e-mail invalide.';
  return null;
};

const validateUsername = (username) => {
  const clean = String(username || '').trim();
  if (clean.length < 3 || clean.length > 25) {
    return "L'identifiant doit contenir entre 3 et 25 caractères.";
  }
  if (/\s{2,}/.test(clean)) {
    return "L'identifiant ne peut pas contenir deux espaces de suite.";
  }
  if (/[^a-zA-Z0-9À-ÿ_.\- ]/.test(clean)) {
    return "L'identifiant ne peut contenir que des lettres, chiffres, espaces, tirets (-), underscores (_) et points (.).";
  }
  return null;
};

// bcrypt ne prend en compte que les 72 premiers octets.
const validatePassword = (password) => {
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    return 'Le mot de passe doit contenir entre 8 et 72 caractères.';
  }
  if (!/[A-Z]/.test(password) || !/\d/.test(password)) {
    return 'Le mot de passe doit contenir au moins une majuscule et un chiffre.';
  }
  return null;
};

// Transforme un nom Google libre en identifiant valide (avant ajout d'un suffixe
// si le nom est déjà pris).
const usernameFromName = (name, email) => {
  let base = String(name || '')
    .normalize('NFC')
    .replace(/[^a-zA-Z0-9À-ÿ_.\- ]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 20)
    .trim();
  if (base.length < 3) base = String(email || '').split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 20);
  if (base.length < 3) base = 'Explorateur';
  return base;
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

module.exports = {
  cleanEmail,
  validateEmail,
  validateUsername,
  validatePassword,
  usernameFromName,
  escapeHtml
};
