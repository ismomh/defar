// Famille « anonyme » : aucune voie de la matrice des accès n'est servie sans authentification, hormis /api/meta/public et, s'il en cite, le logo et
// la police du système de design par GET /api/meta/assets/{empreinte} (docs/contrat-api.md, « Métadonnées ») ; cette
// route ne sert aucune autre ressource transportée (gabarit, fichier d'essai) ni une empreinte inconnue (404).
import { createHash } from 'node:crypto';
import { cheminDe, dire } from './contexte.js';
import { VOIES, voieServie } from '../voies-acces.js';

/** Empreintes citées sous une clé « resource », à toute profondeur (fichiers d'essai du jeu d'essai). */
function empreintesCitees(valeur, sortie = new Set()) {
  if (Array.isArray(valeur)) for (const v of valeur) empreintesCitees(v, sortie);
  else if (valeur && typeof valeur === 'object') {
    for (const [cle, v] of Object.entries(valeur)) {
      if (cle === 'resource' && typeof v === 'string') sortie.add(v);
      else empreintesCitees(v, sortie);
    }
  }
  return sortie;
}

export async function controlerAnonyme({ modele, essai, entites, appel, noter, reinitialiser }) {
  await reinitialiser();
  const chemins = ['/api/meta/session', '/api/meta/app', '/api/tasks', '/api/notifications', ...entites.map(cheminDe)];
  for (const chemin of chemins) {
    const r = await appel('GET', chemin, {});
    noter(`sans authentification, GET ${chemin} est refusé (401)`, r.status === 401, `réponse : ${dire(r)}`);
  }
  // Toute autre voie qui n'est pas anonyme (../voies-acces.js), avec des segments plausibles : 401, lecture ou écriture.
  const [module, entite] = (entites[0] ?? 'inconnu:Inconnue').split(':');
  const deLaRubrique = (rubrique) => (Object.keys(modele[rubrique] ?? {})[0] ?? 'inconnu:inconnu').split(':');
  for (const voie of VOIES) {
    if (voie.acces === 'anonyme' || !voieServie(voie, modele)) continue;
    const [m, nom] = voie.si ? deLaRubrique(voie.si) : voie.motif.startsWith('screens/') ? deLaRubrique('screens') : [module, entite];
    const segments = { ':module': m, ':entite': entite, ':ecran': nom, ':nom': nom, ':id': 'inconnu', ':version': 'v1' };
    const chemin = `/api/${voie.motif.split('/').map((s) => (s.startsWith(':') ? segments[s] ?? 'inconnu' : s)).join('/')}`;
    const methode = voie.methode === '*' ? 'POST' : voie.methode;
    if (methode === 'GET' && chemins.includes(chemin)) continue;
    const r = await appel(methode, chemin, { corps: ['GET', 'DELETE'].includes(methode) ? null : {} });
    noter(`sans authentification, ${methode} /api/${voie.motif} est refusé (401)`, r.status === 401, `réponse : ${dire(r)}`);
  }
  const r = await appel('GET', '/api/meta/public', {});
  noter('GET /api/meta/public répond sans authentification', r.status === 200, `réponse : ${dire(r)}`);

  // Logo et police du système de design : servis sans authentification, octets et type du modèle.
  const theme = new Map();
  for (const [jeton, libelle] of [['logo', 'le logo'], ['font', 'la police']]) {
    const ressource = modele.app?.designSystem?.[jeton];
    if (typeof ressource?.resource !== 'string') continue;
    theme.set(ressource.resource, libelle);
    const s = await appel('GET', `/api/meta/assets/${ressource.resource}`, {});
    const octets = s.status === 200 && typeof s.corps === 'string' ? Buffer.from(s.corps, 'base64') : null;
    const empreinte = octets ? createHash('sha256').update(octets).digest('hex') : null;
    noter(`sans authentification, GET /api/meta/assets/<empreinte> sert ${libelle} du système de design (${ressource.mediaType})`,
      s.status === 200 && s.type === ressource.mediaType && empreinte === ressource.resource,
      `réponse : ${s.status === 200 ? `200, type ${s.type ?? 'absent'}, empreinte ${empreinte ?? 'illisible'}` : dire(s)}`);
  }
  // Aucune autre ressource transportée (gabarit, fichier d'essai), ni une empreinte inconnue : 404.
  const autres = new Map();
  for (const d of Object.values(modele.documents ?? {})) {
    if (typeof d.template?.resource === 'string') autres.set(d.template.resource, `le gabarit du document « ${d.label ?? d.name} »`);
  }
  for (const e of empreintesCitees(essai?.data ?? essai)) if (!autres.has(e)) autres.set(e, `le fichier d'essai ${e.slice(0, 12)}…`);
  for (const e of theme.keys()) autres.delete(e);
  autres.set('0'.repeat(64), 'une empreinte inconnue');
  for (const [empreinte, quoi] of autres) {
    const s = await appel('GET', `/api/meta/assets/${empreinte}`, {});
    noter(`sans authentification, GET /api/meta/assets/<empreinte> ne sert pas ${quoi} (404)`, s.status === 404, `réponse : ${dire(s)}`);
  }
}
