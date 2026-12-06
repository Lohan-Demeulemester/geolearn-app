const express = require('express');
const { query } = require('../lib/db');
const { optionalAuth, requireAuth, requireAdmin } = require('../lib/auth');
const limits = require('../lib/rateLimits');
const { cleanEmail, validateEmail } = require('../lib/validation');

const router = express.Router();

const TYPES = ['suggestion', 'bug', 'autre'];
const STATUSES = ['nouveau', 'en_cours', 'resolu'];

// Envoyer un retour : ouvert à tous. Si la personne est connectée, son
// identité vient du compte et non du formulaire.
router.post('/feedbacks', optionalAuth, limits.feedback, async (req, res) => {
  const username = (req.user ? req.user.username : String(req.body.username || '')).trim();
  const email = req.user ? req.user.email : cleanEmail(req.body.email);
  const type = TYPES.includes(req.body.type) ? req.body.type : 'suggestion';
  const subject = String(req.body.subject || '').trim();
  const message = String(req.body.message || '').trim();

  if (!username || !subject || !message) return res.status(400).json({ error: 'Tous les champs sont obligatoires.' });
  const emailError = validateEmail(email);
  if (emailError) return res.status(400).json({ error: emailError });
  if (username.length > 100 || subject.length > 150 || message.length > 5000) {
    return res.status(400).json({ error: 'Un des champs est trop long.' });
  }

  await query(
    'INSERT INTO feedbacks (user_id, username, email, type, subject, message) VALUES (?, ?, ?, ?, ?, ?)',
    [req.user ? req.user.id : null, username, email, type, subject, message]
  );
  res.status(201).json({ message: 'Retour enregistré, merci !' });
});

// Administration : jeton valide + email dans ADMIN_EMAILS (côté serveur).
const admin = express.Router();
admin.use(requireAuth, requireAdmin);

admin.get('/feedbacks', async (req, res) => {
  const feedbacks = await query('SELECT * FROM feedbacks ORDER BY created_at DESC');
  res.json({ feedbacks });
});

admin.put('/feedbacks/:id', async (req, res) => {
  const { status } = req.body;
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Statut invalide.' });
  await query('UPDATE feedbacks SET status = ? WHERE id = ?', [status, Number(req.params.id)]);
  res.json({ message: 'Statut mis à jour.' });
});

admin.delete('/feedbacks/:id', async (req, res) => {
  await query('DELETE FROM feedbacks WHERE id = ?', [Number(req.params.id)]);
  res.json({ message: 'Retour supprimé.' });
});

router.use('/admin', admin);

module.exports = router;
