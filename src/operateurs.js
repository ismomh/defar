// Opérateurs autorisés dans les expressions : JSON Logic standard + bibliothèque fermée de la plateforme.
// Chaque opérateur de la plateforme a une définition, une arité et une implémentation de référence ;
// chaque générateur doit en fournir une traduction équivalente.

/** Opérateurs de JSON Logic standard (https://jsonlogic.com/operations.html). */
export const OPERATEURS_STANDARD = new Set([
  'var', 'missing', 'missing_some',
  'if', '?:', '==', '===', '!=', '!==', '!', '!!', 'or', 'and',
  '>', '>=', '<', '<=', 'max', 'min',
  '+', '-', '*', '/', '%',
  'map', 'reduce', 'filter', 'all', 'none', 'some', 'merge', 'in',
  'cat', 'substr', 'log',
]);

/** Opérateurs dont certains arguments s'évaluent sur chaque élément d'une liste (var y désigne l'élément). */
export const OPERATEURS_DE_LISTE = new Set(['map', 'reduce', 'filter', 'all', 'none', 'some']);

const MS_PAR_HEURE = 3_600_000;
const MS_PAR_JOUR = 86_400_000;
const deuxChiffres = (n) => String(n).padStart(2, '0');

/** Jour calendaire (UTC, en millisecondes) d'une date « AAAA-MM-JJ » ou de la partie date d'une date-heure. */
function jourCalendaire(valeur) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valeur));
  if (!m) throw new TypeError(`date invalide : ${valeur}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Bibliothèque fermée des opérateurs de la plateforme. */
export const OPERATEURS_PLATEFORME = {
  hoursBetween: {
    arite: 2,
    description: "Nombre d'heures, décimal, entre deux date-heures (négatif si la seconde précède la première).",
    implementation: (debut, fin) => (new Date(fin) - new Date(debut)) / MS_PAR_HEURE,
  },
  daysBetween: {
    arite: 2,
    description: "Nombre de jours calendaires entre deux dates (l'heure éventuelle est ignorée).",
    implementation: (debut, fin) => Math.round((jourCalendaire(fin) - jourCalendaire(debut)) / MS_PAR_JOUR),
  },
  today: {
    arite: 0,
    description: 'Date du jour, au format AAAA-MM-JJ, dans le fuseau du serveur.',
    implementation: (maintenant = new Date()) =>
      `${maintenant.getFullYear()}-${deuxChiffres(maintenant.getMonth() + 1)}-${deuxChiffres(maintenant.getDate())}`,
  },
  now: {
    arite: 0,
    description: 'Date-heure courante, au format ISO 8601.',
    implementation: (maintenant = new Date()) => maintenant.toISOString(),
  },
};

/**
 * Opérateur spécial « rule » : appelle une règle nommée (rules.json, plateforme ou dépendance).
 * { "rule": "capaciteMax" } ou { "rule": ["rh-socle:estResponsable", { "agent": { "var": "demandeur" } }] }.
 * Son évaluation dépend du registre des règles du projet : pas d'implémentation de référence ici.
 */
export const OPERATEUR_REGLE = 'rule';

const argumentsDe = (valeur) => (Array.isArray(valeur) ? valeur : [valeur]);

/**
 * Parcourt une expression JSON Logic et signale :
 *  - les opérateurs inconnus ou appelés avec une mauvaise arité ;
 *  - chaque variable lue hors d'un opérateur de liste (pour vérifier qu'elle existe).
 * `signaler(type, chemin, details)` reçoit type = 'operateur-inconnu' | 'arite' | 'variable' | 'regle'
 * (appel d'une règle nommée : details = { ref, params } ; chemin = celui de l'objet { rule: … }).
 * Le chemin est une liste de segments relative à la racine de l'expression.
 */
export function parcourirExpression(expr, signaler, chemin = [], dansListe = false) {
  if (Array.isArray(expr)) {
    expr.forEach((e, i) => parcourirExpression(e, signaler, [...chemin, i], dansListe));
    return;
  }
  if (expr === null || typeof expr !== 'object') return;
  const cles = Object.keys(expr);
  if (cles.length !== 1) return; // JSON Logic : seul un objet à une clé est une opération.
  const [op] = cles;
  const args = expr[op];
  const cheminArgs = [...chemin, op];

  if (op === 'var') {
    const nom = argumentsDe(args)[0];
    if (!dansListe && typeof nom === 'string' && nom !== '') signaler('variable', cheminArgs, { nom });
    return;
  }
  if (op === OPERATEUR_REGLE) {
    const [ref, params] = argumentsDe(args);
    if (typeof ref !== 'string' || (params !== undefined && (params === null || typeof params !== 'object' || Array.isArray(params))) || argumentsDe(args).length > 2) {
      signaler('arite', chemin, { op, attendu: '1 nom de règle et, éventuellement, un objet de paramètres', obtenu: argumentsDe(args).length });
      return;
    }
    signaler('regle', chemin, { ref, params: params ?? {} });
    for (const [nom, valeur] of Object.entries(params ?? {})) parcourirExpression(valeur, signaler, [...cheminArgs, 1, nom], dansListe);
    return;
  }
  const plateforme = OPERATEURS_PLATEFORME[op];
  if (!OPERATEURS_STANDARD.has(op) && !plateforme) {
    signaler('operateur-inconnu', chemin, { op });
  } else if (plateforme) {
    const n = args === null || (Array.isArray(args) && args.length === 0) ? 0 : argumentsDe(args).length;
    if (n !== plateforme.arite) signaler('arite', chemin, { op, attendu: plateforme.arite, obtenu: n });
  }
  if (OPERATEURS_DE_LISTE.has(op) && Array.isArray(args)) {
    // Le premier argument (la liste) se lit dans le contexte courant, les suivants sur chaque élément.
    parcourirExpression(args[0], signaler, [...cheminArgs, 0], dansListe);
    args.slice(1).forEach((a, i) => parcourirExpression(a, signaler, [...cheminArgs, i + 1], true));
    return;
  }
  parcourirExpression(args, signaler, cheminArgs, dansListe);
}
