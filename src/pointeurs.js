// Pointeurs JSON (RFC 6901) : lecture, écriture et suppression dans un document.

/** Découpe un pointeur (« /entities/Salle/attributes ») en segments. */
export function segments(pointeur) {
  if (pointeur === '') return [];
  if (!pointeur.startsWith('/')) throw new Error(`pointeur JSON invalide : « ${pointeur} »`);
  return pointeur.slice(1).split('/').map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
}

const estObjet = (v) => v !== null && typeof v === 'object';

/** Valeur désignée par les segments, ou undefined. */
export function lire(document, chemin) {
  let courant = document;
  for (const s of chemin) {
    if (!estObjet(courant)) return undefined;
    courant = Array.isArray(courant) ? courant[Number(s)] : courant[s];
  }
  return courant;
}

/** Parent du dernier segment ; lève une erreur s'il n'existe pas. */
function parent(document, chemin) {
  const p = lire(document, chemin.slice(0, -1));
  if (!estObjet(p)) throw new Error(`« /${chemin.slice(0, -1).join('/')} » n'existe pas`);
  return p;
}

/**
 * Ajoute une valeur : dans un objet, crée (ou remplace) la clé ; dans une liste, insère à l'indice
 * (« - » = à la fin). Comme l'opération « add » de JSON Patch.
 */
export function ajouter(document, chemin, valeur) {
  const p = parent(document, chemin);
  const cle = chemin.at(-1);
  if (Array.isArray(p)) {
    const i = cle === '-' ? p.length : Number(cle);
    if (!Number.isInteger(i) || i < 0 || i > p.length) throw new Error(`indice « ${cle} » hors de la liste`);
    p.splice(i, 0, valeur);
  } else {
    p[cle] = valeur;
  }
}

/** Remplace une valeur existante. */
export function remplacer(document, chemin, valeur) {
  const p = parent(document, chemin);
  const cle = chemin.at(-1);
  if (!(Array.isArray(p) ? Number(cle) < p.length : Object.hasOwn(p, cle))) throw new Error(`« /${chemin.join('/')} » n'existe pas`);
  p[Array.isArray(p) ? Number(cle) : cle] = valeur;
}

/** Supprime une valeur existante. */
export function supprimer(document, chemin) {
  const p = parent(document, chemin);
  const cle = chemin.at(-1);
  if (Array.isArray(p)) {
    if (Number(cle) >= p.length) throw new Error(`« /${chemin.join('/')} » n'existe pas`);
    p.splice(Number(cle), 1);
  } else {
    if (!Object.hasOwn(p, cle)) throw new Error(`« /${chemin.join('/')} » n'existe pas`);
    delete p[cle];
  }
}

/** Renomme une clé d'objet en gardant sa place parmi les autres clés. */
export function renommerCle(objet, ancienne, nouvelle) {
  const entrees = Object.entries(objet).map(([k, v]) => [k === ancienne ? nouvelle : k, v]);
  for (const k of Object.keys(objet)) delete objet[k];
  for (const [k, v] of entrees) objet[k] = v;
}
