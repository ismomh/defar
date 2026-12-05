// Studio de l'analyste (docs/studio.md, « Ce qui est fait ») : un serveur HTTP local qui montre le projet
// et les propositions (de l'assistant par le serveur MCP, ou saisies ici), et où l'analyste décide.
// node:http sans framework ; la page est servie telle quelle, sans étape de construction, et dessinée
// avec les composants wf (CDN à la version du registre, ou copie locale).
//
// Sécurité minimale : écoute sur 127.0.0.1 seulement, en-tête Host vérifié (contre le rebond DNS), jeton
// aléatoire par lancement exigé par toute l'API (en-tête X-Defar-Jeton, ou ?jeton= dans l'adresse).
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession, resumerProjet } from '../assistant/outils.js';
import { ErreurEdition } from '../edition.js';
import { validerEspace } from '../espace.js';
import { CDN_WF } from '../maquettes/index.js';
import { pageStudio } from './page.js';
import { decrireLieu, lecteurEspace } from '../lieux.js';

const ICI = new URL('.', import.meta.url);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const TAILLE_MAX = 2 * 1024 * 1024;

const fermerServeur = (s) => {
  const ferme = new Promise((ok) => s.close(ok));
  s.closeAllConnections?.();
  return ferme;
};

class ErreurHttp extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Dossier d'une copie locale de wf (contient wf.js et wf.css, à la racine ou dans lib/), ou null. */
export function libWfLocale(dossier) {
  if (!dossier) return null;
  const d = resolve(dossier);
  return [join(d, 'lib'), d].find((x) => existsSync(join(x, 'wf.js')) && existsSync(join(x, 'wf.css'))) ?? null;
}

/** Fichier d'un dossier servi, sans sortir du dossier ; null si absent. */
function fichierSous(racine, relatif) {
  let rel;
  try { rel = decodeURIComponent(relatif); } catch { return null; }
  const chemin = normalize(join(racine, rel));
  if (chemin !== racine && !chemin.startsWith(racine + sep)) return null;
  if (!existsSync(chemin)) return null;
  const final = statSync(chemin).isDirectory() ? join(chemin, 'index.html') : chemin;
  return existsSync(final) ? final : null;
}

/** Résumé du projet pour la page : modules, fonctionnalités, entités, rôles, et état de validation. */
async function resumerPourLaPage(espace) {
  const r = resumerProjet(espace);
  const app = espace.fichiers.get('app.json') ?? {};
  const modules = Object.entries(r.modules).map(([nom, m]) => ({
    nom,
    label: espace.fichiers.get(`modules/${nom}/module.json`)?.label ?? nom,
    entites: Object.entries(m.entites).map(([e, d]) => ({ nom: e, label: d.label, attributs: Object.keys(d.attributs).length, relations: Object.keys(d.relations).length })),
    enumerations: m.enumerations,
    fonctionnalites: Object.entries(m.fonctionnalites).map(([f, d]) => ({
      nom: f, label: espace.fichiers.get(`modules/${nom}/features/${f}/feature.json`)?.label ?? f, ecrans: d.fichiers.filter((x) => x.startsWith('screens/')).length,
    })),
    roles: Object.entries(m.roles).map(([ro, d]) => ({ nom: ro, label: d.label, fonctionnalites: d.fonctionnalites })),
  }));
  const { valide, anomalies } = await validerEspace(espace);
  return {
    app: { nom: app.name ?? null, label: app.label ?? app.name ?? null, version: app.version ?? null, catalogue: (app.modules?.catalog ?? []).map((c) => c.name) },
    modules,
    validation: {
      valide,
      erreurs: anomalies.filter((a) => a.gravite === 'erreur').length,
      avertissements: anomalies.filter((a) => a.gravite !== 'erreur').length,
      anomalies: anomalies.map(({ gravite, code, fichier, chemin, message }) => ({ gravite, code, fichier, chemin, message, lieu: decrireLieu(fichier, chemin, lecteurEspace(espace)) })),
    },
  };
}

/**
 * Crée le studio d'un projet. Rend { serveur (non démarré), jeton, fermer }.
 * Options : catalogue, wf (dossier d'une copie locale de wf ; sinon le CDN à la version du registre),
 * jeton (imposé, pour les tests), essai (false : pas de lancement de l'aperçu depuis le studio).
 */
export function creerStudio(dossier, { catalogue, wf = null, jeton = randomBytes(18).toString('base64url') } = {}) {
  const session = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'studio' });
  const libLocale = libWfLocale(wf);
  if (wf && !libLocale) throw new Error(`wf.js et wf.css introuvables dans ${resolve(wf)} (ni dans son dossier lib/)`);
  const baseWf = libLocale ? '/wf/' : CDN_WF;
  const jetonOctets = Buffer.from(jeton);
  const temporaires = [];
  let maquettes = null; // { dossier, url }
  let essai = null; // { serveur, adresse }

  const jetonValide = (v) => typeof v === 'string' && v.length === jeton.length && timingSafeEqual(Buffer.from(v), jetonOctets);

  async function lireCorps(req) {
    const morceaux = [];
    let taille = 0;
    for await (const m of req) {
      taille += m.length;
      if (taille > TAILLE_MAX) throw new ErreurHttp(413, 'requête trop volumineuse');
      morceaux.push(m);
    }
    const texte = Buffer.concat(morceaux).toString('utf8');
    if (!texte.trim()) return {};
    try { return JSON.parse(texte); } catch { throw new ErreurHttp(400, 'corps illisible : du JSON est attendu'); }
  }

  /** Génère les maquettes wf du projet tel qu'il est, dans un dossier temporaire servi sous /m/<jeton>/. */
  async function genererMaquettes() {
    const { genererMaquettes: generer } = await import('../maquettes/index.js');
    const { fichiers, avertissements } = await generer({ dossier: session.espace.dossier, catalogue, wf: libLocale ? { mode: 'url', base: '/wf/' } : { mode: 'cdn' } });
    const sortie = mkdtempSync(join(tmpdir(), 'defar-studio-maquettes-'));
    temporaires.push(sortie);
    for (const f of fichiers) {
      await mkdir(dirname(join(sortie, f.chemin)), { recursive: true });
      await writeFile(join(sortie, f.chemin), f.contenu);
    }
    if (maquettes) rmSync(maquettes.dossier, { recursive: true, force: true });
    maquettes = { dossier: sortie, url: `/m/${jeton}/index.html` };
    return { url: maquettes.url, pages: fichiers.filter((f) => f.chemin.endsWith('.html')).length, avertissements };
  }

  /** Lance (ou relance, pour suivre le modèle) l'aperçu du moteur de référence sur un port libre. */
  async function lancerEssai() {
    const [{ demarrer }, { creerServeur, ecouter }] = await Promise.all([import('../execution/demarrage.js'), import('../execution/serveur.js')]);
    const { api, modele } = await demarrer(session.espace.dossier, { catalogue });
    const parDefaut = new URL('../../clients/web/dist', ICI);
    const statique = existsSync(parDefaut) ? fileURLToPath(parDefaut) : null;
    if (essai) await fermerServeur(essai.serveur);
    const { serveur, adresse } = await ecouter(creerServeur(api, { statique }), { port: 0, hote: '127.0.0.1' });
    essai = { serveur, adresse };
    return { url: adresse, interface: Boolean(statique), application: modele.app.label, commande: `npm run essayer -- ${dossier}${catalogue ? ` --catalogue ${catalogue}` : ''}` };
  }

  async function api(methode, chemin, req) {
    if (methode === 'GET' && chemin === '/api/projet') return resumerPourLaPage(session.actualiser());
    if (methode === 'GET' && chemin === '/api/propositions') return session.propositions();
    if (methode === 'POST' && chemin === '/api/propositions') {
      const entree = await lireCorps(req);
      const p = await session.proposer(entree, { source: 'studio' });
      return { status: 201, corps: session.proposition(p.id) };
    }
    let m = /^\/api\/propositions\/(p\d+)$/.exec(chemin);
    if (methode === 'GET' && m) return session.proposition(m[1]);
    m = /^\/api\/propositions\/(p\d+)\/(accepter|refuser)$/.exec(chemin);
    if (methode === 'POST' && m) {
      const corps = await lireCorps(req);
      if (m[2] === 'refuser') return session.refuser(m[1]);
      const resultat = await session.accepter(m[1], corps.indices ?? null);
      return { ...resultat, proposition: session.proposition(m[1]) };
    }
    if (methode === 'POST' && chemin === '/api/maquettes') return genererMaquettes();
    if (methode === 'POST' && chemin === '/api/essayer') return lancerEssai();
    throw new ErreurHttp(404, `ressource inconnue : ${methode} ${chemin}`);
  }

  const envoyer = (res, status, corps, type = TYPES['.json']) => {
    const contenu = typeof corps === 'string' || Buffer.isBuffer(corps) ? corps : JSON.stringify(corps);
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
    res.end(contenu);
  };

  const serveur = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      const hote = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(hote)) throw new ErreurHttp(403, 'hôte refusé');
      const chemin = url.pathname;
      if (chemin.startsWith('/api/')) {
        if (!jetonValide(req.headers['x-defar-jeton'] ?? url.searchParams.get('jeton'))) throw new ErreurHttp(401, 'jeton absent ou invalide : ouvrez le studio par l\'adresse affichée à son lancement');
        if (req.method === 'POST' && !/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new ErreurHttp(415, 'corps JSON attendu (content-type: application/json)');
        const r = await api(req.method, chemin, req);
        if (r && typeof r === 'object' && 'status' in r && 'corps' in r) return envoyer(res, r.status, r.corps);
        return envoyer(res, 200, r);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErreurHttp(405, 'méthode non permise');
      if (chemin === '/' || chemin === '/index.html') return envoyer(res, 200, pageStudio({ baseWf }), TYPES['.html']);
      if (chemin === '/studio.js' || chemin === '/studio.css') return envoyer(res, 200, readFileSync(new URL(`.${chemin}`, ICI)), TYPES[extname(chemin)]);
      if (chemin.startsWith('/wf/') && libLocale) {
        const f = fichierSous(libLocale, chemin.slice(4));
        if (f) return envoyer(res, 200, readFileSync(f), TYPES[extname(f)] ?? 'application/octet-stream');
      }
      const mq = /^\/m\/([^/]+)\/(.*)$/.exec(chemin);
      if (mq && maquettes && jetonValide(mq[1])) {
        const f = fichierSous(maquettes.dossier, mq[2] || 'index.html');
        if (f) return envoyer(res, 200, readFileSync(f), TYPES[extname(f)] ?? 'application/octet-stream');
      }
      throw new ErreurHttp(404, 'introuvable');
    } catch (e) {
      if (e instanceof ErreurHttp) return envoyer(res, e.status, { erreur: e.message });
      if (e instanceof ErreurEdition) return envoyer(res, 400, { erreur: e.message, indice: e.indice ?? null });
      if (e?.name === 'ProjetInvalide') return envoyer(res, 409, { erreur: e.message, anomalies: e.anomalies });
      return envoyer(res, 500, { erreur: e.message });
    }
  });

  return {
    serveur,
    jeton,
    session,
    async fermer() {
      if (essai) await fermerServeur(essai.serveur);
      await fermerServeur(serveur);
      for (const d of temporaires) rmSync(d, { recursive: true, force: true });
    },
  };
}

/** Démarre le studio sur 127.0.0.1 ; rend { adresse (avec le jeton), port, fermer, … }. */
export async function demarrerStudio(dossier, { port = 0, ...options } = {}) {
  const studio = creerStudio(dossier, options);
  await new Promise((ok, ko) => { studio.serveur.once('error', ko); studio.serveur.listen(port, '127.0.0.1', ok); });
  const ouvert = studio.serveur.address().port;
  return { ...studio, port: ouvert, base: `http://127.0.0.1:${ouvert}`, adresse: `http://127.0.0.1:${ouvert}/?jeton=${studio.jeton}` };
}
