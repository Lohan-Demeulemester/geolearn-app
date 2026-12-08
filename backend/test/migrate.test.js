// Test du script de migration avec deux fausses connexions MySQL.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run, cleanDdl, buildSqlDump } = require('../scripts/migrate-db');

Object.assign(process.env, {
  OLD_DB_HOST: 'old.example', OLD_DB_USER: 'u', OLD_DB_PASSWORD: 'p', OLD_DB_NAME: 'defaultdb',
  DB_HOST: 'new.example', DB_USER: 'u', DB_PASSWORD: 'p', DB_NAME: 'geolearn'
});

const SOURCE = {
  users: {
    ddl: 'CREATE TABLE `users` (\n  `id` int NOT NULL AUTO_INCREMENT,\n  `username` varchar(50),\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB AUTO_INCREMENT=43 DEFAULT CHARSET=utf8mb4',
    rows: [
      { id: 3, username: "O'Brien", email: 'a@x.dev', created_at: '2026-01-02 10:00:00' },
      { id: 42, username: 'Zoé', email: 'z@x.dev', created_at: '2026-03-04 11:22:33' }
    ]
  },
  scores: {
    ddl: 'CREATE TABLE `scores` (`id` int NOT NULL AUTO_INCREMENT, PRIMARY KEY (`id`)) AUTO_INCREMENT=8',
    rows: Array.from({ length: 450 }, (_, i) => ({ id: i + 1, user_id: 3, mode: 'Capitales', score: i % 16, max_score: 15 }))
  },
  feedbacks: { ddl: 'CREATE TABLE `feedbacks` (`id` int NOT NULL AUTO_INCREMENT, PRIMARY KEY (`id`))', rows: [] }
};

const fakeOld = () => ({
  sqlMode: 'REAL_AS_FLOAT,PIPES_AS_CONCAT,ANSI_QUOTES,IGNORE_SPACE,ONLY_FULL_GROUP_BY,ANSI,STRICT_ALL_TABLES',
  async query(sql, params) {
    if (sql === 'SELECT @@SESSION.sql_mode AS mode') return [[{ mode: this.sqlMode }]];
    if (sql === 'SET SESSION sql_mode = ?') {
      assert.ok(!/ANSI/.test(params[0]), 'ANSI_QUOTES retiré avant SHOW CREATE TABLE');
      this.sqlMode = params[0];
      return [{}];
    }
    if (/ANSI_QUOTES/.test(this.sqlMode)) throw new Error('ANSI_QUOTES encore actif');
    if (sql.startsWith('SHOW FULL TABLES')) return [['scores', 'feedbacks', 'users'].map((n) => ({ Tables_in_defaultdb: n, Table_type: 'BASE TABLE' }))];
    const create = sql.match(/^SHOW CREATE TABLE `(\w+)`/);
    if (create) return [[{ Table: create[1], 'Create Table': SOURCE[create[1]].ddl }]];
    const select = sql.match(/^SELECT \* FROM `(\w+)`/);
    if (select) return [SOURCE[select[1]].rows];
    throw new Error(`requête inattendue sur l'ancienne base : ${sql}`);
  },
  async end() {}
});

const fakeNew = (preset = {}) => {
  const tables = { ...preset };
  const log = [];
  return {
    tables,
    log,
    async query(sql, params) {
      log.push(sql);
      if (sql.startsWith('SET FOREIGN_KEY_CHECKS')) return [{}];
      if (sql === 'SHOW TABLES LIKE ?') return [tables[params[0]] ? [{ t: params[0] }] : []];
      let m;
      if ((m = sql.match(/^SELECT COUNT\(\*\) AS n FROM `(\w+)`/))) return [[{ n: tables[m[1]].rows.length }]];
      if ((m = sql.match(/^DROP TABLE `(\w+)`/))) { delete tables[m[1]]; return [{}]; }
      if ((m = sql.match(/^CREATE TABLE IF NOT EXISTS `(\w+)`/))) {
        assert.ok(!/AUTO_INCREMENT=\d/.test(sql), 'le compteur d\'origine est retiré du DDL');
        tables[m[1]] ??= { rows: [], autoInc: null };
        return [{}];
      }
      if ((m = sql.match(/^INSERT INTO `(\w+)` \((.+)\) VALUES \?$/))) {
        const cols = m[2].split(', ').map((c) => c.replace(/`/g, ''));
        assert.ok(params[0].length <= 200, 'insertion par lots de 200 maximum');
        for (const values of params[0]) tables[m[1]].rows.push(Object.fromEntries(cols.map((c, i) => [c, values[i]])));
        return [{}];
      }
      if ((m = sql.match(/^SELECT MAX\(id\) AS maxId FROM `(\w+)`/))) return [[{ maxId: Math.max(...tables[m[1]].rows.map((r) => r.id)) }]];
      if ((m = sql.match(/^ALTER TABLE `(\w+)` AUTO_INCREMENT = (\d+)$/))) { tables[m[1]].autoInc = Number(m[2]); return [{}]; }
      throw new Error(`requête inattendue sur la nouvelle base : ${sql}`);
    },
    async end() {}
  };
};

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'geolearn-migrate-'));

test('copie toutes les tables, garde les id et vérifie les comptes', async () => {
  const target = fakeNew();
  const backupRoot = tmp();
  const { report, dir } = await run({ connectOld: async () => fakeOld(), connectNew: async () => target, backupRoot });

  assert.deepEqual(report.map((r) => [r.table, r.nouvelle, r.ok]), [['users', 2, true], ['feedbacks', 0, true], ['scores', 450, true]]);
  assert.deepEqual(target.tables.users.rows, SOURCE.users.rows, 'lignes identiques, dates comprises');
  assert.equal(target.tables.users.autoInc, 43);
  assert.equal(target.tables.scores.autoInc, 451);
  assert.ok(target.log.findIndex((s) => s.includes('`users`')) < target.log.findIndex((s) => s.includes('`scores`')), 'users copiée en premier');

  const sql = fs.readFileSync(path.join(dir, 'geolearn.sql'), 'utf8');
  assert.match(sql, /'O\\'Brien'/, 'apostrophes échappées dans la sauvegarde SQL');
  assert.match(sql, /'Zoé'/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'geolearn.json'), 'utf8')).find((t) => t.name === 'scores').rows.length, 450);
});

test('refuse d\'écraser une nouvelle base déjà remplie, sauf avec --force', async () => {
  const filled = () => fakeNew({ users: { rows: [{ id: 1 }], autoInc: null } });
  await assert.rejects(
    run({ connectOld: async () => fakeOld(), connectNew: async () => filled(), backupRoot: tmp() }),
    /contient déjà 1 ligne/
  );
  const target = filled();
  await run({ force: true, connectOld: async () => fakeOld(), connectNew: async () => target, backupRoot: tmp() });
  assert.equal(target.tables.users.rows.length, 2);
});

test('sauvegarde seule : ne touche pas à la nouvelle base', async () => {
  let opened = false;
  const { dir } = await run({ backupOnly: true, connectOld: async () => fakeOld(), connectNew: async () => { opened = true; }, backupRoot: tmp() });
  assert.equal(opened, false);
  assert.ok(fs.existsSync(path.join(dir, 'geolearn.sql')));
});

test('refuse si ancienne et nouvelle base sont la même', async () => {
  const saved = process.env.DB_HOST;
  process.env.DB_HOST = process.env.OLD_DB_HOST;
  process.env.DB_NAME = process.env.OLD_DB_NAME;
  await assert.rejects(run({ connectOld: async () => fakeOld(), backupRoot: tmp() }), /même base/);
  process.env.DB_HOST = saved;
  process.env.DB_NAME = 'geolearn';
});

test('cleanDdl et sauvegarde SQL', () => {
  assert.equal(cleanDdl(SOURCE.users.ddl).startsWith('CREATE TABLE IF NOT EXISTS `users`'), true);
  assert.ok(!cleanDdl(SOURCE.users.ddl).includes('AUTO_INCREMENT=43'));
  const dump = buildSqlDump([{ name: 'feedbacks', ddl: SOURCE.feedbacks.ddl, rows: [] }]);
  assert.match(dump, /DROP TABLE IF EXISTS `feedbacks`;/);
});

test('DB_CA_CERT : contenu PEM ou chemin de fichier', () => {
  const { loadCa } = require('../lib/ssl');
  assert.equal(loadCa(''), null);
  assert.equal(loadCa('-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----'), '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----');
  const file = path.join(tmp(), 'ca.pem');
  fs.writeFileSync(file, '-----BEGIN CERTIFICATE-----\nxyz\n-----END CERTIFICATE-----\n');
  assert.match(loadCa(`"${file}"`), /xyz/);
  assert.throws(() => loadCa('C:\nulle-part\ca.pem'), /introuvable/);
});
