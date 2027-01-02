// Opérateurs autorisés dans les expressions : JSON Logic standard + bibliothèque fermée de la plateforme.
// Chaque opérateur de la plateforme a une définition, une arité et une implémentation de référence ;
// chaque générateur doit en fournir une traduction équivalente. Le sens des expressions est fixé par
// docs/expressions.md. L'évaluateur de référence (src/evaluation.js) appelle les implémentations de ce
// fichier et lit les dates avec les mêmes fonctions : il n'y a qu'une source de vérité.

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

/** Messages des deux opérateurs dont l'argument est un nom écrit en clair (validateur et évaluateur). */
export const MESSAGE_REGLE = '« rule » attend le nom d\'une règle et, éventuellement, un objet de paramètres';
export const MESSAGE_PARAMETRE = '« setting » attend le nom d\'un paramètre applicatif, écrit en clair (« seuilValidationDrh » ou « conges:seuilValidationDrh »)';
/** « measure » et « self » (docs/expressions.md, « Mesurer d'autres enregistrements »). */
export const MESSAGE_MESURE = '« measure » attend une mesure (« count », « sum:montant », « min:… », « max:… » ou « list:… »), le nom d\'un objet et, éventuellement, une condition';
export const MESSAGE_MESURE_IMBRIQUEE = '« measure » ne s\'écrit pas dans la condition d\'une autre mesure';
export const MESSAGE_DEPART = '« self » attend le nom d\'un champ de la fiche de départ, écrit en clair';
export const MESSAGE_TROUVEE = '« found » attend le nom d\'une fiche trouvée, écrit en clair (« ligne » ou « ligne.disponible »), et ne s\'écrit que dans une action';
export const MESSAGE_SOI = '« self » attend le nom d\'un champ, écrit en clair, et ne s\'écrit que dans la condition de « measure »';
/** Ce qui a été écrit à la place : la valeur seule, ou le nombre d'arguments. */
const ecrireArguments = (liste) => (liste.length === 1 ? JSON.stringify(liste[0]) ?? String(liste[0]) : `${liste.length} arguments`);

// ---------------------------------------------------------------- dates, instants et heures
// Lecture des valeurs temporelles (docs/expressions.md, « Valeurs ») : une date est une chaîne
// AAAA-MM-JJ, un instant une chaîne ISO 8601, une heure une chaîne HH:MM[:SS]. Une date-heure écrite
// sans décalage (« 2027-01-11T09:00 ») est lue dans le fuseau de l'application.

const MS_PAR_SECONDE = 1000;
const MS_PAR_MINUTE = 60_000;
const MS_PAR_HEURE = 3_600_000;
const MS_PAR_JOUR = 86_400_000;
const deuxChiffres = (n) => String(n).padStart(2, '0');

const RE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?$/;
const RE_HEURE = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/;

/** Fuseau du serveur (nom IANA) : celui des implémentations de référence appelées sans fuseau. */
export const fuseauDuServeur = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Numéro du jour (jours depuis le 1er janvier 1970) d'une date du calendrier ; null si elle n'existe pas. */
function numeroDeJour(annee, mois, jour) {
  const d = new Date(0);
  d.setUTCFullYear(annee, mois - 1, jour); // Date.UTC lirait les années 0 à 99 comme 1900 à 1999.
  const existe = d.getUTCFullYear() === annee && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour;
  return existe ? d.getTime() / MS_PAR_JOUR : null;
}

/** Millisecondes depuis minuit ; null si l'heure n'existe pas. Les fractions de milliseconde sont gardées. */
function msDepuisMinuit(heures, minutes, secondes = '0', fraction = '') {
  const [h, m, s] = [Number(heures), Number(minutes), Number(secondes)];
  if (h > 23 || m > 59 || s > 59) return null;
  const nanos = Number(fraction.padEnd(9, '0'));
  return h * MS_PAR_HEURE + m * MS_PAR_MINUTE + s * MS_PAR_SECONDE + Math.floor(nanos / 1e6) + (nanos % 1e6) / 1e6;
}

const formats = new Map(); // fuseau → Intl.DateTimeFormat

/** Format qui décompose un instant dans un fuseau ; RangeError si ce n'est pas un nom IANA connu. */
function formatDuFuseau(fuseau) {
  let format = formats.get(fuseau);
  if (!format) {
    try {
      if (typeof fuseau !== 'string') throw new RangeError('pas un nom');
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: fuseau, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
      });
    } catch {
      throw new RangeError(`fuseau horaire inconnu : ${JSON.stringify(fuseau)} (nom IANA attendu, ex. « Africa/Dakar »)`);
    }
    formats.set(fuseau, format);
  }
  return format;
}

/** Vérifie qu'un fuseau est un nom IANA connu (RangeError sinon). */
export function verifierFuseau(fuseau) {
  if (fuseau !== 'UTC') formatDuFuseau(fuseau);
}

/** Heure locale d'un instant dans un fuseau, comptée comme un instant UTC (millisecondes). */
export function heureLocale(ms, fuseau) {
  if (fuseau === 'UTC') return ms;
  const c = {};
  for (const { type, value } of formatDuFuseau(fuseau).formatToParts(ms)) c[type] = Number(value);
  const sousSeconde = ms - Math.floor(ms / MS_PAR_SECONDE) * MS_PAR_SECONDE;
  return numeroDeJour(c.year, c.month, c.day) * MS_PAR_JOUR
    + (c.hour % 24) * MS_PAR_HEURE + c.minute * MS_PAR_MINUTE + c.second * MS_PAR_SECONDE + sousSeconde;
}

/**
 * Instant d'une heure locale (comptée comme un instant UTC) dans un fuseau. Autour d'un changement
 * d'heure, comme java.time : une heure qui existe deux fois désigne son premier passage, une heure
 * qui n'existe pas est décalée de la durée du saut.
 */
export function instantLocal(local, fuseau) {
  if (fuseau === 'UTC') return local;
  const decalage = (ms) => heureLocale(ms, fuseau) - ms;
  const avant = local - decalage(local - MS_PAR_JOUR); // avec le décalage de la veille
  const apres = local - decalage(local + MS_PAR_JOUR); // avec celui du lendemain
  if (avant === apres || heureLocale(avant, fuseau) === local) return avant;
  return heureLocale(apres, fuseau) === local ? apres : avant;
}

/** Numéro du jour (jours depuis le 1er janvier 1970) d'une date « AAAA-MM-JJ » ; null si ce n'en est pas une. */
export function lireDate(valeur) {
  const m = typeof valeur === 'string' ? RE_DATE.exec(valeur) : null;
  return m ? numeroDeJour(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/**
 * Millisecondes depuis le 1er janvier 1970 UTC d'un instant ISO 8601 (« 2027-01-11T09:00:00Z »,
 * « 2027-01-11T10:00:00+01:00 ») ; null si ce n'en est pas un. Sans décalage, l'heure est lue dans
 * le fuseau donné.
 */
export function lireInstant(valeur, fuseau = 'UTC') {
  const m = typeof valeur === 'string' ? RE_INSTANT.exec(valeur) : null;
  if (!m) return null;
  const jour = numeroDeJour(Number(m[1]), Number(m[2]), Number(m[3]));
  const heure = msDepuisMinuit(m[4], m[5], m[6], m[7]);
  if (jour === null || heure === null) return null;
  const local = jour * MS_PAR_JOUR + heure;
  const decalage = m[8];
  if (decalage === undefined) {
    const entier = Math.floor(local); // le fuseau se résout sur des millisecondes entières
    return instantLocal(entier, fuseau) + (local - entier);
  }
  if (decalage === 'Z') return local;
  const [heures, minutes] = [Number(decalage.slice(1, 3)), Number(decalage.slice(-2))];
  if (heures > 23 || minutes > 59) return null;
  return local - (decalage[0] === '-' ? -1 : 1) * (heures * MS_PAR_HEURE + minutes * MS_PAR_MINUTE);
}

/** Millisecondes depuis minuit d'une heure « HH:MM » ou « HH:MM:SS » ; null si ce n'en est pas une. */
export function lireHeure(valeur) {
  const m = typeof valeur === 'string' ? RE_HEURE.exec(valeur) : null;
  return m ? msDepuisMinuit(m[1], m[2], m[3], m[4]) : null;
}

/** Date « AAAA-MM-JJ » d'un instant (millisecondes depuis 1970) dans un fuseau. */
export function dateDansFuseau(ms, fuseau = 'UTC') {
  const d = new Date(heureLocale(ms, fuseau));
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${deuxChiffres(d.getUTCMonth() + 1)}-${deuxChiffres(d.getUTCDate())}`;
}

const refuser = (op, attendu, valeur) => {
  throw new TypeError(`« ${op} » attend ${attendu}, pas ${JSON.stringify(valeur) ?? String(valeur)}`);
};

/** Instant (millisecondes) d'un argument : chaîne ISO 8601 ou Date. */
function instantDe(op, valeur, fuseau) {
  const ms = valeur instanceof Date ? valeur.getTime() : lireInstant(valeur, fuseau);
  if (ms === null || Number.isNaN(ms)) refuser(op, 'un instant ISO 8601 (ex. « 2027-01-11T09:00:00Z »)', valeur);
  return ms;
}

/** Jour calendaire (numéro du jour) d'un argument : date, ou instant vu dans le fuseau. */
function jourDe(op, valeur, fuseau) {
  const jour = lireDate(valeur);
  if (jour !== null) return jour;
  const ms = valeur instanceof Date ? valeur.getTime() : lireInstant(valeur, fuseau);
  if (ms === null || Number.isNaN(ms)) refuser(op, 'une date AAAA-MM-JJ ou un instant ISO 8601', valeur);
  return Math.floor(heureLocale(ms, fuseau) / MS_PAR_JOUR);
}

const estVide = (valeur) => valeur === null || valeur === undefined;

/** Date « AAAA-MM-JJ » d'un numéro de jour. */
const ecrireJour = (jour) => dateDansFuseau(jour * MS_PAR_JOUR, 'UTC');

/** Unités de startOf, endOf et datePart : l'année et le mois (année, mois 1 à 12) d'un jour. */
const UNITES = new Set(['year', 'month']);
function periodeDe(op, unite, valeur, fuseau) {
  if (!UNITES.has(unite)) refuser(op, '« year » ou « month » en premier', unite);
  const d = new Date(jourDe(op, valeur, fuseau) * MS_PAR_JOUR);
  return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1 };
}

/** Jours du lundi au vendredi entre le 1er janvier 1970 (un jeudi, jour 0) et ce jour, bornes comprises (négatif avant). */
function semaineJusqua(jour) {
  const lundi = jour + 3; // jours depuis le lundi 29 décembre 1969
  const semaines = Math.floor(lundi / 7);
  return semaines * 5 + Math.min(lundi - semaines * 7 + 1, 5);
}
const estOuvrable = (jour) => (((jour + 3) % 7) + 7) % 7 < 5;

/** Espaces de toutes sortes, écrits en clair : « \s » n'a pas le même sens dans tous les langages. */
const ESPACES = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/g;

/** Ce qui rend deux valeurs égales au sens des expressions (égalité sans conversion ; un enregistrement par son identifiant). */
function cleDEgalite(op, valeur, fuseau) {
  if (typeof valeur === 'object') {
    if (Array.isArray(valeur) || !Object.hasOwn(valeur, 'id') || (typeof valeur.id !== 'string' && typeof valeur.id !== 'number')) refuser(op, 'une liste de valeurs simples ou d\'enregistrements', valeur);
    return `string:${valeur.id}`;
  }
  if (typeof valeur !== 'string') return `${typeof valeur}:${valeur}`;
  const instant = lireInstant(valeur, fuseau);
  if (instant !== null) return `instant:${instant}`;
  const heure = lireHeure(valeur);
  return heure !== null ? `heure:${heure}` : `string:${valeur}`;
}

/**
 * Bibliothèque fermée des opérateurs de la plateforme. Pour chacun :
 *  - arite : nombre d'arguments dans une expression ; ariteMax, s'il en admet davantage ;
 *  - description ;
 *  - contexte : valeurs du contexte d'évaluation dont il dépend (horloge, fuseau, utilisateur), passées
 *    à l'implémentation après les arguments, dans cet ordre ;
 *  - implementation : implémentation de référence. Appelée sans horloge, elle prend l'instant présent ;
 *    sans fuseau, celui du serveur. Un argument du mauvais type lève une TypeError.
 */
export const OPERATEURS_PLATEFORME = {
  hoursBetween: {
    arite: 2,
    contexte: ['fuseau'],
    description: "Nombre d'heures, décimal, du premier instant au second (négatif si le second précède) ; null si l'un des deux vaut null.",
    implementation: (debut, fin, fuseau = fuseauDuServeur()) => {
      if (estVide(debut) || estVide(fin)) return null;
      return (instantDe('hoursBetween', fin, fuseau) - instantDe('hoursBetween', debut, fuseau)) / MS_PAR_HEURE;
    },
  },
  daysBetween: {
    arite: 2,
    contexte: ['fuseau'],
    description: "Nombre de jours calendaires de la première date à la seconde (un instant compte pour sa date dans le fuseau de l'application) ; null si l'une des deux vaut null.",
    implementation: (debut, fin, fuseau = fuseauDuServeur()) => {
      if (estVide(debut) || estVide(fin)) return null;
      return jourDe('daysBetween', fin, fuseau) - jourDe('daysBetween', debut, fuseau);
    },
  },
  today: {
    arite: 0,
    contexte: ['horloge', 'fuseau'],
    description: "Date du jour, au format AAAA-MM-JJ, dans le fuseau de l'application.",
    implementation: (maintenant = new Date(), fuseau = fuseauDuServeur()) => dateDansFuseau(instantDe('today', maintenant, fuseau), fuseau),
  },
  now: {
    arite: 0,
    contexte: ['horloge'],
    description: 'Instant courant, au format ISO 8601, en UTC.',
    implementation: (maintenant = new Date()) => new Date(instantDe('now', maintenant, 'UTC')).toISOString(),
  },
  workingDays: {
    arite: 2,
    ariteMax: 3,
    contexte: ['fuseau'],
    description: "Nombre de jours ouvrés (du lundi au vendredi) de la première date à la seconde, les deux comprises, moins les jours fériés donnés en troisième ; null si l'une des deux vaut null ou si la seconde précède la première.",
    implementation: (...args) => {
      // Le fuseau vient après les arguments écrits, qui sont deux ou trois.
      const [debut, fin, feries] = args.length > 3 ? args : [args[0], args[1], null];
      const fuseau = (args.length > 3 ? args[3] : args[2]) ?? fuseauDuServeur();
      if (!estVide(feries) && !Array.isArray(feries)) refuser('workingDays', 'une liste de jours fériés en troisième', feries);
      const exclus = new Set((feries ?? []).filter((f) => !estVide(f)).map((f) => jourDe('workingDays', f, fuseau)));
      if (estVide(debut) || estVide(fin)) return null;
      const [de, a] = [jourDe('workingDays', debut, fuseau), jourDe('workingDays', fin, fuseau)];
      if (a < de) return null;
      return semaineJusqua(a) - semaineJusqua(de - 1) - [...exclus].filter((j) => j >= de && j <= a && estOuvrable(j)).length;
    },
  },
  startOf: {
    arite: 2,
    contexte: ['fuseau'],
    description: 'Premier jour de l\'année (« year ») ou du mois (« month ») d\'une date ; null si elle vaut null.',
    implementation: (unite, date, fuseau = fuseauDuServeur()) => {
      if (estVide(date)) return null;
      const { annee, mois } = periodeDe('startOf', unite, date, fuseau);
      return ecrireJour(numeroDeJour(annee, unite === 'year' ? 1 : mois, 1));
    },
  },
  endOf: {
    arite: 2,
    contexte: ['fuseau'],
    description: 'Dernier jour de l\'année (« year ») ou du mois (« month ») d\'une date ; null si elle vaut null.',
    implementation: (unite, date, fuseau = fuseauDuServeur()) => {
      if (estVide(date)) return null;
      const { annee, mois } = periodeDe('endOf', unite, date, fuseau);
      if (unite === 'year' || mois === 12) return ecrireJour(numeroDeJour(annee, 12, 31));
      return ecrireJour(numeroDeJour(annee, mois + 1, 1) - 1);
    },
  },
  datePart: {
    arite: 2,
    contexte: ['fuseau'],
    description: 'Année (« year ») ou mois, de 1 à 12 (« month »), d\'une date ; null si elle vaut null.',
    implementation: (unite, date, fuseau = fuseauDuServeur()) => {
      if (estVide(date)) return null;
      const { annee, mois } = periodeDe('datePart', unite, date, fuseau);
      return unite === 'year' ? annee : mois;
    },
  },
  unique: {
    arite: 1,
    contexte: ['fuseau'],
    description: 'Vrai si aucune valeur ne revient deux fois dans une liste ; les valeurs vides ne comptent pas.',
    implementation: (liste, fuseau = fuseauDuServeur()) => {
      if (estVide(liste)) return true;
      if (!Array.isArray(liste)) refuser('unique', 'une liste', liste);
      const cles = liste.filter((v) => !estVide(v) && v !== '').map((v) => cleDEgalite('unique', v, fuseau));
      return new Set(cles).size === cles.length;
    },
  },
  normalize: {
    arite: 1,
    contexte: [],
    description: 'Texte sans majuscules, sans accents et sans espaces en trop, pour comparer deux écritures ; null si le texte vaut null.',
    implementation: (texte) => {
      if (estVide(texte)) return null;
      if (typeof texte !== 'string') refuser('normalize', 'un texte', texte);
      return texte.toLowerCase().normalize('NFD').replace(/\p{Mn}+/gu, '').replace(ESPACES, ' ').replace(/^ | $/g, '');
    },
  },
  currentUser: {
    arite: 0,
    contexte: ['utilisateur'],
    description: "Enregistrement de l'entité des utilisateurs lié à l'utilisateur connecté, ou null.",
    implementation: (utilisateur) => utilisateur?.enregistrement ?? null,
  },
  hasRole: {
    arite: 1,
    contexte: ['utilisateur'],
    description: "Vrai si l'utilisateur connecté a ce rôle du module.",
    implementation: (role, utilisateur) => {
      if (typeof role !== 'string') refuser('hasRole', "le nom d'un rôle du module", role);
      return Array.isArray(utilisateur?.roles) && utilisateur.roles.includes(role);
    },
  },
};

/** Nombre d'arguments d'un opérateur de la plateforme, pour un message (« 2 », « 2 ou 3 »). */
export const ariteEnClair = ({ arite, ariteMax }) => (ariteMax === undefined ? arite : `${arite} ou ${ariteMax}`);

/**
 * Opérateur spécial « rule » : appelle une règle nommée (rules.json, plateforme ou dépendance).
 * { "rule": "capaciteMax" } ou { "rule": ["rh-socle:estResponsable", { "agent": { "var": "demandeur" } }] }.
 * Son évaluation dépend du registre des règles du projet : pas d'implémentation de référence ici
 * (l'évaluateur la délègue à la fonction « regles » de son contexte).
 */
export const OPERATEUR_REGLE = 'rule';

/**
 * Opérateur spécial « setting » : lit la valeur courante d'un paramètre applicatif (settings.json ;
 * docs/conception-parametres.md). { "setting": "seuilValidationDrh" } ou { "setting": "conges:seuilValidationDrh" } :
 * l'argument est un nom écrit en clair, jamais calculé, pour que l'outillage le valide, le renomme et le
 * lie en SQL. Sa valeur vient du contexte d'évaluation (parametresApplicatifs), pas d'une implémentation ici.
 */
export const OPERATEUR_PARAMETRE = 'setting';

/**
 * Opérateurs spéciaux « measure » et « self » : ce que valent, ensemble, les enregistrements d'un objet.
 * { "measure": ["sum:montant", "budget:Engagement", { "==": [{ "var": "ligne" }, { "self": "ligne" }] }] } :
 * « var » y lit l'enregistrement mesuré, « self » celui où la mesure est écrite. L'évaluateur demande les
 * enregistrements à la fonction « enregistrements » de son contexte. Le nom de l'objet et le champ mesuré
 * sont écrits en clair, pour que l'outillage les valide et les renomme.
 */
export const OPERATEUR_MESURE = 'measure';
export const OPERATEUR_SOI = 'self';
/**
 * Opérateur spécial « found » : une fiche trouvée par une étape « find » d'une action, ou un de ses champs
 * ({ "found": "ligne" }, { "found": "ligne.disponible" }). Il ne s'écrit que dans une action (actions.json).
 */
export const OPERATEUR_TROUVEE = 'found';
const RE_CHEMIN = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/;
const RE_MESURE = /^(?:(count)|(sum|min|max|list):([A-Za-z_][\w.]*))$/;

/** Mesure écrite : { fonction, champ (null pour count), entite, condition (undefined si toutes) } ; null si elle est mal formée. */
export function lireMesure(args) {
  if (!Array.isArray(args) || args.length < 2 || args.length > 3 || typeof args[0] !== 'string' || typeof args[1] !== 'string' || args[1] === '') return null;
  const m = RE_MESURE.exec(args[0]);
  return m ? { fonction: m[1] ?? m[2], champ: m[3] ?? null, entite: args[1], condition: args[2] } : null;
}

/** Capacité d'exécution d'un modèle qui emploie l'un des mots ajoutés (docs/modele-resolu.md) : un socle qui les ignore refuse de démarrer. */
export const CAPACITE_DES_MOTS = 'expressions/2';
const MOTS = new Set([OPERATEUR_MESURE, OPERATEUR_SOI, 'workingDays', 'startOf', 'endOf', 'datePart', 'unique', 'normalize']);

/** Mots de la capacité expressions/2 employés par les expressions d'une valeur JSON (un modèle, une rubrique), triés. */
export function motsEmployes(valeur, vus = new Set()) {
  if (Array.isArray(valeur)) valeur.forEach((v) => motsEmployes(v, vus));
  else if (valeur !== null && typeof valeur === 'object') {
    const cles = Object.keys(valeur);
    // Une opération a pour arguments une liste ou une autre opération : une propriété du modèle de même nom n'en est pas une.
    if (cles.length === 1 && MOTS.has(cles[0]) && (cles[0] === OPERATEUR_SOI || (valeur[cles[0]] !== null && typeof valeur[cles[0]] === 'object'))) vus.add(cles[0]);
    cles.forEach((c) => motsEmployes(valeur[c], vus));
  }
  return [...vus].sort();
}

/**
 * Mots de la capacité expressions/2 qu'emploie un modèle résolu. Dans une action, « self » appartient à actions/1 : il y
 * désigne la fiche de départ, hors de toute mesure.
 */
export function motsDuModele({ actions, capabilities: _capacites, ...modele }) {
  const dansLesActions = motsEmployes(actions ?? {}).filter((mot) => mot !== OPERATEUR_SOI);
  return [...new Set([...motsEmployes(modele), ...dansLesActions])].sort();
}

const argumentsDe = (valeur) => (Array.isArray(valeur) ? valeur : [valeur]);

/**
 * Parcourt une expression JSON Logic et signale :
 *  - les opérateurs inconnus ou appelés avec une mauvaise arité ;
 *  - chaque variable lue hors d'un opérateur de liste (pour vérifier qu'elle existe).
 * `signaler(type, chemin, details)` reçoit type = 'operateur-inconnu' | 'arite' | 'variable' | 'regle' | 'parametre' | 'role' | 'mesure' | 'variable-mesuree'
 * (appel d'une règle nommée : details = { ref, params } ; chemin = celui de l'objet { rule: … } ; lecture d'un
 * paramètre applicatif : details = { ref }, le nom tel qu'écrit, « nom » ou « module:nom », chemin = celui de
 * l'objet { setting: … } ; rôle écrit en clair dans hasRole : details = { ref }, chemin = celui de l'objet
 * { hasRole: … } ; mesure d'un objet : details = lireMesure(…), chemin = celui de l'objet { measure: … } ; variable lue
 * sur l'enregistrement mesuré : details = { nom, entite }). Dans la condition d'une mesure, « self » est signalé comme une
 * 'variable' (details.soi vrai), et un appel de règle porte details.mesuree, l'objet mesuré.
 * Dans une action (action vrai), « self » est signalé 'variable-de-depart' et « found » 'variable-trouvee'.
 * Le chemin est une liste de segments relative à la racine de l'expression.
 */
export function parcourirExpression(expr, signaler, chemin = [], dansListe = false, mesure = null, action = false) {
  if (Array.isArray(expr)) {
    expr.forEach((e, i) => parcourirExpression(e, signaler, [...chemin, i], dansListe, mesure, action));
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
    if (!dansListe && typeof nom === 'string' && nom !== '') signaler(...(mesure ? ['variable-mesuree', cheminArgs, { nom, entite: mesure.entite }] : ['variable', cheminArgs, { nom }]));
    return;
  }
  if (op === OPERATEUR_SOI || op === OPERATEUR_TROUVEE) {
    const liste = argumentsDe(args);
    if (action) {
      // Dans une action, « self » est la fiche de départ partout, condition d'une mesure comprise (docs/conception-actions-metier.md, 4).
      const correct = liste.length === 1 && typeof liste[0] === 'string' && RE_CHEMIN.test(liste[0]);
      if (correct) signaler(op === OPERATEUR_SOI ? 'variable-de-depart' : 'variable-trouvee', cheminArgs, { nom: liste[0] });
      else signaler('arite', chemin, { op, attendu: '1 nom écrit en clair', obtenu: liste.length, message: op === OPERATEUR_SOI ? MESSAGE_DEPART : MESSAGE_TROUVEE });
      return;
    }
    if (op === OPERATEUR_TROUVEE) {
      signaler('arite', chemin, { op, attendu: '1 nom de fiche trouvée, dans une action', obtenu: liste.length, message: MESSAGE_TROUVEE });
      return;
    }
    if (!mesure || liste.length !== 1 || typeof liste[0] !== 'string' || liste[0] === '') {
      signaler('arite', chemin, { op, attendu: '1 nom de champ, dans la condition de « measure »', obtenu: liste.length, message: MESSAGE_SOI });
    } else if (!mesure.dansListe) signaler('variable', cheminArgs, { nom: liste[0], soi: true });
    return;
  }
  if (op === OPERATEUR_MESURE) {
    const lue = lireMesure(args);
    if (!lue || mesure) {
      signaler('arite', chemin, { op, attendu: '1 mesure, 1 objet et, éventuellement, 1 condition', obtenu: argumentsDe(args).length, message: mesure ? MESSAGE_MESURE_IMBRIQUEE : MESSAGE_MESURE });
      return;
    }
    signaler('mesure', chemin, lue);
    if (args.length === 3) parcourirExpression(args[2], signaler, [...cheminArgs, 2], false, { entite: lue.entite, dansListe }, action);
    return;
  }
  if (op === OPERATEUR_REGLE) {
    const [ref, params] = argumentsDe(args);
    if (typeof ref !== 'string' || (params !== undefined && (params === null || typeof params !== 'object' || Array.isArray(params))) || argumentsDe(args).length > 2) {
      signaler('arite', chemin, { op, attendu: '1 nom de règle et, éventuellement, un objet de paramètres', obtenu: argumentsDe(args).length, message: `${MESSAGE_REGLE}, pas ${ecrireArguments(argumentsDe(args))}` });
      return;
    }
    signaler('regle', chemin, { ref, params: params ?? {}, ...(mesure ? { mesuree: mesure.entite } : {}) });
    for (const [nom, valeur] of Object.entries(params ?? {})) parcourirExpression(valeur, signaler, [...cheminArgs, 1, nom], dansListe, mesure, action);
    return;
  }
  if (op === OPERATEUR_PARAMETRE) {
    const liste = argumentsDe(args);
    if (liste.length !== 1 || typeof liste[0] !== 'string' || liste[0] === '') {
      signaler('arite', chemin, { op, attendu: '1 nom de paramètre écrit en clair', obtenu: liste.length, message: `${MESSAGE_PARAMETRE}, pas ${ecrireArguments(liste)}` });
      return;
    }
    signaler('parametre', chemin, { ref: liste[0] });
    return;
  }
  const plateforme = Object.hasOwn(OPERATEURS_PLATEFORME, op) ? OPERATEURS_PLATEFORME[op] : undefined;
  if (!OPERATEURS_STANDARD.has(op) && !plateforme) {
    signaler('operateur-inconnu', chemin, { op });
  } else if (plateforme) {
    const n = args === null || (Array.isArray(args) && args.length === 0) ? 0 : argumentsDe(args).length;
    if (n < plateforme.arite || n > (plateforme.ariteMax ?? plateforme.arite)) signaler('arite', chemin, { op, attendu: ariteEnClair(plateforme), obtenu: n });
    // hasRole : le rôle du module écrit en clair, que le renommage d'un rôle réécrit.
    else if (op === 'hasRole' && typeof argumentsDe(args)[0] === 'string') signaler('role', chemin, { ref: argumentsDe(args)[0] });
  }
  if (OPERATEURS_DE_LISTE.has(op) && Array.isArray(args)) {
    // Le premier argument (la liste) se lit dans le contexte courant, les suivants sur chaque élément.
    parcourirExpression(args[0], signaler, [...cheminArgs, 0], dansListe, mesure, action);
    args.slice(1).forEach((a, i) => parcourirExpression(a, signaler, [...cheminArgs, i + 1], true, mesure, action));
    return;
  }
  parcourirExpression(args, signaler, cheminArgs, dansListe, mesure, action);
}
