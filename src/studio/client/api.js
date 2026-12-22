// Studio, client : appel à l'API du studio (src/studio/serveur.js), avec le jeton de la page (en-tête x-defar-jeton).


export const JETON = new URLSearchParams(location.search).get('jeton') ?? '';

/**
 * Adresse d'une route de l'API depuis cette page : à la racine en local, sous le chemin du projet dans le Studio Web
 * (/p/<projet>/, src/studio-web/), dont la page est servie avec un « / » final.
 */
export const adresseApi = (chemin) => `${location.pathname.replace(/\/[^/]*$/, '')}${chemin}`;

export async function appeler(methode, chemin, corps) {
  const r = await fetch(adresseApi(chemin), {
    method: methode,
    headers: { 'x-defar-jeton': JETON, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) },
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
  const r = await fetch(adresseApi(chemin), { headers: { 'x-defar-jeton': JETON, ...(etag ? { 'if-none-match': etag } : {}) }, cache: 'no-store' });
  if (r.status === 304) return { inchangee: true };
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(donnees.erreur ?? `erreur ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return { fiche: donnees };
}
