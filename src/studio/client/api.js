// Studio, client : appel à l'API du studio (src/studio/serveur.js), avec le jeton de la page (en-tête x-defar-jeton).


export const JETON = new URLSearchParams(location.search).get('jeton') ?? '';

export async function appeler(methode, chemin, corps) {
  const r = await fetch(chemin, {
    method: methode,
    headers: { 'x-defar-jeton': JETON, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: corps !== undefined ? JSON.stringify(corps) : undefined,
  });
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(donnees.erreur ?? `erreur ${r.status}`);
    e.indice = donnees.indice;
    e.status = r.status;
    throw e;
  }
  return donnees;
}

/**
 * Lecture d'une fiche du modèle (GET /api/modele/element), conditionnelle : avec l'empreinte de la fiche déjà lue
 * (ETag), le serveur répond 304 sans corps si elle n'a pas changé. Rend { inchangee: true } ou { fiche }.
 */
export async function appelerFiche(chemin, etag) {
  const r = await fetch(chemin, { headers: { 'x-defar-jeton': JETON, ...(etag ? { 'if-none-match': etag } : {}) }, cache: 'no-store' });
  if (r.status === 304) return { inchangee: true };
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(donnees.erreur ?? `erreur ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return { fiche: donnees };
}
