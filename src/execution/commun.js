// Petites fonctions partagées par les fichiers du moteur de référence.

export const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Chemins complets lus par une expression (« fournisseur.evaluation »), sans doublon ; les appels de règle
 * ne comptent pas (les règles voient tout, par construction). Dans la condition d'une mesure, seul « self » lit l'enregistrement.
 */
export function cheminsDe(expr, vus = new Set(), dansMesure = false) {
  if (Array.isArray(expr)) expr.forEach((e) => cheminsDe(e, vus, dansMesure));
  else if (estObjet(expr)) {
    for (const [op, args] of Object.entries(expr)) {
      if (op === 'var' && dansMesure) continue;
      if (op === 'var' || (op === 'self' && dansMesure)) {
        const nom = Array.isArray(args) ? args[0] : args;
        if (typeof nom === 'string' && nom !== '') vus.add(nom);
      } else cheminsDe(args, vus, dansMesure || op === 'measure');
    }
  }
  return vus;
}

/**
 * Entier lu d'un paramètre de pagination (page, size) : nombre tronqué ; une valeur non finie (Infinity, 1e400)
 * est illisible et vaut 0, comme une valeur absente (docs/contrat-api.md, « Paramètres d'une liste »).
 */
export const entierLu = (v) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : 0;
};
/** Valeur vide : absente, chaîne vide ou liste vide. */
export const vide = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

export const sansVide = (objet) => Object.fromEntries(Object.entries(objet).filter(([, v]) => v !== undefined));

/** Propriété (symbole) d'une vue qui porte la référence de son entité : invisible des expressions. */
export const ENTITE = Symbol('entité de la vue');

/** Instant ISO 8601 en UTC, sans millisecondes inutiles. */
export const isoDe = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');

/**
 * Durée ISO 8601 (P2D, PT4H, P1W…) en millisecondes ; null si ce n'en est pas une. Les durées sont
 * fixes : un jour vaut 24 heures, une semaine 7 jours, un mois 30 jours, une année 365 jours.
 */
export function dureeEnMs(duree) {
  const m = typeof duree === 'string' ? /^P(?!$)(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?=\d)(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duree) : null;
  if (!m) return null;
  const [annees, mois, semaines, jours, heures, minutes, secondes] = m.slice(1).map((x) => Number(x ?? 0));
  return ((((annees * 365 + mois * 30 + semaines * 7 + jours) * 24 + heures) * 60 + minutes) * 60 + secondes) * 1000;
}

/** Valeur au bout d'un chemin (« salle.nom ») dans un enregistrement ou une charge utile ; null si une étape manque. */
export function auChemin(donnees, chemin) {
  let v = donnees;
  for (const segment of String(chemin).split('.')) {
    if (Array.isArray(v) || !estObjet(v) || !Object.hasOwn(v, segment)) return null;
    v = v[segment] ?? null;
  }
  return v ?? null;
}
