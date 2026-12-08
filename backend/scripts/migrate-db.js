// Sauvegarde l'ancienne base (Aiven) puis la copie vers la nouvelle (TiDB).
//
//   npm run db:backup    → sauvegarde seule, dans backend/backups/<date>/
//   npm run db:migrate   → sauvegarde, puis copie vers la nouvelle base et vérification
//   npm run db:migrate -- --force   → écrase les tables déjà remplies côté nouvelle base
//
// Identifiants lus dans backend/.env : OLD_DB_* (ancienne base) et DB_* (nouvelle base).
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { sslOptions, loadCa } = require('../lib/ssl');

const BATCH_SIZE = 200;

const readDbEnv = (prefix, label) => {
  const get = (key) => process.env[`${prefix}${key}`];
  const cfg = {
    host: get('HOST'),
    port: Number(get('PORT')) || (prefix === 'OLD_DB_' ? 11210 : 4000),
    user: get('USER'),
    password: get('PASSWORD'),
    database: get('NAME'),
    ca: loadCa(get('CA_CERT')),
    sslVerify: String(get('SSL_VERIFY') ?? 'true').toLowerCase() !== 'false',
    label
  };
  const missing = ['host', 'user', 'password', 'database'].filter((k) => !cfg[k]);
  if (missing.length) {
    throw new Error(`${label} : il manque ${missing.map((k) => prefix + (k === 'database' ? 'NAME' : k.toUpperCase())).join(', ')} dans backend/.env`);
  }
  return cfg;
};

const connect = (cfg) =>
  mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    ssl: sslOptions(cfg),
    // Les dates sont copiées telles quelles, sans conversion de fuseau horaire.
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    connectTimeout: 20000
  });

// Le DDL de l'ancienne base, nettoyé de ce qui ne doit pas être copié.
const cleanDdl = (ddl) =>
  ddl
    .replace(/\s+AUTO_INCREMENT=\d+/i, '')
    .replace(/^CREATE TABLE /i, 'CREATE TABLE IF NOT EXISTS ');

// users en premier (les autres tables y font référence).
const orderTables = (names) => [...names].sort((a, b) => (a === 'users' ? -1 : b === 'users' ? 1 : a.localeCompare(b)));

const buildSqlDump = (tables) => {
  const out = ['-- Sauvegarde GeoLearn', `-- ${new Date().toISOString()}`, 'SET NAMES utf8mb4;', 'SET FOREIGN_KEY_CHECKS = 0;', ''];
  for (const t of tables) {
    out.push(`DROP TABLE IF EXISTS ${mysql.escapeId(t.name)};`, `${t.ddl};`);
    for (let i = 0; i < t.rows.length; i += BATCH_SIZE) {
      const batch = t.rows.slice(i, i + BATCH_SIZE);
      const cols = Object.keys(batch[0]);
      const values = batch.map((r) => `(${cols.map((c) => mysql.escape(r[c])).join(', ')})`).join(',\n  ');
      out.push(`INSERT INTO ${mysql.escapeId(t.name)} (${cols.map((c) => mysql.escapeId(c)).join(', ')}) VALUES\n  ${values};`);
    }
    out.push('');
  }
  out.push('SET FOREIGN_KEY_CHECKS = 1;', '');
  return out.join('\n');
};

// Aiven active ANSI_QUOTES : SHOW CREATE TABLE écrirait alors "users" au lieu de `users`,
// syntaxe que TiDB (et MySQL sans ce mode) refuse. On le retire pour cette session de lecture.
const disableAnsiQuotes = async (conn) => {
  const [[{ mode }]] = await conn.query('SELECT @@SESSION.sql_mode AS mode');
  const kept = String(mode || '').split(',').filter((m) => m && m !== 'ANSI' && m !== 'ANSI_QUOTES');
  await conn.query('SET SESSION sql_mode = ?', [kept.join(',')]);
};

const readAllTables = async (conn) => {
  await disableAnsiQuotes(conn);
  const [list] = await conn.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
  const names = orderTables(list.map((row) => Object.values(row)[0]));
  const tables = [];
  for (const name of names) {
    const [[create]] = await conn.query(`SHOW CREATE TABLE ${mysql.escapeId(name)}`);
    const [rows] = await conn.query(`SELECT * FROM ${mysql.escapeId(name)}`);
    tables.push({ name, ddl: create['Create Table'], rows });
  }
  return tables;
};

const writeBackup = (tables, dir) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'geolearn.sql'), buildSqlDump(tables));
  fs.writeFileSync(
    path.join(dir, 'geolearn.json'),
    JSON.stringify(tables.map((t) => ({ name: t.name, ddl: t.ddl, rows: t.rows })), null, 1)
  );
};

const copyTables = async (conn, tables, { force }) => {
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of tables) {
    const id = mysql.escapeId(t.name);
    const [existing] = await conn.query('SHOW TABLES LIKE ?', [t.name]);
    if (existing.length) {
      const [[{ n }]] = await conn.query(`SELECT COUNT(*) AS n FROM ${id}`);
      if (Number(n) > 0 && !force) {
        throw new Error(`La table « ${t.name} » de la nouvelle base contient déjà ${n} ligne(s). Relance avec --force pour l'écraser.`);
      }
      if (force) await conn.query(`DROP TABLE ${id}`);
    }
    await conn.query(cleanDdl(t.ddl));

    if (t.rows.length) {
      const cols = Object.keys(t.rows[0]);
      const colList = cols.map((c) => mysql.escapeId(c)).join(', ');
      for (let i = 0; i < t.rows.length; i += BATCH_SIZE) {
        const batch = t.rows.slice(i, i + BATCH_SIZE).map((r) => cols.map((c) => r[c]));
        await conn.query(`INSERT INTO ${id} (${colList}) VALUES ?`, [batch]);
      }
      // Les prochains id continuent après les anciens.
      if (cols.includes('id')) {
        const [[{ maxId }]] = await conn.query(`SELECT MAX(id) AS maxId FROM ${id}`);
        if (maxId !== null) await conn.query(`ALTER TABLE ${id} AUTO_INCREMENT = ${Number(maxId) + 1}`);
      }
    }
  }
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');
};

const verify = async (conn, tables) => {
  const report = [];
  for (const t of tables) {
    const [[{ n }]] = await conn.query(`SELECT COUNT(*) AS n FROM ${mysql.escapeId(t.name)}`);
    report.push({ table: t.name, ancienne: t.rows.length, nouvelle: Number(n), ok: Number(n) === t.rows.length });
  }
  return report;
};

const run = async ({ backupOnly = false, force = false, connectOld = connect, connectNew = connect, backupRoot } = {}) => {
  const oldCfg = readDbEnv('OLD_DB_', 'ancienne base');
  const newCfg = backupOnly ? null : readDbEnv('DB_', 'nouvelle base');
  if (newCfg && newCfg.host === oldCfg.host && newCfg.database === oldCfg.database) {
    throw new Error('OLD_DB_* et DB_* pointent vers la même base : vérifie backend/.env.');
  }

  console.log(`1/3 Lecture de l'ancienne base (${oldCfg.host})…`);
  const oldConn = await connectOld(oldCfg);
  let tables;
  try {
    tables = await readAllTables(oldConn);
  } finally {
    await oldConn.end();
  }
  for (const t of tables) console.log(`    ${t.name} : ${t.rows.length} ligne(s)`);

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dir = path.join(backupRoot || path.join(__dirname, '..', 'backups'), stamp);
  writeBackup(tables, dir);
  console.log(`2/3 Sauvegarde écrite dans ${dir}`);
  if (backupOnly) return { tables, dir };

  console.log(`3/3 Copie vers la nouvelle base (${newCfg.host})…`);
  const newConn = await connectNew(newCfg);
  let report;
  try {
    await copyTables(newConn, tables, { force });
    report = await verify(newConn, tables);
  } finally {
    await newConn.end();
  }
  console.table(report);
  if (report.some((r) => !r.ok)) throw new Error('Des lignes manquent dans la nouvelle base : ne supprime pas l\'ancienne !');
  console.log('Migration terminée : toutes les lignes sont présentes dans la nouvelle base.');
  return { tables, dir, report };
};

if (require.main === module) {
  const args = process.argv.slice(2);
  run({ backupOnly: args.includes('--backup-only'), force: args.includes('--force') }).catch((err) => {
    console.error(`\nÉchec : ${err.message}`);
    process.exit(1);
  });
}

module.exports = { run, buildSqlDump, cleanDdl, orderTables };
