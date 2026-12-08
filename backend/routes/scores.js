const express = require('express');
const { query } = require('../lib/db');
const { requireAuth } = require('../lib/auth');
const limits = require('../lib/rateLimits');

const router = express.Router();

// Plus gros score possible aujourd'hui : PinDrop (25 000).
const MAX_POSSIBLE_SCORE = 25000;

const isInt = (n) => Number.isInteger(n);

// Enregistrer un score : uniquement pour soi-même (id tiré du jeton).
// La vérification complète par mode (le serveur tire les questions et corrige)
// viendra avec la colonne mode_id en phase 2.
router.post('/scores', requireAuth, limits.scores, async (req, res) => {
  const mode = String(req.body.mode || '').trim();
  const score = Number(req.body.score);
  const maxScore = Number(req.body.max_score);

  if (!mode || mode.length > 50) return res.status(400).json({ error: 'Mode de jeu invalide.' });
  if (!isInt(score) || !isInt(maxScore) || maxScore < 1 || maxScore > MAX_POSSIBLE_SCORE || score < 0 || score > maxScore) {
    return res.status(400).json({ error: 'Score invalide.' });
  }

  const result = await query(
    'INSERT INTO scores (user_id, mode, score, max_score, played_at) VALUES (?, ?, ?, ?, NOW())',
    [req.user.id, mode, score, maxScore]
  );
  res.status(201).json({ message: 'Score enregistré !', scoreId: result.insertId });
});

// Classement public (pseudos et scores uniquement).
router.get('/leaderboard', async (req, res) => {
  const general = await query(`
    SELECT
      u.id AS user_id,
      u.username,
      COUNT(s.id) AS games_played,
      COALESCE(SUM(
        CASE
          WHEN s.mode LIKE '%GeoGuessr%' OR s.max_score >= 1000
          THEN ROUND((s.score / GREATEST(s.max_score, 1)) * 20) * 10
          ELSE s.score * 10
        END
      ), 0) + (COUNT(s.id) * 25) AS total_xp,
      COALESCE(SUM(s.score), 0) AS total_points,
      MAX(CASE WHEN s.mode LIKE '%Capitales%' THEN s.score ELSE 0 END) AS best_capitals,
      MAX(CASE WHEN s.mode LIKE '%QCM Drapeaux%' THEN s.score ELSE 0 END) AS best_flags_qcm,
      MAX(CASE WHEN s.mode LIKE '%Grille%' THEN s.score ELSE 0 END) AS best_flag_grid,
      MAX(CASE WHEN s.mode LIKE '%Europe%' THEN s.score ELSE 0 END) AS best_europe,
      MAX(CASE WHEN s.mode LIKE '%Monde%' THEN s.score ELSE 0 END) AS best_world,
      MAX(s.played_at) AS last_played
    FROM users u
    INNER JOIN scores s ON u.id = s.user_id
    GROUP BY u.id, u.username
    ORDER BY total_xp DESC, games_played DESC
    LIMIT 50
  `);

  const records = await query(`
    SELECT
      s.id, s.user_id, u.username, s.mode, s.score, s.max_score,
      ROUND((s.score / GREATEST(s.max_score, 1)) * 100, 1) AS percentage,
      s.played_at
    FROM scores s
    INNER JOIN users u ON u.id = s.user_id
    ORDER BY s.score DESC, s.played_at ASC
    LIMIT 150
  `);

  res.set('Cache-Control', 'public, max-age=30');
  res.json({ general, records });
});

module.exports = router;
