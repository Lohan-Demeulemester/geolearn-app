// Fausse base MySQL en mémoire : reconnaît uniquement les requêtes SQL
// utilisées par le backend, pour tester les routes sans vraie base.
const norm = (sql) => sql.replace(/\s+/g, ' ').trim();

const createFakeDb = () => {
  const t = { users: [], auth_codes: [], scores: [], feedbacks: [] };
  const ids = { users: 0, auth_codes: 0, scores: 0, feedbacks: 0 };
  const insert = (table, row) => {
    ids[table] += 1;
    const full = { id: ids[table], ...row };
    t[table].push(full);
    return { insertId: full.id, affectedRows: 1 };
  };
  const dup = () => Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
  const byId = (table, id) => t[table].find((r) => String(r.id) === String(id));
  const remove = (table, pred) => {
    const before = t[table].length;
    t[table] = t[table].filter((r) => !pred(r));
    return { affectedRows: before - t[table].length };
  };

  const query = async (rawSql, p = []) => {
    const sql = norm(rawSql);

    // --- migrations
    if (sql.startsWith('CREATE TABLE') || sql.startsWith('ALTER TABLE')) return [];
    if (sql.startsWith('SELECT 1 FROM information_schema')) return [{}];
    if (sql.startsWith('UPDATE users SET verification_code = NULL')) return { affectedRows: 0 };

    // --- users
    if (sql === 'SELECT * FROM users WHERE email = ?') return t.users.filter((u) => u.email === p[0]);
    if (sql === 'SELECT id FROM users WHERE email = ?') return t.users.filter((u) => u.email === p[0]).map((u) => ({ id: u.id }));
    if (sql === 'SELECT * FROM users WHERE id = ?') return t.users.filter((u) => String(u.id) === String(p[0]));
    if (sql.startsWith('SELECT id, username, email, created_at, is_verified, token_version FROM users WHERE id = ?')) {
      return t.users.filter((u) => String(u.id) === String(p[0]));
    }
    const ins = sql.match(/^INSERT INTO users \(username, email, password, is_verified\) VALUES \(\?, \?, \?, (true|false)\)$/);
    if (ins) {
      if (t.users.some((u) => u.email === p[1] || u.username === p[0])) throw dup();
      return insert('users', {
        username: p[0], email: p[1], password: p[2], is_verified: ins[1] === 'true' ? 1 : 0,
        token_version: 0, created_at: new Date()
      });
    }
    if (sql === 'UPDATE users SET is_verified = true WHERE id = ?') { byId('users', p[0]).is_verified = 1; return {}; }
    if (sql.startsWith('UPDATE users SET password = ?, is_verified = true, token_version = token_version + 1')) {
      const u = byId('users', p[1]); u.password = p[0]; u.is_verified = 1; u.token_version += 1; return {};
    }
    if (sql === 'UPDATE users SET username = ? WHERE id = ?') {
      if (t.users.some((u) => u.username === p[0] && String(u.id) !== String(p[1]))) throw dup();
      byId('users', p[1]).username = p[0]; return {};
    }
    if (sql === 'UPDATE users SET email = ? WHERE id = ?') {
      if (t.users.some((u) => u.email === p[0] && String(u.id) !== String(p[1]))) throw dup();
      byId('users', p[1]).email = p[0]; return {};
    }
    if (sql === 'DELETE FROM users WHERE id = ?') return remove('users', (r) => String(r.id) === String(p[0]));

    // --- auth_codes
    if (sql === 'DELETE FROM auth_codes WHERE user_id = ? AND purpose = ?') return remove('auth_codes', (r) => r.user_id === p[0] && r.purpose === p[1]);
    if (sql === 'DELETE FROM auth_codes WHERE user_id = ?') return remove('auth_codes', (r) => String(r.user_id) === String(p[0]));
    if (sql === 'DELETE FROM auth_codes WHERE id = ?') return remove('auth_codes', (r) => r.id === p[0]);
    if (sql.startsWith('INSERT INTO auth_codes')) {
      return insert('auth_codes', {
        user_id: p[0], purpose: p[1], code_hash: p[2], payload: p[3], attempts: 0,
        expires_at: Date.now() + p[4] * 60000
      });
    }
    if (sql.startsWith('SELECT id, code_hash, payload, attempts, expires_at < UTC_TIMESTAMP() AS expired')) {
      return t.auth_codes
        .filter((r) => r.user_id === p[0] && r.purpose === p[1])
        .map((r) => ({ ...r, expired: r.expires_at < Date.now() ? 1 : 0 }));
    }
    if (sql === 'UPDATE auth_codes SET attempts = attempts + 1 WHERE id = ?') { byId('auth_codes', p[0]).attempts += 1; return {}; }

    // --- scores
    if (sql.startsWith('INSERT INTO scores')) return insert('scores', { user_id: p[0], mode: p[1], score: p[2], max_score: p[3], played_at: new Date() });
    if (sql.startsWith('SELECT * FROM scores WHERE user_id = ?')) return t.scores.filter((s) => String(s.user_id) === String(p[0]));
    if (sql === 'DELETE FROM scores WHERE user_id = ?') return remove('scores', (r) => String(r.user_id) === String(p[0]));
    if (sql.includes('FROM users u INNER JOIN scores s') || sql.includes('FROM scores s INNER JOIN users u')) return [];

    // --- feedbacks
    if (sql.startsWith('INSERT INTO feedbacks')) {
      return insert('feedbacks', { user_id: p[0], username: p[1], email: p[2], type: p[3], subject: p[4], message: p[5], status: 'nouveau' });
    }
    if (sql.startsWith('SELECT * FROM feedbacks')) return [...t.feedbacks];
    if (sql === 'UPDATE feedbacks SET status = ? WHERE id = ?') { const f = byId('feedbacks', p[1]); if (f) f.status = p[0]; return {}; }
    if (sql === 'DELETE FROM feedbacks WHERE id = ?') return remove('feedbacks', (r) => r.id === p[0]);
    if (sql === 'DELETE FROM feedbacks WHERE user_id = ?') return remove('feedbacks', (r) => String(r.user_id) === String(p[0]));

    throw new Error(`Requête non gérée par la fausse base : ${sql}`);
  };

  const conn = {
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
    query: async (sql, params) => [await query(sql, params)]
  };

  return { tables: t, query, pool: { getConnection: async () => conn } };
};

module.exports = { createFakeDb };
