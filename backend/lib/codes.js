const crypto = require('crypto');
const config = require('./config');
const { query } = require('./db');

const CODE_TTL_MINUTES = 15;
const MAX_ATTEMPTS = 5;

const hashCode = (code) =>
  crypto.createHmac('sha256', config.jwtSecret).update(String(code)).digest('hex');

// Crée un nouveau code à 6 chiffres (cryptographiquement aléatoire) et
// remplace l'éventuel code précédent pour le même usage.
const createCode = async (userId, purpose, payload = null) => {
  const code = crypto.randomInt(100000, 1000000).toString();
  await query('DELETE FROM auth_codes WHERE user_id = ? AND purpose = ?', [userId, purpose]);
  await query(
    `INSERT INTO auth_codes (user_id, purpose, code_hash, payload, expires_at)
     VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))`,
    [userId, purpose, hashCode(code), payload, CODE_TTL_MINUTES]
  );
  return code;
};

// Vérifie un code. Chaque échec compte ; après 5 échecs ou 15 minutes, le code
// est mort. Renvoie la ligne du code si c'est bon, sinon null.
const consumeCode = async (userId, purpose, code) => {
  const rows = await query(
    `SELECT id, code_hash, payload, attempts, expires_at < UTC_TIMESTAMP() AS expired
     FROM auth_codes WHERE user_id = ? AND purpose = ?`,
    [userId, purpose]
  );
  const row = rows[0];
  if (!row || row.expired || row.attempts >= MAX_ATTEMPTS) return null;

  const given = Buffer.from(hashCode(String(code || '').trim()), 'hex');
  const expected = Buffer.from(row.code_hash, 'hex');
  if (!crypto.timingSafeEqual(given, expected)) {
    await query('UPDATE auth_codes SET attempts = attempts + 1 WHERE id = ?', [row.id]);
    return null;
  }

  await query('DELETE FROM auth_codes WHERE id = ?', [row.id]);
  return row;
};

module.exports = { createCode, consumeCode, CODE_TTL_MINUTES };
