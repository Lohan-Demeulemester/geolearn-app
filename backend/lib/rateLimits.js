const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const message = (text) => ({ error: text });
const TOO_MANY = 'Trop de tentatives. Réessaie dans quelques minutes.';

const byIp = (req) => ipKeyGenerator(req.ip);
const byIpAndEmail = (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || '').trim().toLowerCase()}`;
const byUser = (req) => (req.user ? `u${req.user.id}` : ipKeyGenerator(req.ip));

const make = (windowMinutes, limit, keyGenerator, text = TOO_MANY) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    keyGenerator,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: message(text)
  });

module.exports = {
  // Plafond général de l'API.
  global: make(1, 120, byIp),
  login: make(15, 10, byIpAndEmail),
  register: make(60, 20, byIp),
  codeCheck: make(15, 10, byIpAndEmail),
  codeSend: make(15, 3, byIpAndEmail, 'Trop d\'e-mails envoyés. Réessaie dans 15 minutes.'),
  scores: make(10, 40, byUser),
  feedback: make(60, 5, byIp, 'Trop de retours envoyés. Réessaie dans une heure.'),
  sensitive: make(15, 10, byUser)
};
