// Évaluateur de référence des expressions. Le sens de chaque opérateur est fixé par docs/expressions.md :
// JSON Logic limité aux opérateurs de src/operateurs.js, sans les conversions implicites de JavaScript
// (égalité sans conversion, comparaisons fausses sur une valeur vide ou entre natures différentes,
// arithmétique vide sur une valeur vide, vérité de JSON Logic, sous-chaîne sans tenir compte de la
// casse). Il sert aux maquettes, à l'essai d'une règle et aux tests ; les vecteurs de tests/vecteurs/
// le lient à l'évaluateur de chaque application fabriquée et à la traduction des filtres en requêtes.
// Aucune dépendance ni accès au disque : le module tourne aussi dans un navigateur.
import {
  OPERATEURS_STANDARD, OPERATEURS_PLATEFORME, OPERATEUR_REGLE, OPERATEUR_PARAMETRE, MESSAGE_REGLE, MESSAGE_PARAMETRE, parcourirExpression,
  OPERATEUR_MESURE, OPERATEUR_SOI, OPERATEUR_TROUVEE, MESSAGE_MESURE, MESSAGE_SOI, MESSAGE_TROUVEE, lireMesure, ariteEnClair,
  lireDate, lireInstant, lireHeure, verifierFuseau,
} from './operateurs.js';

/**
 * Erreur levée quand une expression ne peut pas être évaluée ; le message est en français.
 * `chemin` désigne l'opérateur fautif : liste de segments depuis la racine de l'expression, comme dans
 * parcourirExpression (pointeur(...chemin) donne le pointeur JSON de l'objet { opérateur: … }).
 * `code` est stable : operateur-inconnu, arite-operateur, type-operande, variable-invalide, depassement,
 * regle-sans-registre, regle-en-echec (ou le code de l'erreur levée par le registre des règles, ex.
 * not-implemented), parametre-applicatif-inconnu, mesure-sans-donnees, contexte-invalide.
 */
export class ErreurEvaluation extends Error {
  constructor(message, { code = 'evaluation', chemin = [], cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'ErreurEvaluation';
    this.code = code;
    this.chemin = chemin;
  }
}

// ---------------------------------------------------------------- valeurs

/** Vérité d'une valeur : sont faux null, false, 0, "" et [] ; tout le reste est vrai. */
export function estVrai(valeur) {
  return Array.isArray(valeur) ? valeur.length > 0 : Boolean(valeur);
}

const estNombre = (v) => typeof v === 'number' && Number.isFinite(v);
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** JSON Logic : seul un objet à une clé est une opération ; les autres objets sont des données. */
const estOperation = (e) => estObjet(e) && Object.keys(e).length === 1;

/** Décrit une valeur dans un message d'erreur. */
function decrire(v) {
  if (v === null || v === undefined) return 'une valeur vide';
  if (Array.isArray(v)) return 'une liste';
  if (typeof v === 'object') return 'un enregistrement';
  if (typeof v === 'string') return `le texte ${JSON.stringify(v.length > 40 ? `${v.slice(0, 40)}…` : v)}`;
  return `${typeof v === 'boolean' ? 'le booléen' : 'le nombre'} ${v}`;
}

/**
 * Nature d'une chaîne, déduite de sa forme (date AAAA-MM-JJ, instant ISO 8601, heure HH:MM[:SS], ou
 * simple chaîne), et rang qui la compare aux chaînes de même nature.
 */
function natureDe(texte, fuseau) {
  let rang = lireDate(texte);
  if (rang !== null) return { nature: 'date', rang };
  rang = lireInstant(texte, fuseau);
  if (rang !== null) return { nature: 'instant', rang };
  rang = lireHeure(texte);
  if (rang !== null) return { nature: 'heure', rang };
  return { nature: 'chaine', rang: texte };
}

/** Ordre de deux chaînes par points de code (celui d'un tri binaire en UTF-8). */
function comparerTextes(a, b) {
  const [x, y] = [Array.from(a), Array.from(b)];
  for (let i = 0; i < x.length && i < y.length; i += 1) {
    const ecart = x[i].codePointAt(0) - y[i].codePointAt(0);
    if (ecart !== 0) return ecart;
  }
  return x.length - y.length;
}

/**
 * Compare deux valeurs : négatif, 0 ou positif. Rend undefined si elles ne se comparent pas : l'une
 * est vide, ou elles ne sont pas de même nature (deux nombres, deux dates, deux instants, deux heures,
 * deux chaînes).
 */
function comparer(a, b, fuseau) {
  if (estNombre(a) && estNombre(b)) return a < b ? -1 : Number(a > b);
  if (typeof a !== 'string' || typeof b !== 'string') return undefined;
  const [x, y] = [natureDe(a, fuseau), natureDe(b, fuseau)];
  if (x.nature !== y.nature) return undefined;
  return x.nature === 'chaine' ? comparerTextes(a, b) : x.rang - y.rang;
}

/** Identifiant d'un enregistrement, ou null. */
function identifiant(v) {
  const id = estObjet(v) && Object.hasOwn(v, 'id') ? v.id : null;
  return typeof id === 'string' || estNombre(id) ? id : null;
}

/**
 * Égalité sans conversion. Deux enregistrements sont égaux s'ils ont le même identifiant ; un
 * enregistrement est égal à la chaîne qui est son identifiant ; null n'est égal qu'à null ; deux
 * instants (ou deux heures) écrits différemment sont égaux s'ils désignent le même moment ; deux
 * listes sont égales si leurs éléments le sont, dans l'ordre.
 */
function egal(a, b, fuseau) {
  if (a === null || b === null) return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length
      && a.every((x, i) => egal(x ?? null, b[i] ?? null, fuseau));
  }
  if (typeof a === 'object' || typeof b === 'object') {
    const cle = (v) => (typeof v === 'object' ? identifiant(v) : typeof v === 'string' ? v : null);
    return cle(a) !== null && cle(a) === cle(b);
  }
  if (typeof a !== typeof b) return false;
  if (a === b) return true;
  if (typeof a !== 'string') return false;
  const [x, y] = [natureDe(a, fuseau), natureDe(b, fuseau)];
  return x.nature === y.nature && x.nature !== 'chaine' && x.rang === y.rang;
}

// ---------------------------------------------------------------- nombres décimaux
// Les applications calculent en décimal exact (docs/expressions.md, « Valeurs »). Pour rendre les
// mêmes résultats avec des nombres JavaScript, les calculs se font sur l'écriture décimale des
// opérandes, en entiers : un décimal { c, e } vaut c × 10^e. Ainsi 0.1 + 0.2 vaut 0.3.

const CHIFFRES_DU_QUOTIENT = 34; // comme decimal128 ; un nombre JavaScript en garde 17 au plus
const ZERO = { c: 0n, e: 0 };
const UN = { c: 1n, e: 0 };
const puissance10 = (n) => 10n ** BigInt(n);
const absolu = (n) => (n < 0n ? -n : n);

/** Décimal exact de l'écriture la plus courte d'un nombre JavaScript (« 1.5 », « 1e+21 », « 2.5e-7 »). */
function decimal(n) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(n));
  const fraction = m[3] ?? '';
  return { c: BigInt(m[1] + m[2] + fraction), e: Number(m[4] ?? 0) - fraction.length };
}

/** Ramène deux décimaux à la même puissance de dix. */
function aligner(a, b) {
  const e = Math.min(a.e, b.e);
  return { x: a.c * puissance10(a.e - e), y: b.c * puissance10(b.e - e), e };
}

const ajouter = (a, b) => { const { x, y, e } = aligner(a, b); return { c: x + y, e }; };
const soustraire = (a, b) => { const { x, y, e } = aligner(a, b); return { c: x - y, e }; };
const multiplier = (a, b) => ({ c: a.c * b.c, e: a.e + b.e });
/** Reste de la division entière, du signe du dividende (comme en Java et en SQL). */
const reste = (a, b) => { const { x, y, e } = aligner(a, b); return { c: x % y, e }; };

/** Quotient exact s'il est fini, sinon tronqué à CHIFFRES_DU_QUOTIENT chiffres significatifs. */
function diviser(a, b) {
  const { x, y } = aligner(a, b);
  const k = Math.max(0, CHIFFRES_DU_QUOTIENT + String(absolu(y)).length - String(absolu(x)).length);
  const dividende = x * puissance10(k);
  const q = dividende / y;
  if (dividende % y === 0n) return { c: q, e: -k };
  // Un dernier chiffre non nul marque le reste, pour que l'arrondi au nombre JavaScript tombe du bon côté.
  return { c: q * 10n + ((dividende < 0n) === (y < 0n) ? 1n : -1n), e: -k - 1 };
}

/** Écriture décimale d'un nombre, sans exposant (« 0.00000015 », « 1000000000000000000000 »). */
function ecrireNombre(n) {
  const { c, e } = decimal(n);
  const signe = c < 0n ? '-' : '';
  const chiffres = String(absolu(c));
  if (e >= 0) return `${signe}${chiffres}${'0'.repeat(c === 0n ? 0 : e)}`;
  const complet = chiffres.padStart(1 - e, '0');
  return `${signe}${complet.slice(0, e)}.${complet.slice(e)}`;
}

// ---------------------------------------------------------------- évaluation

/** Un appel d'opérateur : ses arguments bruts, les données que lit « var », le contexte et son chemin. */
class Appel {
  constructor(op, brut, donnees, env, chemin) {
    this.op = op;
    this.brut = brut;
    this.donnees = donnees;
    this.env = env;
    this.chemin = chemin;
    // Comme JSON Logic : { "!": x } vaut { "!": [x] } ; un opérateur de la plateforme s'écrit aussi { "today": null }.
    if (Array.isArray(brut)) this.args = brut;
    else this.args = brut === null && Object.hasOwn(OPERATEURS_PLATEFORME, op) ? [] : [brut];
  }

  get n() { return this.args.length; }

  cheminArg(i) { return Array.isArray(this.brut) ? [...this.chemin, this.op, i] : [...this.chemin, this.op]; }

  /** Valeur du i-ième argument, évalué sur les données de l'appel ou sur celles qu'on lui donne. */
  arg(i, donnees = this.donnees) { return valeur(this.args[i], donnees, this.env, this.cheminArg(i)); }

  valeurs() { return this.args.map((_, i) => this.arg(i)); }

  erreur(code, message) { throw new ErreurEvaluation(message, { code, chemin: this.chemin }); }
}

/** Attribut d'un enregistrement ou élément d'une liste ; null s'il est absent (jamais une propriété de JavaScript). */
function membre(v, segment) {
  if (Array.isArray(v)) return /^\d+$/.test(segment) ? v[Number(segment)] ?? null : null;
  return estObjet(v) && Object.hasOwn(v, segment) ? v[segment] ?? null : null;
}

/**
 * Valeur d'une variable : un paramètre de la règle s'il en existe un de ce nom, sinon un attribut ou une
 * relation des données courantes ; « a.b » traverse une relation, null si une étape est vide.
 */
function lireVariable(a, nom) {
  if (nom !== null && typeof nom !== 'string' && !(Number.isInteger(nom) && nom >= 0)) {
    a.erreur('variable-invalide', `« ${a.op} » : le nom d'une variable est un texte, comme « salle.capacite », pas ${decrire(nom)}`);
  }
  if (nom === null || nom === '') return a.donnees;
  const segments = String(nom).split('.');
  let v = Object.hasOwn(a.env.params, segments[0]) ? a.env.params : a.donnees;
  for (const segment of segments) {
    v = membre(v, segment);
    if (v === null) break;
  }
  return v;
}

/** Noms, parmi ceux donnés, des variables absentes (null ou chaîne vide). */
function absentes(a, noms) {
  return noms.filter((nom) => {
    const v = lireVariable(a, nom);
    return v === null || v === '';
  });
}

/** Liste d'un opérateur de liste : une valeur vide compte pour une liste vide. */
function liste(a) {
  const l = a.arg(0);
  if (l === null) return [];
  if (!Array.isArray(l)) a.erreur('type-operande', `« ${a.op} » attend une liste, pas ${decrire(l)}`);
  return l.map((element) => element ?? null);
}

/** Calcul sur des nombres : null si un opérande est vide, erreur si l'un d'eux n'est pas un nombre. */
function calculer(a, valeurs, operation) {
  for (const v of valeurs) {
    if (v !== null && !estNombre(v)) a.erreur('type-operande', `« ${a.op} » attend des nombres, pas ${decrire(v)}`);
  }
  if (valeurs.includes(null)) return null;
  const resultat = operation(valeurs.map(decimal));
  if (resultat === null) return null;
  const n = Number(`${resultat.c}e${resultat.e}`);
  if (!Number.isFinite(n)) a.erreur('depassement', `le résultat de « ${a.op} » dépasse les nombres représentables`);
  return n;
}

/** Plus petit ou plus grand de plusieurs nombres (mêmes règles que les calculs). */
function extremum(a, valeurs, choisir) {
  for (const v of valeurs) {
    if (v !== null && !estNombre(v)) a.erreur('type-operande', `« ${a.op} » attend des nombres, pas ${decrire(v)}`);
  }
  return valeurs.includes(null) ? null : choisir(...valeurs);
}

/** Texte d'une valeur dans « cat » : une valeur vide compte pour une chaîne vide. */
function texte(a, v) {
  if (v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return String(v);
  if (estNombre(v)) return ecrireNombre(v);
  return a.erreur('type-operande', `« cat » assemble des textes, des nombres et des booléens, pas ${decrire(v)}`);
}

/** Partie d'un texte, comptée en caractères ; début et longueur négatifs se comptent depuis la fin. */
function extraire(a, [source, debut, longueur]) {
  if (source === null || debut === null || longueur === null) return null;
  if (typeof source !== 'string') a.erreur('type-operande', `« substr » attend un texte, pas ${decrire(source)}`);
  if (!Number.isInteger(debut) || (longueur !== undefined && !Number.isInteger(longueur))) {
    a.erreur('type-operande', '« substr » attend un début et une longueur entiers');
  }
  const caracteres = Array.from(source);
  const n = caracteres.length;
  const i = debut < 0 ? Math.max(n + debut, 0) : Math.min(debut, n);
  let fin = n;
  if (longueur !== undefined) fin = longueur < 0 ? n + longueur : Math.min(i + longueur, n);
  return caracteres.slice(i, Math.max(i, fin)).join('');
}

/** Appartenance à une liste (avec l'égalité des expressions) ou sous-chaîne (sans tenir compte de la casse). */
function contient(a, [cherche, dans]) {
  if (Array.isArray(dans)) return dans.some((element) => egal(cherche, element ?? null, a.env.fuseau));
  return typeof cherche === 'string' && typeof dans === 'string' && dans.toLowerCase().includes(cherche.toLowerCase());
}

const egalite = (attendue) => ({ min: 2, max: 2, calcul: ([x, y], a) => egal(x, y, a.env.fuseau) === attendue });

/** Comparaison à deux ou trois arguments ({ "<=": [a, x, b] } : a <= x et x <= b). */
const comparaison = (accepte) => ({
  min: 2,
  max: 3,
  calcul: (v, a) => v.slice(1).every((droite, i) => {
    const ordre = comparer(v[i], droite, a.env.fuseau);
    return ordre !== undefined && accepte(ordre);
  }),
});

const quantificateur = (conclure) => ({
  min: 2,
  max: 2,
  paresseux: (a) => conclure(liste(a), (element) => estVrai(a.arg(1, element))),
});

/**
 * Opérateurs standard : arité (min, max) et calcul. Un opérateur « paresseux » reçoit l'appel et évalue
 * lui-même ses arguments (var, if, and, or, opérateurs de liste) ; les autres reçoivent les valeurs de
 * leurs arguments, puis l'appel.
 */
const OPERATEURS = {
  var: {
    min: 0,
    max: 2,
    paresseux: (a) => {
      // Le nom est écrit dans l'expression, jamais calculé ; la valeur par défaut remplace une valeur vide ou absente.
      const nom = a.n === 0 ? '' : a.args[0];
      if (estOperation(nom)) a.erreur('variable-invalide', '« var » : le nom d\'une variable ne se calcule pas, il s\'écrit dans l\'expression (« salle.capacite »)');
      const v = lireVariable(a, nom);
      return v === null && a.n === 2 ? a.arg(1) : v;
    },
  },
  missing: { min: 0, max: Infinity, calcul: (v, a) => absentes(a, Array.isArray(v[0]) ? v[0] : v) },
  missing_some: {
    min: 2,
    max: 2,
    calcul: ([minimum, noms], a) => {
      if (!Number.isInteger(minimum) || !Array.isArray(noms)) a.erreur('type-operande', '« missing_some » attend un nombre minimal de variables présentes et une liste de noms');
      const manquantes = absentes(a, noms);
      return noms.length - manquantes.length >= minimum ? [] : manquantes;
    },
  },
  if: {
    min: 0,
    max: Infinity,
    paresseux: (a) => {
      // [condition, valeur, condition, valeur, …, sinon] : seule la branche retenue est évaluée.
      let i = 0;
      for (; i + 1 < a.n; i += 2) if (estVrai(a.arg(i))) return a.arg(i + 1);
      return i < a.n ? a.arg(i) : null;
    },
  },
  '==': egalite(true),
  '!=': egalite(false),
  '!': { min: 1, max: 1, calcul: ([x]) => !estVrai(x) },
  '!!': { min: 1, max: 1, calcul: ([x]) => estVrai(x) },
  or: {
    min: 0,
    max: Infinity,
    paresseux: (a) => {
      // Premier opérande vrai, sinon le dernier ; sans opérande : faux.
      let v = false;
      for (let i = 0; i < a.n; i += 1) {
        v = a.arg(i);
        if (estVrai(v)) break;
      }
      return v;
    },
  },
  and: {
    min: 0,
    max: Infinity,
    paresseux: (a) => {
      // Premier opérande faux, sinon le dernier ; sans opérande : vrai.
      let v = true;
      for (let i = 0; i < a.n; i += 1) {
        v = a.arg(i);
        if (!estVrai(v)) break;
      }
      return v;
    },
  },
  '>': comparaison((ordre) => ordre > 0),
  '>=': comparaison((ordre) => ordre >= 0),
  '<': comparaison((ordre) => ordre < 0),
  '<=': comparaison((ordre) => ordre <= 0),
  max: { min: 1, max: Infinity, calcul: (v, a) => extremum(a, v, Math.max) },
  min: { min: 1, max: Infinity, calcul: (v, a) => extremum(a, v, Math.min) },
  '+': { min: 0, max: Infinity, calcul: (v, a) => calculer(a, v, (d) => d.reduce(ajouter, ZERO)) },
  '-': { min: 1, max: 2, calcul: (v, a) => calculer(a, v, (d) => (d.length === 1 ? soustraire(ZERO, d[0]) : soustraire(d[0], d[1]))) },
  '*': { min: 1, max: Infinity, calcul: (v, a) => calculer(a, v, (d) => d.reduce(multiplier, UN)) },
  // Une division par zéro rend null.
  '/': { min: 2, max: 2, calcul: (v, a) => calculer(a, v, ([x, y]) => (y.c === 0n ? null : diviser(x, y))) },
  '%': { min: 2, max: 2, calcul: (v, a) => calculer(a, v, ([x, y]) => (y.c === 0n ? null : reste(x, y))) },
  map: { min: 2, max: 2, paresseux: (a) => liste(a).map((element) => a.arg(1, element)) },
  filter: { min: 2, max: 2, paresseux: (a) => liste(a).filter((element) => estVrai(a.arg(1, element))) },
  reduce: {
    min: 2,
    max: 3,
    paresseux: (a) => liste(a).reduce((accumulator, current) => a.arg(1, { current, accumulator }), a.n === 3 ? a.arg(2) : null),
  },
  // Comme JSON Logic : « tous » est faux sur une liste vide.
  all: quantificateur((l, test) => l.length > 0 && l.every(test)),
  none: quantificateur((l, test) => !l.some(test)),
  some: quantificateur((l, test) => l.some(test)),
  merge: { min: 0, max: Infinity, calcul: (v) => v.flatMap((x) => (Array.isArray(x) ? x : [x])) },
  in: { min: 2, max: 2, calcul: (v, a) => contient(a, v) },
  cat: { min: 0, max: Infinity, calcul: (v, a) => v.map((x) => texte(a, x)).join('') },
  substr: { min: 2, max: 3, calcul: (v, a) => extraire(a, v) },
  // Pas d'effet de bord : la valeur est remise à la fonction « journal » du contexte, s'il y en a une.
  log: { min: 1, max: 1, calcul: ([x], a) => { a.env.journal?.(x); return x; } },
};
OPERATEURS['?:'] = OPERATEURS.if;
OPERATEURS['==='] = OPERATEURS['=='];
OPERATEURS['!=='] = OPERATEURS['!='];

for (const op of OPERATEURS_STANDARD) {
  if (!Object.hasOwn(OPERATEURS, op)) throw new Error(`opérateur standard sans implémentation : ${op}`);
}

const arite = ({ min, max }) => {
  if (min === max) return `${min}`;
  if (max === Infinity) return `au moins ${min}`;
  return max === min + 1 ? `${min} ou ${max}` : `${min} à ${max}`;
};
const messageInconnu = (op) => `l'opérateur « ${op} » n'existe ni dans JSON Logic ni dans la bibliothèque de la plateforme (${Object.keys(OPERATEURS_PLATEFORME).join(', ')})`;
const messageArite = (op, attendu, obtenu) => `« ${op} » attend ${attendu} argument(s), ${obtenu} fourni(s)`;

/** Opérateur de la plateforme : son implémentation de référence reçoit les arguments puis les valeurs du contexte qu'elle déclare. */
function appelerPlateforme(a, def) {
  if (a.n < def.arite || a.n > (def.ariteMax ?? def.arite)) a.erreur('arite-operateur', messageArite(a.op, ariteEnClair(def), a.n));
  const valeurs = a.valeurs();
  try {
    return def.implementation(...valeurs, ...def.contexte.map((cle) => a.env[cle])) ?? null;
  } catch (e) {
    throw new ErreurEvaluation(e.message, { code: 'type-operande', chemin: a.chemin, cause: e });
  }
}

/** Opérateur « rule » : les paramètres sont évalués ici, la règle par la fonction « regles » du contexte. */
function appelerRegle(a) {
  const [ref, parametres = {}] = a.args;
  if (a.n > 2 || typeof ref !== 'string' || !estObjet(parametres)) a.erreur('arite-operateur', MESSAGE_REGLE);
  if (!a.env.regles) {
    a.erreur('regle-sans-registre', `la règle « ${ref} » ne peut pas être évaluée : le contexte ne fournit pas de fonction « regles »`);
  }
  const params = {};
  for (const [nom, expr] of Object.entries(parametres)) params[nom] = valeur(expr, a.donnees, a.env, [...a.chemin, a.op, 1, nom]);
  try {
    return a.env.regles(ref, params, { ...a.env, donnees: a.donnees }) ?? null;
  } catch (e) {
    throw new ErreurEvaluation(`la règle « ${ref} » a échoué : ${e.message}`, { code: e.code ?? 'regle-en-echec', chemin: a.chemin, cause: e });
  }
}

/**
 * Opérateur « setting » : valeur courante du paramètre applicatif nommé, lue dans le contexte
 * (parametresApplicatifs, { "module:nom": valeur }). Le nom est écrit en clair, tel que la résolution l'a
 * qualifié ; un nom absent du contexte est une erreur, jamais une valeur vide.
 */
function lireParametre(a) {
  const nom = a.n === 1 ? a.args[0] : undefined;
  if (typeof nom !== 'string' || nom === '') a.erreur('arite-operateur', MESSAGE_PARAMETRE);
  const valeurs = a.env.parametresApplicatifs;
  if (!valeurs || !Object.hasOwn(valeurs, nom)) {
    a.erreur('parametre-applicatif-inconnu', `le paramètre applicatif « ${nom} » n'est pas connu ${valeurs ? 'du modèle' : 'du contexte d\'évaluation (parametresApplicatifs)'}`);
  }
  return valeurs[nom] ?? null;
}

const suivre = (donnees, nom) => {
  let v = donnees ?? null;
  for (const segment of nom.split('.')) {
    v = membre(v, segment);
    if (v === null) break;
  }
  return v;
};

/**
 * Opérateur « self » : un champ de l'enregistrement où la mesure en cours est écrite (jamais un paramètre) ; dans une
 * action, un champ de la fiche de départ, où que « self » soit écrit.
 */
function lireSoi(a) {
  const nom = a.n === 1 ? a.args[0] : undefined;
  if (!(a.env.action ?? a.env.soi) || typeof nom !== 'string' || nom === '') a.erreur('arite-operateur', MESSAGE_SOI);
  return suivre(a.env.action ? a.env.action.depart : a.env.soi.donnees, nom);
}

/** Opérateur « found » : une fiche trouvée par l'action en cours, ou un de ses champs. */
function lireTrouvee(a) {
  const nom = a.n === 1 ? a.args[0] : undefined;
  if (!a.env.action || typeof nom !== 'string' || nom === '') a.erreur('arite-operateur', MESSAGE_TROUVEE);
  return suivre(a.env.action.trouvees, nom);
}

/**
 * Opérateur « measure » : nombre, somme, plus petite ou plus grande valeur, ou liste, prises dans les enregistrements
 * d'un objet qui remplissent une condition. Les valeurs vides ne comptent pas ; une liste est rendue en ordre croissant.
 */
function mesurer(a) {
  const mesure = lireMesure(a.args);
  if (!mesure) a.erreur('arite-operateur', MESSAGE_MESURE);
  if (!a.env.enregistrements) a.erreur('mesure-sans-donnees', `« ${mesure.entite} » ne peut pas être mesuré : le contexte ne fournit pas de fonction « enregistrements »`);
  const env = { ...a.env, soi: { donnees: a.donnees } };
  const lignes = a.env.enregistrements(mesure.entite)
    .filter((ligne) => a.n < 3 || estVrai(valeur(a.args[2], ligne, env, a.cheminArg(2))));
  if (mesure.fonction === 'count') return lignes.length;
  const valeurs = lignes.map((ligne) => mesure.champ.split('.').reduce((v, segment) => membre(v, segment), ligne)).filter((v) => v !== null);
  if (mesure.fonction === 'sum') return calculer(a, valeurs, (d) => d.reduce(ajouter, ZERO));
  const ranger = (x, y) => {
    if (typeof x === 'boolean' && typeof y === 'boolean') return Number(x) - Number(y);
    return comparer(x, y, a.env.fuseau) ?? a.erreur('type-operande', `« measure » compare des valeurs de même nature, pas ${decrire(x)} et ${decrire(y)}`);
  };
  valeurs.sort(ranger);
  if (mesure.fonction === 'list') return valeurs;
  return (mesure.fonction === 'min' ? valeurs[0] : valeurs.at(-1)) ?? null;
}

/** Valeur d'une expression sur des données. */
function valeur(expr, donnees, env, chemin) {
  if (Array.isArray(expr)) return expr.map((e, i) => valeur(e, donnees, env, [...chemin, i]));
  if (!estOperation(expr)) return expr ?? null;
  const [op] = Object.keys(expr);
  const a = new Appel(op, expr[op], donnees, env, chemin);
  if (op === OPERATEUR_REGLE) return appelerRegle(a);
  if (op === OPERATEUR_PARAMETRE) return lireParametre(a);
  if (op === OPERATEUR_MESURE) return mesurer(a);
  if (op === OPERATEUR_SOI) return lireSoi(a);
  if (op === OPERATEUR_TROUVEE) return lireTrouvee(a);
  if (Object.hasOwn(OPERATEURS_PLATEFORME, op)) return appelerPlateforme(a, OPERATEURS_PLATEFORME[op]);
  if (!Object.hasOwn(OPERATEURS, op)) a.erreur('operateur-inconnu', messageInconnu(op));
  const def = OPERATEURS[op];
  if (a.n < def.min || a.n > def.max) a.erreur('arite-operateur', messageArite(op, arite(def), a.n));
  return def.paresseux ? def.paresseux(a) : def.calcul(a.valeurs(), a);
}

const verifieesDansUneAction = new WeakSet();
const verifiees = new WeakSet(); // expressions déjà contrôlées : une même expression s'évalue souvent sur de nombreux enregistrements

/**
 * Contrôle d'ensemble, avant toute évaluation : un opérateur inconnu, ou un opérateur de la plateforme mal
 * appelé, est une erreur même dans une branche qui ne serait pas évaluée (comme pour une cible qui
 * traduit l'expression au lieu de l'interpréter).
 */
function verifier(expr, action = false) {
  const connues = action ? verifieesDansUneAction : verifiees;
  if (expr === null || typeof expr !== 'object' || connues.has(expr)) return;
  parcourirExpression(expr, (type, chemin, details) => {
    if (type === 'operateur-inconnu') throw new ErreurEvaluation(messageInconnu(details.op), { code: 'operateur-inconnu', chemin });
    if (type === 'arite') {
      const messages = { [OPERATEUR_REGLE]: MESSAGE_REGLE, [OPERATEUR_PARAMETRE]: MESSAGE_PARAMETRE };
      const message = messages[details.op] ?? ([OPERATEUR_MESURE, OPERATEUR_SOI, OPERATEUR_TROUVEE].includes(details.op) ? details.message : null) ?? messageArite(details.op, details.attendu, details.obtenu);
      throw new ErreurEvaluation(message, { code: 'arite-operateur', chemin });
    }
  }, [], false, null, action);
  connues.add(expr);
}

/** Contexte complété et contrôlé : horloge figée pour toute l'évaluation, fuseau connu. */
function environnement(contexte) {
  const invalide = (message, cause) => { throw new ErreurEvaluation(message, { code: 'contexte-invalide', cause }); };
  if (contexte !== undefined && contexte !== null && !estObjet(contexte)) {
    invalide('le contexte d\'évaluation est un objet { donnees, params, horloge, fuseau, utilisateur, regles, parametresApplicatifs }');
  }
  const { donnees, params, horloge, fuseau = 'UTC', utilisateur, regles, journal, parametresApplicatifs, enregistrements, action } = contexte ?? {};
  if (params !== undefined && params !== null && !estObjet(params)) invalide('les paramètres (params) sont un objet { nom: valeur }');
  if (parametresApplicatifs !== undefined && parametresApplicatifs !== null && !estObjet(parametresApplicatifs)) {
    invalide('les paramètres applicatifs (parametresApplicatifs) sont un objet { "module:nom": valeur }');
  }
  if (regles !== undefined && regles !== null && typeof regles !== 'function') invalide('« regles » est une fonction (ref, params, contexte) => valeur');
  if (enregistrements !== undefined && enregistrements !== null && typeof enregistrements !== 'function') invalide('« enregistrements » est une fonction (objet) => liste');
  if (action !== undefined && action !== null && !(estObjet(action) && estObjet(action.trouvees))) invalide('l\'action en cours est un objet { depart, trouvees: { nom: enregistrement } }');
  if (utilisateur !== undefined && utilisateur !== null && !estObjet(utilisateur)) invalide('l\'utilisateur est un objet { enregistrement, roles }');
  if ((utilisateur?.roles ?? null) !== null && !Array.isArray(utilisateur.roles)) invalide('les rôles de l\'utilisateur (roles) sont une liste de noms de rôles du module');
  try {
    verifierFuseau(fuseau);
  } catch (e) {
    invalide(e.message, e);
  }
  let instant = Date.now();
  if (horloge instanceof Date) instant = horloge.getTime();
  else if (horloge !== undefined && horloge !== null) instant = lireInstant(horloge, fuseau);
  if (instant === null || Number.isNaN(instant)) invalide(`l'horloge est un instant ISO 8601 ou une Date, pas ${decrire(horloge)}`);
  return {
    donnees: donnees ?? null,
    params: params ?? {},
    horloge: new Date(instant),
    fuseau,
    utilisateur: utilisateur ?? null,
    regles: regles ?? null,
    journal: typeof journal === 'function' ? journal : null,
    parametresApplicatifs: parametresApplicatifs ?? null,
    enregistrements: enregistrements ?? null,
    soi: null,
    action: action ?? null,
  };
}

/**
 * Évalue une expression JSON Logic selon docs/expressions.md.
 *
 * contexte = {
 *   donnees     : enregistrement courant, ou charge utile d'un événement (ce que lit « var ») ;
 *   params      : paramètres de la règle (facultatif) ; un paramètre masque un attribut de même nom ;
 *   horloge     : instant ISO 8601 ou Date (défaut : maintenant), figé pour toute l'évaluation ;
 *   fuseau      : fuseau de l'application, nom IANA (défaut : « UTC ») ;
 *   utilisateur : { enregistrement, roles: [rôles du module] } (facultatif) ;
 *   regles      : fonction (ref, params, contexte) => valeur, appelée par l'opérateur « rule » avec le nom
 *                 de la règle, ses paramètres déjà évalués et le contexte de l'appel (donnees = données
 *                 courantes) ; elle rend en général evaluer(expr de la règle, { ...contexte, params }) ;
 *   journal     : fonction (valeur) appelée par l'opérateur « log » (facultatif) ;
 *   parametresApplicatifs : valeurs courantes des paramètres applicatifs, { "module:nom": valeur }, lues par
 *                 l'opérateur « setting » (facultatif ; un nom absent est une erreur) ;
 *   enregistrements : fonction (objet, « module:Entité ») => enregistrements vivants, lus sans filtre de droits, que
 *                 parcourt l'opérateur « measure » (facultatif ; sans elle, « measure » échoue) ;
 *   action      : action en cours, { depart, trouvees: { nom: enregistrement } } : la fiche de départ que lit « self » et
 *                 les fiches trouvées que lit « found » (facultatif ; docs/expressions.md, « Dans une action »).
 * }
 *
 * Rend une valeur JSON ; lève une ErreurEvaluation si l'expression ne peut pas être évaluée. Ni
 * l'expression ni les données ne sont modifiées.
 */
export function evaluer(expr, contexte = {}) {
  const env = environnement(contexte);
  verifier(expr, env.action !== null);
  return valeur(expr, env.donnees, env, []);
}

// ---------------------------------------------------------------- sous-ensemble traduisible en requête

const TRADUISIBLES = new Set([
  'var', '==', '===', '!=', '!==', '<', '<=', '>', '>=', 'in', 'and', 'or', '!', '!!',
  OPERATEUR_REGLE, 'today', 'now', 'currentUser', 'hasRole', OPERATEUR_PARAMETRE, 'startOf', 'endOf', 'datePart', 'daysBetween',
]);
/** Opérateurs évalués avant la requête : leur valeur ne dépend pas de l'enregistrement (un paramètre est lié avant la requête). */
const CONSTANTS = new Set(['today', 'now', 'currentUser', 'hasRole', OPERATEUR_PARAMETRE]);
/** Dates calculées avant la requête, si ce qu'elles lisent l'est aussi (« le début du mois en cours »). */
const DATES_CONSTANTES = new Set(['startOf', 'endOf', 'datePart']);
const estConstante = (e) => {
  if (Array.isArray(e)) return e.every(estConstante);
  if (!estOperation(e)) return true;
  const [op] = Object.keys(e);
  return CONSTANTS.has(op) || ((DATES_CONSTANTES.has(op) || op === 'daysBetween') && estConstante(e[op]));
};
const estVariable = (e) => estOperation(e) && Object.hasOwn(e, 'var');

/** La forme de l'appel reste-t-elle dans le sous-ensemble ? (analyse syntaxique seule) */
function formeTraduisible(op, args) {
  // var : un attribut désigné par son nom, sans valeur par défaut ({ "var": "" } n'est pas un attribut).
  if (op === 'var') return args.length === 1 && typeof args[0] === 'string' && args[0] !== '';
  // in : variable dans une liste littérale, ou sous-chaîne dans une variable texte.
  if (op === 'in') return args.length === 2 && (estVariable(args[1]) || (Array.isArray(args[1]) && estConstante(args[1])));
  // hasRole : le rôle est connu avant la requête.
  if (op === 'hasRole') return typeof args[0] === 'string';
  // setting : le nom du paramètre est écrit en clair ; sa valeur est liée avant la requête.
  if (op === OPERATEUR_PARAMETRE) return args.length === 1 && typeof args[0] === 'string' && args[0] !== '';
  if (DATES_CONSTANTES.has(op)) return estConstante(args);
  // daysBetween : chaque date est un champ, ou connue avant la requête ; la base compte les jours qui les séparent.
  if (op === 'daysBetween') return args.length === 2 && args.every((d) => estVariable(d) || estConstante(d));
  return true;
}

/**
 * Opérateurs d'une expression qui sortent du « sous-ensemble traduisible en requête » de
 * docs/expressions.md : rend la liste [{ op, chemin }], vide si le filtre peut s'exécuter dans la base.
 * `chemin` désigne l'objet { op: … } depuis la racine de l'expression. L'analyse est syntaxique : un
 * opérateur hors de la liste, ou admis sous une forme non traduisible (var avec valeur par défaut, in
 * vers autre chose qu'une liste littérale ou une variable, hasRole calculé). Le contrôle des chemins vers
 * plusieurs enregistrements et celui des règles appelées reviennent au validateur, qui connaît le modèle.
 */
export function operateursNonTraduisibles(expr) {
  const hors = [];
  const visiter = (e, chemin) => {
    if (Array.isArray(e)) {
      e.forEach((element, i) => visiter(element, [...chemin, i]));
      return;
    }
    if (!estOperation(e)) return;
    const [op] = Object.keys(e);
    const brut = e[op];
    const args = Array.isArray(brut) ? brut : [brut];
    if (!TRADUISIBLES.has(op) || !formeTraduisible(op, args)) hors.push({ op, chemin });
    if (op === 'var' || op === OPERATEUR_PARAMETRE || op === OPERATEUR_MESURE || DATES_CONSTANTES.has(op)) return;
    if (op === OPERATEUR_REGLE) {
      // Les paramètres sont des expressions du filtre ; l'objet qui les porte n'est pas une opération.
      if (estObjet(args[1])) for (const [nom, valeurParam] of Object.entries(args[1])) visiter(valeurParam, [...chemin, op, 1, nom]);
      return;
    }
    visiter(brut, [...chemin, op]);
  };
  visiter(expr, []);
  return hors;
}
