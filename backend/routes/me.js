// Routes du compte connecté : toutes passent par requireAuth, et l'utilisateur
// visé est TOUJOURS celui du jeton, jamais un id envoyé par le navigateur.
const express = require('express');
const { query, pool } = require('../lib/db');
const { requireAuth, publicUser } = require('../lib/auth');
const { createCode, consumeCode } = require('../lib/codes');
const mailer = require('../lib/mailer');
const limits = require('../lib/rateLimits');
const { cleanEmail, validateEmail, validateUsername } = require('../lib/validation');

const router = express.Router();
router.use(requireAuth);

router.get('/', (req, res) => res.json({ user: publicUser(req.user) }));

// Modifier son pseudo (l'email passe par une vérification, voir plus bas).
router.put('/', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const error = validateUsername(username);
  if (error) return res.status(400).json({ error });

  try {
    await query('UPDATE users SET username = ? WHERE id = ?', [username, req.user.id]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Ce pseudo est déjà pris.' });
    throw err;
  }
  res.json({ message: 'Profil mis à jour !', user: publicUser({ ...req.user, username }) });
});

// Changer d'email, étape 1 : un code est envoyé à la NOUVELLE adresse.
router.post('/email', limits.sensitive, async (req, res) => {
  const newEmail = cleanEmail(req.body.newEmail);
  const error = validateEmail(newEmail);
  if (error) return res.status(400).json({ error });
  if (newEmail === cleanEmail(req.user.email)) {
    return res.status(400).json({ error: 'C\'est déjà ton adresse actuelle.' });
  }
  const taken = await query('SELECT id FROM users WHERE email = ?', [newEmail]);
  if (taken.length) return res.status(400).json({ error: 'Cette adresse est déjà utilisée.' });

  const code = await createCode(req.user.id, 'email_change', newEmail);
  try {
    await mailer.sendEmailChangeCode(newEmail, code);
  } catch {
    return res.status(502).json({ error: 'Impossible d\'envoyer l\'e-mail de confirmation.' });
  }
  res.json({ message: 'Un code de confirmation a été envoyé à ta nouvelle adresse.' });
});

// Changer d'email, étape 2 : confirmation avec le code.
router.post('/email/confirm', limits.sensitive, async (req, res) => {
  const row = await consumeCode(req.user.id, 'email_change', req.body.code);
  if (!row || !row.payload) return res.status(400).json({ error: 'Code incorrect ou expiré.' });

  try {
    await query('UPDATE users SET email = ? WHERE id = ?', [row.payload, req.user.id]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Cette adresse est déjà utilisée.' });
    throw err;
  }
  res.json({ message: 'Adresse e-mail mise à jour !', user: publicUser({ ...req.user, email: row.payload }) });
});

router.get('/scores', async (req, res) => {
  const rows = await query('SELECT * FROM scores WHERE user_id = ? ORDER BY played_at DESC', [req.user.id]);
  res.json(rows);
});

// Suppression définitive du compte et de toutes ses données (droit à l'effacement, RGPD).
router.delete('/', limits.sensitive, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM scores WHERE user_id = ?', [req.user.id]);
    await conn.query('DELETE FROM feedbacks WHERE user_id = ?', [req.user.id]);
    await conn.query('DELETE FROM auth_codes WHERE user_id = ?', [req.user.id]);
    await conn.query('DELETE FROM users WHERE id = ?', [req.user.id]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  res.json({ message: 'Ton compte et toutes tes données ont été supprimés.' });
});

module.exports = router;
