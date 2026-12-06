const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');

const config = require('../lib/config');
const { query } = require('../lib/db');
const { signToken, publicUser } = require('../lib/auth');
const { createCode, consumeCode } = require('../lib/codes');
const mailer = require('../lib/mailer');
const limits = require('../lib/rateLimits');
const {
  cleanEmail,
  validateEmail,
  validateUsername,
  validatePassword,
  usernameFromName
} = require('../lib/validation');

const router = express.Router();
const googleClient = new OAuth2Client(config.googleClientId);
const BCRYPT_ROUNDS = 12;
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), BCRYPT_ROUNDS);

const INVALID_CODE = 'Code incorrect ou expiré.';
const BAD_CREDENTIALS = 'Identifiants incorrects.';

const findUserByEmail = async (email) =>
  (await query('SELECT * FROM users WHERE email = ?', [email]))[0] || null;

const sessionResponse = (user, message) => ({ message, token: signToken(user), user: publicUser(user) });

// 1. INSCRIPTION
router.post('/register', limits.register, async (req, res) => {
  const username = String(req.body.username || '').trim();
  const email = cleanEmail(req.body.email);
  const { password } = req.body;

  const error = validateUsername(username) || validateEmail(email) || validatePassword(password);
  if (error) return res.status(400).json({ error });

  const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let userId;
  try {
    const result = await query(
      'INSERT INTO users (username, email, password, is_verified) VALUES (?, ?, ?, false)',
      [username, email, hashed]
    );
    userId = result.insertId;
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Ce nom d\'utilisateur ou cet email est déjà utilisé.' });
    }
    throw err;
  }

  const code = await createCode(userId, 'verify');
  try {
    await mailer.sendVerificationCode(email, username, code);
  } catch {
    return res.status(502).json({
      error: 'Le compte est créé, mais l\'envoi de l\'e-mail a échoué. Utilise « Renvoyer le code ».',
      email
    });
  }
  res.status(201).json({ message: 'Compte créé ! Un code t\'a été envoyé par e-mail.', email });
});

// 2. VÉRIFIER LE CODE D'INSCRIPTION (connecte directement l'utilisateur)
router.post('/verify-code', limits.codeCheck, async (req, res) => {
  const user = await findUserByEmail(cleanEmail(req.body.email));
  if (!user || user.is_verified) return res.status(400).json({ error: INVALID_CODE });

  const ok = await consumeCode(user.id, 'verify', req.body.code);
  if (!ok) return res.status(400).json({ error: INVALID_CODE });

  await query('UPDATE users SET is_verified = true WHERE id = ?', [user.id]);
  res.json(sessionResponse({ ...user, is_verified: 1 }, 'Compte vérifié !'));
});

// 3. RENVOYER LE CODE (réponse identique que le compte existe ou non)
router.post('/resend-code', limits.codeSend, async (req, res) => {
  const user = await findUserByEmail(cleanEmail(req.body.email));
  if (user && !user.is_verified) {
    const code = await createCode(user.id, 'verify');
    mailer.sendVerificationCode(user.email, user.username, code).catch(() => {});
  }
  res.json({ message: 'Si ce compte attend une vérification, un nouveau code a été envoyé.' });
});

// 4. CONNEXION
router.post('/login', limits.login, async (req, res) => {
  const user = await findUserByEmail(cleanEmail(req.body.email));
  const password = String(req.body.password || '');

  // On compare toujours un hash, même si le compte n'existe pas, pour ne pas
  // révéler par le temps de réponse quels emails sont inscrits.
  const match = await bcrypt.compare(password, user?.password || DUMMY_HASH);
  if (!user || !match) return res.status(401).json({ error: BAD_CREDENTIALS });
  if (!user.is_verified) {
    return res.status(403).json({ error: 'Tu dois vérifier ton adresse e-mail.', needsVerification: true });
  }

  res.json(sessionResponse(user, 'Connexion réussie !'));
});

// 5. CONNEXION GOOGLE
router.post('/google-login', limits.login, async (req, res) => {
  const { credential } = req.body;
  if (!credential) return res.status(400).json({ error: 'Jeton manquant.' });

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ error: 'Jeton Google invalide ou expiré.' });
  }
  if (!payload?.email || !payload.email_verified) {
    return res.status(401).json({ error: 'Ce compte Google n\'a pas d\'adresse e-mail vérifiée.' });
  }

  const email = cleanEmail(payload.email);
  const existing = await findUserByEmail(email);
  if (existing) {
    if (!existing.is_verified) await query('UPDATE users SET is_verified = true WHERE id = ?', [existing.id]);
    return res.json(sessionResponse({ ...existing, is_verified: 1 }, 'Connexion Google réussie !'));
  }

  // Nouveau compte : identifiant valide et unique dérivé du nom Google.
  const base = usernameFromName(payload.name, email);
  const randomPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), BCRYPT_ROUNDS);
  let created = null;
  for (let attempt = 0; attempt < 6 && !created; attempt++) {
    const username = attempt === 0 ? base : `${base}${crypto.randomInt(100, 10000)}`;
    try {
      const result = await query(
        'INSERT INTO users (username, email, password, is_verified) VALUES (?, ?, ?, true)',
        [username, email, randomPassword]
      );
      created = (await query('SELECT * FROM users WHERE id = ?', [result.insertId]))[0];
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      if (await findUserByEmail(email)) break; // créé entre-temps par une requête parallèle
    }
  }
  if (!created) created = await findUserByEmail(email);
  if (!created) return res.status(500).json({ error: 'Erreur de création de compte.' });

  mailer.sendWelcome(email, created.username).catch(() => {});
  res.status(201).json(sessionResponse(created, 'Compte Google créé !'));
});

// 6. MOT DE PASSE OUBLIÉ (réponse identique que le compte existe ou non)
router.post('/forgot-password', limits.codeSend, async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Renseigne ton adresse e-mail.' });

  const user = await findUserByEmail(email);
  if (user) {
    const code = await createCode(user.id, 'reset');
    mailer.sendResetCode(user.email, code).catch(() => {});
  }
  res.json({ message: 'Si un compte existe avec cette adresse, un code vient d\'être envoyé.' });
});

// 7. RÉINITIALISATION DU MOT DE PASSE
router.post('/reset-password', limits.codeCheck, async (req, res) => {
  const { code, newPassword } = req.body;
  const passwordError = validatePassword(newPassword);
  if (passwordError) return res.status(400).json({ error: passwordError });

  const user = await findUserByEmail(cleanEmail(req.body.email));
  if (!user) return res.status(400).json({ error: INVALID_CODE });

  const ok = await consumeCode(user.id, 'reset', code);
  if (!ok) return res.status(400).json({ error: INVALID_CODE });

  const hashed = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  // token_version + 1 : toutes les sessions ouvertes sont déconnectées.
  await query(
    'UPDATE users SET password = ?, is_verified = true, token_version = token_version + 1 WHERE id = ?',
    [hashed, user.id]
  );
  await query('DELETE FROM auth_codes WHERE user_id = ?', [user.id]);
  res.json({ message: 'Mot de passe modifié ! Tu peux te connecter.' });
});

module.exports = router;
