// Configuration centralisée, lue depuis les variables d'environnement.
const list = (value, fallback) =>
  (value || fallback)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

const config = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  resendApiKey: process.env.RESEND_API_KEY,
  mailFrom: process.env.MAIL_FROM || 'GeoLearn <contact@geolearn.fun>',
  adminEmails: list(
    process.env.ADMIN_EMAILS,
    'lohan.dtr@gmail.com,lohan.dtr.muscu@gmail.com,lohan.demeulemester@efrei.net,juretraxel@gmail.com'
  ),
  corsOrigins: list(
    process.env.CORS_ORIGINS,
    'https://geolearn.fun,https://www.geolearn.fun,http://localhost:5173'
  ),
  db: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 4000,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    // Certificat CA de l'hébergeur MySQL (contenu PEM). Sans lui, la connexion
    // reste chiffrée mais le serveur n'est pas authentifié.
    ca: process.env.DB_CA_CERT ? process.env.DB_CA_CERT.replace(/\\n/g, '\n') : null,
    sslVerify: String(process.env.DB_SSL_VERIFY ?? 'true').toLowerCase() !== 'false',
    label: 'db'
  }
};

if (!config.jwtSecret || config.jwtSecret.length < 32) {
  throw new Error(
    'JWT_SECRET manquant ou trop court (32 caractères minimum). Ajoute-le dans les variables d\'environnement.'
  );
}

module.exports = config;
