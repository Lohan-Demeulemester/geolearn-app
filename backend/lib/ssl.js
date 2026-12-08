// Options TLS pour MySQL.
// - TiDB Cloud utilise un certificat public : vérifié avec les autorités du système.
// - Un hébergeur à certificat privé (ex. Aiven) : fournir son CA (DB_CA_CERT),
//   ou en dernier recours DB_SSL_VERIFY=false (chiffré mais serveur non vérifié).
const fs = require('fs');

// DB_CA_CERT accepte le contenu PEM (avec des \n) ou le chemin d'un fichier .pem.
const loadCa = (value) => {
  if (!value) return null;
  const v = value.trim().replace(/^["']|["']$/g, '');
  if (v.includes('-----BEGIN')) return v.replace(/\n/g, '\n');
  if (!fs.existsSync(v)) {
    throw new Error(`DB_CA_CERT : fichier introuvable (${v}). Mets le contenu PEM, un chemin valide, ou retire la ligne.`);
  }
  return fs.readFileSync(v, 'utf8');
};

const sslOptions = ({ ca, sslVerify = true, label = 'db' }) => {
  if (ca) return { ca, minVersion: 'TLSv1.2' };
  if (sslVerify === false) {
    console.warn(`[${label}] Certificat du serveur MySQL non vérifié (DB_SSL_VERIFY=false).`);
    return { rejectUnauthorized: false };
  }
  return { minVersion: 'TLSv1.2', rejectUnauthorized: true };
};

module.exports = { sslOptions, loadCa };
