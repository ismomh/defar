// Studio, client : appel à l'API du studio (src/studio/serveur.js), avec le jeton de la page (en-tête x-defar-jeton).


export const JETON = new URLSearchParams(location.search).get('jeton') ?? '';

/**
 * Adresse d'une route de l'API depuis cette page : à la racine en local, sous le chemin du projet dans le Studio Web
 * (/p/<projet>/, src/studio-web/), dont la page est servie avec un « / » final.
 */
export const adresseApi = (chemin) => `${location.pathname.replace(/\/[^/]*$/, '')}${chemin}`;

/**
 * Studio Web seulement (seance.js) : session expirée pendant le travail. `reprendre` rend une promesse, tenue quand la
 * personne s'est reconnectée sur place ; `enCours` jusque-là. En local, aucune session : la réponse 401 est rendue telle quelle.
 * `attendre` : le studio ne répond plus ; promesse tenue à son retour. `retirer` : la personne n'est plus membre du projet.
 */
export const seance = { reprendre: null, attendre: null, retirer: null, enCours: false };

/** Requête à l'API du studio, avec le jeton de la page. Refusée faute de session, elle n'a rien fait : elle repart après la reconnexion. */
export const demander = (chemin, options) => demanderA(adresseApi(chemin), options);
/** Statuts d'un intermédiaire dont le serveur ne répond pas : mandataire, ou Cloudflare (520 à 530). */
const INTERMEDIAIRE = (statut) => (statut >= 502 && statut <= 504) || (statut >= 520 && statut <= 530);
async function demanderA(adresse, options = {}) {
  for (let pannes = 0; ;) {
    let r = null;
    try { r = await fetch(adresse, { ...options, headers: { 'x-defar-jeton': JETON, ...options.headers } }); } catch (e) { if (!seance.attendre) throw e; }
    // Aucune réponse, ou celle du mandataire à la place du studio, qui répond toujours en JSON à cette page.
    if (!r || (seance.attendre && INTERMEDIAIRE(r.status) && !/json/.test(r.headers.get('content-type') ?? ''))) {
      const retour = seance.attendre();
      pannes += 1;
      if (!sansRisque(adresse, options) || pannes > 3) throw new Error('le studio n\'a pas répondu : vérifiez si l\'action a eu lieu avant de la refaire');
      await retour;
      continue;
    }
    if ((r.status !== 401 && r.status !== 404) || !seance.reprendre) return r;
    const { code } = await r.clone().json().catch(() => ({}));
    if (code === 'projet-introuvable') seance.retirer();
    if (code !== 'session-terminee') return r;
    await seance.reprendre();
  }
}
/**
 * Requête que l'on peut refaire sans savoir si le studio l'avait reçue : une lecture, un ticket de flux, et une saisie,
 * que l'empreinte de la fiche empêche de s'appliquer deux fois.
 */
function sansRisque(adresse, { method = 'GET', body }) {
  return method === 'GET' || adresse.endsWith('/api/flux/ticket') || (adresse.endsWith('/api/saisies') && Boolean(JSON.parse(body).empreinteElement));
}

/** Route propre au Studio Web (/studio/…), hors du projet : jamais appelée en local. */
export const appelerStudio = (methode, adresse, corps) => appelerA(methode, adresse, corps);
/** Fichier d'une route du Studio Web, enregistré par le navigateur ; rend son nom. */
export async function telechargerStudio(adresse) {
  const r = await demanderA(adresse);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur ?? `erreur ${r.status}`);
  const nom = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'projet.zip';
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(await r.blob());
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
  return nom;
}
export const appeler = (methode, chemin, corps) => appelerA(methode, adresseApi(chemin), corps);
async function appelerA(methode, adresse, corps) {
  const r = await demanderA(adresse, {
    method: methode,
    headers: corps !== undefined ? { 'content-type': 'application/json' } : {},
    body: corps !== undefined ? JSON.stringify(corps) : undefined,
  });
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(donnees.erreur ?? `erreur ${r.status}`);
    e.indice = donnees.indice;
    e.status = r.status;
    e.code = donnees.code ?? null;
    e.donnees = donnees;
    throw e;
  }
  return donnees;
}

/**
 * Écritures de cette page en vol : un événement du flux arrivé avant la réponse de son écriture (l'identifiant n'est
 * pas encore connu) attend la réponse ; `apres` (posé par le flux) le juge alors.
 */
export const ecrituresEnVol = { n: 0, apres: null };

/**
 * Écriture par une route des saisies directes (POST /api/saisies, /api/saisies/annuler, /api/saisies/refaire) :
 * l'identifiant d'écriture rendu est noté dans `ecritures` (un Set) pour que le flux ignore les événements qui le
 * portent. Les seize derniers sont gardés.
 */
export async function ecrireSaisie(chemin, corps, ecritures) {
  ecrituresEnVol.n += 1;
  try {
    const r = await appeler('POST', chemin, corps);
    if (r?.ecriture && ecritures) {
      ecritures.add(r.ecriture);
      while (ecritures.size > 16) ecritures.delete(ecritures.values().next().value);
    }
    return r;
  } finally {
    ecrituresEnVol.n -= 1;
    if (ecrituresEnVol.n === 0) ecrituresEnVol.apres?.();
  }
}

/**
 * Lecture d'une fiche du modèle (GET /api/modele/element), conditionnelle : avec l'empreinte de la fiche déjà lue
 * (ETag), le serveur répond 304 sans corps si elle n'a pas changé. Rend { inchangee: true } ou { fiche }.
 */
export async function appelerFiche(chemin, etag) {
  const r = await demander(chemin, { headers: etag ? { 'if-none-match': etag } : {}, cache: 'no-store' });
  if (r.status === 304) return { inchangee: true };
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(donnees.erreur ?? `erreur ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return { fiche: donnees };
}
