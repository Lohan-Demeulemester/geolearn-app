// Tests de la phase 1 : chaque test rejoue une attaque du rapport d'audit et
// vérifie qu'elle échoue désormais. Lancer avec : npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createFakeDb } = require('./helpers/fakeDb');

process.env.JWT_SECRET = 'test-secret-'.padEnd(48, 'x');
process.env.ADMIN_EMAILS = 'admin@test.dev';
process.env.RESEND_API_KEY = 're_test';

// On remplace la base et l'envoi d'e-mails avant de charger le serveur.
const fake = createFakeDb();
const sentCodes = [];
const stub = (rel, exports) => {
  const file = require.resolve(path.join('..', rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
stub('lib/db', { query: fake.query, pool: fake.pool });
const capture = (kind) => async (to, a, b) => sentCodes.push({ kind, to, code: b ?? a });
stub('lib/mailer', {
  sendVerificationCode: capture('verify'),
  sendResetCode: capture('reset'),
  sendEmailChangeCode: capture('email_change'),
  sendWelcome: async () => {}
});

const app = require('../server');
let server;
let base;

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = async (method, url, body, token) => {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
};

const lastCode = (to, kind) => [...sentCodes].reverse().find((c) => c.to === to && c.kind === kind).code;

const signUp = async (username, email, password = 'Motdepasse1') => {
  const reg = await call('POST', '/api/register', { username, email, password });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const ver = await call('POST', '/api/verify-code', { email, code: lastCode(email, 'verify') });
  assert.equal(ver.status, 200, JSON.stringify(ver.data));
  return ver.data;
};

let alice;
let bob;
let admin;

test('inscription → code → session : le jeton est rendu et le mot de passe jamais', async () => {
  alice = await signUp('Alice', 'alice@test.dev');
  bob = await signUp('Bob', 'bob@test.dev');
  admin = await signUp('Admin', 'admin@test.dev');
  assert.ok(alice.token);
  assert.equal(alice.user.password, undefined);
  assert.equal(admin.user.isAdmin, true);
  assert.equal(alice.user.isAdmin, false);
  const stored = fake.tables.auth_codes.map((c) => c.code_hash);
  assert.ok(stored.every((h) => /^[a-f0-9]{64}$/.test(h)), 'seul le hash du code est stocké');
});

test('S1 : sans jeton, les routes privées répondent 401', async () => {
  assert.equal((await call('GET', '/api/me')).status, 401);
  assert.equal((await call('GET', '/api/me', undefined, 'faux.jeton.ici')).status, 401);
  assert.equal((await call('POST', '/api/scores', { mode: 'x', score: 1, max_score: 1 })).status, 401);
});

test('S2 : on ne peut modifier que son propre compte', async () => {
  // L'ancienne route vulnérable n'existe plus.
  const old = await call('PUT', `/api/users/${bob.user.id}`, { username: 'Pirate', email: 'pirate@evil.dev' }, alice.token);
  assert.equal(old.status, 404);
  const me = await call('PUT', '/api/me', { username: 'Alice2', email: 'pirate@evil.dev' }, alice.token);
  assert.equal(me.status, 200);
  const users = fake.tables.users;
  assert.equal(users.find((u) => u.id === alice.user.id).username, 'Alice2');
  assert.equal(users.find((u) => u.id === alice.user.id).email, 'alice@test.dev', 'PUT /me ne change jamais l\'email');
  assert.equal(users.find((u) => u.id === bob.user.id).username, 'Bob');
});

test('S2 : changer d\'email exige le code envoyé à la nouvelle adresse', async () => {
  const start = await call('POST', '/api/me/email', { newEmail: 'alice.new@test.dev' }, alice.token);
  assert.equal(start.status, 200);
  assert.equal(fake.tables.users.find((u) => u.id === alice.user.id).email, 'alice@test.dev');
  const bad = await call('POST', '/api/me/email/confirm', { code: '000000' }, alice.token);
  assert.equal(bad.status, 400);
  const ok = await call('POST', '/api/me/email/confirm', { code: lastCode('alice.new@test.dev', 'email_change') }, alice.token);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.email, 'alice.new@test.dev');
  const taken = await call('POST', '/api/me/email', { newEmail: 'bob@test.dev' }, alice.token);
  assert.equal(taken.status, 400);
});

test('S3 : un score va toujours au compte du jeton, et les scores absurdes sont refusés', async () => {
  const res = await call('POST', '/api/scores', { user_id: bob.user.id, mode: 'Capitales', score: 12, max_score: 15 }, alice.token);
  assert.equal(res.status, 201);
  const saved = fake.tables.scores.find((s) => s.id === res.data.scoreId);
  assert.equal(saved.user_id, alice.user.id);

  for (const body of [
    { mode: 'Capitales', score: 999999, max_score: 999999 },
    { mode: 'Capitales', score: 20, max_score: 15 },
    { mode: 'Capitales', score: -1, max_score: 15 },
    { mode: 'Capitales', score: 1.5, max_score: 15 },
    { mode: '', score: 1, max_score: 15 }
  ]) {
    assert.equal((await call('POST', '/api/scores', body, alice.token)).status, 400, JSON.stringify(body));
  }
  const mine = await call('GET', '/api/me/scores', undefined, bob.token);
  assert.equal(mine.data.length, 0, 'Bob n\'a reçu aucun score d\'Alice');
});

test('S4 : l\'admin se prouve avec un jeton, plus avec un email dans l\'URL', async () => {
  await call('POST', '/api/feedbacks', { username: 'Visiteur', email: 'v@test.dev', subject: 'Salut', message: 'Coucou', type: 'bug' });
  assert.equal((await call('GET', '/api/admin/feedbacks?email=admin@test.dev')).status, 401);
  assert.equal((await call('GET', '/api/admin/feedbacks', undefined, alice.token)).status, 403);
  const list = await call('GET', '/api/admin/feedbacks', undefined, admin.token);
  assert.equal(list.status, 200);
  assert.equal(list.data.feedbacks.length, 1);
  assert.equal((await call('DELETE', `/api/admin/feedbacks/${list.data.feedbacks[0].id}`, undefined, alice.token)).status, 403);
  assert.equal((await call('PUT', `/api/admin/feedbacks/${list.data.feedbacks[0].id}`, { status: 'piraté' }, admin.token)).status, 400);
});

test('S5/S6 : le code de réinitialisation meurt après 5 erreurs et ne sert qu\'à son usage', async () => {
  const forgot = await call('POST', '/api/forgot-password', { email: 'bob@test.dev' });
  assert.equal(forgot.status, 200);
  const good = lastCode('bob@test.dev', 'reset');

  // Un code de vérification d'inscription ne permet pas de réinitialiser.
  const verifyCode = lastCode('bob@test.dev', 'verify');
  if (verifyCode !== good) {
    const cross = await call('POST', '/api/reset-password', { email: 'bob@test.dev', code: verifyCode, newPassword: 'Nouveau123' });
    assert.equal(cross.status, 400);
  }

  const wrong = good === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) {
    const r = await call('POST', '/api/reset-password', { email: 'bob@test.dev', code: wrong, newPassword: 'Nouveau123' });
    assert.equal(r.status, 400);
  }
  const blocked = await call('POST', '/api/reset-password', { email: 'bob@test.dev', code: good, newPassword: 'Nouveau123' });
  assert.equal(blocked.status, 400, 'le bon code ne marche plus après 5 erreurs');
});

test('S7 : « mot de passe oublié » répond pareil que le compte existe ou non', async () => {
  const known = await call('POST', '/api/forgot-password', { email: 'alice.new@test.dev' });
  const unknown = await call('POST', '/api/forgot-password', { email: 'personne@test.dev' });
  assert.equal(known.status, unknown.status);
  assert.deepEqual(known.data, unknown.data);
});

test('la réinitialisation du mot de passe déconnecte les sessions ouvertes', async () => {
  const before = await call('GET', '/api/me', undefined, alice.token);
  assert.equal(before.status, 200);
  await call('POST', '/api/forgot-password', { email: 'alice.new@test.dev' });
  const reset = await call('POST', '/api/reset-password', {
    email: 'alice.new@test.dev', code: lastCode('alice.new@test.dev', 'reset'), newPassword: 'Nouveau123'
  });
  assert.equal(reset.status, 200);
  assert.equal((await call('GET', '/api/me', undefined, alice.token)).status, 401, 'ancien jeton révoqué');
  const login = await call('POST', '/api/login', { email: 'alice.new@test.dev', password: 'Nouveau123' });
  assert.equal(login.status, 200);
  alice = login.data;
});

test('connexion : mauvais mot de passe et compte inconnu donnent la même erreur', async () => {
  const wrong = await call('POST', '/api/login', { email: 'bob@test.dev', password: 'Mauvais123' });
  const unknown = await call('POST', '/api/login', { email: 'inconnu@test.dev', password: 'Mauvais123' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.data, unknown.data);
});

test('mots de passe faibles et pseudos invalides refusés à l\'inscription', async () => {
  assert.equal((await call('POST', '/api/register', { username: 'Zoe', email: 'z@test.dev', password: 'Abc123' })).status, 400);
  assert.equal((await call('POST', '/api/register', { username: 'Zoe', email: 'z@test.dev', password: 'motdepasse' })).status, 400);
  assert.equal((await call('POST', '/api/register', { username: '<script>', email: 'z@test.dev', password: 'Motdepasse1' })).status, 400);
  assert.equal((await call('POST', '/api/register', { username: 'Zoe', email: 'pas-un-email', password: 'Motdepasse1' })).status, 400);
});

test('feedback : identité tirée du compte quand on est connecté, longueurs limitées', async () => {
  await call('POST', '/api/feedbacks', { username: 'Usurpateur', email: 'faux@test.dev', subject: 'Idée', message: 'Test' }, bob.token);
  const last = fake.tables.feedbacks.at(-1);
  assert.equal(last.user_id, bob.user.id);
  assert.equal(last.email, 'bob@test.dev');
  assert.equal((await call('POST', '/api/feedbacks', { username: 'X', email: 'x@test.dev', subject: 'S', message: 'm'.repeat(6000) })).status, 400);
});

test('suppression de compte : toutes les données partent et le jeton meurt', async () => {
  await call('POST', '/api/scores', { mode: 'Capitales', score: 5, max_score: 15 }, bob.token);
  const del = await call('DELETE', '/api/me', undefined, bob.token);
  assert.equal(del.status, 200);
  assert.equal(fake.tables.users.some((u) => u.id === bob.user.id), false);
  assert.equal(fake.tables.scores.some((s) => s.user_id === bob.user.id), false);
  assert.equal(fake.tables.feedbacks.some((f) => f.user_id === bob.user.id), false);
  assert.equal((await call('GET', '/api/me', undefined, bob.token)).status, 401);
});

test('limite de tentatives sur la connexion', async () => {
  let last;
  for (let i = 0; i < 12; i++) {
    last = await call('POST', '/api/login', { email: 'cible@test.dev', password: 'Essai123' });
  }
  assert.equal(last.status, 429);
});

test('en-têtes de sécurité et CORS restreint', async () => {
  const res = await fetch(`${base}/api/health`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.ok(res.headers.get('x-content-type-options'));
  const ok = await fetch(`${base}/api/health`, { headers: { Origin: 'https://geolearn.fun' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://geolearn.fun');
});
