const { Resend } = require('resend');
const config = require('./config');
const { escapeHtml } = require('./validation');
const { CODE_TTL_MINUTES } = require('./codes');

const resend = new Resend(config.resendApiKey);

const layout = (title, body) => `
  <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px;">
    <h2 style="color: #0f172a; margin-top: 0;">${title}</h2>
    ${body}
  </div>`;

const codeBlock = (code) => `
  <div style="background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; font-size: 28px; font-weight: 800; letter-spacing: 6px; text-align: center; padding: 16px; border-radius: 12px; margin: 20px 0;">
    ${escapeHtml(code)}
  </div>
  <p style="color: #64748b; font-size: 13px;">Ce code expire dans ${CODE_TTL_MINUTES} minutes. Si tu n'es pas à l'origine de cette demande, ignore cet e-mail.</p>`;

const send = async (to, subject, html) => {
  const { error } = await resend.emails.send({ from: config.mailFrom, to, subject, html });
  if (error) {
    console.error('[mail] Échec Resend :', error);
    throw new Error('mail_failed');
  }
};

const sendVerificationCode = (to, username, code) =>
  send(
    to,
    'Ton code de vérification GeoLearn',
    layout(`Bienvenue ${escapeHtml(username)} !`, `<p style="color:#475569">Ton code de vérification :</p>${codeBlock(code)}`)
  );

const sendResetCode = (to, code) =>
  send(
    to,
    'Réinitialisation de ton mot de passe GeoLearn',
    layout('Réinitialisation du mot de passe', `<p style="color:#475569">Voici ton code pour choisir un nouveau mot de passe :</p>${codeBlock(code)}`)
  );

const sendEmailChangeCode = (to, code) =>
  send(
    to,
    'Confirme ta nouvelle adresse GeoLearn',
    layout('Changement d\'adresse e-mail', `<p style="color:#475569">Saisis ce code sur GeoLearn pour confirmer cette adresse :</p>${codeBlock(code)}`)
  );

const sendWelcome = (to, username) =>
  send(
    to,
    'Bienvenue sur GeoLearn !',
    layout(`Bonjour ${escapeHtml(username)} !`, '<p style="color:#475569">Ton compte a été créé avec succès via Google.</p>')
  );

module.exports = { sendVerificationCode, sendResetCode, sendEmailChangeCode, sendWelcome };
