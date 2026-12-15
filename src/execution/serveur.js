// Serveur HTTP du moteur de référence : un habillage de l'API (api.js) pour l'aperçu dans le
// navigateur et pour rejouer les scénarios par HTTP. Réservé à l'essai : l'authentification est celle
// du mode essai (HTTP Basic, le nom d'utilisateur est un persona ; le mot de passe est ignoré).
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TAILLE_MAXIMALE = 12 * 1024 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json',
};

function lireCorps(requete) {
  return new Promise((resoudre, rejeter) => {
    const morceaux = [];
    let taille = 0;
    requete.on('data', (m) => {
      taille += m.length;
      if (taille > TAILLE_MAXIMALE) { rejeter(Object.assign(new Error('corps trop volumineux'), { status: 413 })); requete.destroy(); return; }
      morceaux.push(m);
    });
    requete.on('end', () => resoudre(Buffer.concat(morceaux)));
    requete.on('error', rejeter);
  });
}

/** Dépôt de fichier en multipart/form-data → { name, contentType, content (base64), entity, attribute }. */
function lireMultipart(corps, typeDeContenu) {
  const frontiere = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(typeDeContenu);
  if (!frontiere) return null;
  const separateur = Buffer.from(`--${frontiere[1] ?? frontiere[2]}`);
  const champs = {};
  let debut = corps.indexOf(separateur);
  while (debut !== -1) {
    const suivant = corps.indexOf(separateur, debut + separateur.length);
    if (suivant === -1) break;
    const partie = corps.subarray(debut + separateur.length + 2, suivant - 2); // sans les fins de ligne
    const finEntetes = partie.indexOf('\r\n\r\n');
    if (finEntetes !== -1) {
      const entetes = partie.subarray(0, finEntetes).toString('utf8');
      const contenu = partie.subarray(finEntetes + 4);
      const nom = /name="([^"]*)"/i.exec(entetes)?.[1];
      const fichier = /filename="([^"]*)"/i.exec(entetes)?.[1];
      if (nom === 'file' && fichier !== undefined) {
        champs.name = fichier;
        champs.contentType = /content-type:\s*([^\r\n]+)/i.exec(entetes)?.[1]?.trim() ?? 'application/octet-stream';
        champs.content = contenu.toString('base64');
      } else if (nom) champs[nom] = contenu.toString('utf8');
    }
    debut = suivant;
  }
  return champs;
}

/**
 * Crée le serveur.
 * @param {{ traiter: Function }} api routeur du moteur (creerApi)
 * @param {{ statique?: string|null }} options statique : dossier d'une interface construite, servie à la racine
 */
export function creerServeur(api, { statique = null } = {}) {
  const racine = statique ? resolve(statique) : null;

  const servirStatique = (chemin, reponse) => {
    if (!racine) return false;
    let fichier = normalize(join(racine, decodeURIComponent(chemin)));
    if (fichier !== racine && !fichier.startsWith(racine + sep)) return false;
    // Application à page unique : tout chemin sans fichier rend la page d'accueil.
    if (!existsSync(fichier) || statSync(fichier).isDirectory()) fichier = join(racine, 'index.html');
    if (!existsSync(fichier)) return false;
    reponse.writeHead(200, { 'content-type': TYPES[extname(fichier)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    reponse.end(readFileSync(fichier));
    return true;
  };

  return createServer(async (requete, reponse) => {
    const url = new URL(requete.url, 'http://localhost');
    const cors = {
      'access-control-allow-origin': requete.headers.origin ?? '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      vary: 'origin',
    };
    try {
      if (requete.method === 'OPTIONS') { reponse.writeHead(204, cors); reponse.end(); return; }
      if (url.pathname === '/sante') { reponse.writeHead(200, { 'content-type': 'application/json' }); reponse.end('{"status":"UP"}'); return; }
      if (!url.pathname.startsWith('/api/')) {
        if (requete.method === 'GET' && servirStatique(url.pathname, reponse)) return;
        reponse.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        reponse.end('Introuvable');
        return;
      }
      let identifiant = null;
      const basic = /^Basic\s+(.+)$/i.exec(requete.headers.authorization ?? '');
      if (basic) identifiant = Buffer.from(basic[1], 'base64').toString('utf8').split(':')[0] || null;

      // Corps lu pour toute méthode autre que GET : DELETE en porte un, facultatif, pour les paramètres
      // applicatifs ({ _version }, docs/contrat-api.md) ; absent, il vaut null.
      let corps = null;
      if (requete.method !== 'GET') {
        const brut = await lireCorps(requete);
        const type = requete.headers['content-type'] ?? '';
        if (type.startsWith('multipart/form-data')) {
          corps = lireMultipart(brut, type);
          // Marque d'un envoi multipart (reprise de données : le fichier ne se reçoit que sous cette forme).
          if (corps) corps[Symbol.for('defar.multipart')] = true;
        }
        else if (brut.length) {
          try {
            corps = JSON.parse(brut.toString('utf8'));
          } catch {
            reponse.writeHead(400, { ...cors, 'content-type': 'application/problem+json' });
            reponse.end(JSON.stringify({ type: 'https://fabrique.local/problems/bad-request', title: 'Requête invalide', status: 400, code: 'bad-request', detail: 'corps JSON illisible', errors: [] }));
            return;
          }
        }
      }
      const resultat = await api.traiter({
        methode: requete.method,
        chemin: url.pathname,
        requete: Object.fromEntries(url.searchParams),
        corps,
        identifiant,
      });
      if (resultat.status === 401) cors['www-authenticate'] = 'Basic realm="essai", charset="UTF-8"';
      if (typeof resultat.corps === 'string' && resultat.type && resultat.type !== 'application/problem+json') {
        // Fichier : contenu en base64 dans le magasin.
        reponse.writeHead(200, {
          ...cors, 'content-type': resultat.type, 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(resultat.nom ?? 'fichier')}`,
          // Document à la demande (docs/contrat-api.md, « Documents ») : jamais gardé en cache.
          ...(resultat.cache ? { 'cache-control': resultat.cache } : {}),
        });
        reponse.end(Buffer.from(resultat.corps, 'base64'));
        return;
      }
      if (resultat.status === 204 || resultat.corps === null || resultat.corps === undefined) {
        reponse.writeHead(resultat.status, cors);
        reponse.end();
        return;
      }
      reponse.writeHead(resultat.status, { ...cors, 'content-type': `${resultat.type ?? 'application/json'}; charset=utf-8` });
      reponse.end(JSON.stringify(resultat.corps));
    } catch (e) {
      reponse.writeHead(e.status ?? 500, { ...cors, 'content-type': 'application/problem+json; charset=utf-8' });
      reponse.end(JSON.stringify({ type: 'https://fabrique.local/problems/internal', title: 'Erreur inattendue', status: e.status ?? 500, code: e.status === 413 ? 'bad-request' : 'internal', detail: e.message, errors: [] }));
    }
  });
}

/** Démarre le serveur et rend { serveur, port, adresse }. port 0 : un port libre. */
export function ecouter(serveur, { port = 0, hote = '127.0.0.1' } = {}) {
  return new Promise((resoudre, rejeter) => {
    serveur.once('error', rejeter);
    serveur.listen(port, hote, () => {
      const { port: ouvert } = serveur.address();
      resoudre({ serveur, port: ouvert, adresse: `http://${hote === '0.0.0.0' ? 'localhost' : hote}:${ouvert}` });
    });
  });
}
