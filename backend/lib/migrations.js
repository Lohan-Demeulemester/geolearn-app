const { query } = require('./db');

const columnExists = async (table, column) => {
  const rows = await query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows.length > 0;
};

// Migrations idempotentes : on peut les relancer à chaque démarrage sans risque.
const runMigrations = async () => {
  await query(`CREATE TABLE IF NOT EXISTS feedbacks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    username VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL,
    type VARCHAR(30) DEFAULT 'suggestion',
    subject VARCHAR(150) NOT NULL,
    message TEXT NOT NULL,
    status VARCHAR(30) DEFAULT 'nouveau',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);

  // Codes à usage unique (vérification d'inscription, mot de passe oublié,
  // changement d'email). Seul le hash du code est stocké.
  await query(`CREATE TABLE IF NOT EXISTS auth_codes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    purpose VARCHAR(20) NOT NULL,
    code_hash CHAR(64) NOT NULL,
    payload VARCHAR(255) NULL,
    attempts INT NOT NULL DEFAULT 0,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_auth_codes_user (user_id, purpose)
  )`);

  // Incrémenté à chaque changement de mot de passe ou suppression : invalide
  // tous les jetons de connexion déjà émis.
  if (!(await columnExists('users', 'token_version'))) {
    await query('ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0');
  }

  // L'ancien code en clair n'est plus utilisé.
  if (await columnExists('users', 'verification_code')) {
    await query('UPDATE users SET verification_code = NULL WHERE verification_code IS NOT NULL');
  }
};

module.exports = { runMigrations };
