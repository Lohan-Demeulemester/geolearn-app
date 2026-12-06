require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const config = require('./lib/config');
const { runMigrations } = require('./lib/migrations');
const limits = require('./lib/rateLimits');

const app = express();

// Render (et Vercel) passent par un proxy : nécessaire pour lire la vraie IP
// du visiteur dans les limites de tentatives.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      // Pas d'origine = appel serveur à serveur ou outil (curl) : autorisé,
      // l'authentification reste exigée par les routes privées.
      if (!origin || config.corsOrigins.includes(origin.toLowerCase())) return callback(null, true);
      callback(null, false);
    }
  })
);
app.use(express.json({ limit: '20kb' }));
app.use('/api', limits.global);

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.use('/api', require('./routes/auth'));
app.use('/api/me', require('./routes/me'));
app.use('/api', require('./routes/scores'));
app.use('/api', require('./routes/feedbacks'));

app.use('/api', (req, res) => res.status(404).json({ error: 'Route introuvable.' }));

// Express 5 transmet ici les erreurs des routes async.
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Requête trop volumineuse.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Requête invalide.' });
  console.error(`[${req.method} ${req.originalUrl}]`, err);
  res.status(500).json({ error: 'Erreur serveur.' });
});

const start = async () => {
  try {
    await runMigrations();
    console.log('Base de données prête.');
  } catch (err) {
    console.error('Échec des migrations :', err.message);
    process.exit(1);
  }
  app.listen(config.port, () => console.log(`Backend démarré sur le port ${config.port}`));
};

if (require.main === module) start();

module.exports = app;
