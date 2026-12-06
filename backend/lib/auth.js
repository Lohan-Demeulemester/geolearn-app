const jwt = require('jsonwebtoken');
const config = require('./config');
const { query } = require('./db');

const signToken = (user) =>
  jwt.sign({ sub: String(user.id), tv: user.token_version || 0 }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256'
  });

const isAdminEmail = (email) => config.adminEmails.includes(String(email || '').toLowerCase());

// Ce que le frontend reçoit d'un utilisateur : jamais le hash du mot de passe.
const publicUser = (user) => ({
  id: user.id,
  username: user.username,
  email: user.email,
  createdAt: user.created_at,
  isAdmin: isAdminEmail(user.email)
});

const readBearer = (req) => {
  const header = req.get('authorization') || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
};

// Charge l'utilisateur du jeton depuis la base (un compte supprimé ou un mot de
// passe changé rend le jeton invalide immédiatement).
const loadUserFromToken = async (token) => {
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  const rows = await query(
    'SELECT id, username, email, created_at, is_verified, token_version FROM users WHERE id = ?',
    [payload.sub]
  );
  const user = rows[0];
  if (!user || !user.is_verified || (user.token_version || 0) !== payload.tv) return null;
  return user;
};

const requireAuth = async (req, res, next) => {
  const token = readBearer(req);
  const user = token ? await loadUserFromToken(token) : null;
  if (!user) return res.status(401).json({ error: 'Session expirée, reconnecte-toi.' });
  req.user = user;
  next();
};

// Comme requireAuth, mais laisse passer les visiteurs non connectés.
const optionalAuth = async (req, res, next) => {
  const token = readBearer(req);
  req.user = token ? await loadUserFromToken(token) : null;
  next();
};

const requireAdmin = (req, res, next) => {
  if (!req.user || !isAdminEmail(req.user.email)) {
    return res.status(403).json({ error: 'Accès réservé à l\'administrateur.' });
  }
  next();
};

module.exports = { signToken, publicUser, requireAuth, optionalAuth, requireAdmin };
